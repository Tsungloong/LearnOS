/** model-compaction operations for SessionCoordinator. */
import { estimateTokens } from "../../lib/pi-sdk/index.ts";
import { computeHardTruncation } from ".././compaction-utils.ts";
import { appendCompactionResultToSession, runCachePreservingCompactionForSession } from ".././session-compactor.ts";
import { t } from "../../lib/i18n.ts";
import { normalizeThinkingLevelForModel } from ".././session-thinking-level.ts";
import { log } from "./helpers.ts";
// ── Mid-session model switch ──

  /**
   * 在已有 session 上切换模型（不创建新 session）。
   * 如果新模型的上下文窗口容不下当前对话，先压缩/截断。
   *
   * @param {string} sessionPath
   * @param {object} newModel - Pi SDK Model 对象
   * @returns {Promise<{ adaptations: string[] }>}
   */
  export async function switchSessionModel(this: any, sessionPath: any, newModel: any) {
    this._assertActiveDesktopSessionPath(sessionPath, "switchSessionModel");
    let entry = this._sessions.get(sessionPath);
    if (!entry) {
      await this.ensureSessionLoaded(sessionPath);
      entry = this._sessions.get(sessionPath);
    }
    if (!entry) throw new Error(t("error.sessionNotInCache", { path: sessionPath }));
    if (sessionPath === this.currentSessionPath && this._session !== entry.session) {
      this._session = entry.session;
    }

    const { session } = entry;

    // 并发 guard
    if (entry._switching) {
      throw new Error("Model switch already in progress for this session");
    }
    if (session.isCompacting) {
      throw new Error("Cannot switch model while compaction is in progress");
    }

    entry._switching = true;
    const adaptations = [];
    const oldModel = session.model;

    try {
      // 估算当前上下文 token 数
      const msgs = session.agent?.state?.messages || [];
      const usage = session.getContextUsage?.();
      let currentTokens = usage?.tokens;
      if (currentTokens == null) {
        // fallback: 逐消息估算
        currentTokens = msgs.reduce((sum, m) => sum + estimateTokens(m), 0);
      }

      const effectiveWindow = Math.floor(newModel.contextWindow * 0.9) - 4000;

      if (currentTokens > effectiveWindow) {
        // 预检：最后一轮对话是否本身就超窗口（此时 compact/truncate 都救不了）
        const lastUserIdx = msgs.findLastIndex(m => m.role === "user");
        if (lastUserIdx >= 0) {
          const lastTurnTokens = msgs.slice(lastUserIdx).reduce((s, m) => s + estimateTokens(m), 0);
          if (lastTurnTokens > effectiveWindow) {
            throw new Error("当前对话无法适配目标模型的上下文窗口");
          }
        }

        // 尝试压缩
        try {
          const compactionResult = await this._compactWithModel(session, effectiveWindow, oldModel);
          const hardTruncated = compactionResult?.details?.reason === "cache-preserving-compaction-hard-truncate";
          adaptations.push(hardTruncated ? "truncated" : "compacted");
        } catch (compactErr) {
          log.warn(`compactWithModel failed, falling back to hard truncate: ${compactErr.message}`);
          // 压缩失败，尝试硬截断
          try {
            await this._hardTruncate(session, effectiveWindow);
            adaptations.push("truncated");
          } catch (truncErr) {
            throw new Error(`Failed to fit context into new model window: ${truncErr.message}`);
          }
        }

        // 终极检查：压缩/截断后仍然超窗口则拒绝
        const postMsgs = session.agent.state.messages;
        const postTokens = postMsgs.reduce((sum, m) => sum + estimateTokens(m), 0);
        if (postTokens > effectiveWindow) {
          throw new Error(
            `Context still exceeds new model window after adaptation (${postTokens} > ${effectiveWindow})`
          );
        }
      }

      // 执行模型切换
      await session.setModel(newModel);
      entry.modelId = newModel.id;
      entry.modelProvider = newModel.provider;
      const models = this._d.getModels();
      const currentThinkingLevel = this.getSessionThinkingLevel(sessionPath);
      const nextThinkingLevel = normalizeThinkingLevelForModel(currentThinkingLevel, newModel);
      entry.thinkingLevel = nextThinkingLevel;
      session.setThinkingLevel?.(models?.resolveThinkingLevel?.(nextThinkingLevel) || nextThinkingLevel);
      this.writeSessionMeta(sessionPath, { thinkingLevel: nextThinkingLevel });
      this._renewCachePrefixContract(sessionPath, entry, "model_switch");

      return { adaptations, thinkingLevel: nextThinkingLevel };
    } finally {
      entry._switching = false;
    }
  }

  /**
   * 用主模型同前缀摘要来压缩对话历史（为 model switch 准备窗口）。
   * @private
   */
  export async function _compactWithModel(this: any, session: any, effectiveWindow: any, model: any) {
    const sessionPath = session?.sessionManager?.getSessionFile?.() || this.currentSessionPath;
    return await runCachePreservingCompactionForSession(session, {
      model,
      settings: {
        enabled: true,
        reserveTokens: 4000,
        keepRecentTokens: effectiveWindow,
      },
      emitLifecycle: true,
      lifecycleReason: "model_switch",
      usageLedger: this._d.getUsageLedger?.(),
      usageContext: {
        source: {
          subsystem: "compaction",
          operation: "compact",
          surface: "desktop",
          trigger: "overflow",
        },
        attribution: {
          kind: "session",
          agentId: this._d.agentIdFromSessionPath?.(sessionPath) || this._d.getActiveAgentId?.() || null,
          sessionPath,
        },
      },
    });
  }

  /**
   * 硬截断对话历史（无 API 调用，用固定文本作为摘要）。
   * @private
   */
  export async function _hardTruncate(this: any, session: any, effectiveWindow: any) {
    const sm = session.sessionManager;
    const pathEntries = sm.getBranch();
    const reason = "model_switch";
    session?._emit?.({ type: "compaction_start", reason });

    try {
      const result = computeHardTruncation(pathEntries, effectiveWindow, {
        summary: "[由于模型切换，早期对话历史已被截断]",
        reason: "model-switch-truncation",
      });
      if (!result) {
        throw new Error("Cannot hard-truncate: not enough messages or cut at beginning");
      }

      const saved = await appendCompactionResultToSession(session, result, { fromExtension: false });
      session?._emit?.({
        type: "compaction_end",
        reason,
        result: saved,
        aborted: false,
        willRetry: false,
      });
      return saved;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      session?._emit?.({
        type: "compaction_end",
        reason,
        result: undefined,
        aborted: false,
        willRetry: false,
        errorMessage: `Compaction failed: ${message}`,
      });
      throw error;
    }
  }
