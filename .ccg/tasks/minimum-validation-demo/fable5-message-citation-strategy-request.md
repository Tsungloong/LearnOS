# Fable 5 前端战略请求：历史回答的 message-bound citation

你是 LearnOS 的前端设计、交互规范和长期方向把关者。Codex/Sol 负责执行计划、架构实现与功能验收；用户在 Codex Desktop 做阶段截图放行。只做只读战略与前端规范，不改代码。

## 已通过的上一阶段

- 左材料 / 中对话 / 右依据的主线布局已经由用户截图放行。
- 材料门、模型门、exact-hit reader 与 honest-nearby 已存在。
- 当前小阶段禁止视觉重写，只修 citation provenance。

## 真实问题与因果

1. `/learnos/turn` 在发送前返回本轮 `LearnOSSourceRef[]`。
2. 前端目前把 refs 写进全局 `lastTurnRefs`。
3. `AssistantMessage` 读取这个全局槽，并且只有 `isLatestAssistantMessage` 才渲染 citation chips。
4. 新一轮覆盖全局槽后，历史回答失去自己的证据；切换 session 还可能显示另一会话的 refs。
5. Pi SDK session JSONL 的 message 结构不能塞任意字段。项目已有 `appendCustomEntry` 持久化辅助元数据的模式；工程实现会用独立 custom entry，把 refs 投影回具体 assistant message，并让旧 session 无 refs 时静默兼容。

## 拟定的最小 UI 行为

- 每条拥有自己 `sourceRefs` 的 assistant message 都显示自己的 chips，不再只显示最新一条。
- chips 仍紧跟在对应回答下方，不新增卡片、徽章墙或常驻说明。
- 点击任意历史 chip 仍打开右侧 Reader；exact-hit 与 nearby 语义不变。
- 旧消息没有 refs 时不显示 chips，也不制造“引用丢失”警告。
- session 切换、历史分页和重载不得让 A 消息显示 B 消息的 refs。
- 流式回答期间可以显示本轮 refs，但必须绑定到该流式 assistant message；不能回退到全局槽。

## 工程约束

- 新增或实质更新模块目标不超过 700 行。
- 不在本阶段整体重构约 1991 行的 `InputArea.tsx`；本轮数据流抽到小模块。
- 不伪造回答、citation 或截图。
- 不改三栏信息架构，不新增颜色；exact-hit 金色预算不变。
- 最小测试优先，真实截图为视觉验收。

## 请输出（中文）

1. 用户没问但更关键的产品问题，用因果机制解释。
2. 对上述最小 UI 行为给出 APPROVE / REVISE；若 REVISE，只写必要修改。
3. 历史 citation 的信息层级、键盘/ARIA、流式与降级规范。
4. 最多 3 个前端 Critical 和最多 3 个非阻断风险。
5. 下一次 Codex Desktop 必须截图证明的 5 个事实。
6. 长期方向：当 refs 扩展到跨重启、分支/重生成、interject 时，前端应保持什么不变量。

不要把自动测试当视觉验收，不要调用 Antigravity，不要接管整体工程验收权。
