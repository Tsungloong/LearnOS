# 里程碑：可信研学对话 v1

完成此里程碑后停工，不自动进入练习闭环、画像更新、课程空间或资产库阶段。

## 用户可见结果

1. 材料门与模型门在发送前诚实显示断点、原因和唯一下一步。
2. 有材料、有模型、grounding 成功时才发送问题；失败保留输入，不制造假消息。
3. 每条 assistant message 拥有自己的依据快照；第二轮不会覆盖第一轮，session A/B 不串。
4. 页面 hydrate / 应用重载后，历史回答仍按明确 assistant entry id 恢复自己的依据。
5. 点击任意历史 chip，把该 chip 自身 ref 交给 Reader；exact 失败只做 honest-nearby / unavailable 降级。
6. 无 refs、旧 session 或损坏记录静默无 chips，不显示伪警告或占位。
7. grounded 回答的 regenerate 不允许绕开 grounding 后生成无依据回答；v1 可选择诚实禁用，完整重新检索留给后续原子 preparation 协议。

## 机制验收

- refs 的渲染真相源只有 `message.learnOSSourceRefs`，不是全局 `lastTurnRefs`。
- 持久化 custom entry 在 prompt 结束时只为“第一个新 user 到第二个 user 之前”实际保留的 assistant 写入，并显式携带每个目标 assistant Pi entry id。
- 失败前若已有部分 assistant，记录只属于该部分消息；尚无 assistant 时不写。任何失败/中止记录都不能被下一轮误消费。
- stream snapshot、History API 和 history builder 都保留同一 refs 快照。
- interject 不继承其他 session/turn 的 refs；若不能证明新的依据关系，不新增 citation 声明。

## 最小验证

- 只运行 citation submit/history、stream/hydrate、WS echo、组件呈现与既有 grounding 的定向测试。
- 运行相关 TypeScript 检查与变更文件 ESLint。
- 真实 Electron 渲染截图证明双轮、历史点击、sidecar 计数、无 refs 状态；Codex 审核事实与因果，Fable 5 只审核本次前端显著阶段。

## 停工条件

- 上述机制无 Critical；
- 真实截图中 Codex 与 Fable 5 均无前端 Critical；
- 里程碑报告记录已通过事实、剩余长期风险和下一里程碑候选；
- CCG 任务现场完整保存，然后停止继续实现。
