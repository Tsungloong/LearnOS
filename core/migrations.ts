
import { createModuleLogger } from "../lib/debug-log.ts";
import {
  cleanDanglingProviderRefs,
  migrateBridgeToPerAgent,
  migrateSubagentExecutorMetadata,
} from "./migrations/foundation.ts";
import {
  migrateWorkspaceToPerAgent,
  migrateModelRefsToCompositeKey,
  migrateChannelsToGlobalDefaultOff,
  migrateVisionToImage,
  repairPostMigrationModelRefs,
  migrateBridgeReadOnlyToGlobal,
  migrateHeartbeatDefaultExplicitOff,
  migrateBeautifyDefaultExplicitOff,
  migrateWorkflowDefaultExplicitOff,
  migrateMiniMaxTokenPlanAnthropicEndpoint,
} from "./migrations/model-settings.ts";
import {
  cleanupSummarizerCompilerRemnants,
  backfillLegacySessionFiles,
  normalizeRecentLegacyCompatibilityState,
  migrateLearnedSkillsToGlobalSkillPool,
  migrateAgentPhoneRuntimeOutOfProjection,
} from "./migrations/skills-cleanup.ts";
import {
  repairCronJobModelRefs,
  migrateCronJobsToAutomationReadModel,
  migrateDirectNotifyAutomationsToAgentRuns,
  repairAutomationOwnershipAfterAgentRunConsolidation,
} from "./migrations/automations.ts";
import {
  migrateGeminiOpenAICompatToNative,
  repairLegacySessionSidecarThinkingLevels,
  migrateVideoCapabilityProjection,
  migrateBridgeSessionKeysToAgentScoped,
  migratePiInputSchemaVideoCompat,
  refreshVideoCapabilityProjection,
} from "./migrations/media-bridge.ts";
import {
  migrateLocalIdentityRegistries,
  migrateStudioIdentityRegistries,
  migrateRemoteAccessFoundationRegistries,
  migrateDurableSubagentRunRegistry,
  migrateSubagentThreadRegistry,
  migrateSubagentDirectThreadSemantics,
} from "./migrations/registries-subagents.ts";
import {
  migrateLegacyApiKeyAuthEntriesToProviders,
  migrateChannelPhoneSettingsDefaults,
  removeAgentPhoneReplyInstructions,
  migrateChannelPhoneGuardLimitDefaults,
  migrateChannelPhoneProactiveDefaults,
} from "./migrations/channel-phone.ts";
import {
  migrateSessionPermissionModeSidecars,
  migrateIdentityUserNamePlaceholders,
} from "./migrations/session-metadata.ts";
const moduleLog = createModuleLogger("migrations");
// ── 迁移表 ──────────────────────────────────────────────────────────────────

