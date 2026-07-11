# Claude / CCG 工作交接

> **2026-07-10 模式变更（最新，优先于下文旧约束）**
> 使用者已恢复任务并切换为 **Sol（Codex）主导模式**：
> - **Sol**（Codex，经 codeagent-wrapper CLI）担任项目主导：自行制定并落实执行方案；负责实现、测试执行、代码审查与验收。
> - **Claude** 的角色是战略家、创意总监、前端设计师：只提供产品战略、设计意图与创意方向、前端体验规范（见同目录 `design-brief.md`）。Claude 不写执行计划、不做测试、不做验收。
> - 每完成一个小阶段即停止，由使用者打开 Codex Desktop 做可视化审核，通过后才推进下一阶段。
> - 与 Sol 的协作沟通使用英文；面向使用者的报告使用中文。
> - 本条取代下文 §1 中第 4、5、6 条（"主代理负责实现/测试/验收"与"Fable 只给建议"的分工描述）。§1 其余约束（第一性原则判断、先最小 Demo、不调用 Antigravity）继续有效。
> - 协作契约见 `codex-lead-plan.md`，设计意图见 `design-brief.md`；AGENTS.md 已不在仓库根目录，该旧指引作废。

## 0. 当前状态

- **用户明确要求暂停**。在用户重新唤起 CCG 前，不要继续实现、验收、提交或归档。
- Task 仍是 `in_progress`，当前阶段是 `review`，绝不能报告已完成。
- 分支：`feat/p2-dynamic-teaching-workflow`。
- 开发服务已停止；核对时 `5173`–`5175` 没有本 Demo 的监听端口。
- 浏览器页已 finalize；没有需要延续的活动浏览器会话。
- 尚未 commit，也尚未按 CCG 归档。

## 1. 用户的执行约束（恢复后继续遵守）

1. 每次实行前先做第一性原则判断。
2. 先完成最小可验证 Demo，再逐步扩写，长期目标才是项目完全迭代。
3. **不要调用 Antigravity**。
4. Fable 5 只可给少量规划建议，不承担主体工作、实现或验收；本环境当时没有可调用的 Fable 工具，因此没有伪造调用结果。
5. 主代理负责前后端实现、测试、代码审查和最终验收。
6. 最终验收必须由主代理操作真实 UI 并保存截图；只跑自动化测试不算完成。
7. 当前用户要用 Claude 唤起 CCG 后再继续，所以本交接之后先等待用户明确恢复。

## 2. 本轮第一性原则结论

最小 Demo 要证明的不是“功能很多”，而是这条真实价值链：

`导入可信材料 → 材料真实解析为 ready → 自动选中 → 对话入口解锁 → 仅在来源上下文成功注入后发送 → 回答引用可核验`

失效边界必须诚实：没有模型、WebSocket、session、检索结果或事件总线时，必须 fail-closed；保留用户输入，不创建假的 optimistic 消息，不假装已经发送。

## 3. 已完成的实现

### 对话发送前置校验

- `desktop/src/react/components/InputArea.tsx`
  - 解析完整的 `LearnOSTurnSourceContext`，不再只取 refs。
  - 没有当前模型时直接给中文提示并停止。
  - WebSocket 不存在或未 OPEN 时停止。
  - 有已选来源时先调用 `/learnos/turn`；只有 `sourceContext.injected === true` 且 refs 非空才继续。
  - `empty_results`、`no_session_path`、`bus_unavailable`、`no_ready_sources`、API 失败都停止发送并保留输入。
  - 只有前置检查成功后才清空输入/附件、创建 optimistic message 并走 WebSocket。
  - 已修正 `docContextAttached`，不会在失败预检时被过早清空。

### 来源选择恢复

- `desktop/src/react/stores/education-slice.ts`
  - localStorage key：`learnos-selected-source-ids-v1`。
  - 安全 try/catch，storage 不可用时退化为内存状态。
  - 重新载入来源列表时优先保留当前仍为 ready 的选择，其次恢复持久化的 ready 来源。
  - 没有有效历史记录时，只默认选择最新一份 ready 来源。
  - pending/error 不会被选中；删除、失效、toggle 会同步清理持久化状态。

### 诚实 UI 文案

