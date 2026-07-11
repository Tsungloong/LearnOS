/** isolated operations for SessionCoordinator. */
/** isolated operations for SessionCoordinator. */
import fs from "fs";
import path from "path";
import { createAgentSession, SessionManager } from "../../lib/pi-sdk/index.ts";
import { createDefaultSettings } from ".././session-defaults.ts";
import { teardownSessionResources } from ".././session-teardown.ts";
import { BrowserManager } from "../../lib/browser/browser-manager.ts";
import { t, getLocale } from "../../lib/i18n.ts";
import { SESSION_PERMISSION_MODES, isReadOnlyPermissionMode, legacyAccessModeFromPermissionMode, normalizeSessionPermissionMode } from ".././session-permission-mode.ts";
import { findModel } from "../../shared/model-ref.ts";
import { uniqueToolNames } from "../../shared/tool-categories.ts";
import { toolNamesFromObjects } from ".././tool-availability.ts";
import { formatWorkspaceScopePrompt, normalizeSessionFolderScope, normalizeWorkspaceScope } from "../../shared/workspace-scope.ts";
import { stripClosedInternalNarrationBlocks } from "../../lib/text/internal-narration.ts";
import { resolveThinkingLevelForModel } from ".././session-thinking-level.ts";
import { snapshotSkillsForSession } from "../../lib/skills/session-skill-snapshot.ts";
import { SESSION_PROMPT_SNAPSHOT_VERSION, freezeAgentsFilesResult, freezeSkillsResult, normalizeStringArray } from ".././session-prompt-snapshot.ts";
import { log, PATROL_TOOLS_DEFAULT, recordAssistantUsage, collectAssistantTextFromMessage, addUniqueSessionFile, collectSessionFilesFromToolResult, toolErrorSummary, isolatedCompletionError } from "./helpers.ts";
// ── Isolated Execution ──

  /**
   * 隔离执行：在独立 session 中执行 prompt（原子操作）。
   *
   * opts:
   *   agentId, cwd, model, persist (string 目录路径 | falsy),
   *   toolFilter, builtinFilter, extraCustomTools, signal,
   *   fileReadSessionPaths (string[] = parent session SessionFile scopes inherited as read-only),
   *   subagentContext (true = 走 subagent 专用 prompt：跳过记忆三段和团队名单),
   *   allowHumanApproval (false = 后台执行遇到人工确认请求时快速返回未批准),
   *   emitEvents (true 时将 session 事件转发到 EventBus),
   *   onSessionReady (sessionPath => void) 回调，session 创建后、prompt 执行前触发
   */
  export async function executeIsolated(this: any, prompt: any, opts: any = {}) {
    let targetAgent = opts.agentId ? this._d.getAgentById(opts.agentId) : this._d.getAgent();
    if (!targetAgent) throw new Error(t("error.agentNotInitialized", { id: opts.agentId }));

    // abort signal：提前中止检查
    if (opts.signal?.aborted) {
      return { sessionPath: null, replyText: "", error: "aborted" };
    }
    if (typeof this._d.ensureAgentRuntime === "function") {
      const ensured = await this._d.ensureAgentRuntime(targetAgent.id, {
        priority: opts.agentId ? "background" : "foreground",
        reason: "executeIsolated",
      });
      if (ensured) targetAgent = ensured;
    }

    const bm = BrowserManager.instance();
    const wasBrowserRunning = bm.hasAnyRunning;
    const opId = `iso_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    this._headlessOps.add(opId);
    if (this._headlessOps.size === 1) bm.setHeadless(true);
    let tempSessionMgr;
    let childSessionPath = null;
    // resume 复用的持久实例 session：cleanup 各路径（含 early_abort 的无条件 cleanupTempSession）
    // 一律不动，否则被 abort 一次实例文件就蒸发（撞底线#3）。
    let isResumedSession = false;
    const cleanupTempSession = () => {
      if (isResumedSession) return;
      const sp = tempSessionMgr?.getSessionFile?.();
      if (sp) {
        // 临时 session 文件清理 best-effort：删不掉（如已被删/权限）不应让 isolated 执行失败。
        try { fs.unlinkSync(sp); } catch {}
      }
    };
    try {
      const sessionDir = opts.persist || path.join(targetAgent.agentDir, '.ephemeral');
      fs.mkdirSync(sessionDir, { recursive: true });

      const execCwd = opts.cwd || this._d.getHomeCwd(targetAgent.id) || process.cwd();
      const workspaceSourceSessionPath = typeof opts.parentSessionPath === "string" && opts.parentSessionPath.trim()
        ? opts.parentSessionPath
        : this.currentSessionPath;
      const inheritedWorkspaceFolders = Array.isArray(opts.workspaceFolders)
        ? opts.workspaceFolders
        : this.getSessionWorkspaceFolders(workspaceSourceSessionPath);
      const inheritedAuthorizedFolders = Array.isArray(opts.authorizedFolders)
        ? opts.authorizedFolders
        : this.getSessionAuthorizedFolders(workspaceSourceSessionPath);
      const execWorkspaceScope = normalizeWorkspaceScope({
        primaryCwd: execCwd,
        workspaceFolders: inheritedWorkspaceFolders,
      });
      const execFolderScope = normalizeSessionFolderScope({
        primaryCwd: execCwd,
        workspaceFolders: execWorkspaceScope.workspaceFolders,
        authorizedFolders: inheritedAuthorizedFolders,
      });
      const fileReadSessionPaths = Array.isArray(opts.fileReadSessionPaths)
        ? opts.fileReadSessionPaths.filter((sp) => typeof sp === "string" && sp.trim())
        : [];
      const models = this._d.getModels();
      // migration #5 之后 models.chat 必为 {id, provider}；旧裸字符串/缺 provider 对象视为未配置
      const agentPreferredRef = targetAgent.config?.models?.chat;
      const preferredRef = opts.model ? null
        : ((typeof agentPreferredRef === "object" && agentPreferredRef?.id && agentPreferredRef?.provider)
            ? agentPreferredRef : null);
      let resolvedModel = opts.model;
      if (!resolvedModel) {
        if (preferredRef) {
          resolvedModel = findModel(models.availableModels, preferredRef.id, preferredRef.provider);
        }
        if (!resolvedModel) {
          resolvedModel = models.defaultModel;
        }
        if (!resolvedModel) {
          log.error(`[executeIsolated] agent "${targetAgent.agentName}" 未指定完整 models.chat，也没有可用的默认模型`);
          throw new Error(t("error.executeIsolatedNoModel", { name: targetAgent.agentName }));
        }
        if (preferredRef && resolvedModel.id !== preferredRef.id) {
          log.log(`[executeIsolated] 模型 "${preferredRef.provider}/${preferredRef.id}" 不可用，fallback → ${resolvedModel.provider}/${resolvedModel.id}`);
        }
      }
      const execModel = models.resolveExecutionModel(resolvedModel);
      // resume 分支：opts.resumeSessionPath 指向已有持久实例 session（subagent 复用续接）。
      // 照前台 restore / bridge owner 范式：先修 #1285 孤儿 toolResult（必须早于 open），再 open；
      // 文件不存在则退回新建（禁止静默：调用方传了 resumeSessionPath 但文件没了，按新建处理并由上层感知）。
      const resumeExisting = typeof opts.resumeSessionPath === "string"
        && opts.resumeSessionPath.trim()
        && fs.existsSync(opts.resumeSessionPath);
      if (resumeExisting) {
        this._repairOversizedSessionHistory(opts.resumeSessionPath);
        this._repairOrphanToolHistory(opts.resumeSessionPath);
        this._repairInlineMediaHistory(opts.resumeSessionPath);
        tempSessionMgr = SessionManager.open(opts.resumeSessionPath, sessionDir);
        isResumedSession = true;
      } else {
        tempSessionMgr = SessionManager.create(execCwd, sessionDir);
      }
      const execPermissionMode = normalizeSessionPermissionMode({
        permissionMode: opts.permissionMode || SESSION_PERMISSION_MODES.OPERATE,
      });
      const targetAgentToolsSnapshot = typeof targetAgent.getToolsSnapshot === "function"
        ? targetAgent.getToolsSnapshot({
          forceMemoryEnabled: targetAgent.memoryMasterEnabled !== false,
          model: execModel,
          ...(typeof targetAgent.experienceEnabled === "boolean"
            ? { forceExperienceEnabled: targetAgent.experienceEnabled === true }
            : {}),
        })
        : targetAgent.tools;
      const { tools: allBuiltinTools, customTools: allCustomTools } = this._d.buildTools(
        execCwd,
        targetAgentToolsSnapshot,
        {
          agentDir: targetAgent.agentDir,
          workspace: execCwd,
          workspaceFolders: execWorkspaceScope.workspaceFolders,
          authorizedFolders: execFolderScope.authorizedFolders,
          getAuthorizedFolders: () => execFolderScope.authorizedFolders,
          getSessionPath: () => tempSessionMgr?.getSessionFile?.() || null,
          fileReadSessionPaths,
          getPermissionMode: () => execPermissionMode,
          permissionContext: { isSubagent: !!opts.subagentContext },
          allowHumanApproval: opts.allowHumanApproval !== false,
        },
      );

      const patrolAllowed = opts.toolFilter
        || targetAgent.config?.desk?.patrol_tools
        || PATROL_TOOLS_DEFAULT;
      // heartbeat 巡检中屏蔽自动化工具：agent 在巡检里创建一个 3 分钟任务
      // 会让该任务持续触发后续巡检/活动，看起来像「巡检间隔被破坏」(#398)
      const isHeartbeat = opts.activityType === "heartbeat";
      const heartbeatBlocked = new Set(isHeartbeat ? ["automation", "cron"] : []);
      const actCustomTools = patrolAllowed === "*"
        ? allCustomTools.filter(t => !heartbeatBlocked.has(t.name))
        : allCustomTools.filter(t => new Set(patrolAllowed).has(t.name) && !heartbeatBlocked.has(t.name));
      const extraCustomTools = Array.isArray(opts.extraCustomTools)
        ? opts.extraCustomTools.filter(t => t && typeof t.name === "string" && t.name.trim())
        : [];

      const actTools = opts.builtinFilter
        ? allBuiltinTools.filter(t => opts.builtinFilter.includes(t.name))
        : allBuiltinTools;

      const agent = this._d.getAgent();
      const skills = this._d.getSkills();
      const resourceLoader = this._d.getResourceLoader();
      let isolatedPrompt;
      if (opts.subagentContext) {
        // Subagent 专用 prompt：跳过长期记忆、pinned、记忆规则、团队 agent 名单。
        // 不走 cached systemPrompt getter，因为它返回"完整 prompt"的缓存。
        isolatedPrompt = targetAgent.buildSystemPrompt({ forSubagent: true, cwdOverride: execCwd });
      } else {
        // 非 session 路径（巡检/cron 等）统一用 master 版本的 systemPrompt cache。
        // per-session 开关只管该 session 自己的对话窗口，不影响这里。
        isolatedPrompt = targetAgent.systemPrompt;
      }
      const execResourceLoaderProps: any = {
        getSystemPrompt: { value: () => isolatedPrompt },
        getAppendSystemPrompt: {
          value: () => {
            const base = resourceLoader.getAppendSystemPrompt?.() || [];
            const workspacePrompt = formatWorkspaceScopePrompt({
              primaryCwd: execWorkspaceScope.primaryCwd,
              workspaceFolders: execWorkspaceScope.workspaceFolders,
              locale: targetAgent.config?.locale || getLocale(),
            });
            return workspacePrompt ? [...base, workspacePrompt] : base;
          },
        },
      };
      if (targetAgent !== agent) {
        execResourceLoaderProps.getSkills = { value: () => skills.getSkillsForAgent(targetAgent) };
      }
      const execResourceLoader = Object.create(resourceLoader, execResourceLoaderProps);
      const execThinkingLevel = resolveThinkingLevelForModel(
        this._d.getPrefs().getThinkingLevel(),
        execModel,
        (level) => models.resolveThinkingLevel(level),
      );

      const { session } = await createAgentSession({
        cwd: execCwd,
        sessionManager: tempSessionMgr,
        settingsManager: this._createSettings(execModel),
        authStorage: models.authStorage,
        modelRegistry: models.modelRegistry,
        model: execModel,
        thinkingLevel: execThinkingLevel,
        resourceLoader: execResourceLoader,
        tools: actTools,
        customTools: [...actCustomTools, ...extraCustomTools],
      });

      childSessionPath = session.sessionManager?.getSessionFile?.() || null;
      if (!isResumedSession && childSessionPath && this._isPromotableActivitySession(targetAgent, childSessionPath)) {
        const promotedSessionPath = path.join(targetAgent.sessionDir, path.basename(childSessionPath));
        const isolatedSkillsResult = targetAgent !== agent && skills?.getSkillsForAgent
          ? freezeSkillsResult(skills.getSkillsForAgent(targetAgent))
          : freezeSkillsResult(resourceLoader.getSkills?.());
        const promptSnapshot = {
          version: SESSION_PROMPT_SNAPSHOT_VERSION,
          systemPrompt: isolatedPrompt,
          appendSystemPrompt: normalizeStringArray(execResourceLoader.getAppendSystemPrompt?.()),
          skillsResult: freezeSkillsResult(await snapshotSkillsForSession(isolatedSkillsResult, promotedSessionPath)),
          agentsFilesResult: freezeAgentsFilesResult(resourceLoader.getAgentsFiles?.()),
          ...(this._getFinalSystemPrompt(session)
            ? { finalSystemPrompt: this._getFinalSystemPrompt(session) }
            : {}),
        };
        await this._writePromotableActivitySessionMeta(targetAgent, childSessionPath, {
          memoryEnabled: targetAgent.memoryMasterEnabled !== false,
          experienceEnabled: targetAgent.experienceEnabled === true,
          workspaceFolders: execWorkspaceScope.workspaceFolders,
          authorizedFolders: execFolderScope.authorizedFolders,
          permissionMode: execPermissionMode,
          accessMode: legacyAccessModeFromPermissionMode(execPermissionMode),
          planMode: isReadOnlyPermissionMode(execPermissionMode),
          thinkingLevel: execThinkingLevel,
          promptSnapshot,
          toolNames: uniqueToolNames(toolNamesFromObjects([
            ...(actTools || []),
            ...(actCustomTools || []),
            ...(extraCustomTools || []),
          ])),
        });
      }

      // 通知调用方 session 已就绪（subagent 用它来后补 streamKey）
      try { opts.onSessionReady?.(childSessionPath); } catch (err) { log.warn(`isolated onSessionReady callback failed: ${err?.message}`); }

      let replyText = "";
      let finalAssistantText = "";
      let finalStopReason = null;
      let finalErrorMessage = null;
      const sessionFiles = [];
      const toolErrors = [];
      const unsub = session.subscribe((event) => {
        const parentSessionPath = typeof opts.parentSessionPath === "string" && opts.parentSessionPath.trim()
          ? opts.parentSessionPath
          : null;
        recordAssistantUsage({
          ledger: this._d.getUsageLedger?.(),
          event,
          sessionPath: childSessionPath,
          agentId: targetAgent.id,
          model: execModel,
          resolveModel: (ref) => findModel(this._d.getModels?.()?.availableModels, ref.id, ref.provider),
          source: {
            subsystem: opts.subagentContext ? "subagent" : "automation",
            operation: "run",
            surface: opts.subagentContext ? "desktop" : "system",
            trigger: opts.subagentContext ? "tool" : "scheduled",
            ...(opts.subagentContext ? {
              actor: {
                kind: "subagent",
                agentId: targetAgent.id || null,
                sessionPath: childSessionPath,
                taskId: opts.subagentTaskId || null,
                threadId: opts.subagentThreadId || null,
                threadKind: opts.subagentThreadKind || null,
              },
            } : {}),
            ...(parentSessionPath ? {
              parent: {
                kind: "session",
                sessionPath: parentSessionPath,
              },
            } : {}),
          },
          attribution: parentSessionPath
            ? {
                kind: "session",
                agentId: this._d.agentIdFromSessionPath?.(parentSessionPath) || null,
                sessionPath: parentSessionPath,
                childAgentId: opts.subagentContext ? targetAgent.id || null : undefined,
                childSessionPath: opts.subagentContext ? childSessionPath : undefined,
                taskId: opts.subagentContext ? opts.subagentTaskId || null : undefined,
                threadId: opts.subagentContext ? opts.subagentThreadId || null : undefined,
                threadKind: opts.subagentContext ? opts.subagentThreadKind || null : undefined,
              }
            : { kind: opts.subagentContext ? "utility" : "automation", agentId: targetAgent.id || null },
        });
        if (event.type === "message_update") {
          const sub = event.assistantMessageEvent;
          if (sub?.type === "text_delta") {
            replyText += sub.delta || "";
          }
        }
        if (event.type === "message_end" && event.message?.role === "assistant") {
          finalStopReason = event.message.stopReason ?? null;
          finalErrorMessage = event.message.errorMessage || (event.message as any).error || null;
          finalAssistantText = collectAssistantTextFromMessage(event.message) || finalAssistantText;
        }
        if (event.type === "tool_execution_end") {
          if (event.isError) {
            toolErrors.push(toolErrorSummary(event));
          } else {
            for (const file of collectSessionFilesFromToolResult(event.result)) {
              addUniqueSessionFile(sessionFiles, file);
            }
          }
        }
        if (opts.emitEvents && childSessionPath) {
          this._d.emitEvent({ ...event, isolated: true }, childSessionPath);
        }
      });

      // isolated 专用 teardown: 临时 session 不在 _sessions Map 中,
      // 但仍需 emit shutdown + dispose 以避免扩展资源泄漏。幂等:
      // AgentSession.dispose() 基于 _unsubscribeAgent 做重复调用保护。
      const teardownIsolatedSession = async (label) => {
        await teardownSessionResources({
          session,
          unsub,
          label: `executeIsolated[${label}]`,
          warn: (msg) => log.warn(msg),
        });
      };

      const abortHandler = () => session.abort();
      opts.signal?.addEventListener("abort", abortHandler, { once: true });

      if (opts.signal?.aborted) {
        opts.signal.removeEventListener("abort", abortHandler);
        await teardownIsolatedSession("early_abort");
        cleanupTempSession();
        return { sessionPath: null, replyText: "", error: "aborted" };
      }

      try {
        await session.prompt(prompt);
      } finally {
        opts.signal?.removeEventListener("abort", abortHandler);
        await teardownIsolatedSession("finally");
      }

      const sessionPath = session.sessionManager?.getSessionFile?.() || null;
      const finalReplyText = stripClosedInternalNarrationBlocks(replyText || finalAssistantText);
      const completionError = isolatedCompletionError(finalStopReason, finalErrorMessage);

      if (!opts.persist && !isResumedSession && sessionPath) {
        // 非 persist 的临时 session 文件清理 best-effort：删不掉不影响返回结果。
        // isResumedSession 双保险：resume 复用文件即使调用方漏设 persist 也绝不删。
        try { fs.unlinkSync(sessionPath); } catch {}
        return {
          sessionPath: null,
          replyText: finalReplyText,
          error: completionError,
          stopReason: finalStopReason,
          sessionFiles,
          toolErrors,
        };
      }

      return {
        sessionPath,
        replyText: finalReplyText,
        error: completionError,
        stopReason: finalStopReason,
        sessionFiles,
        toolErrors,
      };
    } catch (err) {
      log.error(`isolated execution failed: ${err.message}`);
      if (!opts.persist && tempSessionMgr) {
        cleanupTempSession();
      }
      return { sessionPath: null, replyText: "", error: err.message };
    } finally {
      if (childSessionPath && bm.isRunning(childSessionPath)) {
        try { await bm.closeBrowserForSession(childSessionPath); }
        catch (err) { log.warn(`executeIsolated browser cleanup failed for ${path.basename(childSessionPath)}: ${err.message}`); }
      }
      this._headlessOps.delete(opId);
      if (this._headlessOps.size === 0) bm.setHeadless(false);
      const browserNowRunning = bm.hasAnyRunning;
      if (browserNowRunning !== wasBrowserRunning) {
        this._d.emitEvent({ type: "browser_bg_status", running: browserNowRunning }, null);
      }
    }
  }

  /** 创建 session 专用 settings（控制 compaction + max_completion_tokens） */
  export function _createSettings(this: any, model: any) {
    return createDefaultSettings();
  }
