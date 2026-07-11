/** Stateful chat-route context shared by event and WebSocket registration. */
import { MoodParser, ThinkTagParser, CardParser } from "../../../core/events.ts";
import { createSessionStreamEventWsMessage, wsSend, wsSendSerialized } from "../../ws-protocol.ts";
import { debugLog } from "../../../lib/debug-log.ts";
import { t } from "../../../lib/i18n.ts";
import { BrowserManager } from "../../../lib/browser/browser-manager.ts";
import { createSessionStreamState, finishSessionStream, appendSessionStreamEvent } from "../../session-stream-store.ts";
import { buildDeferredResultInterludeBlock, resolveDeferredReceiverName } from "../../deferred-result-interlude.ts";
import path from "path";
import { createWsClientRecord, wsClientCanReceiveEvent } from "../../ws-scope.ts";
import { log, extractText, deferredResultFileBlocks, deferredResultFailureBlock, resolveDisconnectAbortGraceMs, resolveTurnStallAbortMs, enrichSessionFileBlocks, generateSessionTitle } from "./shared.ts";

export function createChatRouteContext(engine: any, hub: any) {
  const runtime: any = { activeWsClients: 0, disconnectAbortTimer: null, browserThumbTimer: null };

  const disconnectAbortGraceMs = resolveDisconnectAbortGraceMs();
  const turnStallAbortMs = resolveTurnStallAbortMs();
  const sessionState = new Map(); // sessionPath -> shared stream state

  function cancelDisconnectAbort() {
    if (runtime.disconnectAbortTimer) {
      clearTimeout(runtime.disconnectAbortTimer);
      runtime.disconnectAbortTimer = null;
    }
  }

  function scheduleDisconnectAbort() {
    if (runtime.disconnectAbortTimer || runtime.activeWsClients > 0) return;
    if (disconnectAbortGraceMs === 0) return;
    runtime.disconnectAbortTimer = setTimeout(() => {
      runtime.disconnectAbortTimer = null;
      if (runtime.activeWsClients > 0) return;

      // 中断所有正在 streaming 的 owner session（焦点 + 后台）
      for (const [, ss] of sessionState) ss.isAborted = true;
      debugLog()?.log("ws", `no clients for ${disconnectAbortGraceMs}ms, aborting all streaming`);
      engine.abortAllStreaming().catch(() => {});
    }, disconnectAbortGraceMs);
    runtime.disconnectAbortTimer.unref?.();
  }

  const MAX_SESSION_STATES = 100;

  function requireSessionPath(msg, ws) {
    if (msg.sessionPath) return msg.sessionPath;
    wsSend(ws, { type: "error", message: "sessionPath is required" });
    return null;
  }

  function isDeletedAgentSessionPath(sessionPath) {
    if (!sessionPath) return false;
    const agentId = engine.agentIdFromSessionPath?.(sessionPath) || null;
    return !!agentId && engine.isAgentDeleted?.(agentId) === true;
  }

  function rejectDeletedAgentSession(ws, sessionPath) {
    wsSend(ws, { type: "error", message: "agent_deleted", sessionPath });
  }

  function getState(sessionPath) {
    if (!sessionPath) return null;
    if (!sessionState.has(sessionPath)) {
      // 超过上限时，循环淘汰非流式的最久未访问 entry
      while (sessionState.size >= MAX_SESSION_STATES) {
        let oldest = null;
        let oldestTime = Infinity;
        for (const [sp, ss] of sessionState) {
          if (!ss.isStreaming && sp !== sessionPath && ss.lastAccessed < oldestTime) {
            oldest = sp;
            oldestTime = ss.lastAccessed;
          }
        }
        if (oldest) sessionState.delete(oldest);
        else break; // 全是流式 session，无法淘汰
      }
      sessionState.set(sessionPath, {
        thinkTagParser: new ThinkTagParser(),
        moodParser: new MoodParser(),
        cardParser: new CardParser(),
        _cardHints: [],
        _cardEmitted: false,
        isThinking: false,
        hasOutput: false,
        hasToolCall: false,
        hasThinking: false,
        hasError: false,
        isAborted: false,
        turnActive: false,
        titleRequested: false,
        titlePreview: "",
        pendingDeferredContentEvents: [],
        pendingTurnCompletionNotification: null,
        turnStallTimer: null,
        lastStreamActivityAt: 0,
        lastAccessed: Date.now(),
        ...createSessionStreamState(),
      });
    }
    const ss = sessionState.get(sessionPath);
    ss.lastAccessed = Date.now();
    return ss;
  }

  const clients = new Map();

  function createInitialWsClientRecord(requestContext, { assumeLocalOwner = false } = {}) {
    return createWsClientRecord({
      principal: assumeLocalOwner
        ? {
            kind: "local_user",
            userId: requestContext.userId,
            studioId: requestContext.studioId,
            serverId: requestContext.serverId,
            serverNodeId: requestContext.serverNodeId,
            connectionKind: "local",
            credentialKind: "loopback_token",
            trustState: "local",
          }
        : requestContext.authPrincipal,
      subscriptions: requestContext.studioId
        ? [{ kind: "studio", studioId: requestContext.studioId }]
        : [],
    } as any);
  }

  function ensureWsClientRecord(ws, requestContext, options = {}) {
    const existing = clients.get(ws);
    if (existing) return existing;
    const client = createInitialWsClientRecord(requestContext, options);
    clients.set(ws, client);
    return client;
  }

  // 给所有携带 sessionPath 的事件强制注入 studioId（来自 server runtime context），
  // 让下游 wsClientCanReceiveEvent 的 sameStudio 校验有真实归属可比，不再用
  // receiver principal 的 studioId 做 fallback —— 避免 multi-studio 部署时
  // A studio 设备订阅 B studio session 后收到事件。
  function hardenStudio(msg) {
    if (!msg || typeof msg !== "object") return msg;
    if (msg.studioId) return msg;
    if (!msg.sessionPath) return msg;
    const studioId = engine.getRuntimeContext?.()?.studioId;
    if (!studioId) return msg;
    return { ...msg, studioId };
  }

  function broadcast(msg) {
    const hardenedMsg = hardenStudio(msg);
    // 同一条消息发给 N 个 client 时只序列化一次。lazy：没有任何 client
    // 能收到时连 JSON.stringify 都省掉。
    let serialized = null;
    for (const [clientWs, client] of clients) {
      if (clientWs.readyState !== 1) continue; // OPEN
      if (wsClientCanReceiveEvent(client, hardenedMsg)) {
        if (serialized === null) serialized = JSON.stringify(hardenedMsg);
        wsSendSerialized(clientWs, serialized);
      }
    }
  }
  function startBrowserThumbPoll() {
    if (runtime.browserThumbTimer) return;
    runtime.browserThumbTimer = setInterval(async () => {
      const browser = BrowserManager.instance();
      if (!browser.hasAnyRunning) { stopBrowserThumbPoll(); return; }
      await Promise.all(browser.runningSessions.map(async (sp) => {
        const wasRunning = browser.isRunning(sp);
        const thumbnail = await browser.thumbnail(sp);
        if (thumbnail) {
          const url = browser.currentUrl(sp);
          broadcast({
            type: "browser_status",
            running: true,
            url,
            thumbnail,
            thumbnailCapturedAt: Date.now(),
            thumbnailUrl: url,
            sessionPath: sp,
          });
        } else if (wasRunning && !browser.isRunning(sp)) {
          broadcast({
            type: "browser_status",
            running: false,
            url: browser.currentUrl(sp),
            error: browser.sessionUnavailableReason?.(sp) || null,
            sessionPath: sp,
          });
        }
      }));
      if (!browser.hasAnyRunning) stopBrowserThumbPoll();
    }, 30_000);
  }
  function stopBrowserThumbPoll() {
    if (runtime.browserThumbTimer) { clearInterval(runtime.browserThumbTimer); runtime.browserThumbTimer = null; }
  }

  function emitStreamEvent(sessionPath, ss, event) {
    const entry = appendSessionStreamEvent(ss, event);
    // Phase 4: 始终广播所有事件，前端按 sessionPath 路由到对应 panel
    broadcast(createSessionStreamEventWsMessage({
      sessionPath,
      sessionEvent: event,
      streamId: entry.streamId,
      seq: entry.seq,
    }));
    return entry;
  }

  function buildDeferredResultContentEvents(sessionPath, event) {
    const events = [];
    if (event.meta?.interlude) {
      const interlude = buildDeferredResultInterludeBlock(event, {
        receiverName: resolveDeferredReceiverName(engine, sessionPath),
      });
      if (interlude) events.push({ type: "content_block", block: interlude });
    }

    if (event.status === "success") {
      for (const block of enrichSessionFileBlocks(deferredResultFileBlocks(event.result, event.taskId), engine, sessionPath)) {
        events.push({ type: "content_block", block });
      }
    } else {
      const block = deferredResultFailureBlock(event);
      if (block) events.push({ type: "content_block", block });
    }

    return events;
  }

  function emitDeferredContentEvents(sessionPath, ss, events) {
    for (const deferredEvent of events) {
      emitStreamEvent(sessionPath, ss, deferredEvent);
    }
  }

  function queueOrEmitDeferredContentEvents(sessionPath, ss, events, { delayUntilTurnEnd = ss.isStreaming } = {}) {
    if (!events.length) return;
    if (delayUntilTurnEnd) {
      ss.pendingDeferredContentEvents.push(...events);
      return;
    }
    emitDeferredContentEvents(sessionPath, ss, events);
  }

  function flushPendingDeferredContentEvents(sessionPath, ss) {
    const pending = ss.pendingDeferredContentEvents || [];
    if (!pending.length) return;
    ss.pendingDeferredContentEvents = [];
    emitDeferredContentEvents(sessionPath, ss, pending);
  }

  function finishStreamingState(ss) {
    if (!ss) return;
    ss.turnActive = false;
    clearTurnStallWatchdog(ss);
    if (ss.isStreaming) finishSessionStream(ss);
    ss.thinkTagParser.reset();
    ss.moodParser.reset();
    ss.cardParser.reset();
  }

  function clearTurnStallWatchdog(ss) {
    if (!ss?.turnStallTimer) return;
    clearTimeout(ss.turnStallTimer);
    ss.turnStallTimer = null;
  }

  function scheduleTurnStallWatchdog(sessionPath, ss) {
    if (!sessionPath || !ss || turnStallAbortMs === 0) return;
    clearTurnStallWatchdog(ss);
    const lastActivity = ss.lastStreamActivityAt || Date.now();
    const delay = Math.max(0, turnStallAbortMs - (Date.now() - lastActivity));
    ss.turnStallTimer = setTimeout(() => {
      ss.turnStallTimer = null;
      const idleFor = Date.now() - (ss.lastStreamActivityAt || 0);
      if (idleFor < turnStallAbortMs) {
        scheduleTurnStallWatchdog(sessionPath, ss);
        return;
      }
      if (!isSessionRuntimeStreaming(sessionPath)) return;
      ss.isAborted = true;
      Promise.resolve(hub.abort?.(sessionPath)).then((aborted) => {
        if (aborted === false) return engine.abortSessionByPath?.(sessionPath);
      }).catch((err) => {
        log.warn(`turn stall abort failed for ${path.basename(sessionPath)}: ${err.message}`);
      });
    }, delay);
    ss.turnStallTimer.unref?.();
  }

  function markTurnStreamActivity(sessionPath, ss) {
    if (!sessionPath || !ss || !isSessionRuntimeStreaming(sessionPath)) return;
    ss.lastStreamActivityAt = Date.now();
    scheduleTurnStallWatchdog(sessionPath, ss);
  }

  function maybeGenerateFirstTurnTitle(sessionPath, ss) {
    if (!sessionPath || !ss || ss.titleRequested) return;

    const session = engine.getSessionByPath(sessionPath);
    const messages = Array.isArray(session?.messages) ? session.messages : [];
    const userMsgCount = messages.filter(m => m.role === "user").length;
    if (userMsgCount !== 1) return;

    const assistantMsg = messages.find(m => m.role === "assistant");
    const assistantText = (ss.titlePreview || extractText(assistantMsg?.content)).trim();
    if (!assistantText) return;

    ss.titleRequested = true;
    generateSessionTitle(engine, broadcast, {
      sessionPath,
      assistantTextHint: assistantText,
    }).then((ok) => {
      if (!ok) ss.titleRequested = false;
    }).catch((err) => {
      ss.titleRequested = false;
      log.error(`generateSessionTitle error: ${err.message}`);
    });
  }

  function resolveSessionNotificationIdentity(sessionPath) {
    const session = engine.getSessionByPath?.(sessionPath) || null;
    const agent = session?.agent || null;
    const agentId = typeof session?.agentId === "string" && session.agentId
      ? session.agentId
      : typeof agent?.id === "string" && agent.id
        ? agent.id
        : null;
    const agentName = typeof session?.agentName === "string" && session.agentName
      ? session.agentName
      : typeof agent?.agentName === "string" && agent.agentName
        ? agent.agentName
        : typeof agent?.name === "string" && agent.name
          ? agent.name
          : null;
    return { agentId, agentName };
  }

  function maybeDeliverTurnCompletionNotification(sessionPath, { wasAborted, wasSuccessful, streamId }) {
    if (!sessionPath || wasAborted || !wasSuccessful) return;
    try {
      const prefs = engine.getNotificationPreferences?.();
      if (prefs?.turnCompletion !== "when_unfocused" && prefs?.turnCompletion !== "when_session_unfocused") return;
      if (typeof engine.deliverNotification !== "function") return;

      const { agentId, agentName } = resolveSessionNotificationIdentity(sessionPath);
      const idempotencyKey = streamId ? `turn-completion:${sessionPath}:${streamId}` : null;
      const delivery = engine.deliverNotification({
        title: agentName || "LearnOS",
        body: t("notification.turnCompletionBody"),
        channels: ["desktop"],
        desktopFocusPolicy: prefs.turnCompletion === "when_session_unfocused"
          ? "when_session_unfocused"
          : "when_unfocused",
        sessionPath,
        ...(idempotencyKey ? { idempotencyKey } : {}),
      }, {
        agentId,
      });
      delivery?.catch?.((err) => {
        log.warn(`turn completion notification failed: ${err.message}`);
      });
    } catch (err) {
      log.warn(`turn completion notification skipped: ${err.message}`);
    }
  }

  function isSessionRuntimeStreaming(sessionPath) {
    try {
      return engine.isSessionStreaming?.(sessionPath) === true;
    } catch {
      return false;
    }
  }

  function deliverOrDeferTurnCompletionNotification(sessionPath, ss, details) {
    if (!ss) {
      maybeDeliverTurnCompletionNotification(sessionPath, details);
      return;
    }
    if (isSessionRuntimeStreaming(sessionPath)) {
      ss.pendingTurnCompletionNotification = details;
      return;
    }
    ss.pendingTurnCompletionNotification = null;
    maybeDeliverTurnCompletionNotification(sessionPath, details);
  }

  function flushPendingTurnCompletionNotification(sessionPath, ss) {
    const pending = ss?.pendingTurnCompletionNotification;
    if (!pending || isSessionRuntimeStreaming(sessionPath)) return;
    ss.pendingTurnCompletionNotification = null;
    maybeDeliverTurnCompletionNotification(sessionPath, {
      ...pending,
      wasAborted: pending.wasAborted || ss.isAborted === true,
    });
  }

  return { engine, hub, runtime, disconnectAbortGraceMs, turnStallAbortMs, sessionState, cancelDisconnectAbort, scheduleDisconnectAbort, MAX_SESSION_STATES, requireSessionPath, isDeletedAgentSessionPath, rejectDeletedAgentSession, getState, clients, createInitialWsClientRecord, ensureWsClientRecord, hardenStudio, broadcast, startBrowserThumbPoll, stopBrowserThumbPoll, emitStreamEvent, buildDeferredResultContentEvents, emitDeferredContentEvents, queueOrEmitDeferredContentEvents, flushPendingDeferredContentEvents, finishStreamingState, clearTurnStallWatchdog, scheduleTurnStallWatchdog, markTurnStreamActivity, maybeGenerateFirstTurnTitle, resolveSessionNotificationIdentity, maybeDeliverTurnCompletionNotification, isSessionRuntimeStreaming, deliverOrDeferTurnCompletionNotification, flushPendingTurnCompletionNotification };
}

export type ChatRouteContext = ReturnType<typeof createChatRouteContext>;
