/** inbound-message operations for BridgeManager. */
/** inbound-message operations for BridgeManager. */
import fs from "fs";
import path from "path";
import { debugLog } from "../../debug-log.ts";
import { downloadMedia, bufferToBase64, detectMime, formatSize } from ".././media-utils.ts";
import { handleRcPendingInput } from "../../../core/slash-commands/rc-pending-handler.ts";
import { appendMessage, getChannelMeta } from "../../channels/channel-store.ts";
import { extractMentionedAgentIds } from "../../channels/channel-mentions.ts";
import { log, cleanBridgeText, MAX_INBOUND_ATTACHMENT_BYTES } from "./shared.ts";
/**
   * 核心：收到外部消息
   *
   * 群聊：立即入队，不 debounce 不 abort，但同一 sessionKey 串行
   * 私聊：debounce 聚合 → 如正在处理则 abort → 合并发送
   */
  export async function _handleMessage(this: any, platform, msg) {
    const { sessionKey, text, senderName, avatarUrl, userId, isGroup, chatId, attachments, agentId: msgAgentId, messageThreadId, qqPrincipal } = msg;
    const identityAliases = Array.isArray(msg.aliases)
      ? msg.aliases
      : Array.isArray(qqPrincipal?.aliases) ? qqPrincipal.aliases : undefined;
    const replyContext = this._replyContextFromMessage({
      isGroup,
      messageId: msg._msgId || msg._messageId || msg.messageId || null,
      messageThreadId,
      targetType: msg.replyTargetType || null,
    });
    // agentId 优先从消息取，fallback 到 platform entry 的绑定
    const entry = this._platforms.get(this._getPlatformKey(platform, msgAgentId));
    const agentId = msgAgentId || entry?.agentId || null;
    if (!agentId) {
      log.error(`${platform} 消息缺少 agentId 且 adapter 未绑定，已丢弃。请在 bridge 配置中设置 agentId。`);
      return;
    }
    if (!entry?.adapter) return;

    const hasAttachments = attachments?.length > 0;
    debugLog()?.log("bridge", `← ${platform} ${isGroup ? "group" : "dm"} (${text.length} chars${hasAttachments ? `, ${attachments.length} attachment(s)` : ""})`);

    // 广播收到的消息
    this._pushMessage({
      platform, direction: "in", sessionKey, agentId,
      sender: senderName || "用户", text: text || (hasAttachments ? `[${attachments.length} 个附件]` : ""),
      isGroup, ts: Date.now(),
    });

    const isOwner = this._isOwner(platform, userId, agentId, { isGroup, aliases: identityAliases });
    const bridgeRole = isGroup ? "guest" : isOwner ? "owner" : "guest";

    // ── Slash 命令拦截（统一走 dispatcher）──
    // 纪律：
    //   1) 斜杠命令必须始终优先（任何 pending/attached 状态都不能夺走斜杠通道）
    //   2) 但仅 owner 能触发斜杠——guest 发的 /foo 跳过整个 dispatcher，
    //      让消息当普通文本进 LLM。
    //      原因：所有 bridge 命令都是 owner-only；guest 打 /stop 若被 dispatcher
    //      "静默拒绝"，消息会被 bridge-manager 清掉 pending + return，
    //      群里其他成员甚至 agent 都看不到这条发言，像消息被吞了。
    //      让 guest 的 slash 文本直接进 LLM，agent 可以正常回应，体验更符合直觉。
    const dispatcher = this.engine.slashDispatcher;
    if (dispatcher && text && text.trim().startsWith("/") && isOwner) {
      const sendReply = (t) => this._sendAdapterReply(entry.adapter, chatId, t, replyContext).catch(() => {});
      const dispatchResult = await dispatcher.tryDispatch(text.trim(), {
        sessionRef: { kind: "bridge", agentId, sessionKey },
        source: platform,
        senderId: userId,
        senderName,
        isOwner,
        isGroup,
        chatId,
        reply: sendReply,
      });
      if (dispatchResult.handled) {
        this._clearPending(sessionKey);
        debugLog()?.log("bridge", `slash dispatched: ${text.trim().slice(0, 40)}`);
        return;
      }
    }

    // ── RC pending-selection 拦截（Phase 2-B） ──
    // 仅在非斜杠消息时介入：用户在 /rc 后回复编号（如 "2"），不是斜杠命令，
    // 正常会被喂给 LLM，但此时应当走 rc 选择流程。
    // pending-selection 按 sessionKey keying，guest 模式天然隔离（guest sessionKey 不同）。
    const rcState = this.engine.rcState;
    if (rcState && !isGroup && rcState.isPending(sessionKey) && text && isOwner) {
      const sendReply = (t) => this._sendAdapterReply(entry.adapter, chatId, t, replyContext).catch(() => {});
      const r = await handleRcPendingInput({
        engine: this.engine,
        agentId,
        chatId,
        messageThreadId,
        sessionKey,
        text: text.trim(),
        isGroup,
        reply: async (t) => sendReply(t),
      });
      if (r?.handled) {
        // 吞掉同 sessionKey 的 debounce buffer，避免这条消息再被 flush 送进 LLM
        this._clearPending(sessionKey);
        debugLog()?.log("bridge", `rc pending handled: ${text.trim().slice(0, 20)}`);
        return;
      }
    }

    // ── 群聊：立即排队，但同一 sessionKey 串行处理 ──
    if (isGroup) {
      const channelRoute = this._resolveExplicitChannelRoute({
        agentId,
        platform,
        chatId,
        sessionKey,
        messageThreadId,
      });
      if (channelRoute) {
        await this._routeGroupMessageToChannel({
          channelName: channelRoute.channelName,
          text,
          senderName,
          platform,
          chatId,
          sessionKey,
          agentId,
          messageThreadId,
        });
        return;
      }
      const line = senderName ? `${senderName}: ${text}` : text;
      let pending = this._pending.get(sessionKey);
      if (!pending) {
        pending = { kind: "group-queue", batches: [] };
        this._pending.set(sessionKey, pending);
      }
      const batch = {
        lines: [line],
        attachments: [],
        platform,
        chatId,
        senderName,
        avatarUrl,
        userId,
        qqPrincipal,
        isGroup: true,
        isOwner,
        bridgeRole,
        agentId,
        replyContext,
      };
      this._appendPendingAttachments(entry, batch.attachments, attachments);
      pending.batches.push(batch);
      if (!this._processing.has(sessionKey) && pending.batches.length === 1) {
        this._triggerPendingFlush(sessionKey);
      }
      return;
    }

    // ── 私聊：debounce + abort ──
    const line = !isOwner && senderName
      ? `${senderName}: ${text}` : text;

    let pending = this._pending.get(sessionKey);
    if (!pending) {
      pending = { kind: "dm-buffer", lines: [], attachments: [], platform, chatId, senderName, avatarUrl, userId, qqPrincipal, isGroup, isOwner, bridgeRole, agentId, messageThreadId, replyContext };
      this._pending.set(sessionKey, pending);
    }
    pending.lines.push(line);
    this._appendPendingAttachments(entry, pending.attachments, attachments);
    Object.assign(pending, { platform, chatId, senderName, avatarUrl, userId, qqPrincipal, isGroup, isOwner, bridgeRole, messageThreadId, replyContext });

    const isActive = this.engine.isBridgeSessionStreaming(sessionKey, { role: bridgeRole });

    this._schedulePendingFlush(sessionKey, isActive ? 1000 : 2000);
  }

  /**
   * 下载附件 Buffer（通用：优先 URL 直接下载，否则走 adapter 平台 API）
   */
  export function _resolveExplicitChannelRoute(this: any, { agentId, platform, chatId, sessionKey, messageThreadId }: any = {}) {
    const agent = this.engine.getAgent?.(agentId);
    const bridgeConfig = agent?.config?.bridge || {};
    const routeConfig = bridgeConfig.channelRoutes
      || bridgeConfig.channelRoute
      || bridgeConfig.educationChannels
      || bridgeConfig.educationChannel
      || null;
    const candidates = Array.isArray(routeConfig) ? routeConfig : routeConfig ? [routeConfig] : [];
    const normalizedPlatform = cleanBridgeText(platform);
    const normalizedChatId = cleanBridgeText(chatId);
    const normalizedSessionKey = cleanBridgeText(sessionKey);
    const normalizedThreadId = messageThreadId == null ? null : String(messageThreadId);

    for (const raw of candidates) {
      if (!raw || typeof raw !== "object") continue;
      const channelName = cleanBridgeText(raw.channelName || raw.channelId || raw.channel);
      if (!channelName) continue;
      if (cleanBridgeText(raw.platform) && cleanBridgeText(raw.platform) !== normalizedPlatform) continue;
      if (cleanBridgeText(raw.chatId) && cleanBridgeText(raw.chatId) !== normalizedChatId) continue;
      if (cleanBridgeText(raw.sessionKey) && cleanBridgeText(raw.sessionKey) !== normalizedSessionKey) continue;
      if (raw.messageThreadId != null && String(raw.messageThreadId) !== normalizedThreadId) continue;
      if (!raw.chatId && !raw.sessionKey) continue;
      return { channelName };
    }
    return null;
  }

  export async function _routeGroupMessageToChannel(this: any, { channelName, text, senderName, platform, chatId, sessionKey, agentId, messageThreadId }: any = {}) {
    const channelFile = path.join(this.engine.channelsDir || "", `${channelName}.md`);
    if (!this.engine.channelsDir || !fs.existsSync(channelFile)) {
      debugLog()?.warn("bridge", `explicit channel route skipped: missing #${channelName}`);
      return false;
    }

    const sender = cleanBridgeText(senderName) || "bridge";
    const body = cleanBridgeText(text) || "";
    const { timestamp } = await appendMessage(channelFile, sender, body);
    const mentionedAgents = extractMentionedAgentIds(body, {
      channelMembers: this._readChannelMembers(channelFile),
      agents: typeof this.engine.listAgents === "function" ? this.engine.listAgents() : [],
    });
    const trigger = this._hub.triggerChannelDelivery || this._hub.triggerChannelTriage;
    trigger?.call(this._hub, channelName, mentionedAgents.length > 0 ? { mentionedAgents } : undefined)?.catch(err =>
      log.error(`education channel delivery failed: ${err.message}`)
    );
    this._hub.eventBus?.emit?.({
      type: "bridge_channel_message",
      channelName,
      sender,
      body,
      timestamp,
      bridge: { platform, chatId, sessionKey, agentId, messageThreadId },
    }, null);
    debugLog()?.log("bridge", `group routed to #${channelName} (${platform}/${chatId})`);
    return true;
  }

  export function _readChannelMembers(this: any, channelFile) {
    try {
      const meta: any = getChannelMeta(channelFile);
      return Array.isArray(meta.members) ? meta.members : [];
    } catch {
      return [];
    }
  }

  export async function _downloadAttachment(this: any, adapter, att) {
    if (att.url) return downloadMedia(att.url);
    if (att.platformRef && adapter?.downloadFileByRef) {
      return adapter.downloadFileByRef(att.platformRef);
    }
    if (att.platformRef && att._messageId && adapter?.downloadFile) {
      return adapter.downloadFile(att._messageId, att.platformRef);
    }
    return null;
  }

  export async function _resolveAttachments(this: any, platform, attachments, agentId) {
    const images = [];
    const notes = [];
    const inboundFiles = [];
    if (!attachments?.length) return { images, textNotes: "", inboundFiles };

    const entry = this._findPlatformEntry(platform, agentId);
    const adapter = entry?.adapter;

    for (const att of attachments) {
      try {
        if (att.size && att.size > MAX_INBOUND_ATTACHMENT_BYTES) {
          throw new Error(`attachment too large: ${att.filename || att.type || "file"}`);
        }
        if (att.type === "image") {
          let buffer = att._prefetched || null;
          if (!buffer && att.url) {
            buffer = await downloadMedia(att.url);
          } else if (!buffer && att.platformRef && adapter?.downloadImage) {
            buffer = await adapter.downloadImage(att.platformRef, att._messageId);
          }
          if (buffer) {
            const mime = detectMime(buffer, att.mimeType || "image/jpeg");
            this._assertInboundAttachmentSize(buffer, att);
            images.push({ type: "image", data: bufferToBase64(buffer), mimeType: mime });
            inboundFiles.push(this._inboundFileFromAttachment(att, buffer, mime, "image"));
          }
        } else if (att.type === "audio") {
          const buffer = await this._downloadAttachment(adapter, att);
          if (buffer) {
            this._assertInboundAttachmentSize(buffer, att);
            const mime = detectMime(buffer, att.mimeType || "application/octet-stream", att.filename || "voice.ogg");
            inboundFiles.push(this._inboundFileFromAttachment(att, buffer, mime, "audio"));
          }
          const dur = att.duration ? ` ${Math.round(att.duration)}秒` : "";
          notes.push(`[收到语音${dur}]`);
        } else if (att.type === "video") {
          const buffer = await this._downloadAttachment(adapter, att);
          if (buffer) {
            this._assertInboundAttachmentSize(buffer, att);
            const mime = detectMime(buffer, att.mimeType || "application/octet-stream", att.filename || "video.mp4");
            inboundFiles.push(this._inboundFileFromAttachment(att, buffer, mime, "video"));
          }
          notes.push(`[收到视频: ${att.filename || "video"}]`);
        } else {
          // file 类型：文本文件下载内容，二进制文件保留占位符
          const filename = att.filename || "file";
          const size = att.size ? ` (${formatSize(att.size)})` : "";
          const buffer = await this._downloadAttachment(adapter, att);
          if (buffer) {
            this._assertInboundAttachmentSize(buffer, att);
            const mime = detectMime(buffer, att.mimeType || "application/octet-stream", filename);
            inboundFiles.push(this._inboundFileFromAttachment(att, buffer, mime, "file"));
          }
          const textContent = buffer ? this._tryReadTextBuffer(att, buffer) : null;
          if (textContent !== null) {
            notes.push(`[文件: ${filename}${size}]\n\`\`\`\n${textContent}\n\`\`\``);
          } else {
            notes.push(`[收到文件: ${filename}${size}]`);
          }
        }
      } catch (err) {
        debugLog()?.warn("bridge", `附件解析失败: ${err.message}`);
        notes.push(`[附件加载失败: ${att.filename || att.type}]`);
      }
    }
    return { images, textNotes: notes.join("\n"), inboundFiles };
  }

  export function _assertInboundAttachmentSize(this: any, buffer, att) {
    const size = buffer?.length || 0;
    if (size > MAX_INBOUND_ATTACHMENT_BYTES) {
      throw new Error(`attachment too large: ${att?.filename || att?.type || "file"}`);
    }
  }

  export function _inboundFileFromAttachment(this: any, att, buffer, mimeType, fallbackType) {
    return {
      type: att.type || fallbackType,
      filename: att.filename || this._defaultAttachmentFilename(att.type || fallbackType, mimeType),
      mimeType,
      buffer,
    };
  }

  export function _defaultAttachmentFilename(this: any, type, mimeType) {
    const ext = (() => {
      if (mimeType === "image/png") return "png";
      if (mimeType === "image/gif") return "gif";
      if (mimeType === "image/webp") return "webp";
      if (mimeType?.startsWith("image/")) return "jpg";
      if (mimeType === "video/mp4" || type === "video") return "mp4";
      if (mimeType === "audio/mpeg") return "mp3";
      if (mimeType?.startsWith("audio/") || type === "audio") return "ogg";
      return "bin";
    })();
    return `${type || "file"}.${ext}`;
  }

  /**
   * 尝试将文件附件作为文本读取。
   * 仅对文本类扩展名且大小 ≤ 1MB 的文件生效，返回 string 或 null。
   */
  export function _tryReadTextBuffer(this: any, att, buffer) {
    const TEXT_EXTENSIONS = new Set([
      "txt", "md", "markdown", "json", "csv", "tsv", "xml", "yaml", "yml",
      "toml", "ini", "cfg", "conf", "log", "sql", "sh", "bash", "zsh",
      "py", "js", "ts", "jsx", "tsx", "mjs", "cjs",
      "java", "kt", "go", "rs", "rb", "php", "c", "h", "cpp", "hpp",
      "cs", "swift", "r", "lua", "pl", "html", "htm", "css", "scss",
      "less", "svg", "env", "gitignore", "dockerignore", "makefile",
      "dockerfile", "rst", "tex", "bib",
    ]);
    const MAX_TEXT_FILE_SIZE = 1024 * 1024; // 1MB

    const filename = (att.filename || "").toLowerCase();
    const ext = filename.split(".").pop() || "";
    if (!TEXT_EXTENSIONS.has(ext)) return null;

    // 已知大小超限则跳过
    if (att.size && att.size > MAX_TEXT_FILE_SIZE) return null;

    try {
      if (!buffer) return null;
      if (buffer.length > MAX_TEXT_FILE_SIZE) return null;

      // 简单的二进制检测：前 8KB 内出现 NUL 字节则视为二进制
      const sample = buffer.slice(0, 8192);
      if (sample.includes(0x00)) return null;

      return buffer.toString("utf-8");
    } catch (err) {
      debugLog()?.warn("bridge", `文件文本读取失败: ${err.message}`);
      return null;
    }
  }

  export function _replyContextFromMessage(this: any, { isGroup = null, messageId = null, messageThreadId = null, targetType = null }: any = {}) {
    const hasTransportContext = !!messageId || messageThreadId != null || !!targetType;
    if (!hasTransportContext) return null;
    return this._normalizeReplyContext({
      messageId,
      messageThreadId,
      targetType,
      ...(isGroup === true ? { isGroup: true, targetScope: "group" } : {}),
      ...(isGroup === false ? { isGroup: false, targetScope: "dm" } : {}),
    });
  }

  export function _normalizeReplyContext(this: any, context = null) {
    if (!context || typeof context !== "object") return null;
    const normalized: any = {};
    if (context.messageId) normalized.messageId = String(context.messageId);
    if (context.messageThreadId != null && context.messageThreadId !== "") {
      normalized.messageThreadId = context.messageThreadId;
    }
    if (context.targetType) normalized.targetType = String(context.targetType);
    if (context.isGroup === true) normalized.isGroup = true;
    if (context.isGroup === false) normalized.isGroup = false;
    if (context.targetScope) normalized.targetScope = String(context.targetScope);
    return Object.keys(normalized).length ? normalized : null;
  }

  export function _sendAdapterReply(this: any, adapter, chatId, text, replyContext = null) {
    const context = this._normalizeReplyContext(replyContext);
    if (context) return adapter.sendReply(chatId, text, context);
    return adapter.sendReply(chatId, text);
  }

  export function _sendAdapterBlockReply(this: any, adapter, chatId, text, replyContext = null) {
    const context = this._normalizeReplyContext(replyContext);
    if (context) return adapter.sendBlockReply(chatId, text, context);
    return adapter.sendBlockReply(chatId, text);
  }
