# MyTeacher 教育版 Hanako 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 以 `D:\openhanako-main` 为主基线，在保留 HanaAgent 原版核心能力的前提下，落地一个面向高等教育与计算机/AI 教学场景的 MyTeacher/Hanako 教育版实现。

**Architecture:** 保持原版单体工程骨架不拆分，继续复用 `core/ + lib/ + server/ + desktop/ + shared/` 主干；教育特化逻辑全部进入一个全权插件 `plugins/education-core/`，通过插件工具、EventBus、Session、Bridge、Workflow 与原版核心对接。存储以 `JSONL + facts.db` 为准，不新引入独立业务数据库。

**Tech Stack:** Electron、Node.js、TypeScript、React、Hono、WebSocket、better-sqlite3（`facts.db`）、JSON/JSONL、Hana Plugin Runtime / SDK / Components、Vitest。

---

## 0. 先决结论与边界锁定

- [ ] **锁定源码基线**：以 `D:\openhanako-main` 为主参考，因为其版本 `0.306.1` 与设计文档明确对齐；`D:\HanakoPro-main` 只作为增强实现参考，重点借鉴 `lib/memory/*`、`lib/bridge/*`、`desktop/src/react/*` 的成熟细节。
- [ ] **锁定文档真源**：`docs/20260610-012937-mini-hanako-design/FINAL-总结.md` 覆盖 `README.md` 与 `05-全局蓝图.md` 中仍残留的 `SQLite` 表述；实现时统一按 `JSONL + facts.db`。
- [ ] **锁定工程形态**：不新建“核心层 / 教育层”双仓或双入口，不把教育版做成二次框架；保持原版单体骨架，教育逻辑仅通过插件扩展。
- [ ] **锁定功能矩阵**：保留 35 个工具，产品层移除 `computer`；`automation` 保持启用，`beautify` / `dm` / `workflow` 继续默认关闭策略，必要时仅通过产品配置调整，不先重写工具治理系统。
- [ ] **锁定迭代顺序**：先完成“可运行基线 + 教育插件骨架 + 数据 / 事件契约”，再做教育算法，再做 Bridge 深化，最后做 UI 重塑；不要反过来先做 UI。
- [ ] **UI 位置备忘**：当前 HanaAgent/shadcn 预览里的 workflow 卡片、右侧小侧栏、设置抽屉和模块摆放只作为“复用原版结构”的阶段性验证位，不是最终 IA。后续学生画像、学习路径、评估、资源包、Bridge 状态等功能卡片补齐后，再统一重排主界面、侧栏、widget 与设置入口。
- [ ] **锁定插件承载边界**：education-core 的 UI/routes 只作为插件承载与数据出入口，画像、路径、评估、编排规则统一留在 lib/* 等领域实现内；当前阶段按单用户模型推进，学生通常就是当前用户本人。

## 1. 目标代码结构

### 1.1 工作区根目录（目标状态）

- [ ] `package.json`
- [ ] `core/`
- [ ] `lib/`
- [ ] `server/`
- [ ] `shared/`
- [ ] `desktop/`
- [ ] `plugins/`
- [ ] `packages/`
- [ ] `tests/`
- [ ] `scripts/`
- [ ] `build/`
- [ ] `cli/`
- [ ] `hub/`
- [ ] `docs/`（保留当前设计文档与本计划）

### 1.2 新增教育插件目录

- [ ] `plugins/education-core/manifest.json`
- [ ] `plugins/education-core/index.ts`
- [ ] `plugins/education-core/tools/analyze-student-profile.ts`
- [ ] `plugins/education-core/tools/plan-learning-path.ts`
- [ ] `plugins/education-core/tools/assess-learning.ts`
- [ ] `plugins/education-core/tools/orchestrate-learning-pack.ts`
- [ ] `plugins/education-core/lib/profile-store.ts`
- [ ] `plugins/education-core/lib/profile-extractor.ts`
- [ ] `plugins/education-core/lib/path-store.ts`
- [ ] `plugins/education-core/lib/path-planner.ts`
- [ ] `plugins/education-core/lib/assessment-store.ts`
- [ ] `plugins/education-core/lib/assessment-engine.ts`
- [ ] `plugins/education-core/lib/event-topics.ts`
- [ ] `plugins/education-core/lib/education-automation.ts`
- [ ] `plugins/education-core/lib/orchestration.ts`
- [ ] `plugins/education-core/routes/profile.ts`
- [ ] `plugins/education-core/routes/paths.ts`
- [ ] `plugins/education-core/routes/assessments.ts`
- [ ] `plugins/education-core/routes/health.ts`
- [ ] `plugins/education-core/skills/teaching-prompts/SKILL.md`

### 1.3 预计需要改动的核心文件

- [ ] `core/agent.ts`
- [ ] `core/engine.ts`
- [ ] `core/plugin-manager.ts`
- [ ] `shared/tool-categories.ts`
- [ ] `lib/tools/automation-tool.ts`
- [ ] `lib/desk/cron-store.ts`
- [ ] `lib/desk/cron-scheduler.ts`
- [ ] `server/routes/bridge.ts`
- [ ] `server/routes/channels.ts`
- [ ] `hub/channel-router.ts`
- [ ] `desktop/src/react/settings/tabs/BridgeTab.tsx`
- [ ] `desktop/src/react/settings/tabs/AgentTab.tsx`
- [ ] `desktop/src/react/settings/tabs/agent/AgentToolsSection.tsx`
- [ ] `desktop/src/react/components/PluginPageView.tsx`
- [ ] `desktop/src/react/stores/bridge-slice.ts`

## 2. 提权与外部依赖节点

- [ ] **依赖安装提权**：执行 `npm install`、原生模块编译、`better-sqlite3` / `node-pty` 安装失败时，立即申请提权，不在沙箱里反复绕过。
- [ ] **基线复制提权**：如果后续决定把 `D:\openhanako-main` 或 `D:\HanakoPro-main` 的文件批量同步到工作区外或系统目录，先申请提权；同步到当前工作区根目录通常无需额外提权。
- [ ] **Electron / 原生 Helper 提权**：运行 `npm run start:vite`、`npm run dist:win`、Windows sandbox helper / computer helper 构建时，如出现沙箱或系统权限失败，立即申请提权。
- [ ] **Bridge 联调提权**：微信 / QQ / 飞书登录、二维码弹窗、系统浏览器唤起、外部凭证写入属于显式审批节点，先申请再测。
- [ ] **非工作区写入提权**：任何写入 `D:\codex-workspace\myteacher` 之外路径的动作，都先申请提权。

## 3. 分阶段执行

### Task 1: 建立可运行的 MyTeacher 基线仓

**Files:**
- Create: `package.json`, `core/`, `lib/`, `server/`, `shared/`, `desktop/`, `plugins/`, `packages/`, `tests/`, `scripts/`, `build/`, `cli/`, `hub/`
- Modify: `docs/`（保留现有设计文档）
- Reference: `D:\openhanako-main\package.json`, `D:\openhanako-main\core\agent.ts`, `D:\openhanako-main\shared\tool-categories.ts`
- Test: `tests/tool-categories.test.ts`, `tests/plugin-runtime.test.ts`, `tests/session-jsonl-file.test.ts`

- [ ] 将 `D:\openhanako-main` 的源码同步到工作区根目录，保留当前 `docs/`，明确这是实施基线，而不是二次逆向对象。
- [ ] 运行 `npm install`。
Run: `npm install`
Expected: 依赖安装完成，无致命 `better-sqlite3` / `node-pty` 编译错误。

- [ ] 运行首轮静态校验与核心冒烟测试。
Run: `npm run typecheck`
Expected: TypeScript 校验通过。

- [ ] 运行基线测试，确认复制后的工作区可复现原版行为。
Run: `npm test -- tests/tool-categories.test.ts tests/plugin-runtime.test.ts tests/session-jsonl-file.test.ts`
Expected: 3 组测试全部通过。

- [ ] 提交一次“纯基线导入”提交，后续教育改造必须建立在这条干净起点上。
Commit: `chore: import openhanako v0.306.1 baseline into myteacher`

### Task 2: 落地教育版产品护栏，不动教育逻辑本体

**Files:**
- Modify: `core/agent.ts`, `shared/tool-categories.ts`, `desktop/src/react/settings/tabs/agent/AgentToolsSection.tsx`, `desktop/src/react/settings/tabs/BridgeTab.tsx`
- Create: `shared/product-profile.ts`
- Reference: `D:\openhanako-main\core\agent.ts`, `D:\openhanako-main\shared\tool-categories.ts`
- Test: `tests/tool-categories.test.ts`, `desktop/src/react/settings/tabs/agent/__tests__/AgentToolsSection.test.tsx`

- [ ] 新建产品侧配置文件 `shared/product-profile.ts`，把“教育版是否暴露 computer / 是否启用教育插件 / 默认 Bridge 平台集”收口成单点配置。
- [ ] 在 `core/agent.ts` 的 `getToolsSnapshot()` 路径加入产品配置判断，让教育版实例默认不把 `computer` 注入会话工具快照。
- [ ] 在 `shared/tool-categories.ts` 保持原工具分类常量结构不散，但增加教育版可用工具计算逻辑，避免后续每个前端页面各写一份 `if/else`。
- [ ] 在 Agent 设置页与 Bridge 设置页只保留教育版需要暴露的入口，先做“减法隐藏”，不提前做新 UI。

- [ ] 验证工具矩阵没有漂移。
Run: `npm test -- tests/tool-categories.test.ts desktop/src/react/settings/tabs/agent/__tests__/AgentToolsSection.test.tsx`
Expected: `computer` 不出现在教育版工具表面，其他 35 个工具维持原行为。

- [ ] 提交产品护栏提交。
Commit: `feat: add education edition product profile and tool gating`

### Task 3: 搭起教育插件骨架与运行时契约

**Files:**
- Create: `plugins/education-core/manifest.json`, `plugins/education-core/index.ts`, `plugins/education-core/tools/*.ts`, `plugins/education-core/routes/health.ts`
- Modify: `core/plugin-manager.ts`
- Reference: `D:\openhanako-main\examples\plugins\sdk-showcase\manifest.json`, `D:\openhanako-main\examples\plugins\sdk-showcase\index.js`, `D:\openhanako-main\packages\plugin-runtime\README.md`
- Test: `tests/plugin-runtime.test.ts`, `tests/plugin-routes.test.ts`, `tests/plugin-ui-capabilities.test.ts`

- [ ] 创建 `education-core` 全权插件，`manifest.json` 明确 `trust: "full-access"`，并声明后续需要的 `session`、`agent`、`model.sample`、`usage.read`、`bridge.send` 能力。
- [ ] 在 `index.ts` 实现插件生命周期入口，只做 3 件事：注册工具、注册 Bus handler、注册健康检查路由。
- [ ] 给每个教育工具先放空壳实现与稳定 schema，保证先锁定接口，再填充业务逻辑。
- [ ] 若原版插件加载阶段对新贡献类型有限制，仅在 `core/plugin-manager.ts` 做最小补丁，不把教育逻辑硬塞回核心。

- [ ] 运行插件层测试。
Run: `npm test -- tests/plugin-runtime.test.ts tests/plugin-routes.test.ts tests/plugin-ui-capabilities.test.ts`
Expected: 插件可加载、可注册工具、可暴露路由，且不会破坏原有插件系统。

- [ ] 提交插件骨架提交。
Commit: `feat: scaffold education-core full-access plugin`

### Task 4: 实现学生画像与记忆联动

**Files:**
- Create: `plugins/education-core/lib/profile-store.ts`, `plugins/education-core/lib/profile-extractor.ts`, `plugins/education-core/tools/analyze-student-profile.ts`
- Modify: `plugins/education-core/index.ts`, `core/agent.ts`
- Reference: `D:\openhanako-main\lib\memory\fact-store.ts`, `D:\openhanako-main\lib\memory\memory-ticker.ts`, `D:\HanakoPro-main\lib\memory\fact-store.js`, `D:\HanakoPro-main\lib\memory\compile.js`
- Test: `tests/fact-store-cjk-search.test.ts`, `tests/memory-ticker-orchestration.test.ts`, `tests/pinned-memory.test.ts`

- [ ] 约定画像持久化格式：结构化画像 JSON 放插件 `dataDir`，可检索画像摘要和关键特征同步写入 `facts.db` / pinned memory，不新增 `education.db`。
- [ ] 实现 `profile-store.ts`，负责读写 `students/<studentId>/profile.json` 与版本化快照。
- [ ] 若未来统一到数据库或统一业务存储，替换点限定在 `profile-store.ts`、`path-store.ts`、`assessment-store.ts` 等数据访问层；不得通过把业务逻辑挪进 `routes/*`、页面组件或 `core/*` 来完成统一。
- [ ] 实现 `profile-extractor.ts`，从会话文本、滚动摘要、测评结果中抽取至少 6 个稳定维度。
- [ ] 让 `analyze-student-profile` 工具返回“结构化画像 + 可写入事实摘要 + 需要 pin 的关键点”，由插件统一落盘。
- [ ] 在 `core/agent.ts` 只增加必要的回调桥，让插件能安全访问 `FactStore` / Session 上下文，不把业务规则写回 Agent 本体。

- [ ] 运行记忆相关回归。
Run: `npm test -- tests/fact-store-cjk-search.test.ts tests/memory-ticker-orchestration.test.ts tests/pinned-memory.test.ts`
Expected: CJK 检索、摘要流水线、置顶记忆都不被教育插件破坏。

- [ ] 提交画像系统提交。
Commit: `feat: add education profile extraction and fact sync`

### Task 5: 实现学习路径与评估模型

**Files:**
- Create: `plugins/education-core/lib/path-store.ts`, `plugins/education-core/lib/path-planner.ts`, `plugins/education-core/lib/assessment-store.ts`, `plugins/education-core/lib/assessment-engine.ts`, `plugins/education-core/tools/plan-learning-path.ts`, `plugins/education-core/tools/assess-learning.ts`
- Modify: `plugins/education-core/index.ts`
- Reference: `D:\openhanako-main\lib\tools\todo.ts`, `D:\openhanako-main\lib\tools\subagent-tool.ts`, `D:\openhanako-main\lib\tools\workflow-tool.ts`
- Test: `tests/subagent-tool.test.ts`, `tests/workflow-tool.test.ts`, `tests/session-summary.test.ts`

- [ ] 为学生路径和评估建立插件内数据目录：`students/<studentId>/paths/*.json`、`students/<studentId>/assessments/*.json`。
- [ ] `plan-learning-path` 负责把画像、目标课程、当前进度转换为可执行步骤，并同步成 `todo_write` 可消费的任务列表。
- [ ] `assess-learning` 负责收集练习 / 问答 / 代码结果，更新画像中的掌握度与易错点，再回写路径状态。
- [ ] 把路径与评估之间的依赖关系放进插件内部，不让 `todo_write` 直接承担业务状态机。

- [ ] 跑并发与任务编排回归。
Run: `npm test -- tests/subagent-tool.test.ts tests/workflow-tool.test.ts tests/session-summary.test.ts`
Expected: 路径规划与评估不会破坏 `subagent` / `workflow` / `session summary` 现有行为。

- [ ] 提交路径与评估提交。
Commit: `feat: add learning path planner and assessment engine`

### Task 6: 让 automation 在教育版具备事件驱动能力

**Files:**
- Create: `plugins/education-core/lib/event-topics.ts`, `plugins/education-core/lib/education-automation.ts`
- Modify: `plugins/education-core/index.ts`, `lib/tools/automation-tool.ts`, `lib/desk/cron-store.ts`, `lib/desk/cron-scheduler.ts`
- Reference: `D:\openhanako-main\lib\tools\automation-tool.ts`, `D:\openhanako-main\lib\desk\cron-store.ts`, `D:\openhanako-main\packages\plugin-runtime\README.md`
- Test: `tests/automation-tool.test.ts`, `tests/workflow-integration.test.ts`, `tests/session-coordinator-deferred-delivery.test.ts`

- [ ] 优先走插件 EventBus：定义 `education.profile.updated`、`education.assessment.done`、`education.resource_pack.ready` 等事件主题。
- [ ] 在插件内实现事件订阅器，把事件触发转换成“创建后台 Agent run”或“推送 todo / notify”的明确动作。
- [ ] 仅当插件 EventBus 无法满足持久化调度需求时，才对 `automation-tool.ts` / `cron-store.ts` 增加最小补丁，使 job 数据支持 `trigger.kind = "event"`。
- [ ] 保持原时间驱动 `at/every/cron` 语义不回归，事件驱动只是教育版增量能力，不重写原 scheduler。

- [ ] 运行 automation 回归。
Run: `npm test -- tests/automation-tool.test.ts tests/workflow-integration.test.ts tests/session-coordinator-deferred-delivery.test.ts`
Expected: 时间驱动继续可用，事件驱动新增通过测试，且 suggestion card 行为不变。

- [ ] 提交双驱动 automation 提交。
Commit: `feat: add education event-driven automation bridge`

### Task 7: 实现多智能体资源编排与 Bridge 交付

**Files:**
- Create: `plugins/education-core/lib/orchestration.ts`, `plugins/education-core/tools/orchestrate-learning-pack.ts`
- Modify: `server/routes/bridge.ts`, `server/routes/channels.ts`, `hub/channel-router.ts`, `plugins/education-core/index.ts`
- Reference: `D:\openhanako-main\lib\tools\subagent-tool.ts`, `D:\openhanako-main\lib\tools\workflow-tool.ts`, `D:\openhanako-main\server\routes\bridge.ts`, `D:\openhanako-main\hub\channel-router.ts`, `D:\HanakoPro-main\lib\bridge\*.js`
- Test: `tests/bridge-handle-message.test.ts`, `tests/bridge-route-sessions.test.ts`, `tests/channel-router-trigger.test.ts`, `tests/workflow-tool.test.ts`

- [ ] 让 `orchestrate-learning-pack` 统一编排教案、练习、案例、导图、视频脚本等子任务，优先复用 `subagent`，复杂场景再接 `workflow`。
- [ ] 输出物统一走 `stage_files`，不要让每个子 agent 自己决定交付协议。
- [ ] Bridge 路由保持“原版方案优先”：默认主 agent 直通，只有明确进入教育频道群聊时才转 `channel`。
- [ ] 用 `notify` 做主动交付提醒，用 `Bridge` 做外部同步，不把外部平台适配逻辑写进教育业务函数。
- [ ] **后续收敛备忘**：当前 Task 7 已把“未拿到 staged SessionFile 的后台 subagent/workflow 运行”标为 `pending_artifacts`，避免误报 ready。下一轮需要接入后台任务完成事件 / deferred result，收集真实产物后再二次 stage、notify、bridgeSync。

- [ ] 运行 Bridge / Channel / Workflow 联调测试。
Run: `npm test -- tests/bridge-handle-message.test.ts tests/bridge-route-sessions.test.ts tests/channel-router-trigger.test.ts tests/workflow-tool.test.ts`
Expected: 外部消息可进入教育 Agent，资源包可通过 SessionFile 与 Bridge 正常交付。

- [ ] 提交资源编排与 Bridge 提交。
Commit: `feat: add education orchestration and bridge delivery`

### Task 8: 补齐教育版 UI，而不是提前改空壳

**Files:**
- Create: `plugins/education-core/routes/profile.ts`, `plugins/education-core/routes/paths.ts`, `plugins/education-core/routes/assessments.ts`
- Modify: `desktop/src/react/components/PluginPageView.tsx`, `desktop/src/react/stores/bridge-slice.ts`, `desktop/src/react/settings/tabs/AgentTab.tsx`, `desktop/src/react/settings/tabs/BridgeTab.tsx`
- Reference: `D:\openhanako-main\examples\plugins\sdk-showcase\routes\page.js`, `D:\openhanako-main\desktop\src\react\components\PluginPageView.tsx`, `D:\HanakoPro-main\desktop\src\react\stores\bridge-slice.ts`
- Test: `tests/plugin-ui-contributions.test.ts`, `desktop/src/react/__tests__/components/PluginPageView.test.tsx`, `desktop/src/react/__tests__/stores/bridge-slice.test.ts`

- [ ] 先用插件页面承载“学生画像 / 路径 / 评估”界面，避免第一轮就侵入主聊天页。
- [ ] 将 UI 数据全部从插件路由拉取，前端只做展示与交互分发，不直接碰插件数据目录，也不在 routes / 页面内承载画像、路径、评估规则。
- [ ] 如果教育版最终需要常驻卡片或侧栏入口，再在第二轮把页面能力下沉到 `widget` 或主界面组件。
- [ ] 不把当前预览中的卡片/模块位置当作定稿；它们只是 workflow 复用与原版主题迁移的审核样例。等其他功能卡片进入后，再基于完整信息架构统一调整布局、优先级和视觉密度。

- [ ] 跑前端插件贡献测试。
Run: `npm test -- tests/plugin-ui-contributions.test.ts desktop/src/react/__tests__/components/PluginPageView.test.tsx desktop/src/react/__tests__/stores/bridge-slice.test.ts`
Expected: 插件页面可见、Bridge 状态同步不回归、主界面不被教育页阻塞。

- [ ] 提交 UI 集成提交。
Commit: `feat: add education plugin pages for profile path and assessment`

### Task 9: 收口验证、迁移说明与打包发布

**Files:**
- Create: `docs/migrations/education-edition.md`, `docs/testing/education-smoke-checklist.md`
- Modify: `package.json`, `build/*`, `scripts/*`
- Test: `tests/bridge-*.test.ts`, `tests/plugin-*.test.ts`, `tests/memory-*.test.ts`, `tests/workflow-*.test.ts`

- [ ] 补一份迁移文档，说明从 `openhanako` 基线切到教育版时哪些目录新增、哪些入口隐藏、哪些配置要补。
- [ ] 建立教育版冒烟清单：新建 Agent、开记忆、分析画像、生成路径、触发 automation、Bridge 发消息、交付资源包。
- [ ] 在打包前跑一次分层测试矩阵：memory / plugin / bridge / workflow / desktop settings。
Run: `npm test`
Expected: 全量测试通过。

- [ ] 本地起应用做人工验收。
Run: `npm run start:vite`
Expected: Electron 启动，插件加载正常，教育主链路可手工走通。

- [ ] 输出首版发布候选并记录已知限制。
Commit: `chore: prepare education edition release candidate`

## 4. 参考文件映射

- [ ] **原版工具治理**：`D:\openhanako-main\shared\tool-categories.ts`
- [ ] **原版工具注册主线**：`D:\openhanako-main\core\agent.ts`
- [ ] **原版插件加载器**：`D:\openhanako-main\core\plugin-manager.ts`
- [ ] **原版 automation**：`D:\openhanako-main\lib\tools\automation-tool.ts`
- [ ] **原版定时调度**：`D:\openhanako-main\lib\desk\cron-store.ts`、`D:\openhanako-main\lib\desk\cron-scheduler.ts`
- [ ] **原版记忆与 facts.db**：`D:\openhanako-main\lib\memory\fact-store.ts`、`D:\openhanako-main\lib\memory\memory-ticker.ts`、`D:\openhanako-main\lib\memory\compile.ts`
- [ ] **原版 Bridge / Channel**：`D:\openhanako-main\server\routes\bridge.ts`、`D:\openhanako-main\server\routes\channels.ts`、`D:\openhanako-main\hub\channel-router.ts`
- [ ] **插件运行时能力**：`D:\openhanako-main\packages\plugin-runtime\README.md`
- [ ] **插件示例骨架**：`D:\openhanako-main\examples\plugins\sdk-showcase\*`
- [ ] **HanakoPro 记忆细节参考**：`D:\HanakoPro-main\lib\memory\fact-store.js`、`D:\HanakoPro-main\lib\memory\compile.js`
- [ ] **HanakoPro Bridge 细节参考**：`D:\HanakoPro-main\lib\bridge\*.js`

## 5. 自检结论

- [ ] **覆盖性**：本计划覆盖了 `FINAL-总结.md` 中全部 P0 / P1 缺口：教育逻辑、automation 双驱动、Bridge、UI 改造、工程切入。
- [ ] **一致性**：已显式纠正文档中的存储冲突，执行时一律以 `JSONL + facts.db` 为准。
- [ ] **可执行性**：计划先建基线，再做插件，再做算法与交付，避免“文档先说全都要、工程落地无起点”的典型失控。
- [ ] **范围控制**：这是一个**总实施计划**，不是单个子系统的逐行施工单；正式编码前，应优先为 Task 3、Task 4、Task 6 分别展开更细的 TDD 任务计划。
