# Codex Desktop 截图审核交接：主线归位与诚实双门

## 当前停点

本小阶段已经达到 Desktop 截图闸门，Codex CLI 在这里停止：

- 没有启动 GUI。
- 没有代替用户截图。
- 没有宣称视觉验收通过。
- 没有调用 Antigravity。

Fable 5 已完成前端规范把关，认为代码层可进入真实截图验证；最终视觉放行仍由用户在 Codex Desktop 完成。

## 本阶段改变

- 首屏主线固定为：左侧学习材料 / 中间研学对话 / 右侧回答依据。
- 工坊与教学团队退到顶部二级视图；返回对话时 composer 保持挂载。
- 材料门和模型门都 fail-closed；模型门下草稿仍可见、可编辑，发送按钮和 Enter 都禁用。
- 模型目录只有 `ready + 当前会话精确模型匹配` 才算可用；idle/loading/error/失效绑定各有诚实状态。
- `/xing` 与普通 prompt 共用材料 grounding；失败不发 WS、不清草稿。
- LearnOS 原生语音在音频 grounding 未完成前隐藏并硬拦截。
- Reader 固定在右侧依据区；exact-hit 才使用金色语义，nearby fallback 不伪装精确命中。
- pending 来源状态改为中性，error 使用警示色。

## 最小工程验证

- `npx vitest run desktop/src/react/__tests__/learnos-grounding.test.tsx`
  - 1 个文件，19/19 通过。
- `npx tsc --noEmit --pretty false`
  - 通过。
- targeted ESLint
  - 0 error；7 个既有 warning，没有新增 hook warning。
- `git diff --check`
  - 通过。

没有运行无关的大测试套件或 renderer build；本阶段以真实截图作为下一道验证。

## Desktop 入口

- 仓库：`F:\Antigravity-Workspace\LearnOS`
- 隔离 runtime home：`F:\Antigravity-Workspace\LearnOS\.cache\learnos-min-demo-20260711-0015`
- 冷启动脚本：`.artifacts/minimum-validation-demo/start-cold-demo.ps1`
- 进入顶部「聊天」页；这里才是 React `LearnOSWorkspace`。
- 顶部另一个「LearnOS」仍是 `plugin:education-core` iframe，不是本阶段审核入口。

## 请截图核对的 5 个事实

1. **>=1280px 首屏**：左材料 280px、中对话至少 560px、右依据 340px；工坊不在首屏；没有内部路径、横向滚动或文案截断。
2. **无模型双门**：已有 selected ready 材料时，中栏出现完整模型门卡。先在输入框写一段清晰草稿，不发送；确认草稿可见、可编辑、发送禁用，门卡只有一个恢复动作。
3. **右侧阅读器**：从真实来源卡打开材料，Reader 必须出现在右栏；返回后恢复「教学依据」，中栏对话不消失。若现场没有真实 citation，不要伪造；只把来源打开截图作为布局证据，citation exact-hit 继续标为未验收。
4. **1024–1279px**：右侧变成「回答依据」把手/抽屉；打开后按 Esc 关闭并把焦点还给把手；中栏没有横向滚动。
5. **800px**：单面板「材料 / 对话 / 依据」可往返；左右方向键、Home、End 可操作；打开来源后自动切到依据，画面不裁剪。

额外留意：带附件行或状态条时，模型门 overlay 不得盖住输入区域；这是自动测试无法证明、Fable 5 明确要求由截图核验的事实。

## 失败处理与放行

- 任一事实失败：保留截图，并记录第一个相关 console error；下一轮只修第一个因果断点。
- 全部事实通过：回复 `go`，再进入下一小阶段。
- 下一阶段优先级：把 citation refs 绑定到 assistant message/session；另立任务按职责拆分约 1991 行的 `InputArea.tsx`，新/实质更新模块目标不超过 700 行。
