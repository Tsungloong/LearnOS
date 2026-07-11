# 可信研学对话 v1：里程碑报告

日期：2026-07-11  
状态：已通过，按用户要求停工  
实现主导：Codex / Sol  
战略与前端规范终审：Claude Fable 5

## 结果

LearnOS 的最小可信研学链路已从“最近一次检索结果的全局展示”升级为“每条回答拥有可持久化、可恢复、可点击核验的依据快照”。本阶段到此停止，不进入练习闭环、画像更新、课程空间或资产库。

用户可见结果：

1. 材料与模型均未就绪时，发送门明确说明原因并保留输入。
2. grounding 成功后，refs 随本轮 user transport 进入对应 assistant；第二轮不会覆盖第一轮。
3. 历史回答重载后仍按 exact assistant entry ID 恢复自己的 chips。
4. 点击历史 chip 会把该 chip 自身 ref 交给 Reader；exact 失效只做 honest-nearby / unavailable。
5. session A / B 隔离；无 refs 的回答静默无 chips。
6. grounded 最新回答及其配对 user 的 regenerate/edit 在 v1 被诚实禁用；直接 replay API 也在 branch/reset 前 fail closed。
7. 来源选择文案明确为“检索候选”，Sidecar 明确为“最新回答依据”，不把候选材料冒充本条回答的事实依据。

## 关键因果机制

### 消息身份

`grounding refs -> user display message -> stream buffer -> assistant message -> Pi assistant entry ID -> custom citation record -> History API -> 同一 assistant message`

渲染真相源只有 `message.learnOSSourceRefs`。`lastTurnRefs` 仍可作为短期兼容状态，但不再决定历史消息或 Sidecar 显示。

### 精确持久化

提交前捕获 session leaf。prompt 结束后，从该 leaf 之后找到第一个新 user，并只收集它之后、第二个 user 之前的所有 assistant：

- 工具循环中的 tool-call assistant 与最终 assistant 都绑定同一轮 refs；
- 第二个 user/interject 立即截断，后续 assistant 不继承；
- prompt 异常但留下部分 assistant 时，只持久化该部分 assistant；
- 异常发生在任何 assistant 之前时不写 record；
- 每条 record 显式携带目标 assistant entry ID，不能靠“最后一条回答”猜测。

### 实时链与输入边界

- Pi 内部 `turn_end` 保留 active refs，允许工具续段；外层 run 的 begin/finish 清空。
- `null` 表示没有新的未配对 user，内部续段继续使用现有 refs；`[]` 表示显式无依据 user/interject，下一条 assistant 必须清空。
- `/learnos/turn`、WebSocket echo、History hydrate 三处都使用同一 browser-safe normalizer；畸形、重复或超限 refs 在进入 UI 前被丢弃/截断。

### grounded 回放门

回放前从 active branch 与 detached custom records 建立 exact assistant-ID 投影。若最新 assistant 有 citation record，则在任何 branch/reset、event 或 submit 之前抛出 `grounded_turn_replay_requires_preparation`。UI 同时移除对应 assistant regenerate 与配对 user 的 regenerate/edit，只保留 copy/time。

## 验收证据

### 定向机制验证

- Codex 合并运行：8 个测试文件，133/133 通过。
- 持久化修正相关：5 个文件，125 项通过。
- grounded replay 门：3 个文件，19 项通过；独立审查 Critical 0 / Warning 0。
- renderer、node、test TypeScript 检查由对应实现代理分别通过。
- 变更文件 ESLint：0 errors；仅既有 warning。
- `git diff --check`：通过。
- 新增/实质模块：138 / 145 / 312 / 387 / 544 / 648 行，均低于 700 行目标。

没有为了形式完整重新跑全量测试；本阶段按风险只验证 citation、stream/hydrate、WS、grounding、replay 与组件呈现链。

### 真实 Electron 截图

目录：`.artifacts/minimum-validation-demo/message-bound-citations/`

1. `01-session-a-message-evidence.png`：A 会话两条回答各有一组 chip；Sidecar 为“最新回答依据 1 条”。
2. `02-history-chip-reader-a.png`：第一条历史 chip exact 打开“气压与沸点｜课程讲义”。
3. `03-session-b-no-leak.png`：B 会话 0 个可见 chip；Sidecar 为“最新回答依据 尚无”。
4. `04-session-a-return-reader-b.png`：A → B → A 后第二条 chip exact 打开“高海拔烹饪｜实验记录”。

四图均由真实 Electron `BrowserWindow` 渲染；场景通过实际 education-core API 创建/搜索两份来源，再向实际应用 store 注入可控的 A/B 历史消息，以隔离验证前端归属。截图不是一次真实模型生成过程；后端持久化与异常机制由上述定向测试直接证明。`state.json` 记录 clicked aria label、exact chunk ID、可见 chip 数与 error-overlay 状态。

Codex 截图裁定：Pass。  
Fable 5 截图裁定：Pass；Critical None；里程碑可放行 Yes。Fable 提出的候选/依据文案 Warning 已修正并重拍；同编号 chip 的 hover title 与 aria label 已存在，保留既定从属视觉。

### hook error

用户提到的 hook error 已在本任务早期定位为 Claude Code CCG hook 路径未给含空格的用户目录加引号，而非 React Hook。`SessionStart`、`workflow-state`、`skill-router`、`subagent-context` 四条命令已修正并以退出码 0 实际执行；真实页面也没有 Invalid hook call / rendered-hooks mismatch。

## 原问题背后更关键的问题

关键问题不是“页面有没有引用按钮”，而是：**系统能否在并发、工具调用、插话、异常、分支、重载和跨会话之后，仍证明一份依据究竟属于哪一条回答。**

如果身份关系不可靠，越精致的 citation UI 只会更有说服力地展示错误归属。本里程碑先把证据所有权做成可审计机制，再保留克制的 `[1]` 呈现，这是可信产品与功能展示的分界线。

## 明确剩余风险

1. 当前 refs 证明“生成前被检索并注入的依据材料”，不证明模型每个 claim 实际使用了哪一段；严格 citation 仍需 claim-to-ref 输出协议。
2. grounded regenerate 目前被禁用。长期应引入原子 `preparationId`，绑定 session、branch leaf、prompt hash、来源快照与 refs，并一次性校验/消费；regenerate 必须重新检索。
3. interject 当前不执行新的 grounding，只保证不继承旧 refs。
4. 历史 ref 保存了回答时刻的定位快照，但来源内容版本尚未成为一等身份；材料重切分后只能 honest-nearby，不能证明原版本全文。
5. chip 对比度、键盘焦点环和 hover 态没有独立视觉截图；DOM 名称与组件测试存在，但下个显著前端阶段应补齐焦点/hover 证据。

## 下一里程碑候选（未启动）

优先候选是“原子 grounding preparation 与可重生成 v1”，先消除一次性上下文和 replay 之间的协议断层；之后再进入“材料 -> 练习 -> 作答证据 -> 掌握状态 -> 下一步行动 -> 可复用资产”的可审计练习闭环。

本报告写入后停止继续实现。
