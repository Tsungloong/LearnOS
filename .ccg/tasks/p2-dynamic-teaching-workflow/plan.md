# P2 实施计划（Phase 3 产物 · 双模型交叉验证定稿）

执行模式（用户已指定）：Fable 总指挥兼前端，Codex 后端，双向交叉验证。最小 demo 先行，跑通后扩写。

## 契约定稿（前后端共同事实来源）

### Trace entry（schemaVersion: 1）
```jsonc
{
  "schemaVersion": 1,
  "policyVersion": "learnos-control-v1",
  "traceId": "ltr-{ts}-{rand}",
  "studentId": "self",              // assertSafeStudentId 之后
  "createdAt": "ISO",
  "route": "turn" | "resource_choice",
  "primarySpecId": "turn_observation" | "resource_offer" | "resource_generation",
  "involvedSpecIds": ["turn_observation", ...],
  "inputSnapshot": { /* normalized LearnOSTurnInput；resource_choice 另含 choiceId 与 review 输入 */ },
  "decisionSnapshot": { "observation": {...}, "profileWrite": {...}, "offer": {...}, "stateEvent": {...}, "review?": {...}, "writeBoundary?": "..." },
  "reasonChain": ["offer.reasonCode=...", ...],
  "handoff": [],                    // R6 再填
  "sourceContext": { /* refs 摘要 + injected，不存全文 */ }
}
```
- message/excerpt clamp（如 2000 字符）防 PII 无限保存。

### 存储
- `students/{id}/learnos-trace.jsonl`，JSONL 语义，**同步 fs + atomicWriteSync 整文件重写**，容量上限 500 条 FIFO。
- store 接收 ctx 解析 dataDir；**无 dataDir → no-op 降级**，绝不抛错。
- 不做内存写队列（同步实现无竞态，交叉验证裁决）。

### API（只增不改）
- `/learnos/turn`、`/learnos/resource-choice`（仅 200）响应新增可选 `trace: { recorded: boolean, traceId?: string }`。409 不录制。
- `GET /learnos/trace?studentId=&limit=`（默认 50）→ `{ ok, studentId, total, entries[] }`，entries 按 createdAt 升序。
- `POST /learnos/replay { studentId, limit? }` → `{ ok, studentId, summary: { total, drifted, driftRate, gateDistribution }, rounds: [{ traceId, route, diff: { changed, fields[] }, recorded, replayed }] }`。
- 漂移只比较：offer.allowed / offer.reasonCode / profileWrite.status / stateEvent.type / stateEvent.level / primarySpecId。文案不计入。
- 旧 schema/缺字段 entry → per-entry `skipped:true`，整次 replay 不失败。

## 批次划分

### 批次 1（并行）— 最小 demo

**1A 后端（Codex builder，文件独占）**
| 文件 | 职责 |
|------|------|
| plugins/education-core/lib/learnos-trace-store.ts | 新增：append/read、safeId、atomic、cap 500、无 dataDir 降级 |
| plugins/education-core/lib/learnos-replay.ts | 新增：纯函数 replay + diff + summary，无 IO |
| plugins/education-core/routes/learnos.ts | 修改：录制挂钩 + GET /learnos/trace + POST /learnos/replay |
| tests/learnos-trace-store.test.ts | 新增 |
| tests/learnos-replay.test.ts | 新增（含"策略未变漂移率 0"与"篡改 recorded 能测出 drift"） |
| tests/learnos-routes.test.ts | 只增测试：tmp dataDir 下 3 turn → trace 3 条 → replay 3 rounds；既有用例一字不动 |

验证：`npx vitest run tests/learnos-trace-store.test.ts tests/learnos-replay.test.ts tests/learnos-routes.test.ts tests/learnos-control-loop.test.ts tests/learnos-control-policy.test.ts` 全绿 + `npm run typecheck` 0 错。

**1B 前端（Fable，文件独占）**
| 文件 | 职责 |
|------|------|
| plugins/education-core/routes/page.ts | 「教学轨迹」panel 骨架（id: learnos-teaching-trace）+ 重放按钮 |
| plugins/education-core/assets/education-page.js | renderTeachingTrace：时间线（时间+层级徽标+摘要+可展开原因链）；replay 交互：漂移轮次高亮、旧→新对照；specId 用 label 显示 |
| tests/learnos-page-dom.test.ts | 新区块 DOM 契约断言 |

### 批次 1 收口 — 交叉验证（HARD 要求，缺一不可）
1. Fable 亲审 Codex 后端 diff（契约、降级、安全、纯函数边界）。
2. Codex 审 Fable 前端 diff（reviewer 角色：契约对齐、XSS/escapeHtml、边界情形）。
3. 联调 demo：起 server，3 次 turn（不同 gate）→ trace → replay 漂移 0 → 前端时间线可见。

### 批次 2（demo 跑通后扩写）
- R5：新增 TeachingSpec 变体（misconception_probe 优先，reflection_prompt 其次），接入 trace/replay；policy/loop 测试同步。
- R6：handoff[] 落地（pathRequiresResource、review 边），/actions/workflow 交接记录。
- 前端：变体标签、handoff 展示。
- 收官验证：npm test 全绿、test:education 752 全绿、typecheck 0 错、roadmap P2 状态更新。

## 风险与缓解
沿用 analysis.md §B 风险表 + §C 裁决。核心红线：现有测试一字不改（只增）、无 dataDir 不崩、409 不录、控制环零 IO。
