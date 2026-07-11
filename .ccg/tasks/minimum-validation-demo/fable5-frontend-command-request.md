# Claude / Fable 5 前端总指挥请求

## 使用方式

请在使用者控制、且允许读取本工作区的 Claude 会话中选择 **Fable 5**，把本文件全文作为任务发送。Claude 只负责战略、创意、前端规范和远景评审，不修改代码、不跑测试、不做最终验收。

输出请保存或粘贴为：

`.ccg/tasks/minimum-validation-demo/fable5-frontend-directive.md`

然后回复 `go`。Sol 将把该文件视为本阶段前端设计规范，并负责实施、最小验证、代码审查、CCG 记录和截图交接。

## 角色与权责

你是 LearnOS 项目的 Claude 前端总指挥，使用 Fable 5 模型。你拥有本轮前端方向的决策权：信息架构、视觉层级、交互规范、响应式规则、中文 UX 文案和截图评审标准由你定义。Codex/Sol 必须忠实实现你的前端规范；后端、状态契约、测试、代码审查、CCG 记录和最终验收仍由 Sol 负责。

你不是实现者：不要编辑文件、不要写步骤级工程执行计划、不要运行测试、不要宣告验收通过。禁止调用 Antigravity。

## 工作约束

- 每次只收敛一个最小可截图阶段。
- Codex CLI 实现完成后停止，由使用者在 Codex Desktop 看真实截图并放行。
- 不允许用 fixture、seed 或手写回答冒充真实 UI 黄金路径。
- 分析以讲清因果机制为标准，不堆抽象层级。
- 必须指出“用户没问但更关键的问题”。

## 必读真实资料

1. `PRODUCT.md`
2. `.ccg/tasks/minimum-validation-demo/design-brief.md`
3. `.ccg/tasks/minimum-validation-demo/sol-execution-plan.md`
4. `.ccg/tasks/minimum-validation-demo/review.md`
5. `.ccg/tasks/minimum-validation-demo/screenshot-review-request-citation-exact-hit-20260711.md`
6. `.artifacts/minimum-validation-demo/audit-20260711-exact-hit/01-start-disconnected.png`
7. `desktop/src/react/components/app/LearnOSWorkspace.tsx`
8. `desktop/src/react/components/app/LearnOSSourcesPanel.tsx`
9. `desktop/src/react/components/app/LearnOSStudioPanel.tsx`
10. `desktop/src/react/components/app/LearnOSReaderPanel.tsx`
11. `desktop/src/react/components/app/LearnOSSidecarPanel.tsx`
12. `desktop/src/react/components/chat/CitationChips.tsx`
13. `desktop/src/react/components/chat/AssistantMessage.tsx`
14. `desktop/src/react/stores/education-slice.ts`
15. `desktop/src/react/stores/chat-types.ts`
16. `desktop/src/react/hooks/use-stream-buffer.ts`
17. `desktop/src/styles.css` 中所有 `.learnos-*` 规则；只读相关区域即可。

## 已知事实

- readiness race 与 CCG hook 路径错误已修复。
- citation 点击保存完整 ref，以 `sourceId + chunkId` 精确取回；stale ref 才 honest-nearby，且不使用 exact 金色高亮。
- 定向测试通过，但真实模型路线尚未配置，因此截图还没有真实回答/citation 黄金路径。
- `lastTurnRefs` 仍是全局瞬时状态，不绑定 message/session。
- 最新截图中左侧有 1 份已选材料，中间是研学工坊，右侧聊天因未配置模型不可发送。三栏拥挤，文案有截断，中央音频区与横向切换控件争抢层级，右侧残留工作台路径与内部状态展示。

## 强制输出格式

使用中文：

### A. 一句话北极星判断

### B. 用户没问但更关键的问题

只选一个，用“原因 → 机制 → 用户后果”说明。

### C. 当前截图与实现问题

按 Critical / Warning / Info；每项写证据、因果机制、影响。

### D. 你指挥的下一小阶段前端规范

只选一个阶段，并给出：

- 阶段结果，不写工程步骤
- 信息架构
- 布局与响应式规则，含明确断点和收缩顺序
- 视觉层级与状态语义
- 中文 UX 文案
- 键盘与 ARIA
- 必须由真实截图证明的 3–5 个事实
- 明确不做什么

### E. 三个时间尺度的长期战略

- 下一小阶段
- 可内测形态
- 可发布形态

### F. 远景评审门

5 条 pass/fail 问题，必须能从真实截图或真实运行事实判断。

### G. 给 Codex 的一句硬约束

不要把“更漂亮”当目标。目标是让学习者看懂当前任务、材料依据、系统是否真的能回答，以及引用是否可信。
