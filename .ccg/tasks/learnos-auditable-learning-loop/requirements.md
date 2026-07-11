# LearnOS 可审计学习闭环：增强需求与产品边界

## 任务背后真正关键的问题

用户表面上在问“项目里什么可以真正落地”，更关键的问题不是功能数量，而是：

> LearnOS 能否证明“真实作答证据导致下一轮教学发生可解释变化”，并且在没有作答证据时绝不产生掌握度提升？

可信研学对话 v1 已证明“某份检索依据属于哪条回答”，但尚未证明“学习真的发生”或“后续教学真的因评估证据改变”。下一阶段必须围绕这一条可证伪结果收敛，不再增加不能改变该结果的角色卡、页面入口或抽象工作流。

## 当前可落地边界

当前最接近可交付的形态是：

> 本地优先、单用户、基于个人材料的有依据问答、笔记与微练习工作台。

现阶段可以承诺：

- PDF / Markdown / TXT / HTML 导入、解析、分块与词法检索；
- 已选且 ready 的来源才能进入研学对话，grounding 失败时停止发送；
- refs 按 assistant entry ID 持久化，跨轮、跨 session、历史重载后不串线；
- citation 点击携带完整 ref，Reader 优先精确定位 chunk，失效后诚实降级；
- 显式评分证据可以写入 assessment，并更新画像和 path；
- 笔记、课程草稿、教师审核和发布状态可以持久化。

现阶段不得承诺：

- 已验证学习效果或自适应教学效果；
- 当前雷达图等于真实掌握度；
- 每个回答断言都被对应 citation 严格支撑；
- 资源包 ready 一定代表真实文件已生成和暂存；
- 课程空间已经贯通主对话与评估；
- 已达到公开发行、自动更新或远程多用户部署标准。

## 必须修复的因果链

### 1. 活动被误写成学习结果

当前机制：

`保存笔记 / 生成卡片 / 完成辩论 -> 前端直接写入 70~92 分 -> 雷达图提升 -> 后续画像看起来更个性化`

缺失环节：学习者答案、正确答案或 rubric、评分过程、assessmentId、pathId 和可复核证据。

要求：

- 保存笔记、生成卡片、开始辩论只能记录 activity，不得改变 mastery；
- mastery 只能由持久化 assessment 的 scored evidence 推导；
- 没有 learner response 时不得生成非零掌握度；
- UI 必须区分“活动完成”“评估完成”“掌握度变化”。

### 2. 评估引擎存在，但主产品没有真实作答入口

当前后端能处理显式 `score` 并更新画像与路径，但测试和 bootstrap 直接把分数作为输入，未模拟真实学生作答。

要求建立一等学习对象：

- `practiceItem`：questionId、type、prompt、expectedAnswer 或 rubric、sourceRefs、pathId、topic；
- `learnerAttempt`：attemptId、questionId、learnerResponse、submittedAt；
- `assessment`：assessmentId、attemptId、scoringMethod、score、maxScore、feedback、sourceRefs、pathId；
- `learningDelta`：assessment 前后的 mastery、path step 与 nextAction 差异。

### 3. Grounding 已有消息身份，但 preparation 与发送仍非原子

当前机制：

`POST /learnos/turn 注册 next-turn context -> 客户端另行 WebSocket send -> session 消费下一条 context`

如果注册成功后发送失败，或同一 session 发生并发消息，context 可能被错误消息消费。

要求：

- 引入一次性 `preparationId`；
- 绑定 sessionPath、branch leaf、prompt hash、source snapshot、refs、expiresAt；
- WebSocket prompt 必须携带 preparationId，并由服务端原子校验和消费；
- 发送失败、过期、重放、跨 session、跨 branch 必须 fail closed；
- regenerate 必须重新 preparation，不得继承旧 refs。

### 4. 资源包可能产生假 ready

当前 HTTP action fallback 会生成合成 fileId，本地 `stageFiles` 只回显 fileId；非空回显即可让资源包进入 ready。

要求：

- ready 必须依赖可解析的真实 SessionFile 或经过验证的真实文件路径；
- 合成 id、缺失文件、stage adapter 回显不得满足 ready；
- API、UI 和事件统一展示 `pending_artifacts / ready / failed` 的真实原因；
- 工具文本结果不得只返回 `interface is ready` 而把关键结构藏在不保证对模型可见的 details 中。

### 5. 课程、来源、练习仍是孤岛

课程空间目前能索引、构建、审核和发布，但课程材料不能直接勾选进入主对话，也不能自然生成带 pathId 的练习证据。

要求：

- 发布课程的 chapter/objective/file 可以成为统一 source registry 中的来源；
- 练习从课程 sourceRefs 生成，并绑定 courseId/chapterId/pathId；
- assessment 结果能推进同一 path；
- 不复制两套来源、检索和引用机制。

## 部署边界

当前按“本地优先、单用户桌面”验收。必须在产品文档与运行时元数据中明确这一边界。

如果未来开放远程或多用户 Studio，必须先单独处理：

- 客户端 `studentId: self` 与真实身份绑定；
- course workspace 任意绝对 rootPath 读取的 workspace allowlist；
- 插件路由的主体隔离、授权与数据目录隔离；
- Electron preload 暴露的绝对路径操作边界。

这些问题在本地 owner 模式下属于明确技术债；在远程多用户模式下升级为发布阻断项。

## 非目标

- 本任务不以增加教师角色、角色卡或多智能体数量为目标；
- 不为了“更像平台”继续增加没有真实用户结果的页面；
- 不把词法检索包装成语义检索；
- 不用 mock、静态截图或预填 score 宣告学习闭环通过；
- 不在本任务顺带重构与闭环无关的大型通用 runtime 模块。

## 最终产品验收句

只有下面这句话能被证据完整支持时，本任务才可完成：

> 学习者基于真实材料完成一道题，系统用可复核规则形成 assessment；该 assessment 绑定 pathId 并导致画像、路径和下一轮教学策略产生可解释变化；重启后仍能从回答、题目、作答、评分和来源之间恢复完整证据链。
