# P4 器官移植方案 — LearnOS 独立宣言（技术实施计划）

> 2026-07-04 · 主管（Fable 5）定稿 · 状态：待用户审批（HARD STOP）
> 前置条件已满足：P0-P3 + BE-L2 全绿（教育矩阵 752 / 前端 1546 / typecheck 0 / build ✅），品牌残留守门员测试就位。

## 0. 目标与不做的事

**目标**：完成"独立宣言"的四个技术动作——版本纪元、人格换心、身份署名、器官处置——使 LearnOS 从"openhanako 改名版"变为独立产品。

**明确不做**（本期范围外）：
- 不做 L3 协议键改名（HANA_HOME/hana_session/X-Hana-* 继续双读兼容，守门员测试白名单已固化）
- 不做 Vue/SQLite 等技术栈更换
- 不合并上游任何 UI 层代码

## 1. 关键核查事实（方案依据）

| 事实 | 证据 | 对方案的影响 |
|------|------|-------------|
| 默认人格 fallback 是 hanako | core/agent.ts 5 处 `yuan \|\| "hanako"`；core/first-run.ts `DEFAULT_AGENT_YUAN="hanako"` | 换心的核心改动点，集中且可控 |
| ishiki-templates 只有 3 个上游人格（hanako/butter/ming×中英） | lib/ishiki-templates/ | 教学人格不在核心，主次颠倒 |
| 七角色模板文件完整（6 件套齐全） | plugins/education-core/agent-templates/heng 等 7 目录 | 升格素材现成 |
| **engine 构造级耦合 Channel/Bridge**（直接 new，非可选注入） | core/engine.ts:330/420 | ⛔ 构建期切除 bridge/channels 成本高风险大 → 降级为"运行时禁用" |
| diary 路由独立、依赖浅 | server/routes/diary.ts + engine.writeDiary | 可安全做构建/注册级切除 |
| ProductProfile 机制已就位 | shared/product-profile.ts LEARNOS_PRODUCT_PROFILE.hiddenLegacySurfaces | 器官处置的现成开关载体 |
| 版本 0.312.20 / author liliMozi | package.json:3,11 | 纪元重置 + 署名独立的对象 |

## 2. 四个手术（按风险从低到高排序实施）

### 手术 A：版本纪元 + 身份署名（低风险，纯元数据）
1. `package.json`：version → `1.0.0-beta.1`；author/maintainer → 你的署名（**需要你提供：姓名/邮箱/GitHub ID**，暂用 `Tsungloong/LearnOS` 占位）
2. [NEW] `NOTICE`：Apache-2.0 规范致谢——"Based on openhanako (© liliMozi, Apache-2.0)，fork 于 2026-06-20，自 v1.0.0 起独立演进"
3. [NEW] `CHANGELOG.md`：从 1.0.0-beta.1 起笔，首条即"独立宣言"，附 P0-P3 成果摘要
4. README 顶部加独立声明段（保留致谢链接）
- 验证：typecheck + 打包元数据检查 + 残留守门员测试

### 手术 B：人格换心（中风险，改默认行为）
把"出生即社交助手"改为"出生即教育导师"：
1. **新默认人格 `tutor`**：[NEW] `lib/ishiki-templates/tutor.md` + `en/tutor.md`——以七角色中的"衡"（评估纠错，最接近主导师定位）为基底改写为 LearnOS 主导师人格（我出人格文案稿，Codex 落文件）
2. **fallback 切换**：core/agent.ts 5 处 + core/first-run.ts 的 `"hanako"` → `"tutor"`；`LEGACY_DEFAULT_AGENT_ID` 保留 hanako 用于旧数据迁移识别
3. **旧人格降级不删除**：hanako/butter/ming 模板文件保留（旧配置显式指定 `yuan: "hanako"` 时仍可用——协议兼容红线）
4. **七角色升格**：education-core 的 7 套 agent-templates 在 first-run 时安装到 `{home}/agents/`（复用 first-run.ts 现有安装机制），教学团队从"插件资源"变为"出厂内容"
- 风险与缓解：旧用户配置显式 yuan 不受影响（只改 fallback）；first-run 测试 + 教育矩阵全跑
- 验证：typecheck + `npx vitest run tests/*first-run*` + 教育矩阵 + 手工冒烟（删 home 冷启动看默认人格）

### 手术 C：器官处置（中风险，分三级——基于耦合度核查结论）
| 级别 | 对象 | 处置 | 理由 |
|------|------|------|------|
| C-1 注册级切除 | diary 路由 + engine.writeDiary 引用 | server 路由注册处按 ProductProfile 条件跳过；writeDiary 改 no-op 并留 deprecation 日志 | 依赖浅，可真切 |
| C-2 运行时禁用 | bridge/channels/dm/character-cards 路由注册 | 同样按 `ACTIVE_PRODUCT_PROFILE.hiddenLegacySurfaces` 条件跳过注册（**不是构建期删除**）；对应 manager 保留实例化（engine 构造级耦合，动它伤筋动骨） | 核查证明构建期切除代价过高，收益（几百 KB）不值风险 |
| C-3 维持现状 | ChannelManager/BridgeSessionManager 类本身 | 不动 | engine.ts:330/420 直接 new；解耦留给未来独立任务 |
- 新增 env 逃生口：`LEARNOS_SHOW_LEGACY_SURFACES=1` 恢复注册（调试用，沿用 L1-9 已设计的机制）
- 验证：路由注册测试（隐藏面 404、逃生口恢复）+ 全量 test + 教育矩阵

