# Fable 5 前端把关（紧凑审查包）

你是 LearnOS 的前端设计、交互规范和视觉方向把关者。Codex/Sol 负责执行计划、实现与功能验收；用户在 Codex Desktop 做最终截图放行。你不改代码，也不替代用户截图。

## 本阶段目标

“主线归位，对话居中，双门诚实”：

- >=1280：左材料 280px / 中对话 minmax(560px, 1fr) / 右依据 340px。
- 1024–1279：左材料 + 中对话，右依据成为可开合 drawer，Esc 关闭并回焦 handle。
- <1024：材料 / 对话 / 依据单面板 tabs，支持左右箭头、Home、End。
- 工坊和教学团队退到顶部二级视图；切换时对话 composer 保持挂载，草稿不丢。
- 材料门：没有已选 ready 材料时不显示可发送对话。
- 模型门：composer 仍可见、草稿可编辑；发送禁用。ready 且有精确可用模型才解锁。
- 模型 idle、loading、error、会话绑定模型失效各有真实文案；error/idle 提供一个恢复动作。
- 点击来源/引用时 Reader 出现在右侧依据区；只有 exact-hit 使用金色完整边框与底色，nearby fallback 不伪装命中。
- 来源 pending 使用中性色，error 使用警示色；不再用金色表达 pending。
- 右侧“回答依据”只显示真实统计，不显示硬编码全绿边界。
- 不展示假回答、假引用或假模型配置。

## 上轮前端意见已修正

- 模型 gate overlay 现在避开 composer 输入区域，不遮草稿。
- Esc 用 workspace container 实际宽度，不再与 CSS container breakpoint 分裂。
- Esc 尊重 `defaultPrevented`。
- stale session model 单列“当前会话的回答模型已不可用”。

## 工程信任链（由 Codex 验收，但会影响界面真实性）

- 模型目录不是 `ready` 时，即使旧模型快照仍在，也禁用按钮和 Enter。
- 普通发送与 `/xing` 共用材料 grounding guard；失败不发 WebSocket、不清草稿。
- LearnOS 原生语音在音频 grounding 未实现前隐藏且硬拦截。
- 新 guard 已独立为约 143 行模块；下一阶段继续拆分历史 `InputArea.tsx`，新/实质更新模块目标 <=700 行。
- 定向测试 19/19、TypeScript 通过、targeted ESLint 0 error。自动测试不视为视觉验收。

## 请输出（中文，简洁）

1. `FRONTEND_READY_FOR_SCREENSHOT: YES/NO`。
2. 仍会让本阶段截图失真的前端 Critical；没有就写“无”。
3. 非阻断前端意见最多 3 条，并注明“截图后”。
4. 用户在 Desktop 必须截图核验的 5 个可见事实。
5. 下一阶段把巨型输入组件拆到每模块目标 <=700 行的战略边界与先后顺序（只写边界，不要求本阶段做）。

不要扩展到新功能，不要调用 Antigravity，不要把自己写成整体功能验收者。
