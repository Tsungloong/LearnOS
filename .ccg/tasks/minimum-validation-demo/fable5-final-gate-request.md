# Fable 5 最终前端闸门请求

你是本项目的前端指挥、战略与远景评审官。Codex/Sol 负责实际实现；你只做只读评审，不改文件。

## 已确定的小阶段

“主线归位，对话居中，双门诚实”：左侧材料、中间对话、右侧依据；材料门与模型门都必须 fail-closed；工坊和教学团队退到二级视图；CLI 在截图闸门停止，由用户在 Codex Desktop 截图验收。

原始指令：`.ccg/tasks/minimum-validation-demo/fable5-frontend-directive.md`

## 你上一轮指出的问题及当前修复

- 模型门遮挡输入框：已让 overlay 避开输入区域，草稿保持可见、可编辑。
- CSS container breakpoint 与 Esc viewport 判定不一致：已改为 workspace 实际宽度。
- Esc 不尊重 `defaultPrevented`：已修复。
- stale session model 文案不诚实：已单列“当前会话的回答模型已不可用”。

随后代码审查又发现两条因果旁路，现已修复：

1. 模型目录处于 idle/loading/error 时，即使旧 `models` 快照仍在，也必须禁发；只有 `ready + 当前会话精确模型匹配` 才可发送。
2. `/xing` 现在和普通 prompt 共用 grounding guard；grounding 失败不发 WebSocket、不清草稿。LearnOS 原生语音在音频 grounding 未实现前隐藏，并在发送函数内硬拦截。

新增门卫逻辑已从历史巨型 `InputArea.tsx` 抽到 `desktop/src/react/components/input/learnos-prompt-guard.ts`（约 143 行）。新工程约束：新增/实质更新的职责模块目标不超过 700 行；旧 `InputArea.tsx` 的完整拆分放在下一小阶段，不在截图闸门前做高风险大重构。

## 请读取

- `desktop/src/react/components/input/learnos-prompt-guard.ts`
- `desktop/src/react/components/InputArea.tsx`
- `desktop/src/react/components/app/LearnOSWorkspace.tsx`
- `desktop/src/react/components/app/ChatPage.tsx`
- `desktop/src/react/components/app/LearnOSSourcesPanel.tsx`
- `desktop/src/react/components/app/LearnOSSidecarPanel.tsx`
- `desktop/src/react/stores/model-slice.ts`
- `desktop/src/react/utils/ui-helpers.ts`
- `desktop/src/react/__tests__/learnos-grounding.test.tsx`
- `desktop/src/styles.css` 中本阶段 LearnOS override

最小验证已通过：`learnos-grounding.test.tsx` 19/19、`tsc --noEmit`、targeted ESLint 0 error。

## 输出

请用中文给出：

1. 是否允许进入 Codex Desktop 截图闸门（PASS / BLOCK）。
2. 只列仍会让截图或信任主链失真的 Critical；没有就明确写“无”。
3. 非阻断项最多 3 条，并明确哪些推迟到截图之后。
4. Desktop 截图必须验证的 5 个事实。
5. 下一小阶段如何把 `InputArea.tsx` 按职责切到每个模块目标不超过 700 行；只给边界与顺序，不要求本阶段实施。

不要提出无关的视觉重写，不要用 Antigravity，不要把自动测试当作视觉验收。
