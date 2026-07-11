/** platform-lifecycle operations for BridgeManager. */
import { debugLog } from "../../debug-log.ts";
import { setMediaLocalRoots } from ".././media-utils.ts";
import { collectBridgeMediaAllowedRoots } from ".././media-roots.ts";
import { AppError } from "../../../shared/errors.ts";
import { errorBus } from "../../../shared/error-bus.ts";
import { log, ADAPTER_REGISTRY } from "./shared.ts";
/** 生成平台 Map key（支持 per-agent 多实例） */
  export function _getPlatformKey(this: any, platform, agentId) {
    return agentId ? `${platform}:${agentId}` : platform;
  }

  export function _collectMediaAllowedRoots(this: any, agentId = null) {
    return collectBridgeMediaAllowedRoots(this.engine, { agentId });
  }

  export function _refreshMediaAllowedRoots(this: any, agentId = null) {
    const roots = this._collectMediaAllowedRoots(agentId);
    setMediaLocalRoots(roots);
    this.mediaPublisher?.setAllowedRoots?.(roots);
    return roots;
  }

  /** 按平台名+agentId 查找 entry */
  export function _findPlatformEntry(this: any, platform, agentId) {
    if (agentId) {
      return this._platforms.get(this._getPlatformKey(platform, agentId)) || null;
    }
    // No agentId: return first matching platform entry (legacy compat)
    for (const [, entry] of this._platforms) {
      if (entry.platform === platform) return entry;
    }
    return null;
  }

  export function _clearPending(this: any, sessionKey) {
    const pending = this._pending.get(sessionKey);
    if (pending?.timer) clearTimeout(pending.timer);
    this._pending.delete(sessionKey);
  }

  export function _appendPendingAttachments(this: any, entry, target, attachments) {
    if (!attachments?.length) return;
    for (const att of attachments) {
      // 图片附件立即预下载（CDN 链接可能短时间过期，不能等 flush 再下载）
      if (att.type === "image" && !att.url && att.platformRef && entry?.adapter?.downloadImage) {
        entry.adapter.downloadImage(att.platformRef, att._messageId)
          .then(buf => { att._prefetched = buf; })
          .catch(err => debugLog()?.warn("bridge", `图片预下载失败: ${err.message}`));
      }
      target.push(att);
    }
  }

  export function _triggerPendingFlush(this: any, sessionKey) {
    void this._flushPending(sessionKey).catch((err) => {
      log.error(`pending flush failed (${sessionKey}): ${err.message}`);
      debugLog()?.error("bridge", `pending flush failed (${sessionKey}): ${err.message}`);
      this._processing.delete(sessionKey);
    });
  }

  export function _schedulePendingFlush(this: any, sessionKey, delayMs) {
    const pending = this._pending.get(sessionKey);
    if (!pending) return;
    if (delayMs <= 0) {
      if (pending.timer) clearTimeout(pending.timer);
      pending.timer = null;
      this._triggerPendingFlush(sessionKey);
      return;
    }
    if (pending.timer) clearTimeout(pending.timer);
    pending.timer = setTimeout(() => this._triggerPendingFlush(sessionKey), delayMs);
  }

  export function _takePendingBatch(this: any, sessionKey) {
    const pending = this._pending.get(sessionKey);
    if (!pending) return null;

    if (pending.kind === "group-queue") {
      const batch = pending.batches.shift() || null;
      if (!pending.batches.length) this._pending.delete(sessionKey);
      return batch;
    }

    if (!pending.lines?.length) return null;
    if (pending.timer) clearTimeout(pending.timer);
    const batch = {
      lines: pending.lines.splice(0),
      attachments: pending.attachments?.splice(0) || [],
      platform: pending.platform,
      chatId: pending.chatId,
      senderName: pending.senderName,
      avatarUrl: pending.avatarUrl,
      userId: pending.userId,
      qqPrincipal: pending.qqPrincipal,
      isGroup: pending.isGroup,
      isOwner: pending.isOwner,
      bridgeRole: pending.bridgeRole,
      agentId: pending.agentId,
      messageThreadId: pending.messageThreadId,
      replyContext: pending.replyContext,
    };
    this._pending.delete(sessionKey);
    return batch;
  }

  /** 遍历所有 agent 的 config.bridge，自动启动已启用的平台 */
  export function autoStart(this: any, agents) {
    if (!agents) return;
    for (const [agentId, agent] of agents) {
      const bridgeCfg = agent.config?.bridge;
      if (!bridgeCfg) continue;
      for (const [platform, spec] of Object.entries(ADAPTER_REGISTRY)) {
        const cfg = { ...(bridgeCfg[platform] || {}) };
        if (platform === "wechat") cfg._hanaHome = this.engine.hanakoHome;
        const creds = spec.getCredentials(cfg);
        if (creds) this.startPlatform(platform, creds, agentId);
      }
    }
  }

  /**
   * 从配置启动平台（route 层用，不需要知道凭证结构）
   * @param {string} platform
   * @param {object} cfg - agent.config.bridge[platform] 的完整配置
   * @param {string} agentId - 绑定的 agent ID
   */
  export function startPlatformFromConfig(this: any, platform, cfg, agentId) {
    const spec = ADAPTER_REGISTRY[platform];
    if (!spec) return;
    if (platform === "wechat") cfg._hanaHome = this.engine.hanakoHome;
    const creds = spec.getCredentials(cfg);
    if (creds) this.startPlatform(platform, creds, agentId);
  }

  /**
   * 启动指定平台
   * @param {string} platform
   * @param {object} credentials
   * @param {string} [agentId] - 绑定的 agent ID（消息路由用）
   */
  export function startPlatform(this: any, platform, credentials, agentId) {
    const key = this._getPlatformKey(platform, agentId);
    this.stopPlatform(platform, agentId);

    const spec = ADAPTER_REGISTRY[platform];
    if (!spec) throw new Error(`Unknown platform: ${platform}`);

    try {
      const onMessage = (msg) => this._handleMessage(platform, msg);
      const hooks = {
        onEvent: (evt) => this._hub.eventBus.emit(evt, null),
        onQqDmGuild: (userId, guildId) => this._persistQqDmGuild(userId, guildId, agentId),
        onStatus: (status, error) => {
          const entry = this._platforms.get(key);
          if (entry) { entry.status = status; entry.error = error || null; }
          this._emitStatus(platform, status, error, agentId);
        },
      };
      const adapter = spec.create(credentials, onMessage, hooks, agentId);

      // 异步握手的平台先进入 connecting，直到 adapter 明确上报 connected/error。
      const initialStatus = spec.connectsAsync ? "connecting" : "connected";

      this._platforms.set(key, { adapter, status: initialStatus, agentId: agentId || null, platform });
      log.log(`${platform} 已启动`);
      debugLog()?.log("bridge", `${platform} started`);

      this._emitStatus(platform, initialStatus, null, agentId);
    } catch (err) {
      log.error(`${platform} 启动失败: ${err.message}`);
      debugLog()?.error("bridge", `${platform} start failed: ${err.message}`);
      this._platforms.set(key, { adapter: null, status: "error", error: err.message, agentId: agentId || null, platform });
      this._emitStatus(platform, "error", err.message, agentId);
    }
  }

  /** 持久化 QQ userId→guildId 映射到 agent config */
  export function _persistQqDmGuild(this: any, userId, guildId, agentId) {
    try {
      const agent = agentId ? this.engine.getAgent(agentId) : null;
      if (!agent) return;
      const existing = agent.config?.bridge?.qq?.dmGuildMap || {};
      if (existing[userId] === guildId) return;
      agent.updateConfig({ bridge: { qq: { dmGuildMap: { ...existing, [userId]: guildId } } } });
    } catch (err) {
      log.error(`persist QQ dmGuildMap failed: ${err.message}`);
      errorBus.report(new AppError('BRIDGE_SEND_FAILED', { cause: err, context: { platform: 'qq', operation: 'flush dmGuildMap' } }));
    }
  }

  /** 停止指定平台 */
  export function stopPlatform(this: any, platform, agentId) {
    const key = this._getPlatformKey(platform, agentId);
    const entry = this._platforms.get(key);
    if (!entry) return;

    try {
      entry.adapter?.stop();
    } catch {
      // teardown best-effort：adapter.stop() 失败也要继续移除 entry 并广播 disconnected，
      // 否则平台会卡在「无法停止」状态。stop 的副作用（关连接）即便抛错通常也已部分完成。
    }
    this._platforms.delete(key);
    log.log(`${platform} 已停止`);
    debugLog()?.log("bridge", `${platform} stopped`);
    this._emitStatus(platform, "disconnected", null, agentId);
  }

  /** 停止所有平台 */
  export function stopAll(this: any) {
    // teardown best-effort：取消 RC 镜像订阅失败也要继续清理后续状态。
    try { this._rcMirrorUnsubscribe?.(); } catch {}
    this._rcMirrorUnsubscribe = null;
    this._rcMirrorStreams.clear();
    for (const [key, entry] of this._platforms) {
      // teardown best-effort：单个 adapter 停止失败不能中断其余平台的清理。
      try { entry.adapter?.stop(); } catch {}
      const name = entry.platform || key;
      log.log(`${name} 已停止`);
      debugLog()?.log("bridge", `${name} stopped`);
      this._emitStatus(name, "disconnected", null, entry.agentId);
    }
    this._platforms.clear();
  }

  /** 获取平台状态（可按 agentId 过滤） */
  export function getStatus(this: any, agentId) {
    const result: any = {};
    for (const [, entry] of this._platforms) {
      if (agentId && entry.agentId !== agentId) continue;
      const name = entry.platform || "unknown";
      result[name] = { status: entry.status, error: entry.error || null };
    }
    return result;
  }

  export function _llmWaitingReceiptText(this: any, agentId) {
    if (this.engine.getBridgeReceiptEnabled?.() === false) return;
    const agentObj = this.engine.getAgent?.(agentId);
    const agentName = agentObj?.agentName || this.engine.agentName || "";
    return agentName ? `（${agentName}正在输入...）` : "";
  }

  export function _deliveryFoldsReceipt(this: any, delivery) {
    return delivery?.receiptMode === "fold_into_stream" && typeof delivery?.startReceipt === "function";
  }

  export function _sendLlmWaitingReceipt(this: any, platform, chatId, agentId, replyContext = null) {
    const receiptText = this._llmWaitingReceiptText(agentId);
    if (receiptText === undefined) return;

    const entry = this._platforms.get(this._getPlatformKey(platform, agentId));
    const adapter = entry?.adapter;
    if (!adapter) return;

    if (receiptText && adapter.sendReply) {
      this._sendAdapterReply(adapter, chatId, receiptText, replyContext).catch(() => {});
    } else if (adapter.sendTypingIndicator) {
      adapter.sendTypingIndicator(chatId).catch(() => {});
    }
  }

  export async function _startLlmWaitingReceipt(this: any, { delivery, platform, chatId, agentId, replyContext }) {
    if (this._deliveryFoldsReceipt(delivery)) {
      const receiptText = this._llmWaitingReceiptText(agentId);
      if (receiptText) await delivery.startReceipt(receiptText);
      return;
    }
    this._sendLlmWaitingReceipt(platform, chatId, agentId, replyContext);
  }
