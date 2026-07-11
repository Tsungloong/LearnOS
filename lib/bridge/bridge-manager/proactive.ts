/** proactive operations for BridgeManager. */
import { debugLog } from "../../debug-log.ts";
import { isBridgeOwner, resolveBridgeOwnerDeliveryTarget } from ".././owner-policy.ts";
import { normalizeBridgePlatforms } from ".././bridge-context.ts";
import { log, IDEMPOTENCY_TTL_MS, normalizeIdempotencyKey, ADAPTER_REGISTRY } from "./shared.ts";
import { stripInternalTags } from "./text-cleaning.ts";
/** 判断消息发送者是否为 owner（per-agent） */
  export function _isOwner(this: any, platform, userId, agentId, opts: any = {}) {
    const agent = agentId ? this.engine.getAgent(agentId) : null;
    return isBridgeOwner({
      platform,
      chatType: opts.isGroup ? "group" : "dm",
      userId,
      aliases: opts.aliases,
      agent,
    });
  }

  /**
   * 清理发给外部平台的回复（所有 delivery 模式的最终门；流式增量另由
   * StreamCleaner / _cleanStreamSnapshot 处理）。
   * 标签定义与裸闭合处理统一走 stripInternalTags（单一源）：
   * - 成对 mood/pulse/reflect/tool_code/think/thinking（backtick + XML）
   * - 裸闭合 think 标签、工具协议 XML、<t> 时间戳、channel marker
   * - 保护 code fence / 行内 code 内字面标签，绝不吃正文
   */
  export function _cleanReplyForPlatform(this: any, text) {
    return stripInternalTags(text || "");
  }


  /**
   * 主动发送消息给 owner（不需要用户先发消息）
   * 用于心跳/cron 升级到 IM 的场景。
   *
   * @param {string} text - 要发送的文本（会自动 clean mood/pulse 标签）
   * @param {string} [targetAgentId]
   * @param {{ contextPolicy?: "none"|"record_when_delivered", bridgePlatforms?: string[], idempotencyKey?: string }} [opts]
   * @returns {{ platform: string, chatId: string, sessionKey: string, recorded: boolean, deliveries?: Array<any> } | null} 发送成功返回平台信息，失败返回 null
   */
  export async function sendProactive(this: any, text, targetAgentId, opts: any = {}) {
    const cleaned = this._cleanReplyForPlatform(text);
    if (!cleaned) return null;
    const idempotencyKey = normalizeIdempotencyKey(opts.idempotencyKey);
    if (idempotencyKey) {
      const existing = this._getProactiveIdempotentDelivery(idempotencyKey);
      if (existing) return existing;
      const promise = this._sendProactiveOnce(cleaned, targetAgentId, opts, idempotencyKey);
      this._proactiveIdempotency.set(idempotencyKey, { promise, createdAt: Date.now(), result: null });
      return promise;
    }
    return this._sendProactiveOnce(cleaned, targetAgentId, opts, null);
  }

  export function _getProactiveIdempotentDelivery(this: any, idempotencyKey) {
    this._pruneProactiveIdempotency();
    const existing = this._proactiveIdempotency.get(idempotencyKey);
    if (!existing) return null;
    if (existing.promise) return existing.promise;
    return existing.result ? { ...existing.result, skipped: true } : null;
  }

  export function _pruneProactiveIdempotency(this: any, now = Date.now()) {
    for (const [key, entry] of this._proactiveIdempotency) {
      if (now - entry.createdAt > IDEMPOTENCY_TTL_MS) this._proactiveIdempotency.delete(key);
    }
  }

  export async function _sendProactiveOnce(this: any, cleaned, targetAgentId, opts: any = {}, idempotencyKey = null) {
    const contextPolicy = opts.contextPolicy || "record_when_delivered";
    const { bridgePlatforms, invalidBridgePlatforms } = normalizeBridgePlatforms(opts.bridgePlatforms);
    if (invalidBridgePlatforms.length) {
      if (idempotencyKey) this._proactiveIdempotency.delete(idempotencyKey);
      throw new Error(`unsupported bridge platform: ${invalidBridgePlatforms.join(", ")}`);
    }
    const platformEntries = [...this._platforms.values()];
    const deliveryEntries = bridgePlatforms.length
      ? bridgePlatforms.flatMap((platform) => platformEntries.filter((entry) => entry.platform === platform))
      : platformEntries;
    const fanOut = bridgePlatforms.length > 0;
    const deliveries = [];

    for (const entry of deliveryEntries) {
      if (entry.status !== "connected" || !entry.adapter) continue;
      const platform = entry.platform;
      if (!platform) continue;
      if (targetAgentId && entry.agentId !== targetAgentId) continue;
      if (!entry.agentId) {
        debugLog()?.log("bridge", `→ ${platform} skipped proactive (missing agent binding)`);
        continue;
      }

      const entryAgentId = entry.agentId;
      const agent = entryAgentId ? this.engine.getAgent(entryAgentId) : null;
      const ownerTarget = resolveBridgeOwnerDeliveryTarget({
        platform,
        agent,
        index: this._readBridgeIndex(entryAgentId, agent),
      });
      const ownerId = ownerTarget?.userId;
      if (!ownerId) continue;

      const chatId = entry.adapter.resolveOwnerChatId?.(ownerId) || ownerTarget.chatId;

      if (entry.adapter.capabilities?.proactive === false && !entry.adapter.canReply?.(chatId)) {
        debugLog()?.log("bridge", `→ ${platform} skipped proactive (no reply context for ${chatId})`);
        continue;
      }

      const spec = ADAPTER_REGISTRY[platform];
      try {
        await entry.adapter.sendReply(chatId, cleaned);
        debugLog()?.log("bridge", `→ ${platform} proactive to owner (${cleaned.length} chars)`);

        const sessionKey = ownerTarget.sessionKey || spec?.ownerSessionKey?.(ownerId, entryAgentId) || `${platform}_dm_${ownerId}@${entryAgentId}`;
        const sender = agent?.agentName || this.engine.agentName;
        let recorded = false;
        if (contextPolicy === "record_when_delivered") {
          try {
            recorded = this.engine.bridgeSessionManager?.recordAssistantMessage?.(
              sessionKey,
              cleaned,
              {
                agentId: entryAgentId,
                createIfMissing: true,
                meta: {
                  userId: ownerId,
                  chatId,
                },
              },
            ) === true;
          } catch (err) {
            debugLog()?.warn("bridge", `record proactive context failed (${platform}): ${err.message}`);
          }
        }
        this._pushMessage({
          platform, direction: "out", sessionKey, agentId: entryAgentId,
          sender, text: cleaned,
          isGroup: false, ts: Date.now(),
        });

        const delivery = { status: "sent", platform, chatId, sessionKey, recorded };
        deliveries.push(delivery);
        if (!fanOut) {
          const result = {
            platform,
            chatId,
            sessionKey,
            recorded,
            deliveries: [delivery],
          };
          if (idempotencyKey) {
            this._proactiveIdempotency.set(idempotencyKey, {
              promise: null,
              createdAt: Date.now(),
              result,
            });
          }
          return result;
        }
      } catch (err) {
        if (fanOut) {
          deliveries.push({
            status: "failed",
            platform,
            chatId,
            error: err.message,
          });
        }
        log.error(`proactive send failed (${platform}): ${err.message}`);
        debugLog()?.error("bridge", `proactive send failed (${platform}): ${err.message}`);
      }
    }

    const successful = deliveries.filter((delivery) => delivery.status === "sent");
    if (successful.length) {
      const primary = successful[0];
      const result = {
        platform: primary.platform,
        chatId: primary.chatId,
        sessionKey: primary.sessionKey,
        recorded: successful.some((delivery) => delivery.recorded === true),
        deliveries,
      };
      if (idempotencyKey) {
        this._proactiveIdempotency.set(idempotencyKey, {
          promise: null,
          createdAt: Date.now(),
          result,
        });
      }
      return result;
    }

    if (idempotencyKey) this._proactiveIdempotency.delete(idempotencyKey);
    return null;
  }

  export function _readBridgeIndex(this: any, agentId, agent) {
    try {
      if (typeof this.engine.getBridgeIndex === "function") {
        return this.engine.getBridgeIndex(agentId);
      }
    } catch (err) {
      log.warn(`getBridgeIndex(${agentId}) threw, falling back to bridgeSessionManager: ${err?.message}`);
    }
    try {
      return this.engine.bridgeSessionManager?.readIndex?.(agent) || {};
    } catch (err) {
      log.warn(`bridge index read failed for ${agentId}, returning empty index: ${err?.message}`);
    }
    return {};
  }

  /**
   * 从桌面端发送本地文件到 bridge 平台
   * @param {string} platform
   * @param {string} chatId
   * @param {string} filePath - 已校验过安全性的本地文件路径
   */
  export async function sendMediaFile(this: any, platform, chatId, filePath, agentId) {
    return this.sendMediaItem(platform, chatId, { type: "legacy_local_path", filePath }, agentId);
  }

  /**
   * 主动发送一个已归一化的媒体项到 bridge 平台。
   */
  export async function sendMediaItem(this: any, platform, chatId, mediaItem, agentId) {
    const entry = this._findPlatformEntry(platform, agentId);
    if (!entry?.adapter) throw new Error(`platform ${platform} not connected`);

    // 不支持主动推送的平台需要检查是否有回复窗口
    if (entry.adapter.capabilities?.proactive === false && !entry.adapter.canReply?.(chatId)) {
      throw new Error(`${platform}: 需要对方最近发过消息才能发送文件`);
    }

    await this._sendMediaItem(entry.adapter, chatId, mediaItem, { platform, agentId: entry.agentId || agentId || null });
  }

  /** 广播状态到前端（通过 Hub EventBus） */
  export function _emitStatus(this: any, platform, status, error, agentId) {
    this._hub.eventBus.emit(
      { type: "bridge_status", platform, status, error: error || null, agentId: agentId || null },
      null,
    );
  }

  /** 记录消息并广播到前端（per-agent buffer） */
  export function _pushMessage(this: any, entry) {
    // Determine agentId from the entry or from the sessionKey @suffix
    const agentId = entry.agentId || this._extractAgentIdFromSessionKey(entry.sessionKey) || '_global';
    if (!this._messageLogs.has(agentId)) this._messageLogs.set(agentId, []);
    const log = this._messageLogs.get(agentId);
    log.push(entry);
    if (log.length > this._messageLogMax) log.shift();
    this._hub.eventBus.emit(
      { type: "bridge_message", message: { ...entry, agentId } },
      null,
    );
  }

  /** Extract agentId from sessionKey "@suffix" (e.g., "tg_dm_123@agent-1" → "agent-1") */
  export function _extractAgentIdFromSessionKey(this: any, sessionKey) {
    if (!sessionKey) return null;
    const atIdx = sessionKey.lastIndexOf('@');
    return atIdx !== -1 ? sessionKey.slice(atIdx + 1) : null;
  }

  /** 获取最近消息日志（供 REST API 使用，支持 per-agent 过滤） */
  export function getMessages(this: any, limit = 50, agentId = null) {
    if (agentId) {
      const log = this._messageLogs.get(agentId) || [];
      return log.slice(-limit);
    }
    // No filter: merge all logs (backward compat)
    const all = [];
    for (const log of this._messageLogs.values()) all.push(...log);
    all.sort((a, b) => (a.ts || 0) - (b.ts || 0));
    return all.slice(-limit);
  }
