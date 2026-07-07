# P2 分析 — 双视角交叉验证

> Phase 2 产物。§A 为 Fable（总指挥/前端）独立分析，§B 为 Codex（后端）独立分析摘要，§C 为交叉验证结论。

## §A Fable 分析（前端负责人 + 主管视角）

### A1 现状关键事实（亲读代码确认）

- `runLearnOSTurn` 纯函数无状态，所有计数器由客户端传入（dynamic-loop.ts:6-19）。
- `buildTurnStateEvent` 产出的事件只随 HTTP 响应返回，不落盘（routes/learnos.ts:243-257）。
- sidecar-store 有成熟 per-student 持久化：`students/{id}/sidecar-state.json`、atomicWriteSync、store 函数接收 ctx 自行解析 dataDir、事件数组内嵌于状态文件。
- **route 测试用裸 ctx 注册路由**（tests/learnos-routes.test.ts:8）→ trace 录制必须在 ctx 无 dataDir 时优雅降级（跳过录制而不是 500）。
- 前端：page.ts 提供 HTML 骨架（id 挂点），education-page.js 用 byId + HTML 字符串 + escapeHtml 渲染；已有 renderEvents / renderLearnOSProjection 可参照。

### A2 我的后端倾向（待与 Codex 对撞）

- **存储形态**：倾向 JSONL append（`students/{id}/teaching-trace.jsonl`）——审计日志天然追加式、无读-改-写竞态；但仓库惯例是"单 JSON + atomicWriteSync + 容量上限"（sidecar events 模式）。这是交叉验证重点议题。
- **录制位置**：route 层录制，learnos-control 保持纯函数。replay 的 diff 逻辑放 learnos-control 内做纯函数（如 replay.ts），route 只负责读 trace + 调用 + 返回。
- **trace entry 最小 schema**：`{ id, createdAt, schemaVersion, endpoint, specId, input(完整策略输入快照), decisions: { observation.source/confidence, profileWrite.status, offer.allowed/reasonCode, event.type/level } }`。输入快照必须完整，否则 replay 失真。
- **replay 语义**：读取录制输入 → 用当前策略重放 → 逐轮 diff 决策字段 → 汇总（漂移率、reasonCode 分布）。策略未变时漂移率必须为 0（这本身就是一条测试）。

### A3 前端方案（我负责实现）

- page.ts 新增「教学轨迹」panel（id: `learnos-teaching-trace`），含"重放检查"按钮。
- education-page.js 新增 `renderTeachingTrace(payload)`：时间线，每条 = 时间 + 层级徽标（观察/建议/审查）+ 摘要 + 可展开原因链；replay 后漂移轮次高亮 + 旧→新对照。
- 文案全中文、克制；specId 不直接暴露，用 teaching-specs 的 label 显示。
- DOM 契约测试参照 learnos-page-dom.test.ts 增加新区块断言。

### A4 最小 demo 切片（主管定稿版，待 Codex 校正）

| 文件 | 职责 | 归属 |
|------|------|------|
| plugins/education-core/lib/teaching-trace-store.ts | ctx→dataDir 解析、append/read、容量上限、降级 | Codex |
| plugins/education-core/lib/learnos-control/replay.ts | 纯函数：entries + 当前 runner → 逐轮 diff + 汇总 | Codex |
| plugins/education-core/routes/learnos.ts | turn/resource-choice 录制挂钩 + GET /learnos/trace + POST /learnos/replay | Codex |
| tests/learnos-teaching-trace.test.ts | store + replay + 路由契约 + 降级 | Codex |
| plugins/education-core/routes/page.ts | 轨迹 panel 骨架 | Fable |
| plugins/education-core/assets/education-page.js | renderTeachingTrace + replay 交互 | Fable |
| tests/learnos-page-dom.test.ts（扩展） | 新区块 DOM 契约 | Fable |

### A5 风险（我识别的）

1. 裸 ctx 降级缺失 → 现有 route 测试全崩。缓解：store 无 dataDir 时 no-op + 返回 `recorded:false`。
2. trace 无限增长。缓解：容量上限（如 500 条，FIFO）+ schemaVersion 字段留演进余地。
3. replay 时旧 schema 输入缺字段 → diff 误报。缓解：schemaVersion 过滤 + 缺字段按当前默认值补齐并标注 `degraded:true`。
4. 响应结构变化破坏 P0 契约。缓解：turn 响应只新增 `trace: { recorded, entryId }` 字段，不动既有字段。

## §B Codex 独立分析摘要（SESSION_ID: 019f3c25-66ab-7fa3-8481-fbf589c2b439）

- 现状事实与 §A1 完全一致（纯函数、事件不落盘、sidecar 只留 40 条且会被状态更新重写，不能承载审计语义）。
- 方案对比：A 独立 JSONL trace（推荐）/ B 单 JSON trace-state / C 复用 sidecar events（否决）。推荐 A，但强调"JSONL 语义 + atomicWriteSync 整文件重写"而非 appendFileSync，满足 atomic 硬约束。
- 数据模型：schemaVersion / traceId(ltr-*) / route("turn"|"resource_choice") / primarySpecId / involvedSpecIds / inputSnapshot / decisionSnapshot / reasonChain / handoff[] / sourceContext 摘要 / policyVersion。
- **漂移评估只比较枚举与状态字段**（offer.allowed / reasonCode / profileWrite.status / stateEvent.type/level / specId），中文 summary 变化不算漂移——避免文案调整制造假阳性。
- 分层裁定：learnos-control 纯策略 / learnos-replay.ts 纯 diff / learnos-trace-store.ts 唯一 IO / routes 只管时机与 API。同意 route 层录制约束。
- 风险新增：并发 lost update（提议内存写队列）、PII 长期保存（clamp + 后续 redaction）、409 是否录制（demo 只录成功）、resource-choice replay 先只重放 gate 决策。

## §C 交叉验证结论

| 议题 | Fable | Codex | 裁决 |
|------|-------|-------|------|
| 存储形态 | 倾向 JSONL append | JSONL 语义 + atomic 整文件重写 + 上限 | **采纳 Codex**：atomicWriteSync 重写，容量上限 500 FIFO |
| replay 模块位置 | learnos-control/replay.ts | lib/learnos-replay.ts（control 只放策略） | **采纳 Codex**：分层更干净 |
| 漂移指标 | 未细化 | 只比较枚举/布尔，文案不计入 | **采纳 Codex** |
| 并发防护 | 未提出 | per-student 内存写队列 | **主管纠正**：store 全同步 fs（同 sidecar-store），Node 单线程同步代码无交错，队列多余，不实现 |
| 裸 ctx 降级 | recorded:false 不 500 | best-effort 非致命 | 一致，采纳 |
| 响应兼容 | 只增 trace 字段 | 同 + 409 不录、resource-choice 只录 200 | 一致 + 采纳 Codex 细化 |
| demo 范围 | R1-R4 | R1-R3 后端，不掺 R5/R6 | 一致（R4 前端由 Fable 并行做，文件不重叠） |

最终方案已写入 plan.md。
