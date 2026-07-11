# Message-bound citation 小阶段实施计划

## 因果机制

当前 `lastTurnRefs` 是“最近一次 grounding 预检”的全局瞬时槽，而 assistant message 是按 session 持久化的历史实体。两者生命周期和身份键不同，所以第二轮预检会在第二轮回答产生前改写第一轮显示，切换 session 会串线，重载会丢失。

本阶段把证据所有权改为：

`grounding 结果 -> 本轮 user transport -> 本轮流式 assistant message -> Pi JSONL 中最终 assistant entry id -> History API -> 同一条 assistant message`

所有显示只读取 `message.learnOSSourceRefs`；全局槽不再是 UI 真相源。

## 更关键但原需求未直接提出的问题

`/learnos/turn` 返回的是生成前检索到的依据材料，不等于模型逐句实际使用的引用。UI 本阶段只声称“本条回答的依据材料”，不把检索候选包装成逐句引用。长期若要声称严格 citation，生成协议必须输出可核验的 claim-to-ref 映射。

## Layer 1：后端持久化（独立文件边界）

1. 新增 `core/learnos-message-citations.ts`，集中负责：
   - refs 的有界校验与规范化；
   - 记录前捕获本轮起始 leaf；
   - `promptSession` 成功后寻找本轮最终 assistant entry id；
   - 追加 `hana-learnos-message-citations` custom entry；
   - 从历史 custom records 构建 `assistantEntryId -> refs` 投影。
2. `core/desktop-session-submit.ts` 只接入 capture/commit，不继续堆积协议细节。
3. `core/message-utils.ts` 只透传该 custom entry；未知 custom entry 行为不变。
4. `server/routes/sessions.ts` 预先构建投影，并把 refs 加到目标 assistant 的 History API 记录。

持久化在 `promptSession` 结束的 `finally` 路径按捕获段提交，并显式指向每个 assistant entry id；若失败前已留下部分 assistant，则只绑定该段内实际保留的 assistant，若尚无 assistant 则不写记录。第二个 user/interject 会截断该段，失败元数据不得误投影到下一轮。

## Layer 2：实时消息绑定

1. `prepareLearnOSPromptForSend` 返回 refs，不再要求消费者从全局槽读取。
2. 普通 prompt 与 `/xing` 都把 refs 放进 `displayMessage.learnOSSourceRefs`；普通 prompt 的 optimistic user message 同步携带。
3. 服务端 `session_user_message` 回显经过规范化的 refs。
4. WS user message 暂存本轮 refs；`use-stream-buffer` 创建新的 assistant message 时复制并固化到该消息。
5. stream snapshot 携带 refs，防止流式中 reload/hydrate 丢失。
6. History builder 从 API 恢复 refs。

## Layer 3：Fable 5 前端规范落地

1. `AssistantMessage` 只读取自身 refs；每条有 refs 的非 interlude assistant 都显示既有 chips，不再限制最新消息。
2. chips 保持现有视觉和顺序，不加卡片、分隔线、占位或警告；ARIA 收紧为“本条回答的依据”。
3. 点击仍显式把被点击 ref 交给 Reader；不得从当前回合全局状态反查。
4. Sidecar 的“最近依据”从当前 session 最新 assistant message 推导。
5. 旧 session、损坏 record、无 refs 均静默无 chips；exact-hit 失败继续使用既有 honest-nearby 降级。

## Layer 4：最小验收

只跑与本链路直接相关的检查：

- 后端纯函数 / submit / history route 定向 Vitest；
- `history-builder`、`use-stream-buffer`、WS handler、`learnos-grounding` 定向 Vitest；
- `tsc --noEmit`；
- 仅变更文件 ESLint。

功能断言至少覆盖：双轮 refs 不互相覆盖、A/B session 不串、`/xing` 可绑定、失败/无 refs 不残留、reload 后按 assistant entry id 恢复。

## 截图门禁与交叉验收

代码与定向检查完成后停止。Codex CLI 不截图；交接到 Codex Desktop 取得真实截图，再由 Codex 与 Fable 5 基于同一组截图独立审核、合并结论并共同放行：

1. 同屏两条回答各自保留不同 chips；
2. 点击历史 chip 打开对应旧材料位置；
3. A -> B -> A 后对应关系不变；
4. 无 refs 的旧消息无占位/警告；
5. 流式回答的 chips 只属于本轮消息。

任一方提出 Critical、双方对关键事实不一致或截图证据不足时，本阶段不通过；按共同结论做最小修改并重新截图。只有双方均无 Critical 且上述事实成立，才进入下一阶段。

## 范围边界

- 不重做聊天视觉，不拆 InputArea JSX，不改音频/媒体/菜单逻辑。
- interject 本阶段不新增 grounding 行为，也不得继承上一轮 refs。
- regenerate 是已发现的 grounding 旁路：本阶段至少禁止错误继承；重新检索与一次性 preparation id 作为下一小阶段候选。
- 新增模块目标小于 700 行；对既有超大文件只做窄接线改动。
