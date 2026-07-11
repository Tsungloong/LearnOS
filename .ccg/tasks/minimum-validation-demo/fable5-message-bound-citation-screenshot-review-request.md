# Fable 5 独立前端截图验收：可信研学对话 v1

你是 LearnOS 的长期战略、创意与前端设计规范评审官。只做独立审查，不修改代码，不复述 Codex 结论。模型必须是 `claude-fable-5`。

## 本轮产品语义

- chips 表示“本条回答的依据材料”，不声称逐句 citation。
- 依据所有权必须属于具体 assistant message；历史与最新回答使用相同视觉语义。
- 点击历史 chip 必须把该 chip 自己的 ref 交给 Reader。
- 无 refs 的回答静默无 chips；跨 session 不得泄漏。
- grounded 回答的 regenerate 在 v1 诚实禁用；完整重新检索留给后续原子 preparation 协议。

先读取既定前端裁定：

- `.ccg/tasks/minimum-validation-demo/fable5-message-citation-strategy.md`

## 必须逐张读取的真实 Electron 截图

1. `.artifacts/minimum-validation-demo/message-bound-citations/01-session-a-message-evidence.png`
   - 同一 A 会话中，两条 assistant 回答各自有一组 `[1]` chip。
   - Sidecar 显示“已选材料 2 份 / 最近依据 1 条”。
2. `.artifacts/minimum-validation-demo/message-bound-citations/02-history-chip-reader-a.png`
   - 点击第一条历史回答 chip 后，Reader 标题为“气压与沸点｜课程讲义”，命中片段以高亮边界呈现。
3. `.artifacts/minimum-validation-demo/message-bound-citations/03-session-b-no-leak.png`
   - 切到普通 B 会话，回答无 chip，Sidecar 显示“最近依据 尚无”。
4. `.artifacts/minimum-validation-demo/message-bound-citations/04-session-a-return-reader-b.png`
   - A→B→A 后点击第二条回答 chip，Reader 标题为“高海拔烹饪｜实验记录”，命中不同片段。

同时读取机器状态证据：

- `.artifacts/minimum-validation-demo/message-bound-citations/state.json`

它只用于确认点击对象、exact 命中、可见 chip 数和无 error overlay；不要用它替代视觉判断。

## 已由机制测试证明、截图不负责证明的事实

- 8 个聚焦文件共 133 项通过。
- 工具循环、插话截断、异常后部分回答、历史 hydrate、A/B 隔离和 grounded replay 后端门均有直接测试。
- 独立代码复审为 Critical 0 / Warning 0。

## 独立审核重点

1. chips 是否确实是正文下方的从属元数据，是否弱到难以发现或强到抢正文层级。
2. 历史与最新回答的 DOM/视觉语义是否一致；两条相同编号 chip 在当前上下文中是否造成不可接受的误导。
3. Reader 的信息层级、被点击材料身份和 exact-hit 高亮是否清楚、诚实。
4. B 会话无 refs 时是否干净，无占位、警告或残留。
5. Sidecar “最近依据”是否清楚表达最新回答而不是全会话总数。
6. 可访问性与文案中，哪些可从截图直接判断，哪些证据不足。不要把证据不足写成通过。
7. 只把会破坏本里程碑可信度、可用性或既定规范的不符合项列为 Critical。长期全局导航、品牌重构等若与本阶段无直接因果，只能列 Info/后续候选。

## 输出格式

- `事实`：截图直接看到什么。
- `机制`：该视觉事实对应的状态/交互关系。
- `影响`：为什么影响可信度或可用性。
- `改进`：若需要，给出最小且可截图验证的修改。
- `裁定`：`PASS` / `REVISE` / `BLOCK`。

最后单独列：

- `Critical`：没有则明确写 `None`。
- `Warning`：没有则明确写 `None`。
- `Info`。
- `里程碑是否可放行`：Yes / No。

禁止调用或建议 Antigravity。不要修改任何文件。
