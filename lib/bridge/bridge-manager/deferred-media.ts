/** deferred-media operations for BridgeManager. */
import { debugLog } from "../../debug-log.ts";
import { normalizeMediaItems } from ".././media-item-normalizer.ts";
import { IDEMPOTENCY_TTL_MS, normalizeIdempotencyKey } from "./shared.ts";
export async function _handleBridgeSessionEvent(this: any, event, sessionPath) {
    if (!event || !sessionPath) return;
    if (event.type === "deferred_result") {
      await this._handleDeferredResultMediaEvent(event, sessionPath);
    }
    await this._handleRcMirrorEvent(event, sessionPath);
  }

  export async function _handleDeferredResultMediaEvent(this: any, event, sessionPath) {
    if (event?.type !== "deferred_result") return;
    const status = event.status;
    if (status !== "success" && status !== "failed" && status !== "aborted") return;
    const taskId = normalizeIdempotencyKey(event.taskId);
    if (taskId) {
      this._pruneDeferredMediaDeliveries();
      const existing = this._deferredMediaDeliveries.get(taskId);
      if (existing) return existing.promise;
      const deliver = status === "success"
        ? () => this._deliverDeferredResultMediaEvent(event, sessionPath, taskId)
        : () => this._deliverDeferredResultFailureEvent(event, sessionPath, taskId);
      const promise = deliver()
        .then((delivered) => {
          if (delivered) {
            this._deferredMediaDeliveries.set(taskId, {
              promise: Promise.resolve(true),
              createdAt: Date.now(),
            });
          } else {
            this._deferredMediaDeliveries.delete(taskId);
          }
          return delivered;
        })
        .catch((err) => {
          this._deferredMediaDeliveries.delete(taskId);
          throw err;
        });
      this._deferredMediaDeliveries.set(taskId, { promise, createdAt: Date.now() });
      return promise;
    }
    if (status === "success") return this._deliverDeferredResultMediaEvent(event, sessionPath, null);
    return this._deliverDeferredResultFailureEvent(event, sessionPath, null);
  }

  export function _pruneDeferredMediaDeliveries(this: any, now = Date.now()) {
    for (const [taskId, entry] of this._deferredMediaDeliveries) {
      if (now - entry.createdAt > IDEMPOTENCY_TTL_MS) this._deferredMediaDeliveries.delete(taskId);
    }
  }

  export async function _deliverDeferredResultMediaEvent(this: any, event, sessionPath, taskId) {
    const mediaItems = this._mediaItemsFromDeferredResult(event.result, sessionPath);
    if (!mediaItems.length) return false;

    const target = this._resolveDeferredResultDeliveryTarget(sessionPath, event?.meta?.deliveryTarget);
    if (!target) return false;

    let delivered = 0;
    for (const item of mediaItems) {
      try {
        await this._sendMediaItem(target.adapter, target.chatId, item, {
          platform: target.platform,
          isGroup: target.isGroup,
          agentId: target.agentId,
          replyContext: target.replyContext,
        });
        delivered += 1;
      } catch (err) {
        debugLog()?.warn("bridge", `deferred result media send failed: ${err.message}`);
        await this._mediaDelivery.sendFailureNotice(target.adapter, target.chatId, err, target.replyContext);
      }
    }
    if (delivered > 0) {
      debugLog()?.log("bridge", `→ ${target.platform} deferred media (${delivered})`);
    }
    if (taskId && delivered === mediaItems.length) {
      this.engine?.deferredResults?.markDelivered?.(taskId);
    }
    return delivered === mediaItems.length;
  }

  export async function _deliverDeferredResultFailureEvent(this: any, event, sessionPath, taskId) {
    const target = this._resolveDeferredResultDeliveryTarget(sessionPath, event?.meta?.deliveryTarget);
    if (!target?.adapter?.sendReply) return false;
    const message = this._formatDeferredResultFailureMessage(event);
    try {
      await this._sendAdapterReply(target.adapter, target.chatId, message, target.replyContext);
      if (taskId) this.engine?.deferredResults?.markDelivered?.(taskId);
      return true;
    } catch (err) {
      debugLog()?.warn("bridge", `deferred result failure notice send failed: ${err.message}`);
      return false;
    }
  }

  export function _formatDeferredResultFailureMessage(this: any, event) {
    const reason = this._formatDeferredResultReason(event?.reason);
    if (event?.status === "aborted") {
      return reason ? `[图片生成已取消] ${reason}` : "[图片生成已取消]";
    }
    return reason ? `[图片生成失败] ${reason}` : "[图片生成失败] 后台任务失败";
  }

  export function _formatDeferredResultReason(this: any, reason) {
    if (typeof reason === "string") return reason.trim().slice(0, 500);
    if (reason && typeof reason === "object") {
      const message = reason.message || reason.error || reason.reason;
      if (message) return String(message).trim().slice(0, 500);
      try {
        return JSON.stringify(reason).slice(0, 500);
      } catch {
        return "";
      }
    }
    return reason == null ? "" : String(reason).trim().slice(0, 500);
  }

  export function _resolveDeferredResultDeliveryTarget(this: any, sessionPath, deliveryTarget = null) {
    if (deliveryTarget?.kind === "bridge" && deliveryTarget.platform && deliveryTarget.chatId) {
      const entry = this._findPlatformEntry(deliveryTarget.platform, deliveryTarget.agentId);
      const adapter = entry?.adapter;
      if (!adapter) return null;
      const isGroup = deliveryTarget.chatType === "group" || deliveryTarget.isGroup === true;
      return {
        platform: deliveryTarget.platform,
        chatId: deliveryTarget.chatId,
        sessionKey: deliveryTarget.sessionKey || null,
        agentId: deliveryTarget.agentId || entry.agentId || null,
        adapter,
        isGroup,
        replyContext: this._normalizeReplyContext({
          ...(deliveryTarget.replyContext || {}),
          ...(deliveryTarget.messageId ? { messageId: deliveryTarget.messageId } : {}),
          ...(deliveryTarget.messageThreadId != null ? { messageThreadId: deliveryTarget.messageThreadId } : {}),
          ...(deliveryTarget.targetType ? { targetType: deliveryTarget.targetType } : {}),
          ...(isGroup ? { isGroup: true, targetScope: "group" } : { isGroup: false, targetScope: "dm" }),
        }),
      };
    }

    const rcTarget = this._resolveRcMirrorTarget(sessionPath);
    if (rcTarget) {
      return {
        ...rcTarget,
        isGroup: false,
        replyContext: rcTarget.messageThreadId != null
          ? this._normalizeReplyContext({
              messageThreadId: rcTarget.messageThreadId,
              isGroup: false,
              targetScope: "dm",
            })
          : null,
      };
    }

    const context = this.engine?.getBridgeContextForSessionPath?.(sessionPath);
    if (!context?.isBridgeSession || !context.platform || !context.chatId) return null;
    const entry = this._findPlatformEntry(context.platform, context.agentId);
    const adapter = entry?.adapter;
    if (!adapter) return null;
    return {
      platform: context.platform,
      chatId: context.chatId,
      sessionKey: context.sessionKey,
      agentId: context.agentId || entry.agentId || null,
      adapter,
      isGroup: context.chatType === "group",
      replyContext: null,
    };
  }

  export function _mediaItemsFromDeferredResult(this: any, result, sessionPath) {
    const files = Array.isArray(result?.sessionFiles) ? result.sessionFiles : [];
    return normalizeMediaItems(files.map((file) => ({
      ...file,
      type: "session_file",
      fileId: file?.fileId || file?.id,
      sessionPath: file?.sessionPath || sessionPath,
    })));
  }