- `LearnOSWorkspace.tsx`：中文团队/返回文案；锁定门为“先添加一份可信材料”；sidecar 按钮为“教学依据”。
- `LearnOSSourcesPanel.tsx`：使用“学习材料 / 导入 / 已导入材料”，显示选择数量，移除装饰 glare 和内部 Grounding 术语。
- `LearnOSSidecarPanel.tsx`：改为“教学依据与策略 / 回答边界”，移除未兑现的“实时”宣称和内部 chunk 术语。
- `LearnOSReaderPanel.tsx`：补齐中文 aria、返回、加载、空态、类型与定位文案。

### 测试与开发启动修正

- 新增 `desktop/src/react/__tests__/education-source-selection.test.ts`（9 项）。
- 扩充 `desktop/src/react/__tests__/learnos-grounding.test.tsx`（现 9 项），覆盖成功和全部 fail-closed 分支。
- `scripts/dev-web.js` 现在用 `process.env.LEARNOS_HOME || defaultDevLearnOSHome()` 查找 `server-info.json`；此前服务尊重隔离 home，但启动器仍硬编码用户 home，导致隔离启动必然失败。
- `tests/learnos-dev-env.test.ts` 增加显式 home 契约。

### 纠正无效的插件打包测试前提

`education-core` 是 hidden builtin system plugin，生产构建会复制宿主 `shared` 运行时依赖；社区 ZIP 安装器只允许安装单个插件根。因此旧测试声称它可以作为自包含 community ZIP/复制件运行，和真实拓扑冲突，并且会因 `../../../shared/education-contract.ts` 缺失而 404。

已做：

- 删除 `tests/plugin-routes.test.ts` 中“安装 education-core 社区 ZIP 并服务页面”的错误测试。
- 删除 `tests/education-core-plugin.test.ts` 中受模块缓存影响而假阳性的 community copy 测试。
- 删除同文件已过时的 page HTML 直接包含 `/reflection` 断言；真实端点在 `education-page.js` 中使用，DOM 测试已有覆盖。
- 在 `tests/build-server-plugin-runtime-deps.test.ts` 增加真实生产依赖图断言，确保 `shared/education-contract.ts` 会进入 bundled runtime graph。

不要用临时 `tmp/shared` 欺骗测试，也不要让 ZIP 写出插件根。若未来产品明确要求 community-distributable education-core，应另建架构任务，把契约内聚到插件根，而不是在本任务顺手扩大范围。

## 4. 已取得的测试结果

以下结果均在暂停前真实执行：

- 来源选择测试：9/9 通过。
- grounded chat 测试：9/9 通过。
- 定向最小 Demo 集：5 files / 24 tests 通过：
  - `education-source-selection`
  - `learnos-grounding`
  - `learnos-honesty`
  - `use-education-data`
  - `tests/education-sources-e2e`
- `npm run typecheck`：通过。
- 修改文件定向 ESLint：0 errors；`InputArea.tsx` 有 7 个既有风格 warning（empty block / any / hook dependency），未作为 error。
- `npm run build:renderer`：通过，仅有既有 script/chunk warning。
- 插件拓扑修正后的定向集：3 files / 65 tests 通过：
  - `tests/build-server-plugin-runtime-deps.test.ts`
  - `tests/plugin-routes.test.ts`
  - `tests/education-core-plugin.test.ts`
- dev web 契约：2 files / 7 tests 通过：
  - `tests/learnos-dev-env.test.ts`
  - `tests/dev-web-runtime.test.ts`

尚未形成最终绿灯：

- 早先 `npm test` 是 72 files passed、1 file failed、764/765 tests；唯一失败正是后来纠正的错误 community ZIP 测试。**纠正后尚未重新完整执行 `npm test`。**
- `npm run test:education` 曾与其他套件并发运行，出现多个 10 秒 timeout 以及同一旧 ZIP 测试；需在恢复后单独、串行重跑，不能把这次并发结果当产品失败。
- `npm run build:server` 因 Windows 上 `dist-server/win-x64` 被占用而报 EPERM。恢复后先查明锁定进程的完整命令行，只能停止能确认属于本任务的进程；不要杀未知的用户 Node/Electron 进程。

## 5. 真实 UI 验证进度

隔离运行目录：

`F:\Antigravity-Workspace\LearnOS\.artifacts\minimum-validation-demo\home`

暂停前已完成真实浏览器操作：

