/** Stateful helper context for desk route groups. */
/** Stateful helper context for desk route groups. */
import fs from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";
import { DEFAULT_DISABLED_TOOL_NAMES } from "../../../shared/tool-categories.ts";
import { buildCoverStyleGuideForAgent } from "../../../plugins/beautify/lib/cover-style-guide.ts";
import { createSubmitContext, validateImageModelRef } from "../../../plugins/image-gen/lib/image-task-runner.ts";
import { emitAppEvent } from "../../app-events.ts";
import { readAuthPrincipal } from "../../http/capability-guard.ts";
import { isLocalOwnerPrincipal } from "../../http/route-security.ts";
import { createRequestContext } from "../../http/boundary.ts";
import { MountAwareFileError, MountAwareFileService } from "../../../core/mount-aware-file-service.ts";
import { defaultDeskDir, normalizeMountId, BEAUTIFY_OPTIONAL_TOOL_NAME, MAX_COVER_UPLOAD_BYTES } from "./shared.ts";

export function createDeskRouteContext(engine, hub) {


  /** 从所有 agent 的 activityStore 中按 ID 查找 entry */
  function findActivityEntry(activityId) {
    for (const ag of engine.listAgents()) {
      const store = engine.getActivityStore(ag.id);
      const entry = store?.get(activityId);
      if (entry) return { entry, agentId: ag.id };
    }
    return { entry: null, agentId: null };
  }

  // ════════════════════════════
  //  助手活动
  // ════════════════════════════

  function emitActivityUpdate(activity, sessionPath = null) {
    hub?.eventBus?.emit?.({ type: "activity_update", activity }, sessionPath);
  }

  function emitActivityUpdates(activities) {
    for (const activity of activities || []) emitActivityUpdate(activity);
  }

  function buildBeautifyCoverPrompt({ filePath, themeTone, userGuidance }) {
    const styleGuide = buildCoverStyleGuideForAgent({ themeTone, userGuidance });
    return [
      "这是一个由编辑器 UI 按钮发起的 Beautify 后台任务，目标 Markdown 路径已经由按钮明确给出。",
      `目标文件：${filePath}`,
      "",
      "请按这个顺序完成：",
      "1. 阅读目标 Markdown 文件，理解文章内容和情绪。",
      "2. 你自己写一条给生图模型使用的英文提示词。",
      "3. 调用 image-gen_generate-image 生成 1 张图片，ratio 固定传 3:2，resolution 传 2k。",
      "4. 调用 check_pending_tasks 查询本会话的图片生成任务；如果任务还没完成，停止当前轮次并说明 cover 会在后台任务完成后继续处理。",
      "5. 图片生成成功后，从 resolved 结果的 sessionFiles[0].filePath 取生成图片绝对路径。",
      "6. 调用 beautify_create-cover，把生成图片应用到 Markdown：",
      `   - targetFilePath: ${filePath}`,
      "   - generatedFilePath: <上一步生成图片的绝对路径>",
      "",
      styleGuide,
      "",
      "边界：Beautify 工具只负责把已有图片复制到附件文件夹并写入 cover frontmatter。图片来源未来也可以是内置头图库或用户本地图片，但当前按钮任务默认走生图工具。不要用 Beautify 工具生成提示词或提交生图任务，不要把生图 prompt、模型、provider、生成时间写进 Markdown。",
      "完成后用一句话说明图片已经应用为 cover，或说明失败原因。",
    ].filter(Boolean).join("\n");
  }

  function getBeautifyExecutorAgent(requestedAgentId) {
    const agentId = typeof requestedAgentId === "string" && requestedAgentId.trim()
      ? requestedAgentId.trim()
      : (engine.getPrimaryAgentId?.() || engine.currentAgentId || null);
    const agent = agentId ? engine.getAgent?.(agentId) : null;
    return {
      agent: agent || null,
      agentId: agent?.id || agentId || null,
    };
  }

  function isBeautifyPluginAvailable() {
    return (engine.pluginManager?.getAllTools?.() || [])
      .some((tool) => tool?._pluginId === BEAUTIFY_OPTIONAL_TOOL_NAME);
  }

  function isBeautifyEnabled(agent) {
    const disabled = Array.isArray(agent?.config?.tools?.disabled)
      ? agent.config.tools.disabled
      : DEFAULT_DISABLED_TOOL_NAMES;
    return !disabled.includes(BEAUTIFY_OPTIONAL_TOOL_NAME);
  }

  function beautifyAgentName(agent, agentId) {
    return agent?.agentName || agent?.name || agentId || null;
  }

  function getImageGenerationRuntime() {
    if (engine.media) {
      return {
        config: engine.media.config,
        resolveImageModelRef: (ref) => engine.media.resolveImageModelRef(ref),
      };
    }
    const imageGenCtx = engine.pluginManager?.getPlugin?.("image-gen")?.ctx || null;
    if (!imageGenCtx) return null;
    const registry = imageGenCtx._mediaGen?.registry || null;
    if (!registry) {
      return {
        config: imageGenCtx.config,
        unavailableReason: "image-generation-runtime-unavailable",
        unavailableMessage: "image generation runtime is unavailable",
      };
    }
    return {
      config: imageGenCtx.config,
      resolveImageModelRef: (ref) => validateImageModelRef(
        ref,
        registry,
        createSubmitContext(imageGenCtx),
      ),
    };
  }

  async function resolveDefaultImageModelStatus() {
    const imageRuntime = getImageGenerationRuntime();
    if (!imageRuntime) {
      return {
        ok: false,
        status: 404,
        reason: "image-gen-unavailable",
        error: "image generation runtime is unavailable",
        settingsTarget: "media",
      };
    }
    if (imageRuntime.unavailableReason) {
      return {
        ok: false,
        status: 409,
        reason: imageRuntime.unavailableReason,
        error: imageRuntime.unavailableMessage || "image generation runtime is unavailable",
        settingsTarget: "media",
      };
    }

    const defaultModel = imageRuntime.config?.get?.("defaultImageModel");
    if (!defaultModel?.provider || !defaultModel?.id) {
      return {
        ok: false,
        status: 409,
        reason: "default-image-model-missing",
        error: "default image model is not configured",
        settingsTarget: "media",
      };
    }

    try {
      const resolved = await imageRuntime.resolveImageModelRef({ providerId: defaultModel.provider, modelId: defaultModel.id });
      return { ok: true, resolved };
    } catch (err) {
      return {
        ok: false,
        status: 409,
        reason: "default-image-model-invalid",
        error: err?.message || String(err),
        settingsTarget: "media",
      };
    }
  }

  async function getBeautifyGenerationStatus(requestedAgentId) {
    const { agent, agentId } = getBeautifyExecutorAgent(requestedAgentId);
    const base = {
      available: false,
      enabled: false,
      executorAgentId: agentId,
      executorAgentName: beautifyAgentName(agent, agentId),
      disabledReason: null,
      message: null,
      settingsTarget: null,
    };

    if (!agentId || !agent) {
      return {
        ...base,
        disabledReason: "agent-unavailable",
        message: "agent unavailable",
      };
    }

    if (!isBeautifyPluginAvailable()) {
      return {
        ...base,
        disabledReason: "beautify-plugin-unavailable",
        message: "beautify tool is unavailable",
        settingsTarget: "plugins",
      };
    }

    if (!isBeautifyEnabled(agent)) {
      return {
        ...base,
        available: true,
        disabledReason: "beautify-disabled",
        message: "beautify tool is disabled for this agent",
        settingsTarget: "agent-tools",
      };
    }

    const imageStatus = await resolveDefaultImageModelStatus();
    if (!imageStatus.ok) {
      return {
        ...base,
        available: true,
        disabledReason: imageStatus.reason,
        message: imageStatus.error,
        settingsTarget: imageStatus.settingsTarget,
      };
    }

    return {
      ...base,
      available: true,
      enabled: true,
    };
  }

  function validateBeautifyMarkdownFilePath(filePath) {
    if (!filePath || !path.isAbsolute(filePath)) {
      return "filePath must be an absolute Markdown file path";
    }
    if (path.extname(filePath).toLowerCase() !== ".md") {
      return "filePath must point to a .md file";
    }
    try {
      const stat = fs.statSync(filePath);
      if (!stat.isFile()) return "filePath must point to a file";
    } catch (err) {
      return `filePath is not readable: ${err.message}`;
    }
    return null;
  }

  function validateMarkdownCoverSystemAccess() {
    if (!isBeautifyPluginAvailable()) {
      return { error: "beautify tool is unavailable", status: 404 };
    }
    return {};
  }

  function canUseLocalAbsolutePaths(c) {
    const principal = readAuthPrincipal(c);
    return !principal || principal.kind === "unknown" || isLocalOwnerPrincipal(principal);
  }

  function fileServiceForRequest(c) {
    const requestContext = createRequestContext(c, engine);
    return new MountAwareFileService({
      hanakoHome: engine.hanakoHome,
      defaultRoot: defaultDeskDir(engine),
      studioId: requestContext?.studioId || engine.getRuntimeContext?.()?.studioId || null,
      createCheckpoint: typeof engine.createUserEditCheckpoint === "function"
        ? (args) => engine.createUserEditCheckpoint(args)
        : null,
    });
  }

  function resolveWorkspaceRootFromRequest(c, body = null) {
    const mountId = normalizeMountId(body?.mountId || body?.rootId || c.req.query("mountId") || c.req.query("rootId"));
    if (mountId) {
      const files = fileServiceForRequest(c);
      const root = files.resolveRoot(mountId);
      return {
        dir: files.resolveDirectory(mountId, ""),
        mountId: root.mountId || root.id || mountId,
        mount: root,
      };
    }
    const dir = body?.dir || (c.req.query("dir") ? decodeURIComponent(c.req.query("dir")) : defaultDeskDir(engine));
    return { dir, mountId: null, mount: null };
  }

  function normalizeWorkbenchCoverTarget(body) {
    const raw = body?.target || body?.remoteContentRef || null;
    if (!raw) return null;
    if (typeof raw !== "object" || Array.isArray(raw)) {
      throw coverRouteError("target must be a workbench file target", "invalid_target", 400);
    }
    if (raw.kind !== "workbench-file" && raw.kind !== "mobile-workbench") {
      throw coverRouteError("target.kind must be workbench-file", "invalid_target", 400);
    }
    const mountId = typeof raw.mountId === "string" && raw.mountId.trim()
      ? raw.mountId.trim()
      : (typeof raw.rootId === "string" && raw.rootId.trim() ? raw.rootId.trim() : "default");
    return {
      kind: "workbench-file",
      mountId,
      rootId: typeof raw.rootId === "string" && raw.rootId.trim() ? raw.rootId.trim() : mountId,
      subdir: typeof raw.subdir === "string" ? raw.subdir : "",
      name: typeof raw.name === "string" ? raw.name : "",
    };
  }

  function resolveBeautifyMarkdownTarget(c, body) {
    try {
      const target = normalizeWorkbenchCoverTarget(body);
      if (target) {
        const resolved = fileServiceForRequest(c).writeFileTarget(target.mountId, target.subdir, target.name);
        const fileError = validateBeautifyMarkdownFilePath(resolved.target);
        if (fileError) return { error: fileError, status: 400 };
        return {
          filePath: resolved.target,
          target: {
            kind: "workbench-file",
            mountId: resolved.root?.mountId || resolved.root?.id || target.mountId,
            rootId: resolved.root?.id || target.rootId,
            subdir: target.subdir,
            name: resolved.filename,
          },
        };
      }

      const filePath = typeof body?.filePath === "string" ? body.filePath : "";
      if (!canUseLocalAbsolutePaths(c)) {
        return { error: "filePath requires local owner; use target for remote clients", status: 403 };
      }
      const fileError = validateBeautifyMarkdownFilePath(filePath);
      if (fileError) return { error: fileError, status: 400 };
      return { filePath, target: null };
    } catch (err) {
      if (err instanceof MountAwareFileError) {
        return { error: err.message, status: err.status };
      }
      return { error: err?.message || String(err), status: err?.status || 400 };
    }
  }

  function resolveLocalCoverImagePath(c, body) {
    const imageFilePath = typeof body?.imageFilePath === "string"
      ? body.imageFilePath
      : typeof body?.generatedFilePath === "string" ? body.generatedFilePath : "";
    if (!imageFilePath) return null;
    if (!canUseLocalAbsolutePaths(c)) {
      return { error: "imageFilePath requires local owner; upload image.contentBase64 for remote clients", status: 403 };
    }
    if (!path.isAbsolute(imageFilePath)) {
      return { error: "imageFilePath must be an absolute image file path", status: 400 };
    }
    return { filePath: imageFilePath, cleanup: null };
  }

  function writeUploadedCoverImage(body) {
    const image = body?.image && typeof body.image === "object" && !Array.isArray(body.image)
      ? body.image
      : null;
    const contentBase64 = typeof image?.contentBase64 === "string" ? image.contentBase64 : "";
    if (!contentBase64) return null;

    const base64 = contentBase64.includes(",") ? contentBase64.split(",").pop() : contentBase64;
    const buffer = Buffer.from(String(base64 || ""), "base64");
    if (buffer.byteLength === 0) {
      return { error: "image.contentBase64 is empty", status: 400 };
    }
    if (buffer.byteLength > MAX_COVER_UPLOAD_BYTES) {
      return { error: "image file too large", status: 413 };
    }

    const filename = typeof image.filename === "string" && image.filename.trim()
      ? image.filename.trim()
      : typeof image.name === "string" && image.name.trim() ? image.name.trim() : "cover.png";
    const ext = path.extname(filename).toLowerCase() || ".png";
    const uploadRoot = path.join(engine.hanakoHome || os.tmpdir(), "tmp", "markdown-cover-uploads");
    fs.mkdirSync(uploadRoot, { recursive: true });
    const tempDir = fs.mkdtempSync(path.join(uploadRoot, "cover-"));
    const filePath = path.join(tempDir, `upload-${crypto.randomBytes(4).toString("hex")}${ext}`);
    fs.writeFileSync(filePath, buffer);
    return {
      filePath,
      cleanup: () => fs.rmSync(tempDir, { recursive: true, force: true }),
    };
  }

  function coverImageFromRequest(c, body) {
    const local = resolveLocalCoverImagePath(c, body);
    if (local) return local;
    const uploaded = writeUploadedCoverImage(body);
    if (uploaded) return uploaded;
    return { error: "imageFilePath or image.contentBase64 is required", status: 400 };
  }

  function coverRouteError(message, code, status) {
    const err: any = new Error(message);
    err.code = code;
    err.status = status;
    return err;
  }

  function emitMarkdownCoverUpdated(targetInfo) {
    if (targetInfo.target) {
      emitAppEvent(engine, "markdown-cover-updated", { target: targetInfo.target });
    } else {
      emitAppEvent(engine, "markdown-cover-updated", { filePath: targetInfo.filePath });
    }
  }

  async function validateBeautifyGenerationAccess(body) {
    const status = await getBeautifyGenerationStatus(body?.executorAgentId || body?.agentId);
    if (!status.executorAgentId) return { error: "agent unavailable", status: 500, reason: "agent-unavailable" };
    if (!status.enabled) {
      const httpStatus = status.disabledReason === "beautify-disabled"
        ? 403
        : status.disabledReason === "beautify-plugin-unavailable" || status.disabledReason === "image-gen-unavailable"
          ? 404
          : 409;
      return {
        error: status.message || "beautify generation is unavailable",
        status: httpStatus,
        reason: status.disabledReason,
        settingsTarget: status.settingsTarget,
      };
    }
    const agent = engine.getAgent?.(status.executorAgentId);
    return { agent, agentId: status.executorAgentId };
  }

  return { engine, hub, findActivityEntry, emitActivityUpdate, emitActivityUpdates, buildBeautifyCoverPrompt, getBeautifyExecutorAgent, isBeautifyPluginAvailable, isBeautifyEnabled, beautifyAgentName, getImageGenerationRuntime, resolveDefaultImageModelStatus, getBeautifyGenerationStatus, validateBeautifyMarkdownFilePath, validateMarkdownCoverSystemAccess, canUseLocalAbsolutePaths, fileServiceForRequest, resolveWorkspaceRootFromRequest, normalizeWorkbenchCoverTarget, resolveBeautifyMarkdownTarget, resolveLocalCoverImagePath, writeUploadedCoverImage, coverImageFromRequest, coverRouteError, emitMarkdownCoverUpdated, validateBeautifyGenerationAccess };
}

export type DeskRouteContext = ReturnType<typeof createDeskRouteContext>;
