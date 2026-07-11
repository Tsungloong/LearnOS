# 首个最小产品阶段截图交接

## 阶段 ID

`learning-truthfulness-activity-no-mastery`

## 单一可证伪目标

在真实 LearnOS Studio 中，保存笔记、生成学习卡片或完成辩论只产生可见活动结果，不改变 mastery，也不被呈现为评估完成。

## 因果边界

当前 `LearnOSStudioPanel.tsx` 在活动成功后调用 `onTriggerAssessment`，直接把 70–92 的固定值写入本地 `learningProfile.mastery`，再异步发送 `studio:*` learning signal。这里没有 learner response、正确答案或 rubric、评分过程、assessmentId，也没有可复核证据。因此活动成功被错误地当成学习结果，后续画像、路径和教学策略都会继承污染。

本阶段只切断这条错误写入链。笔记仍持久化为 note，生成卡片仍持久化为相应类型的 note，辩论仍持久化为 artifact；界面明确这些是活动结果而非 assessment。真实单题作答、评分和 learning delta 属于后续阶段。

## 预期改动边界

- `desktop/src/react/components/app/LearnOSStudioPanel.tsx`
- `desktop/src/react/__tests__/learnos-notes.test.tsx`

除非直接测试揭示无法绕开的同一根因，不修改 assessment engine、资源包、grounding、课程、runtime 或发行模块。

## 最小自动证据

- 保存笔记成功后 `learningProfile.mastery` 保持原快照。
- 生成 quiz/analogy/practical 卡片成功后 mastery 保持原快照。
- 辩论成功后 mastery 保持原快照。
- 这些活动不发送伪 assessment/learning signal；持久化 note/artifact 的现有行为继续成立。

## UI 截图门要求与实际条件

- 真实 LearnOS 页面与真实应用进程，不使用 mock 页面。
- 隔离 runtime/data home。实际使用真实零 mastery、无来源的新用户，因为预填非零 score 或合成 ready 来源会违反本任务的证据原则；旧 bug 会把零直接改为 85%，因此零基线仍然可证伪。
- 操作前截图显示 mastery 基线；操作后截图显示代表性活动成功、明确的“未进行评估”反馈和完全相同的 mastery。
- 交接记录视口、路由、进程、数据前置、第一条相关控制台错误或显式 `null`。
- 截图只证明“活动不会伪造 mastery”，不证明学习效果或完整单题闭环。

## 当前截图证据

`evidenceKind: ui_screenshot`

- 活动前：`.ccg/tasks/learnos-auditable-learning-loop/evidence/activity-no-mastery/01-before-mastery.png`
- 真实保存成功：`.ccg/tasks/learnos-auditable-learning-loop/evidence/activity-no-mastery/02-activity-saved.png`
- 活动后：`.ccg/tasks/learnos-auditable-learning-loop/evidence/activity-no-mastery/03-after-mastery.png`

活动前后六项 mastery 均为 0%。中间截图显示真实后端持久化后的笔记卡片，以及“笔记已保存。这是学习活动，尚未进行掌握度评估。”信息型反馈。

## 可复现条件

- 视口：1280 × 720。
- URL：`http://127.0.0.1:5174/`；活动页签为“工坊”，mastery 对照页签为“研学对话”。
- 前端：Vite PID 49436，端口 5174。
- 后端：LearnOS server PID 31256，端口 59865。
- 隔离数据目录：`.ccg/tasks/learnos-auditable-learning-loop/evidence/activity-no-mastery-home`。
- 数据前置：新建本地 `self` 用户，六项 mastery 为 0%，无 learner response、assessment、来源或模型配置。
- 真实动作：通过页面创建并持久化“CCG 真实性审核笔记”。

## 自动验证与已知基线

- 定向命令：`npm test -- desktop/src/react/__tests__/learnos-notes.test.tsx -t "calls createNote|keeps mastery unchanged|calls runDebate"`。
- 结果：5 passed，3 skipped。
- 两目标文件 ESLint：通过。
- 完整组件文件当前结果：6 passed，2 failed。两个失败均为既有测试仍假设 mount 会调用 `listNotes('self')`，而当前组件没有该 effect；它们与本阶段 mastery 写入无因果关系，未在本阶段修复。
- 页面 console error：0。
- 页面存在一个非相关 warning：workspace-watch 无法监视默认 `C:/Users/Tsung-long lee/Desktop/OH-WorkSpace`。

第一条相关控制台错误：`null`

证据结论：`success`

## 唯一允许的下一步

收到本截图 gate 创建后的新用户消息、去除首尾空白后内容精确为 `go`，关闭当前阶段，并只定义“assessment 必须绑定真实 learnerAttempt”的下一个最小阶段。不得同时实现假 ready、preparationId、课程归一或完整单题作答闭环。
