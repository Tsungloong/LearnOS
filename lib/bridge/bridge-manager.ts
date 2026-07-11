/** Stable BridgeManager facade; domain implementations live under ./bridge-manager/. */
/* eslint-disable prefer-rest-params, @typescript-eslint/no-unused-vars -- preserve public signatures while forwarding the exact argument list */
import { debugLog } from "../debug-log.ts";
import { setMediaLocalRoots } from "./media-utils.ts";
import { MediaDeliveryService } from "./media-delivery-service.ts";
import { MediaPublisher } from "./media-publisher.ts";
import * as platformLifecycle from "./bridge-manager/platform-lifecycle.ts";
import * as inboundMessage from "./bridge-manager/inbound-message.ts";
import * as streamDelivery from "./bridge-manager/stream-delivery.ts";
import * as pendingFlush from "./bridge-manager/pending-flush.ts";
import * as deferredMedia from "./bridge-manager/deferred-media.ts";
import * as rcMirror from "./bridge-manager/rc-mirror.ts";
import * as proactiveDelivery from "./bridge-manager/proactive.ts";
import { stripInternalTags } from "./bridge-manager/text-cleaning.ts";
export class BridgeManager {
  declare _deferredMediaDeliveries: any;
  declare _draftCounter: any;
  declare _hub: any;
  declare _mediaDelivery: any;
  declare _messageLogMax: any;
  declare _messageLogs: any;
  declare _pending: any;
  declare _platforms: any;
  declare _proactiveIdempotency: any;
  declare _processing: any;
  declare _rcMirrorStreams: any;
  declare _rcMirrorUnsubscribe: any;
  declare blockStreaming: any;
  declare engine: any;
  declare mediaPublisher: any;
  /**
   * @param {object} opts
   * @param {import('../../core/engine.ts').HanaEngine} opts.engine
   * @param {import('../../hub/index.ts').Hub} opts.hub
   */
  constructor({ engine, hub }) {
    this.engine = engine;
    this._hub = hub;
    /** @type {Map<string, { adapter, status: string, error?: string }>} */
    this._platforms = new Map();
    /** per-sessionKey 消息缓冲（debounce + abort） */
    this._pending = new Map();
    /** per-sessionKey 处理锁（防止 debounce 触发和 abort 重发并发） */
    this._processing = new Set();
    /** 最近消息环形缓冲 per-agent（每个 agent 最多 200 条） */
    // 初始化媒体本地路径白名单：入站附件、用户显式发送媒体、以及
    // legacy_local_path 兼容入口仍需读取本地文件；Agent 回复里的本地文件
    // 必须通过 stage_files 先归属到 SessionFile。
    const roots = this._collectMediaAllowedRoots();
    setMediaLocalRoots(roots);
    this._messageLogs = new Map();
    this._messageLogMax = 200;
    this.mediaPublisher = new MediaPublisher({
      baseUrl: engine.getBridgeMediaPublicBaseUrl?.() || process.env.HANA_BRIDGE_PUBLIC_BASE_URL || "",
      allowedRoots: roots,
    });
    this._mediaDelivery = new MediaDeliveryService({ engine, mediaPublisher: this.mediaPublisher });
    /** legacy block streaming 开关，仅在 adapter 显式声明 block 能力时生效 */
    this.blockStreaming = true;
    this._draftCounter = 0;
    this._rcMirrorStreams = new Map();
    this._proactiveIdempotency = new Map();
    this._deferredMediaDeliveries = new Map();
    this._rcMirrorUnsubscribe = typeof hub?.subscribe === "function"
      ? hub.subscribe((event, sessionPath) => {
        this._handleBridgeSessionEvent(event, sessionPath).catch((err) => {
          debugLog()?.warn("bridge", `bridge session event failed: ${err.message}`);
        });
      })
      : null;
  }
  _getPlatformKey(platform, agentId){
    return platformLifecycle._getPlatformKey.apply(this, arguments as any);
  }
  _collectMediaAllowedRoots(agentId = null){
    return platformLifecycle._collectMediaAllowedRoots.apply(this, arguments as any);
  }
  _refreshMediaAllowedRoots(agentId = null){
    return platformLifecycle._refreshMediaAllowedRoots.apply(this, arguments as any);
  }
  _findPlatformEntry(platform, agentId){
    return platformLifecycle._findPlatformEntry.apply(this, arguments as any);
  }
  _clearPending(sessionKey){
    return platformLifecycle._clearPending.apply(this, arguments as any);
  }
  _appendPendingAttachments(entry, target, attachments){
    return platformLifecycle._appendPendingAttachments.apply(this, arguments as any);
  }
  _triggerPendingFlush(sessionKey){
    return platformLifecycle._triggerPendingFlush.apply(this, arguments as any);
  }
  _schedulePendingFlush(sessionKey, delayMs){
    return platformLifecycle._schedulePendingFlush.apply(this, arguments as any);
  }
  _takePendingBatch(sessionKey){
    return platformLifecycle._takePendingBatch.apply(this, arguments as any);
  }
  autoStart(agents){
    return platformLifecycle.autoStart.apply(this, arguments as any);
  }
  startPlatformFromConfig(platform, cfg, agentId){
    return platformLifecycle.startPlatformFromConfig.apply(this, arguments as any);
  }
  startPlatform(platform, credentials, agentId){
    return platformLifecycle.startPlatform.apply(this, arguments as any);
  }
  _persistQqDmGuild(userId, guildId, agentId){
    return platformLifecycle._persistQqDmGuild.apply(this, arguments as any);
  }
  stopPlatform(platform, agentId){
    return platformLifecycle.stopPlatform.apply(this, arguments as any);
  }
  stopAll(){
    return platformLifecycle.stopAll.apply(this, arguments as any);
  }
  getStatus(agentId){
    return platformLifecycle.getStatus.apply(this, arguments as any);
  }
  _llmWaitingReceiptText(agentId){
    return platformLifecycle._llmWaitingReceiptText.apply(this, arguments as any);
  }
  _deliveryFoldsReceipt(delivery){
    return platformLifecycle._deliveryFoldsReceipt.apply(this, arguments as any);
  }
  _sendLlmWaitingReceipt(platform, chatId, agentId, replyContext = null){
    return platformLifecycle._sendLlmWaitingReceipt.apply(this, arguments as any);
  }
  async _startLlmWaitingReceipt({ delivery, platform, chatId, agentId, replyContext }){
    return platformLifecycle._startLlmWaitingReceipt.apply(this, arguments as any);
  }
  async _handleMessage(platform, msg){
    return inboundMessage._handleMessage.apply(this, arguments as any);
  }
  _resolveExplicitChannelRoute({ agentId, platform, chatId, sessionKey, messageThreadId }: any = {}){
    return inboundMessage._resolveExplicitChannelRoute.apply(this, arguments as any);
  }
  async _routeGroupMessageToChannel({ channelName, text, senderName, platform, chatId, sessionKey, agentId, messageThreadId }: any = {}){
    return inboundMessage._routeGroupMessageToChannel.apply(this, arguments as any);
  }
  _readChannelMembers(channelFile){
    return inboundMessage._readChannelMembers.apply(this, arguments as any);
  }
  async _downloadAttachment(adapter, att){
    return inboundMessage._downloadAttachment.apply(this, arguments as any);
  }
  async _resolveAttachments(platform, attachments, agentId){
    return inboundMessage._resolveAttachments.apply(this, arguments as any);
  }
  _assertInboundAttachmentSize(buffer, att){
    return inboundMessage._assertInboundAttachmentSize.apply(this, arguments as any);
  }
  _inboundFileFromAttachment(att, buffer, mimeType, fallbackType){
    return inboundMessage._inboundFileFromAttachment.apply(this, arguments as any);
  }
  _defaultAttachmentFilename(type, mimeType){
    return inboundMessage._defaultAttachmentFilename.apply(this, arguments as any);
  }
  _tryReadTextBuffer(att, buffer){
    return inboundMessage._tryReadTextBuffer.apply(this, arguments as any);
  }
  _replyContextFromMessage({ isGroup = null, messageId = null, messageThreadId = null, targetType = null }: any = {}){
    return inboundMessage._replyContextFromMessage.apply(this, arguments as any);
  }
  _normalizeReplyContext(context = null){
    return inboundMessage._normalizeReplyContext.apply(this, arguments as any);
  }
  _sendAdapterReply(adapter, chatId, text, replyContext = null){
    return inboundMessage._sendAdapterReply.apply(this, arguments as any);
  }
  _sendAdapterBlockReply(adapter, chatId, text, replyContext = null){
    return inboundMessage._sendAdapterBlockReply.apply(this, arguments as any);
  }
  _createStreamDelivery({ adapter, chatId, isGroup, platform, messageThreadId, replyContext }){
    return streamDelivery._createStreamDelivery.apply(this, arguments as any);
  }
  _resolveStreamingCapability(adapter, isGroup){
    return streamDelivery._resolveStreamingCapability.apply(this, arguments as any);
  }
  _createBatchDelivery({ adapter, chatId, context }){
    return streamDelivery._createBatchDelivery.apply(this, arguments as any);
  }
  _createBlockStreamDelivery({ adapter, chatId, context }){
    return streamDelivery._createBlockStreamDelivery.apply(this, arguments as any);
  }
  _createDraftStreamDelivery({ adapter, chatId, capability, context }){
    return streamDelivery._createDraftStreamDelivery.apply(this, arguments as any);
  }
  _createEditMessageStreamDelivery({ adapter, chatId, capability, context }){
    return streamDelivery._createEditMessageStreamDelivery.apply(this, arguments as any);
  }
  _cleanStreamSnapshot(text){
    return streamDelivery._cleanStreamSnapshot.apply(this, arguments as any);
  }
  _truncateStreamText(text, maxChars){
    return streamDelivery._truncateStreamText.apply(this, arguments as any);
  }
  _nextDraftId(){
    return streamDelivery._nextDraftId.apply(this, arguments as any);
  }
  async _flushPending(sessionKey){
    return pendingFlush._flushPending.apply(this, arguments as any);
  }
  async _desktopSessionStillExists(sessionPath){
    return pendingFlush._desktopSessionStillExists.apply(this, arguments as any);
  }
  async _flushAttachedDesktopSession({ sessionKey, desktopSessionPath, platform, chatId, agentId, text, images, inboundFiles, messageThreadId, replyContext = null, alreadyLocked = false }){
    return pendingFlush._flushAttachedDesktopSession.apply(this, arguments as any);
  }
  async _handleBridgeSessionEvent(event, sessionPath){
    return deferredMedia._handleBridgeSessionEvent.apply(this, arguments as any);
  }
  async _handleDeferredResultMediaEvent(event, sessionPath){
    return deferredMedia._handleDeferredResultMediaEvent.apply(this, arguments as any);
  }
  _pruneDeferredMediaDeliveries(now = Date.now()){
    return deferredMedia._pruneDeferredMediaDeliveries.apply(this, arguments as any);
  }
  async _deliverDeferredResultMediaEvent(event, sessionPath, taskId){
    return deferredMedia._deliverDeferredResultMediaEvent.apply(this, arguments as any);
  }
  async _deliverDeferredResultFailureEvent(event, sessionPath, taskId){
    return deferredMedia._deliverDeferredResultFailureEvent.apply(this, arguments as any);
  }
  _formatDeferredResultFailureMessage(event){
    return deferredMedia._formatDeferredResultFailureMessage.apply(this, arguments as any);
  }
  _formatDeferredResultReason(reason){
    return deferredMedia._formatDeferredResultReason.apply(this, arguments as any);
  }
  _resolveDeferredResultDeliveryTarget(sessionPath, deliveryTarget = null){
    return deferredMedia._resolveDeferredResultDeliveryTarget.apply(this, arguments as any);
  }
  _mediaItemsFromDeferredResult(result, sessionPath){
    return deferredMedia._mediaItemsFromDeferredResult.apply(this, arguments as any);
  }
  async _handleRcMirrorEvent(event, sessionPath){
    return rcMirror._handleRcMirrorEvent.apply(this, arguments as any);
  }
  _resolveRcMirrorTarget(sessionPath){
    return rcMirror._resolveRcMirrorTarget.apply(this, arguments as any);
  }
  _mediaItemsFromDesktopAttachments(attachments, sessionPath){
    return rcMirror._mediaItemsFromDesktopAttachments.apply(this, arguments as any);
  }
  _platformFromSessionKey(sessionKey){
    return rcMirror._platformFromSessionKey.apply(this, arguments as any);
  }
  _chatIdFromBridgeSessionKey(sessionKey){
    return rcMirror._chatIdFromBridgeSessionKey.apply(this, arguments as any);
  }
  async _sendMediaItem(adapter, chatId, source, context: any = {}){
    return rcMirror._sendMediaItem.apply(this, arguments as any);
  }
  _appendMediaItems(target, items){
    return rcMirror._appendMediaItems.apply(this, arguments as any);
  }
  _mediaDedupeKey(item){
    return rcMirror._mediaDedupeKey.apply(this, arguments as any);
  }
  _describeMediaSource(item){
    return rcMirror._describeMediaSource.apply(this, arguments as any);
  }
  _isOwner(platform, userId, agentId, opts: any = {}){
    return proactiveDelivery._isOwner.apply(this, arguments as any);
  }
  _cleanReplyForPlatform(text){
    return proactiveDelivery._cleanReplyForPlatform.apply(this, arguments as any);
  }
  async sendProactive(text, targetAgentId, opts: any = {}){
    return proactiveDelivery.sendProactive.apply(this, arguments as any);
  }
  _getProactiveIdempotentDelivery(idempotencyKey){
    return proactiveDelivery._getProactiveIdempotentDelivery.apply(this, arguments as any);
  }
  _pruneProactiveIdempotency(now = Date.now()){
    return proactiveDelivery._pruneProactiveIdempotency.apply(this, arguments as any);
  }
  async _sendProactiveOnce(cleaned, targetAgentId, opts: any = {}, idempotencyKey = null){
    return proactiveDelivery._sendProactiveOnce.apply(this, arguments as any);
  }
  _readBridgeIndex(agentId, agent){
    return proactiveDelivery._readBridgeIndex.apply(this, arguments as any);
  }
  async sendMediaFile(platform, chatId, filePath, agentId){
    return proactiveDelivery.sendMediaFile.apply(this, arguments as any);
  }
  async sendMediaItem(platform, chatId, mediaItem, agentId){
    return proactiveDelivery.sendMediaItem.apply(this, arguments as any);
  }
  _emitStatus(platform, status, error, agentId){
    return proactiveDelivery._emitStatus.apply(this, arguments as any);
  }
  _pushMessage(entry){
    return proactiveDelivery._pushMessage.apply(this, arguments as any);
  }
  _extractAgentIdFromSessionKey(sessionKey){
    return proactiveDelivery._extractAgentIdFromSessionKey.apply(this, arguments as any);
  }
  getMessages(limit = 50, agentId = null){
    return proactiveDelivery.getMessages.apply(this, arguments as any);
  }
}

export {
  stripInternalTags,
  StreamCleaner,
  cleanStreamSnapshot as __test_cleanStreamSnapshot,
} from "./bridge-manager/text-cleaning.ts";
export function __test_cleanReplyForPlatform(text) {
  return stripInternalTags(text || '');
}