const migrations = {
  // #356: 清理悬空 provider 引用（agent config + preferences）
  1: cleanDanglingProviderRefs,
  // bridge 配置从全局 preferences 迁移到各 agent 的 config.yaml
  2: migrateBridgeToPerAgent,
  // workspace (home_folder) 从全局 preferences 迁移到主 agent config.yaml
  3: migrateWorkspaceToPerAgent,
  // subagent executor metadata 显式化，避免历史回放依赖目录推断
  4: migrateSubagentExecutorMetadata,
  // models.* 字段全量迁移到 {id, provider} 复合键对象；
  // 裸 id / "provider/id" 字符串统一归一化
  5: migrateModelRefsToCompositeKey,
  // channels.enabled 从 agent scope 错位位置迁到 global preferences；
  // 尊重老用户显式意图：任一 agent 显式 true → 保留开，否则默认关
  6: migrateChannelsToGlobalDefaultOff,
  // 模型能力字段 vision → image 全量重命名（added-models.yaml + agent config.yaml）
  // 配合 core/model-sync.js 和 core/provider-registry.js 的读时兼容形成双保险
  7: migrateVisionToImage,
  // 修复 migration #5 之后仍有入口把 models.* 写回旧字符串格式的问题
  8: repairPostMigrationModelRefs,
  // bridge.readOnly 从 agent scope 收敛回全局 preferences
  9: migrateBridgeReadOnlyToGlobal,
  // summarizer / compiler 角色从未接通业务，删除 preferences 与 agent config 里的残留字段
  10: cleanupSummarizerCompilerRemnants,
  // cron job 的 model 字段补齐为 {id, provider}，修复旧任务只保存裸 id 的问题
  11: repairCronJobModelRefs,
  // 老 session 的文件引用补齐到 session file sidecar；作为最后一步，不重写历史 JSONL
  12: backfillLegacySessionFiles,
  // 最近版本把默认值和 provider 校验收紧后，对旧磁盘数据做一次显式化修补
  13: normalizeRecentLegacyCompatibilityState,
  // Gemini 3 工具调用需要 native Google 协议保留 thoughtSignature
  14: migrateGeminiOpenAICompatToNative,
  // 旧 prompt snapshot 会话里无法证明 xhigh 支持的记录显式降级为 high
  15: repairLegacySessionSidecarThinkingLevels,
  // 视频能力进入 model.input 后，修补老的模型投影和残留 override
  16: migrateVideoCapabilityProjection,
  // bridge sessionKey 引入 @agentId 后，修补旧 index 中无 agent 维度的 key
  17: migrateBridgeSessionKeysToAgentScoped,
  // Studio 基础身份：为旧 HANA_HOME 补齐 server / legacy owner / default Studio registry
  18: migrateLocalIdentityRegistries,
  // API-key provider 凭证真相源迁移：auth.json → added-models.yaml
  19: migrateLegacyApiKeyAuthEntriesToProviders,
  // Pi SDK 0.70+ 严格限制 model.input，只允许 text/image；Hana 视频能力迁入 compat
  20: migratePiInputSchemaVideoCompat,
  // 刷新高确定性视频模型能力；补齐已升级用户 models.json 里的 Hana compat
  21: refreshVideoCapabilityProjection,
  // 频道 phone 设置显式化：主动提醒默认 31 分钟，模型覆写默认关闭
  22: migrateChannelPhoneSettingsDefaults,
  // 删除本轮开发期间加入但已废弃的自由文本回复范围设置
  23: removeAgentPhoneReplyInstructions,
  // 频道 phone 轮次 guard limit 显式化，默认按成员数 × 12
  24: migrateChannelPhoneGuardLimitDefaults,
  // 频道主动发起开关显式化，旧频道保持开启
  25: migrateChannelPhoneProactiveDefaults,
  // Space → Studio：把已落过盘的 spaces.json 迁出为 studios.json
  26: migrateStudioIdentityRegistries,
  // 远程访问 UI 前地基：补齐设备、网络和挂载空 registry
  27: migrateRemoteAccessFoundationRegistries,
  // subagent 子会话长期映射：把临时 deferred 队列里的历史事实迁入 durable registry
  28: migrateDurableSubagentRunRegistry,
  // 巡检显式 opt-in：历史缺省值统一落盘为 false，避免旧配置被运行时当成开启
  29: migrateHeartbeatDefaultExplicitOff,
  // cron → automation read model：补齐 trigger / executor / createdBy，保留旧字段兼容
  30: migrateCronJobsToAutomationReadModel,
  // learned-skills 收敛进全局 skill pool，并只为来源 agent 默认启用
  31: migrateLearnedSkillsToGlobalSkillPool,
  // Agent Phone runtime 状态从 projection 迁入独立 sidecar
  32: migrateAgentPhoneRuntimeOutOfProjection,
  // 小花美术默认显式关闭；旧 Agent 配置只有用户手动开启后才可用
  33: migrateBeautifyDefaultExplicitOff,
  // workflow 默认显式关闭：从全局设置页开关迁移为 per-agent 工具开关后，老 agent 补 disabled
  34: migrateWorkflowDefaultExplicitOff,
  // MiniMax Token Plan 官方入口迁到 Anthropic-compatible endpoint，但保留独立 provider 边界
  35: migrateMiniMaxTokenPlanAnthropicEndpoint,
  // subagent thread/run 分层：从旧 run/reusable 账本迁出显式 thread registry
  36: migrateSubagentThreadRegistry,
  // subagent direct instance：旧 ephemeral/reusable kind 归一为 direct，instance 变成展示 label
  37: migrateSubagentDirectThreadSemantics,
  // automation 执行模型收敛：旧 direct notify 显式改写为 Agent Run
  38: migrateDirectNotifyAutomationsToAgentRuns,
  // automation 归属修复：所有可运行任务必须能确定执行 Agent；旧 plugin/direct 执行器收敛为 Agent Run
  39: repairAutomationOwnershipAfterAgentRunConsolidation,
  // session permission mode 收敛：旧 sidecar 的 planMode/accessMode 补齐 canonical permissionMode
  40: migrateSessionPermissionModeSidecars,
  // identity 首启种子曾把 {{userName}} 写成空串，修回动态用户名占位符
  41: migrateIdentityUserNamePlaceholders,
};
// ── Runner ──────────────────────────────────────────────────────────────────

/**
 * @param {object} ctx
 * @param {string}   ctx.hanakoHome
 * @param {string}   ctx.agentsDir
 * @param {import('./preferences-manager.ts').PreferencesManager} ctx.prefs
 * @param {import('./provider-registry.ts').ProviderRegistry}     ctx.providerRegistry
 * @param {Function} ctx.log
 */
export function runMigrations(ctx) {
  const { prefs, log } = ctx;
  const preferences = prefs.getPreferences();
  const currentVersion = preferences._dataVersion || 0;

  const pending = Object.keys(migrations)
    .map(Number)
    .filter(v => v > currentVersion)
    .sort((a, b) => a - b);

  if (!pending.length) return;

  log(`[migrations] _dataVersion=${currentVersion}，待执行 ${pending.length} 条迁移`);

  for (const v of pending) {
    try {
      migrations[v](ctx);
      log(`[migrations] #${v} 完成`);
    } catch (err) {
      moduleLog.error(`#${v} 失败: ${err.message}`);
      // 失败则停在当前版本，不继续后续迁移
      break;
    }
    // 每跑完一条就持久化版本号，防止中途崩溃导致重跑已成功的迁移
    const fresh = prefs.getPreferences();
    fresh._dataVersion = v;
    prefs.savePreferences(fresh);
  }
}
