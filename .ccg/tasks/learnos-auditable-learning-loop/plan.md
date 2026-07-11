# 实施计划

## 当前最小阶段：assessment 绑定真实 learnerAttempt

- [ ] 为一个已持久化的 `exact_match` practiceItem 建立最小读取契约：questionId、prompt、expectedAnswer、sourceRefs、pathId、topic。
- [ ] assessment 入口只接受 questionId 与 learnerResponse；服务端创建 attemptId、持久化 learnerAttempt，并根据 practiceItem 自行计算 score。
- [ ] assessment 持久化 attemptId、questionId、scoringMethod、score/maxScore、feedback、sourceRefs 与 pathId，再由现有 engine 更新 mastery/path。
- [ ] 拒绝仅含调用方 `score/correct/passed` 的 assessment 与 bootstrap 请求，并证明 assessment、profile、path 均零写入。
- [ ] 正向测试证明正确与错误答案产生可复核的 1/0 exact-match assessment，且 assessment 可反查题目与作答。

退出条件：不存在“调用方提交一个数字就能改变 mastery”的合法执行路径；每个产生 masteryUpdates 的 assessment 都能解析到已持久化的 question 和 learnerAttempt。本阶段不增加 React 作答 UI、不引入模型 rubric、不处理资源包或 grounding。

## 已完成阶段：非评估活动不得改变 mastery

- [x] 移除 LearnOS Studio 对保存笔记、生成学习卡片和完成辩论的乐观 mastery 写入。
- [x] 保留笔记、卡片和辩论产物本身作为活动结果，并用界面文案明确“活动完成，不等于评估完成”。
- [x] 增加直接组件回归测试：三类活动成功后，既有 mastery 快照不变，不触发伪 assessment/learning signal。
- [x] 在真实页面用隔离用户完成代表性活动，保留操作前、活动成功和操作后截图；真实零基线未被改写为伪 mastery。

退出条件：没有 learner response、rubric 和持久化 assessment 时，Studio 活动无法改变任何 mastery 字段。此阶段不新增题型、不修资源包、不改 grounding preparation，也不宣称学习闭环已完成。

## 阶段 0：冻结承诺与建立基线

- [ ] 将公开文案收敛为“本地材料驱动的学习工作台”，在闭环通过前不宣称已验证个性化学习效果。
- [ ] 记录当前 HEAD、工作树、DeepSeek 测试 provider 状态和可信研学对话 v1 证据。
- [ ] 建立端到端对象图：source -> grounded answer -> practiceItem -> learnerAttempt -> assessment -> learningDelta -> next-turn strategy。
- [ ] 为所有 mastery 写入口和 resource ready 写入口建立清单。

退出条件：所有产品承诺都能映射到明确真相源；不存在无法解释的数据写入口。

## 阶段 1：先消除虚假反馈

- [ ] 删除 Studio 中保存笔记、生成卡片、辩论完成后硬编码 mastery 的行为。
- [ ] 将这些动作改记为 activity/event，UI 不再显示为评估结果。
- [ ] 禁止默认 `score: 0` 或调用方预填 score 被包装成真实学生评估，除非明确标记为导入或测试数据。
- [ ] 资源包 ready 改为验证真实 SessionFile / 文件存在性与 stage 结果。
- [ ] 增加负向测试：没有 learner response 时 mastery 不变；虚拟 fileId 不得 ready。

退出条件：任何可见掌握度和 ready 状态都能追溯到真实证据。

## 阶段 2：原子 grounding preparation

- [ ] 设计 preparationId 数据契约和一次性消费状态机。
- [ ] 将检索、来源快照、prompt 身份和 WebSocket prompt 绑定。
- [ ] 覆盖发送失败、重复发送、并发消息、跨 session、跨 branch、过期和 regenerate。
- [ ] 保留现有 assistant entry ID citation 持久化与 Reader exact-hit 机制。

退出条件：不存在“注册的是 A，消费的是 B”的合法执行路径。

## 阶段 3：单题微练习纵向闭环

- [ ] 从真实 sourceRefs 生成结构化 practiceItem，不接受只有 title/content 的 Quiz 卡片冒充题目。
- [ ] 在主 LearnOS 工作台提供 learner response 提交入口。
- [ ] 优先实现可确定评分题型；模型 rubric 评分必须保存 rubric、模型版本、原始反馈和可审查结果。
- [ ] 写入 assessmentId、attemptId、pathId 与 sourceRefs。
- [ ] 只由 assessment-engine 更新 mastery 和 path。
- [ ] 展示 assessment 前后 learningDelta 及其原因。
- [ ] 由该 assessment 生成一次性策略，并在下一轮自动消费一次。

退出条件：同一真实用户路径完成 source -> question -> answer -> score -> state delta -> changed next turn。

## 阶段 4：课程与资产归一

- [ ] 将已发布课程文件接入统一 source registry。
- [ ] 练习绑定 courseId/chapterId/objective/pathId。
- [ ] 笔记、练习、assessment 和学习产出成为可恢复资产。
- [ ] 主工作台提供真实策略采纳入口；教育插件页与主 React 工作台不再形成两套孤岛。

退出条件：课程材料可直接驱动对话、练习和路径推进，不需要手工复制到“我的文献库”。

## 阶段 5：发布与边界验收

- [ ] 修复 GitHub release 仍校验 `HanaAgent-*` 的产物名。
- [ ] 修复自动更新仓库仍指向 `liliMozi/openhanako` 及 metadata 缺失冒充 latest。
- [ ] 将 demo course 纳入安装包或删除安装版不可兑现的入口。
- [ ] 新 GUI smoke 覆盖真实教学黄金路径，而不是只检查 onboarding 品牌。
- [ ] 明确 local single-user 边界；若启用远程/多用户，先完成身份、rootPath allowlist 和数据隔离审查。
- [ ] 修复 lint error，并完成全量测试、类型检查、renderer/server build 与安装包 smoke。

退出条件：当前 commit 对应的安装产物可完成黄金路径，证据包含 commit SHA、installer hash、真实 provider 请求和持久化重启验证。

## 最小黄金路径验收

1. 在隔离 LearnOS home 中使用已配置的真实 DeepSeek 测试模型。
2. 导入至少两个 chunk 的真实材料并选择来源。
3. 提问并获得真实模型回答；历史消息引用 exact-hit。
4. 从来源生成一道结构化题目。
5. 学习者提交答案，系统形成可复核 assessment。
6. assessment 更新同一 pathId 的画像和下一步。
7. 下一轮对话消费一次性策略，并能观察到由 assessment 导致的教学变化。
8. 重启应用后恢复回答、引用、题目、作答、评分、路径变化和策略消费记录。

## 必须具备的负向验收

- [ ] 只保存笔记、生成卡片或完成辩论，mastery 不变。
- [ ] 没有 learner response 或评分证据，assessment 不得产生非零 mastery。
- [ ] grounding 注册后发送失败，不得污染下一条消息。
- [ ] session A 的 preparation/citation/strategy 不得出现在 session B。
- [ ] stale source 只能 honest-nearby 或 unavailable，不得冒充 exact。
- [ ] 合成 fileId、缺失文件或 stage 回显不得使资源包 ready。
- [ ] 课程未发布或来源未 ready 时，不得进入练习和评分。
