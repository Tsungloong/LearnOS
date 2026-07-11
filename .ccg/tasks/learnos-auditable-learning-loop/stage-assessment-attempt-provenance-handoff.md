# Assessment attempt provenance 阶段定义交接

## 阶段 ID

`assessment-attempt-provenance-exact-match`

## 单一可证伪目标

对一个已持久化的确定性 `practiceItem`，服务端只根据真实 `learnerResponse` 创建 `learnerAttempt` 并计算 assessment；仅带调用方 score 的请求被拒绝且不产生任何状态写入。

## 更关键但此前未直接提出的问题

问题不只是“assessment 有没有 attemptId 字段”，而是：谁有权声明这个 attempt 和 score 是真的？如果 `attemptId`、`serverVerified`、`score` 都由同一个 HTTP 调用方提交，多几个字段仍只是更精致的自报数据。

因此可信边界必须放在服务端：题目先持久化；学习者入口只能提交 questionId 与 learnerResponse；服务端加载题目、创建 attempt、计算 score 并生成 assessment。assessment 不能信任客户端提供的 score、correct 或 passed。

## 当前错误因果链

`POST /actions/assessment 或 /actions/bootstrap → evidence.score/correct/passed → scoreFromEvidence → masteryUpdates → profile/path`

当前链路只检查 evidence 是否带数字或布尔值。`assessment-engine.ts` 会直接归一化调用方 score；生成的 assessment 没有 questionId、attemptId、learnerResponse 或 scoringMethod，随后即可更新 profile 和 path。现有 `education-agent-loop.test.ts` 也直接提交 `score: 0.35`，因此证明的是状态转换，不是学习者作答。

## 最小真实机制

1. 在隔离数据目录持久化一个 `exact_match` practiceItem，至少包含 questionId、prompt、expectedAnswer、sourceRefs、pathId 与 topic。
2. assessment 入口接收 questionId 与 learnerResponse，不接收可信 score。
3. 服务端加载 practiceItem，创建并持久化 learnerAttempt：attemptId、questionId、learnerResponse、submittedAt。
4. 服务端执行规范化 exact-match，形成 score/maxScore、feedback 与 `scoringMethod: exact_match_v1`。
5. assessment 持久化 questionId、attemptId、scoringMethod、score/maxScore、feedback、sourceRefs、pathId。
6. 只有该 assessment 可进入现有 mastery/path 更新链。

## 预期实现边界

- `plugins/education-core/lib/education-data-access.ts`
- `plugins/education-core/lib/education-ids.ts`
- `plugins/education-core/lib/assessment-engine.ts`
- `plugins/education-core/routes/actions.ts`
- `plugins/education-core/tools/assess-learning.ts`
- 一个直接相关的新测试文件，或 `tests/education-core-learning.test.ts` / `tests/education-agent-loop.test.ts` 中最小范围修改。

若实现需要超过这些边界，必须先用失败测试证明同一根因无法在本范围内解决；不得把 UI、资源包、grounding 或课程重构带入。

## 必须通过的正向证据

- 已持久化 practiceItem + 正确 learnerResponse → 持久化 attempt 与 score 1/1 assessment。
- 已持久化 practiceItem + 错误 learnerResponse → 持久化 attempt 与 score 0/1 assessment，并保留可复核 feedback。
- assessment 的 questionId/attemptId 能反查原题、来源和原始 learnerResponse。
- mastery/path 变化来自该 assessment，而不是请求中的预填数字。

## 必须通过的负向证据

- 仅带 `evidence: [{ score: 0.9 }]` 的 `/actions/assessment` 请求失败。
- 仅带 score 的 `/actions/bootstrap` 不得偷偷创建 assessment 或改变 profile/path。
- 缺失 practiceItem、questionId 不匹配、空 learnerResponse、重复 attemptId 均 fail closed。
- 拒绝路径的 assessment、profile、path 文件计数与内容保持不变。

## 本轮证据

`evidenceKind: non_ui_configuration`

本轮只完成源码因果审查与阶段定义，没有修改产品代码。第一条相关控制台错误：`null`。证据结论：`success`。

## 唯一允许的下一步

收到本 gate 创建后的新用户消息、去除首尾空白后内容精确为 `go`，只实现上述确定性后端链与直接相关测试。完成后以数据文件、API 响应和测试输出建立非 UI gate；不得修改 React UI，也不得开始模型 rubric、资源包、grounding 或课程工作。