### 手术 D：构建裁剪评估报告（零风险，只调研不动刀）
原计划的"构建期排除"经核查降级为调研任务：Codex 产出一份 electron-builder/vite 构建体积分析（legacy 模块占比、真实可省体积、切除路径与工时评估），作为未来是否值得做 engine 解耦的决策依据。**本期不实施。**

## 3. 实施编排（分工照旧：Codex 实施，我审卡+验收）

```
批次1（并行）: 手术A（元数据） + 手术D（调研报告）     — 1 张任务卡
批次2:        手术B（人格换心，我先出 tutor 人格文案稿） — 1 张任务卡
批次3:        手术C（器官处置 C-1/C-2）               — 1 张任务卡
每批次: Codex 交卷 → 我 diff 审查 → 四条基线 + 教育矩阵全绿 → 下一批
```

红线（写进每张卡）：server/http/** 与鉴权禁触；shared/learnos-*.ts 契约不改；守门员白名单不得放宽；hanako 模板文件不删（协议兼容）；美术不涉及。

## 4. 验收标准（P4 整体）

1. 冷启动（全新 home）：默认人格是 LearnOS 导师，agents 目录出厂含七角色
2. `/api/*` 下 diary/bridge/channels/dm/character-cards 全部 404（env 逃生口可恢复）
3. package.json 版本 1.0.0-beta.1、署名独立；NOTICE/CHANGELOG 存在且合规
4. 旧配置（显式 yuan:"hanako"）行为不变——迁移零破坏
5. 四条基线 + 教育矩阵 752 + 守门员测试全绿

## 5. Open Questions（已裁决 · 2026-07-06 用户批复）

- **Q1 署名**：✅ 维持 `"users"`（用户选择匿名占位署名，手术 A 不再改动）
- **Q2 主导师人格**：✅ 定名「衡」（Heng），人格文案见 P4_TUTOR_PERSONA.md，tutor 模板已落地

## 6. 批次 2+3 合并卡 · 主管裁决（2026-07-06）

用户已批准 P4 并选择"续完剩余部分"。现状核查：手术 A/D 已落地；手术 B 已完成 first-run 默认切换（`DEFAULT_AGENT_YUAN="tutor"`）、agent-manager 创建路径切换、tutor 模板（中英）落文件；手术 C 未动（五处路由仍无条件注册）。剩余工作量小，批次 2 与批次 3 合并为一张卡。

**裁决 R1（fallback 分类规则）**：决定"实际加载哪个人格模板/行为"的 fallback → 换 `"tutor"`（即 core/agent.ts 5 处）；纯展示、迁移识别、配置修复路径的 fallback（core/agent-manager.ts 读路径、core/yuan-registry.ts、core/llm-utils.ts 花子映射、LEGACY_DEFAULT_AGENT_ID）→ 保持 `"hanako"`。实施者须对每个含 hanako fallback 的位置提交分类表。

**裁决 R2（bridge 自启动）**：C-2 除路由注册外，`server/index.ts:1091` 的 `startBridgeManager({ autoStart: true })` 在 bridge 面隐藏时一并跳过——路由 404 但后台继续连外部平台是不一致状态。函数本体与 bridgeManagerRef 保留，逃生口 env 可恢复。

**裁决 R3（可测性收口）**：五处条件注册收进一个可测函数（如 `registerLegacyApiRoutes`），测试注入 stub 断言注册与否，避免测试整启 `server/index.ts` 顶层副作用。

**裁决 R4（writeDiary no-op 语义）**：隐藏时不落盘、记一条 deprecation 日志、返回形状保持调用方不炸；env 逃生口恢复原行为。

## 7. 批次 4 · 前端隐藏面兼容收口 · 主管裁决（2026-07-06）

对抗性审查（68/100，NEEDS_IMPROVEMENT）确认后端隐藏干净，但渲染层仍有 6 处会主动调用隐藏端点的代码。批次 4 收口，主管兼任前端设计把关。

**裁决 R5（前端隐藏策略）**：以 server-identity 下发的 `product.hiddenLegacySurfaces` 为唯一事实来源（single source of truth），渲染层扩展 `ServerIdentity` 类型消费之，提供统一 helper。隐藏面的处理是**彻底不存在**，不是禁用置灰：
- 隐藏面的探测/轮询/预取一律条件跳过（不发请求，而非发了再吞 404）
- 隐藏面的命令/入口从菜单与设置中**移除**（不出现在 slash 菜单、设置 tab、overlay 选项里），不留禁用态幽灵按钮、不留布局空洞
- 不允许任何因隐藏面产生的错误 toast / console error / 启动日志噪音
- env 逃生口恢复时上述入口全部自然回归（由同一 helper 驱动，零特判散落）

**裁决 R6（writeDiary 契约误报）**：对抗性审查所提"diary 路由序列化形状不匹配"不修——隐藏时路由未注册，形状不会外泄；env=1 时 writeDiary 走原逻辑。维持现状。

**裁决 R7（展示 fallback）**：agent-manager/yuan-registry 等展示与修复路径维持 `"hanako"`（R1 既定），desktop AgentTab:65 的展示 fallback 同理维持，不纳入批次 4。
