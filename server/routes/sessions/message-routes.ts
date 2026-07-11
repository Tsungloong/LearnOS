/** Route registrations extracted from ../sessions.ts. */
import fs from "fs/promises";
import { Hono } from "hono";
import { safeJson } from "../../hono-helpers.ts";
import { t } from "../../../lib/i18n.ts";
import { extractBlocks, resolveMediaGenerationBlocks } from "../../block-extractors.ts";
import { buildDeferredResultInterludeBlock, resolveDeferredReceiverName } from "../../deferred-result-interlude.ts";
import { buildDeferredResultRecord } from "../../../lib/deferred-result-notification.ts";
import { extractTextContent, filterUnreferencedInlineImages, loadSessionHistoryMessages, isValidSessionPath, isActiveDesktopSessionPath } from "../../../core/message-utils.ts";
import { extractLatestTodos, loadLatestTodoSnapshotFromSessionFile } from "../../../lib/tools/todo-compat.ts";
import { TODO_STATE_CUSTOM_TYPE } from "../../../lib/tools/todo-constants.ts";
import { replayLatestUserTurn } from "../../../core/session-turn-actions.ts";
import { buildLearnOSMessageCitationsByAssistantEntryId } from "../../../core/learnos-message-citations.ts";
import { createRequestContext } from "../../http/boundary.ts";
import { pathExists, completeTodoItems, getWritableSessionManager, authorizeSessionRoute, TODO_COMPLETE_MESSAGE, isDisplayableHistoryMessage, resolveHistoryPageBounds, readSessionFileRevision, patchSessionFileLifecycleBlocks, listSessionRegistryFiles, isMediaGenerationDeferredResult, parseHistoryDeferredResult, isTerminalDeferredTask, type SessionRouteContext } from "./context.ts";

