# P2 动态教学工作流 — 结构化需求

> Phase 1 产物 · 2026-07-07 · 分支 feat/p2-dynamic-teaching-workflow

## 背景与目标

路线图（docs/learnos-program/roadmap/p0-p4.md § P2）定义的四项 expected work：

1. **更多 TeachingSpec 变体** — 现有 7 个（turn_observation / profile_candidate / resource_offer / resource_generation / adversarial_review / assessment_update / path_adjustment）
2. **Workflow replay 与评估** — 目前完全缺失
3. **更好的教师可审查事件轨迹** — 目前 stateEvent 构造后不落盘
4. **profile / path / assessment / resource-pack 之间的显式交接（handoff）** — 目前各 store 独立，无交接记录

## 现状诊断（Phase 1 调研结论）

- `runLearnOSTurn`（dynamic-loop.ts）是**纯函数、无状态**：repeatedConfusionCount / recentOfferCount / evidenceCount 全部由客户端传入，服务端不记账。
- `buildTurnStateEvent`（state-writer.ts）构造的 LearnOSStateEvent **只随 HTTP 响应返回，不持久化**——教师无法回看"系统当时为什么这样决策"。
- sidecar-store.ts 已有成熟的 per-student 状态持久化模式（`students/{id}/sidecar-state.json` + atomicWriteSync + 事件数组），可作为轨迹存储的参照。
- event-topics.ts 只有 3 个 bus 主题（profile.updated / assessment.done / resource_pack.ready），无教学轮次级事件。
- 前端 education-page.js（1450 行 vanilla JS）已有 renderEvents（渲染 sidecar 事件）、renderLearnOSProjection（渲染 turn 投影）等模式，可扩展"教学轨迹/审查"区块。
- **纯函数决策环是 replay 的天然优势**：只要录下输入快照，用当前策略重放即可得到确定性输出，可做"策略演进 diff"。

## 需求（本轮阶段性迭代）

### R1 教学轨迹持久化（trace）
每次 `/learnos/turn` 与 `/learnos/resource-choice` 的（输入快照 + observation + 策略决策 + stateEvent + specId）作为一条 trace entry 落盘到 per-student 轨迹存储。追加式、可审计、不可变。

### R2 轨迹查询 API（教师审查视角）
`GET /learnos/trace?studentId=` 返回轨迹（分页/limit），每条含决策原因链（reasonCode / reasons / writeBoundary），供教师回看。

### R3 Workflow replay 与评估
`POST /learnos/replay`：取录制的输入快照，用**当前**策略纯函数重放，输出逐轮 diff（决策是否漂移：offer.allowed / reasonCode / profileWrite.status / event.level）+ 汇总评估（漂移率、gate 触发分布）。

### R4 教师审查前端（我负责）
education-page.js 新增「教学轨迹」区块：时间线渲染 trace（含决策原因），一键 replay 并高亮漂移轮次。中文文案，克制风格，符合 PRODUCT.md 设计原则。

### R5 TeachingSpec 变体扩展（扩写阶段）
最小 demo 跑通后：至少 1-2 个新 spec 变体（候选：misconception_probe 错因探测 / reflection_prompt 复盘提示），并接入 trace/replay。

### R6 显式 handoff 记录（扩写阶段）
trace entry 增加 handoff 字段，记录 profile→path→assessment→resource-pack 的交接原因。

## 最小 Demo 定义（跑通标准）

R1+R2+R3 后端最小实现 + R4 最小时间线 UI：
1. 连续调 3 次 `/learnos/turn`（不同 gate 情形）→ trace 落盘 3 条
2. `GET /learnos/trace` 返回 3 条含原因链
3. `POST /learnos/replay` 返回 3 轮 diff（策略未变时漂移率 0%）
4. 前端能看到时间线并触发 replay
5. 新增测试绿 + 既有 learnos-control 测试不回归

## 约束

- **后端逻辑不破坏 P0 契约**：现有 /learnos/turn 响应结构只增不改；tests/learnos-control-*.test.ts、learnos-routes.test.ts 必须保持绿。
- 存储遵循 education-core 既有模式（education-ids assertSafeStudentId、atomic-write、students/{id}/ 目录）。
- 决策环保持纯函数——trace 录制在 route 层做，不把 IO 混进 learnos-control。
- 前端中文、不暴露内部命名、克制不打断（PRODUCT.md）。
- 执行模式：Fable 总指挥兼前端，Codex 后端，双向交叉验证。

## 验收标准（阶段性收官）

- 最小 demo 5 项全过
- R5 至少 1 个新变体 + R6 handoff 字段落地
- typecheck 0 错、npm test 全绿、教育矩阵（test:education）全绿
- 文档：roadmap P2 条目更新为进行中/已完成状态说明

## 需求完整性评分

目标明确性 3/3 · 预期结果 3/3 · 边界范围 2/2 · 约束条件 2/2 → **10/10 ≥7 通过**