1. 用隔离 `LEARNOS_HOME/HANA_HOME` 启动真实 server + Vite。
2. 打开 `http://127.0.0.1:5173/index.html`。
3. 在“粘贴一段课程内容或笔记…”中导入确定性材料：水的沸点会随气压变化。
4. 页面显示 `1 份材料，已选择 1 份作为本轮回答依据`。
5. 来源卡显示 ready 的 `1 个知识块`，checkbox 已勾选。
6. 锁定页消失，真实聊天入口解锁。

暂停点截图：

`F:\Antigravity-Workspace\LearnOS\.artifacts\minimum-validation-demo\01-source-ready-selected.png`

注意：虽然 server 数据目录是隔离的，但浏览器 `127.0.0.1:5173` 的 localStorage 沿用了此前 origin 状态，截图中仍显示旧工作台路径。恢复后若需要发布级截图，应先清理该 origin 的 localStorage 或使用全新浏览器 profile/端口，再重复导入；不要把这一张暂停点截图误称为最终视觉验收。

尚未完成的现实验证：

- 没有配置模型时，页面当前显示“未配置模型”，发送按钮为 disabled；还没有取得 fail-closed 提示的单独截图。
- 没有完成真实“提问 → 来源注入 → WebSocket → 模型回答 → citation chip → reader 定位”闭环，因为隔离 home 没有真实模型配置。
- 没有完成窄屏/移动端截图。
- 没有对当前整体 Noteboard 中仍存在的 emoji、英文 Grounding/Socratic 等旧视觉债做后续设计迭代；它们不属于本次最小可靠性修复，但下一阶段应纳入。

## 6. 恢复后的精确顺序

1. 先读根目录 `AGENTS.md`、本文件、`requirements.md`、`plan.md` 和 `task.json`。
2. 执行 `git status --short` 和 `git diff --check`；检查全部 diff，保留用户已有的其他未跟踪任务与 artifact。
3. 不要修改或 stage：
   - `.ccg/tasks/build-codex-auto-research-coder/`
   - `.ccg/tasks/frontend-adversarial-review/`
   - `.artifacts/` 中非 `minimum-validation-demo` 的内容
4. 串行重跑：

```powershell
npm test
npm run test:education
npm run typecheck
npm run build:renderer
```

5. 查清 `build:server` 的 Windows 文件锁后再重跑，不能盲目结束所有 Node/Electron。
6. 启动隔离 Demo：

```powershell
$env:LEARNOS_HOME='F:\Antigravity-Workspace\LearnOS\.artifacts\minimum-validation-demo\home'
$env:HANA_HOME=$env:LEARNOS_HOME
$env:LEARNOS_IMPORT_HANA_HOME='0'
$env:HANA_PORT='0'
npm run dev:web
```

7. 用真实浏览器完成剩余闭环。若要重复干净验收，建议使用新的隔离 home 和新的 browser profile/端口，不要删除用户目录。
8. 主代理亲自审查 `git diff`。Critical 必须修复后重跑；不要让 Fable 代替验收。
9. 只有完整自动化门禁、真实 UI 操作和最终截图都通过后，才写 `review.md`、把 task 标为 completed、按 CCG 归档并提交。

## 7. 工作区边界

- 当前所有变更都未 commit。
- `.artifacts/`、`.ccg/tasks/build-codex-auto-research-coder/`、`.ccg/tasks/frontend-adversarial-review/` 原本就有用户/其他任务内容，不能一并清理、覆盖或提交。
- `minimum-validation-demo` task 与截图是本轮新增，可作为续跑依据，但最终是否提交 artifact 应在完成时按仓库惯例决定。
- 三个子任务代理（runtime probe、source selection、packaging diagnosis）均已结束；没有活动子代理需要等待。

## 8. 可直接交给 Claude 的恢复提示

> 读取根目录 AGENTS.md 与 `.ccg/tasks/minimum-validation-demo/handoff.md`，恢复 `minimum-validation-demo`。严格保持用户约束：先做第一性原则判断；不要用 Antigravity；Fable 只给少量建议且不参与实现/验收；你负责实现、测试、主审和真实浏览器截图。先检查现有 dirty worktree，不覆盖其他任务内容；串行重跑剩余门禁，再从 handoff 的现实验证暂停点继续。未完成完整 grounded answer/citation 截图前，不得归档或报告完成。