export function registerSessionMessageRoutes(route: Hono, ctx: SessionRouteContext) {
  const { engine, createSubagentMetaCache, applySubagentIdentity, patchBlockExecutorMetadata, patchBlockRequestedMetadata, taskFromSubagentRun, mergeSubagentTaskMetadata, createSubagentSummaryCache, isDeletedAgentSessionPath, rejectDeletedAgentSession } = ctx;


  // 获取 session 的消息（支持 ?path= 指定 session，否则读焦点 session）
  route.get("/sessions/messages", async (c) => {
    try {
      const requestContext = createRequestContext(c, engine);
      const queryPath = c.req.query("path") || null;
      if (queryPath && !isValidSessionPath(queryPath, engine.agentsDir)) {
        return c.json({ error: "Invalid session path" }, 403);
      }
      const auth = authorizeSessionRoute(requestContext, "sessions.read", {
        kind: "session",
        studioId: requestContext.studioId,
        sessionPath: queryPath || engine.currentSessionPath || null,
      });
      if (!auth.allowed) return c.json({ error: "insufficient_scope", reason: auth.reason }, 403);
      const resolvedSessionPath = queryPath || engine.currentSessionPath || null;
      // 修订点必须在读取内容之前取：读取期间若有新写入，revision 只会偏旧
      // （前端下次触发时多补拉一次，方向安全），不会偏新（把没读到的写入
      // 标成「已同步」会让 /rc 消息永久漏掉，issue #1610 的反方向竞态）。
      const revision = await readSessionFileRevision(resolvedSessionPath);
      const sourceMessages = await loadSessionHistoryMessages(engine, resolvedSessionPath);
      const learnOSCitationsByAssistantEntryId = buildLearnOSMessageCitationsByAssistantEntryId(sourceMessages);

      // 分页参数
      const beforeId = c.req.query("before") != null ? Number(c.req.query("before")) : null;
      const limit = Math.min(Number(c.req.query("limit")) || 50, 200);

      // all=1 强制全量返回（流式恢复等特殊场景）
      const forceAll = c.req.query("all") === "1";
      const pageBounds = resolveHistoryPageBounds(sourceMessages, { beforeId, limit, forceAll });

      // 提取可显示的消息（user/assistant 文本 + 文件/artifact 工具结果）。
      // 长会话只完整 hydrate 当前页面窗口；窗口外只做轻量可见性扫描，
      // 避免旧消息的 markdown/block/sidecar 解析拖慢当前模型运行。
      const messages = [];
      const blocks = [];
      const mediaGenerationResults = new Map();
      const standaloneMediaGenerationResults = [];
      const deferredInterludeTaskIds = new Set();
      const deferredStore = engine.deferredResults;
      const receiverName = resolveDeferredReceiverName(engine, resolvedSessionPath);
      const recordMediaGenerationResult = (parsed, afterIndex) => {
        if (!parsed?.taskId || !isMediaGenerationDeferredResult(parsed)) return;
        mediaGenerationResults.set(parsed.taskId, parsed);
        if (parsed.status === "success") {
          standaloneMediaGenerationResults.push({
            ...parsed,
            afterIndex,
          });
        }
      };
      const recordDeferredInterlude = (parsed, afterIndex) => {
        if (!parsed?.taskId || afterIndex < 0 || deferredInterludeTaskIds.has(parsed.taskId)) return;
        const task = deferredStore?.query?.(parsed.taskId) || null;
        const run = engine.subagentRuns?.query?.(parsed.taskId) || null;
        const runTask = taskFromSubagentRun(run);
        const metadataTask = mergeSubagentTaskMetadata(runTask, task);
        const metadataMeta = metadataTask?.meta || {};
        const meta = {
          ...metadataMeta,
          type: parsed.type || metadataMeta.type || task?.meta?.type || "background-task",
        };
        const event = {
          taskId: parsed.taskId,
          status: parsed.status === "failed" || parsed.status === "aborted" ? parsed.status : "success",
          result: Object.prototype.hasOwnProperty.call(parsed, "result") ? parsed.result : metadataTask?.result,
          reason: parsed.reason || metadataTask?.reason || null,
          meta,
        };
        if (!meta.interlude) return;
        const block = buildDeferredResultInterludeBlock(event, { receiverName });
        if (!block) return;
        blocks.push({ ...block, afterIndex });
        deferredInterludeTaskIds.add(parsed.taskId);
      };
      let displayIdx = 0;

      for (const m of sourceMessages) {
        if (m.role === "user") {
          if (!isDisplayableHistoryMessage(m)) continue;
          const currentIndex = displayIdx;
          displayIdx += 1;
          if (currentIndex >= pageBounds.startIdx && currentIndex < pageBounds.endIdx) {
            const { text, images } = extractTextContent(m.content);
            const visibleImages = filterUnreferencedInlineImages(text, images);
            messages.push({
              id: String(currentIndex),
              ...(m.id ? { entryId: m.id } : {}),
              role: "user",
              content: text,
              images: visibleImages.length ? visibleImages : undefined,
              ...(m.timestamp ? { timestamp: m.timestamp } : {}),
            });
          }
        } else if (m.role === "assistant") {
          if (!isDisplayableHistoryMessage(m)) continue;
          const currentIndex = displayIdx;
          displayIdx += 1;
          if (currentIndex >= pageBounds.startIdx && currentIndex < pageBounds.endIdx) {
            const { text, thinking, toolUses } = extractTextContent(m.content, { stripThink: true });
            const learnOSSourceRefs = m.id
              ? learnOSCitationsByAssistantEntryId.get(m.id)
              : undefined;
            messages.push({
              id: String(currentIndex),
              ...(m.id ? { entryId: m.id } : {}),
              role: "assistant",
              content: text,
              thinking: thinking || undefined,
              toolCalls: toolUses.length ? toolUses : undefined,
              ...(learnOSSourceRefs?.length ? { learnOSSourceRefs } : {}),
              ...(m.timestamp ? { timestamp: m.timestamp } : {}),
            });
          }
        } else if (m.role === "toolResult") {
          const afterIndex = displayIdx - 1;
          if (afterIndex >= pageBounds.startIdx && afterIndex < pageBounds.endIdx) {
            const extracted = extractBlocks(m.toolName, m.details, m);
            for (const b of extracted) {
              blocks.push({ ...b, afterIndex });
            }
          }
        } else if (m.role === "custom") {
          const afterIndex = displayIdx - 1;
          if (m.display !== false && afterIndex >= pageBounds.startIdx && afterIndex < pageBounds.endIdx) {
            const extracted = extractBlocks(m.customType, m.details, m);
            for (const b of extracted) {
              blocks.push({ ...b, afterIndex });
            }
          }
          const parsed = parseHistoryDeferredResult(m);
          recordMediaGenerationResult(parsed, afterIndex);
          recordDeferredInterlude(parsed, afterIndex);
        }
      }

      if (resolvedSessionPath && typeof deferredStore?.listBySession === "function") {
        for (const task of deferredStore.listBySession(resolvedSessionPath)) {
          if (!isTerminalDeferredTask(task)) continue;
          const parsed = buildDeferredResultRecord(task.taskId, task);
          recordMediaGenerationResult(parsed, pageBounds.total - 1);
          recordDeferredInterlude(parsed, pageBounds.total - 1);
        }
      }
      const resolvedBlocks = resolveMediaGenerationBlocks(
        blocks,
        mediaGenerationResults,
        standaloneMediaGenerationResults,
      );

      // 重映射 afterIndex 到切片内偏移，过滤超出范围的
      const slicedBlocks = forceAll
        ? resolvedBlocks
        : resolvedBlocks
          .filter(b => b.afterIndex >= pageBounds.startIdx && b.afterIndex < pageBounds.endIdx)
          .map(b => ({ ...b, afterIndex: b.afterIndex - pageBounds.startIdx }));
      const hasMore = pageBounds.hasMore;

      // 修正 subagent blocks 的状态：优先从 durable run registry 读长期映射，
      // 再用 deferred store 作为实时投递队列。deferred 会清理，不再承担历史事实源。
      {
        const deferredStore = engine.deferredResults;
        const runStore = engine.subagentRuns;
        const readSessionMeta = createSubagentMetaCache();
        const readSessionSummary = createSubagentSummaryCache();
        for (const b of slicedBlocks) {
          if (b.type !== "subagent" || !b.taskId) continue;
          const task = deferredStore?.query?.(b.taskId) || null;
          const run = runStore?.query?.(b.taskId) || null;
          const runTask = taskFromSubagentRun(run);
          const metadataTask = mergeSubagentTaskMetadata(runTask, task);
          const durableSessionPath = run?.childSessionPath || null;
          const deferredSessionPath = task?.meta?.sessionPath || null;
          if (!b.streamKey && durableSessionPath) b.streamKey = durableSessionPath;
          if (!b.streamKey && deferredSessionPath) b.streamKey = deferredSessionPath;
          patchBlockRequestedMetadata(b, metadataTask);
          patchBlockExecutorMetadata(b, metadataTask, readSessionMeta);
          applySubagentIdentity(b, metadataTask, readSessionMeta);

          if (b.streamStatus !== "running") continue;

          const terminalTask = run && run.status !== "pending" ? runTask : task;

          // subagent 完成状态只能由 durable run registry 或 deferred store 的任务终态确认。
          // 子 session 可能有多轮输出，尾部 assistant 文本只能作为 resolved 后的摘要来源。
          if (terminalTask?.status === "aborted") {
            b.streamStatus = "aborted";
            b.summary = terminalTask.reason || "aborted";
            if (terminalTask.meta?.sessionPath) b.streamKey = terminalTask.meta.sessionPath;
            patchBlockRequestedMetadata(b, terminalTask);
            patchBlockExecutorMetadata(b, terminalTask, readSessionMeta);
            applySubagentIdentity(b, terminalTask, readSessionMeta);
            continue;
          }
          if (terminalTask?.status === "failed") {
            b.streamStatus = "failed";
            b.summary = terminalTask.reason || "failed";
            if (terminalTask.meta?.sessionPath) b.streamKey = terminalTask.meta.sessionPath;
            patchBlockRequestedMetadata(b, terminalTask);
            patchBlockExecutorMetadata(b, terminalTask, readSessionMeta);
            applySubagentIdentity(b, terminalTask, readSessionMeta);
            continue;
          }
          if (terminalTask?.status === "resolved") {
            b.streamStatus = "done";
            if (terminalTask.meta?.sessionPath) b.streamKey = terminalTask.meta.sessionPath;
            patchBlockRequestedMetadata(b, terminalTask);
            patchBlockExecutorMetadata(b, terminalTask, readSessionMeta);
            applySubagentIdentity(b, terminalTask, readSessionMeta);

            const sp = b.streamKey || terminalTask.meta?.sessionPath || null;
            const summary = await readSessionSummary(sp);
            b.summary = summary || (typeof terminalTask.result === "string" ? terminalTask.result.slice(0, 200) : b.summary);
            continue;
          }

          if (run?.status === "pending" && !task) {
            b.streamStatus = "failed";
            b.summary = t("session.subagentRunStateUnrecoverable");
            continue;
          }

          if (!b.streamKey && !run && !task) {
            b.streamStatus = "failed";
            b.summary = t("session.subagentLinkUnrecoverable");
          }
        }
      }

      // workflow inline 概览块回填：block_update patch 是前端瞬时事件、未持久化进 toolResult details，
      // 重启后块保留派单时的 streamStatus:"running" + startedAt，会显示离谱「已运行 Xm」时长。
      // 从 durable runStore 读终态修正，并用 completedAt 补 finishedAt（inline 卡算总时长用）。
      {
        const wfRunStore = engine.subagentRuns;
        const wfDeferredStore = engine.deferredResults;
        for (const b of slicedBlocks) {
          if (b.type !== "workflow" || !b.taskId) continue;
          if (b.streamStatus !== "running") continue;
          const run = wfRunStore?.query?.(b.taskId) || null;
          const task = wfDeferredStore?.query?.(b.taskId) || null;
          const status = run?.status || task?.status || null;
          if (status === "resolved" || status === "done") b.streamStatus = "done";
          else if (status === "failed") b.streamStatus = "failed";
          else if (status === "aborted") b.streamStatus = "aborted";
          else continue; // 仍 pending / 无记录：保持 running，不误判完成
          if (!b.finishedAt && run?.completedAt) {
            const ts = Date.parse(run.completedAt);
            if (Number.isFinite(ts)) b.finishedAt = ts;
          }
          if (!b.summary && typeof run?.summary === "string") b.summary = run.summary;
        }
      }

      patchSessionFileLifecycleBlocks(slicedBlocks, engine, resolvedSessionPath);
      const sessionFiles = listSessionRegistryFiles(engine, resolvedSessionPath);

      // 从历史中提取最新 todo 状态：branch-aware，沿当前 leaf 回溯到 root，
      // 只在当前分支路径上找最新合法快照。避免从抛弃的分支取到错误状态。
      const todos = extractLatestTodos(sourceMessages);

      // 重启后右侧 workflow 卡复原：ActivityHub 已从持久化背书回灌该会话的 workflow 活动，
      // 这里在「首屏载入」（非翻页）时重发一遍，让前端 agent-activity slice 重新填充。
      // 翻页（beforeId != null）不重发，避免重复广播。WS 是全局广播、前端按 sessionPath 入库。
      if (beforeId == null && resolvedSessionPath) {
        engine.activityHub?.rebroadcastSession?.(resolvedSessionPath);
      }

      return c.json({ messages, blocks: slicedBlocks, todos, hasMore, sessionFiles, revision });
    } catch (err) {
      return c.json({ error: err.message }, 500);
    }
  });

  route.post("/sessions/latest-user-message/replay", async (c) => {
    try {
      const requestContext = createRequestContext(c, engine);
      const body = await safeJson(c);
      const sessionPath = body?.path || body?.sessionPath || null;
      if (!sessionPath) {
        return c.json({ error: t("error.missingParam", { param: "path" }) }, 400);
      }
      const auth = authorizeSessionRoute(requestContext, "sessions.write", {
        kind: "session",
        studioId: requestContext.studioId,
        sessionPath,
      });
      if (!auth.allowed) return c.json({ error: "insufficient_scope", reason: auth.reason }, 403);
      if (!isActiveDesktopSessionPath(sessionPath, engine.agentsDir)) {
        return c.json({ error: "Invalid session path" }, 403);
      }
      if (isDeletedAgentSessionPath(sessionPath)) {
        return rejectDeletedAgentSession(c);
      }
      if (!(await pathExists(sessionPath))) {
        return c.json({ error: "session not found" }, 404);
      }
      if (engine.isSessionStreaming?.(sessionPath)) {
        return c.json({ error: "session_busy" }, 409);
      }

      const result = await replayLatestUserTurn(engine, {
        sessionPath,
        sourceEntryId: body.sourceEntryId || null,
        clientMessageId: body.clientMessageId || null,
        replacementText: typeof body.text === "string" ? body.text : undefined,
        displayMessage: body.displayMessage || null,
        uiContext: body.uiContext ?? null,
      });
      return c.json({ ok: true, ...result });
    } catch (err) {
      const status = err.message === "session_busy" ? 409 : 400;
      return c.json({ error: err.message }, status);
    }
  });

  route.post("/sessions/todos/complete", async (c) => {
    try {
      const requestContext = createRequestContext(c, engine);
      const body = await safeJson(c);
      const sessionPath = body?.path;
      if (!sessionPath) {
        return c.json({ error: t("error.missingParam", { param: "path" }) }, 400);
      }
      const auth = authorizeSessionRoute(requestContext, "sessions.write", {
        kind: "session",
        studioId: requestContext.studioId,
        sessionPath,
      });
      if (!auth.allowed) return c.json({ error: "insufficient_scope", reason: auth.reason }, 403);
      if (!isActiveDesktopSessionPath(sessionPath, engine.agentsDir)) {
        return c.json({ error: "Invalid session path" }, 403);
      }
      if (isDeletedAgentSessionPath(sessionPath)) {
        return rejectDeletedAgentSession(c);
      }
      try {
        await fs.access(sessionPath);
      } catch {
        return c.json({ error: t("error.sessionNotFound") }, 404);
      }
      if (engine.isSessionStreaming?.(sessionPath)) {
        return c.json({ error: "Cannot complete todos while session is streaming" }, 409);
      }

      const snapshot = await loadLatestTodoSnapshotFromSessionFile(sessionPath);
      const completedTodos = completeTodoItems(snapshot?.todos || []);
      if (!snapshot?.removed && completedTodos.length > 0) {
        const manager = getWritableSessionManager(engine, sessionPath);
        manager.appendCustomMessageEntry(
          TODO_STATE_CUSTOM_TYPE,
          TODO_COMPLETE_MESSAGE,
          false,
          {
            action: "complete_all",
            source: "user",
            removed: true,
            todos: completedTodos,
          },
        );
      }

      engine.emitEvent?.({ type: "todo_update", todos: [] }, sessionPath);
      return c.json({ ok: true, todos: [] });
    } catch (err) {
      return c.json({ error: err.message }, 500);
    }
  });
}
