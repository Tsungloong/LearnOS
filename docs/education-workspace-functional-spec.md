# 教育工作台功能说明书

## 1. 产品定位

教育工作台是 MyTeacher 教育版建立在 HanaAgent 原有能力之上的教学工作流入口。它不做传统 LMS、成绩册或班级管理系统，而是把个人 AI Agent 的记忆、工具、自动化、资源编排和 Bridge 触达能力组织成一个面向教师和学习辅导的工作台。

核心目标是让教师或学习陪伴者在同一条工作流中完成：

- 识别学生长期学习画像。
- 生成可执行学习路径。
- 根据学习证据更新掌握度和薄弱点。
- 编排教案、练习、案例、概念图、视频脚本等资源包。
- 在资源准备好后通知或通过 Bridge 交付给目标会话。

## 2. 用户与使用背景

### 2.1 主要用户

- 一对一教师：需要记住学生偏好、薄弱点和阶段目标。
- 学习辅导老师：需要快速形成下一节课计划和练习材料。
- 学生本人：需要把一次次练习转成长期学习路线。
- 教研或课程运营人员：需要围绕某个学生或主题编排标准化资源包。

### 2.2 典型教育背景

示例场景：

一名学生正在学习 TypeScript 和数据结构。对方偏好中文讲解和例题驱动，最近在递归 base case、调用栈和 Big-O 分析上反复出错。教师希望系统记住这些长期信号，生成“先复习前置知识、再专项练习、最后评估”的路径，并为下一次课生成教案、练习、案例和概念图。资源包准备好后，教师可以在工作台查看状态，并同步给指定 Bridge 会话。

## 3. 功能总览

| 模块 | 功能 | 用途 | 当前实现位置 |
| --- | --- | --- | --- |
| 教育工作台页面 | 汇总画像、路径、评估、资源包 | 给教师提供查看入口 | `plugins/education-core/routes/page.ts`、`assets/education-page.*` |
| 学生画像 | 从对话、摘要、评估中提取稳定维度 | 形成长期学习记忆 | `tools/analyze-student-profile.ts` |
| 学习路径 | 根据画像、目标和薄弱点生成步骤 | 转化为可执行学习计划 | `tools/plan-learning-path.ts` |
| 学习评估 | 汇总证据、计算掌握度、更新画像 | 让练习结果反哺后续教学 | `tools/assess-learning.ts` |
| 资源包编排 | 拆分或编排学习资源产物 | 生成可交付教学材料 | `tools/orchestrate-learning-pack.ts` |
| 自动化事件 | 对画像、评估、资源包事件做后续处理 | 推动 todo、通知、资源收敛 | `lib/education-automation.ts`、`resource-pack-convergence.ts` |
| Bridge 交付 | 将 ready 资源包同步到外部会话 | 触达教师、学生或家长 | 通过插件 capability `bridge.send` 和 orchestration adapter |
| 后端数据管理 | 文件型读写、快照、安全 ID | 管理教育数据生命周期 | `lib/education-data-access.ts` |

## 4. 教育工作台页面

### 4.1 功能说明

教育工作台页面由插件贡献入口暴露，标题为“教育工作台 / Education Workspace”。页面按学生维度读取并展示四类信息：

- 学习画像：长期目标、学科、偏好、优势、薄弱点、掌握度。
- 学习路径：课程目标、步骤、状态和待办项。
- 学习评估：评估历史、掌握度变化、错误模式。
- 资源包：资源包状态、交付协议、产物数量、子任务数量。

页面通过 `studentId` 查询参数切换学生，默认学生为 `self`。

### 4.2 用途

- 教师课前快速查看学生当前状态。
- 教师课后检查评估结果是否已经更新画像和路径。
- 课程运营人员确认资源包是否可交付。
- 后端或 QA 用它做教育链路的可视化验收入口。

### 4.3 数据来源

页面前端会并发请求：

- `/profile?studentId=...`
- `/paths?studentId=...`
- `/assessments?studentId=...`
- `/resource-packs?studentId=...`

请求会透传插件 UI 所需的 token 和 `pluginSurfaceSession`，以适配 HanaAgent 插件页面宿主。

## 5. 学生画像功能

### 5.1 功能说明

`analyze-student-profile` 用于分析学生学习信号，并生成稳定画像结构。输入可包含：

- `studentId`
- `conversationText`
- `summary`
- `assessmentResult`

输出画像包含六个维度：

- `goals`：学习目标。
- `subjects`：学科或主题。
- `preferences`：学习偏好。
- `strengths`：优势。
- `weaknesses`：薄弱点。
- `mastery`：掌握度记录。

### 5.2 用途

- 将一次对话中的教育信号沉淀为长期上下文。
- 为路径规划提供目标、学科和薄弱点。
- 为 memory 写入提供事实和 pin 候选。
- 为教师避免重复询问学生背景。

### 5.3 教育样例

输入：“学生正在学 TypeScript 函数，目标是通过数据结构课程。TA 喜欢用例子理解概念，偏好中文解释。最近递归和复杂度分析容易错，但编程练习完成度较高。”

预期系统得到：

- subjects 包含 TypeScript、数据结构、递归或复杂度。
- preferences 包含例子驱动、中文解释。
- weaknesses 包含递归、复杂度或评估中的错误模式。
- mastery 包含 TypeScript、recursion 等掌握度。

### 5.4 后端管理背景

画像写入 `students/{studentId}/profile.json`。文件结构包含：

- `version`
- `current`
- `snapshots`

每次写入都会保留快照。画像分析还会通过事件总线请求 `agent:memory-write`，把教育事实写入 Agent memory，并触发 `education.profile.updated` 事件。

安全管理要求：

- `studentId` 必须是安全路径片段。
- evidence 写入前需要脱敏。
- memory 写入必须绑定合法 `agentId` 和 `sessionPath`。

## 6. 学习路径功能

### 6.1 功能说明

`plan-learning-path` 根据学生画像、课程目标、当前进度和学科信息生成学习路径。默认路径由三类步骤组成：

- review：复习课程目标的前置知识。
- practice：围绕薄弱点或重点主题练习。
- assessment：对课程目标做阶段评估。

每个步骤会同步生成 `todoItems`，便于后续自动化或教师跟进。

### 6.2 用途

- 把学生画像转化为下一步可执行教学计划。
- 给教师提供课前准备顺序。
- 给后续评估提供路径上下文。
- 支持工作台展示路径进度。

### 6.3 教育样例

学生 `stu-001` 的目标是“掌握递归并能完成二叉树遍历题”，薄弱点是 `base case` 和 `call stack`。

系统生成：

- 复习递归前置知识。
- 专项练习 base case 或 call stack。
- 对二叉树遍历进行阶段评估。

### 6.4 后端管理背景

路径写入 `students/{studentId}/paths/{pathId}.json`。路径记录包含：

- `pathId`
- `studentId`
- `courseGoal`
- `status`
- `profileVersion`
- `dependencies`
- `steps`
- `todoItems`

路径依赖同一学生的 profile 和 assessments。后续评估可根据掌握度更新步骤状态。

## 7. 学习评估功能

### 7.1 功能说明

`assess-learning` 根据练习、测验或课堂表现证据生成评估结果。输入可包含：

- `studentId`
- `pathId`
- `topic`
- `evidence`

系统会把证据转换成 0 到 1 的掌握度，并汇总错误模式。

### 7.2 用途

- 记录一次学习结果。
- 更新学生画像中的 mastery 和 weaknesses。
- 推动学习路径从 `planned` 进入 `in_progress` 或 `completed`。
- 触发后续自动化跟进。

### 7.3 教育样例

证据：

- 递归题得分 6/10。
- 调用栈题答对。
- 错误模式为 `base case missing`。

系统更新：

- recursion mastery 为 0.6。
- call stack mastery 为 1。
- weaknesses 加入 base case missing。
- 相关路径步骤根据掌握度更新完成状态。

### 7.4 后端管理背景

评估写入 `students/{studentId}/assessments/{assessmentId}.json`。同时：

- 更新 `profile.json` 中 mastery 和 weaknesses。
- 若有 `pathId`，读取路径并更新步骤状态。
- 触发 `education.assessment.done` 事件。

安全管理要求：

- `studentId` 和 `pathId` 都必须通过安全校验。
- 证据结构允许来自不同教学场景，但不应包含无需保存的敏感原文。

## 8. 资源包编排功能

### 8.1 功能说明

`orchestrate-learning-pack` 用于围绕学生、主题或课程目标编排学习资源包。资源包可包含：

- 教案 `lesson_plan`
- 练习 `exercise_set`
- 案例 `case_study`
- 概念图 `concept_map`
- 视频脚本 `video_script`
- 自定义资源，如 rubric

系统会根据复杂度选择编排方式：

- 简单或标准资源包：拆分为多个 subagent 子任务。
- 复杂或 workflow 资源包：交给 workflow 协调。

所有最终文件统一由父流程通过 `stage_files` 交付。

### 8.2 用途

- 为下一节课准备一组教师可用材料。
- 把多种资源类型纳入同一个交付状态。
- 支持异步子任务完成后再收敛为 ready。
- 在资源 ready 后通知教师或同步到 Bridge 目标。

### 8.3 教育样例

标准资源包：

学生 `stu-201` 正在学习 BFS 和 DFS。教师请求 “Graph traversal pack”，已有教案文件和练习文件。系统会生成默认五类子任务，并把 `sf_lesson`、`sf_exercises` 通过 `stage_files` 暂存。

复杂资源包：

学生 `stu-202` 准备期末复习，教师需要 lesson plan、exercise set、concept map、video script、case study 和 rubric，并希望发送给 `teacher-chat`。系统使用 workflow 编排，ready 后再触发 Bridge 同步。

### 8.4 后端管理背景

资源包写入 `students/{studentId}/resources/{packId}.json`。资源包包含：

- `packId`
- `studentId`
- `title`
- `status`
- `orchestration`
- `delivery`
- `artifacts`

状态说明：

- `ready`：已有 staged files，可交付。
- `pending_artifacts`：子任务尚未产生可暂存文件，或文件暂存失败。

资源包收敛机制由 `resource-pack-convergence` 管理。若子任务异步返回 success、failed 或 aborted，系统会判断所有子任务是否终态；有文件则 stage 并通知，没文件则保持 pending。

Bridge 管理要求：

- Bridge 目标必须包含 `platform` 和 `chatId`。
- 子任务不能直接外发文件。
- 外部同步由父流程统一执行，便于审计和失败处理。

## 9. 教育自动化功能

### 9.1 功能说明

教育插件监听教育事件，并把事件转换为后续动作请求：

- 画像更新后，生成待办或提示教师复核薄弱点。
- 评估完成后，生成教师面向的后续干预提示。
- 资源包 ready 后，请求通知或交付。

### 9.2 用途

- 减少教师在画像、路径、评估之间手动搬运信息。
- 确保重要学习变化不会沉没在对话中。
- 让资源包从“生成完成”自然进入“提醒与交付”。

### 9.3 后端管理背景

教育自动化通过事件总线工作，不替换原有 automation 系统。若 bus handler 不存在，系统返回 skipped 信息，不应导致主工具失败。自动化默认使用插件私有可见性，避免把内部教育事件误暴露到不相关上下文。

## 10. 教育功能与后端对应关系

本节说明“后端说明”如何对应每个教育功能。教育版后端不是单独做一套通用管理后台，而是在 `education-core` 插件内为每个教育功能提供工具入口、数据读写、事件联动、页面读取接口和发布验收约束。

| 教育功能 | 后端入口 | 数据管理对象 | 事件/联动 | 后端管理责任 |
| --- | --- | --- | --- | --- |
| 教育工作台页面 | `GET /page`、`GET /profile`、`GET /paths`、`GET /assessments`、`GET /resource-packs` | 只读聚合视图：画像、路径、评估、资源包 | 页面加载完成后向宿主发送 ready 消息 | 校验 `studentId`，按学生维度聚合数据，处理空状态和接口错误，透传插件 token 与 surface session |
| 学生画像 | 工具 `analyze-student-profile`，接口 `GET /profile` | `students/{studentId}/profile.json` | 触发 `education.profile.updated`，请求 `agent:memory-write` | 提取六类画像维度，保存 current 和 snapshots，脱敏 evidence，写入教育事实和 pin 候选 |
| 学习路径 | 工具 `plan-learning-path`，接口 `GET /paths` | `students/{studentId}/paths/{pathId}.json` | 路径本身不直接发事件，供评估和工作台读取 | 读取画像与输入目标，生成 review/practice/assessment 步骤，维护 `todoItems` 和依赖关系 |
| 学习评估 | 工具 `assess-learning`，接口 `GET /assessments` | `students/{studentId}/assessments/{assessmentId}.json`，同时更新 `profile.json` 和可选 path | 触发 `education.assessment.done` | 计算 mastery，归并错误模式，更新画像 weakness/mastery，按评估结果推进路径步骤状态 |
| 资源包编排 | 工具 `orchestrate-learning-pack`，接口 `GET /resource-packs` | `students/{studentId}/resources/{packId}.json` | 触发 `education.resource_pack.ready`，可调用 notify 和 Bridge sync | 拆分 subagent 或 workflow 子任务，收集 artifacts，统一 stage files，管理 ready/pending_artifacts 状态 |
| 资源包异步收敛 | `createEducationResourcePackConvergence` 监听 deferred result | pending resource pack 内的 child task 结果 | 子任务终态后再次触发 `education.resource_pack.ready` | 等待异步子任务完成，收集成功产物，补做 stage files、notify、Bridge sync，避免无文件时误标 ready |
| 教育自动化 | `createEducationAutomationBridge` 监听教育事件 | 事件 payload、todo 请求、通知请求 | `education.profile.updated`、`education.assessment.done`、`education.resource_pack.ready` | 将教育事件转成待办、教师跟进提示或资源包通知；handler 不存在时返回 skipped，不阻断主链路 |
| Bridge 交付 | `bridgeTargets` 参数与 `bridgeSync` adapter | 资源包 delivery 中的 `bridgeTargets` 和 `stageFiles` | 资源包 ready 后由父流程发起 | 过滤无效目标，确保外部同步由父流程统一执行，子任务不得直接外发 |
| 教育插件健康检查 | `GET /health` 和 bus request `education-core:health` | 插件工具、能力、事件主题声明 | 插件加载时注册 health handler | 给 QA、发布脚本或宿主确认教育插件已加载，能力声明和事件主题可用 |

### 10.1 学生画像的后端管理背景

画像后端管理的是“学生长期学习信号”。它不只保存页面展示数据，还会把稳定事实同步到 Agent memory。后端需要同时保证三件事：

- 教育数据可追踪：每次画像写入都保留快照。
- 记忆可复用：画像中的事实和 pin 候选写入当前 Agent 的 memory。
- 隐私可控：对 evidence 和 pin 中的敏感内容做脱敏，并拒绝不安全 `studentId`。

### 10.2 学习路径的后端管理背景

路径后端管理的是“下一步教学行动”。它把画像和教师目标转成可执行步骤，并通过 `todoItems` 给自动化和界面使用。路径本身保存为独立 JSON，后续评估会读取并更新它，因此后端必须维护 `pathId`、`studentId`、`dependencies` 和步骤状态的一致性。

### 10.3 学习评估的后端管理背景

评估后端管理的是“学习证据如何改变学生状态”。一次评估不会只生成历史记录，还会反写画像和路径：

- 评分、正确/错误、passed 等证据会归一化成 mastery。
- errorPattern 会进入画像 weaknesses。
- 已绑定路径时，达到掌握阈值的主题会推进对应步骤。
- 完成后发出 `education.assessment.done`，供自动化生成后续干预提示。

### 10.4 资源包的后端管理背景

资源包后端管理的是“教学材料从生成到可交付的状态”。它需要区分“子任务已发起”和“文件真的可交付”：

- 有可 stage 的文件时，资源包才可进入 `ready`。
- 无文件或子任务未完成时，资源包保持 `pending_artifacts`。
- 子任务异步完成后，由收敛器二次判断是否 stage、notify、Bridge sync。
- Bridge 同步必须在父流程执行，便于统一审计和失败处理。

### 10.5 工作台页面的后端管理背景

工作台页面后端管理的是“教育数据的只读聚合展示”。页面不直接修改教育数据，而是通过四个接口读取当前学生的画像、路径、评估和资源包。这样做的好处是页面可以稳定作为验收和运营入口，而写入行为集中在教育工具里，便于测试和审计。

## 11. 后端接口说明

### 11.1 健康检查

`GET /health`

返回：

- `ok`
- `plugin`
- `tools`
- `capabilities`
- `eventTopics`

用途：确认教育插件加载、工具声明、能力声明和事件主题可用。

### 11.2 画像接口

`GET /profile?studentId={studentId}`

返回：

- `studentId`
- `profile`
- `links`
- `meta`

用途：工作台画像区域读取学生长期画像。

### 11.3 路径接口

`GET /paths?studentId={studentId}`

返回：

- `studentId`
- `items`
- `meta.count`

用途：工作台学习路径区域展示路径列表。

### 11.4 评估接口

`GET /assessments?studentId={studentId}`

返回：

- `studentId`
- `items`
- `resourcePacks`
- `meta.count`
- `meta.resourcePackCount`

用途：展示评估历史，并给页面提供资源包数量关联信息。

### 11.5 资源包接口

`GET /resource-packs?studentId={studentId}`

返回：

- `studentId`
- `items`
- `meta.count`

用途：展示资源包交付状态和产物信息。

## 12. 数据管理说明

### 12.1 存储结构

当前教育版第一阶段使用文件型数据访问层。默认目录结构：

```text
students/
  {studentId}/
    profile.json
    paths/
      {pathId}.json
    assessments/
      {assessmentId}.json
    resources/
      {packId}.json
```

### 12.2 快照策略

profile、path、resource pack 使用 wrapper 保存：

- `version`
- `current`
- `snapshots`

assessment 当前按单次记录写入，也保留 assessment snapshot。这样能支持后续审计、回归和数据迁移。

### 12.3 数据访问替换背景

代码中已通过 `EducationDataAccess` 抽象隔离读写。当前默认实现是文件读写，后续如迁移到数据库或统一内容层，应替换 data access 实现，而不是改写工具、页面和路由。

### 12.4 安全边界

后端会校验：

- `studentId`
- `pathId`
- `assessmentId`
- `packId`

这些 ID 不得包含路径穿越或不安全路径片段。文件写入使用原子写入，降低写入中断造成的数据损坏风险。

## 13. 插件和发布管理说明

### 13.1 插件能力

`education-core` 插件声明能力：

- `session`
- `agent`
- `model.sample`
- `usage.read`
- `bridge.send`

工具列表：

- `analyze-student-profile`
- `plan-learning-path`
- `assess-learning`
- `orchestrate-learning-pack`

插件在启动时加载，并注册 health bus handler、教育自动化桥和资源包收敛处理。

### 13.2 与原系统关系

教育版不是独立产品骨架。它复用 HanaAgent 原有桌面、插件系统、Agent、memory、workflow、Bridge 和打包链路。教育能力集中在 `plugins/education-core/`。

默认助手面板也复用原版角色牌机制，不新增独立多智能体壳。`hanako / butter / ming` 在教育版分别显示为启发教师、陪伴教师、严谨教师；`kong` 作为兼容 key 保留，用户可见名为“元”，表示模型本来的样子，不额外扮演教师。

### 13.3 发布门禁

教育版发布前应执行：

```bash
npm run test:education
npm run smoke:education
npm run dev:renderer
npm run start:vite
```

需要 Windows 包时执行：

```bash
npm run dist:win:education
```

`dist:win:education` 会先执行教育 RC 准备，再复用现有 `dist:win` 打包链路。

## 14. 当前限制

- 学生画像抽取以规则和启发式为主，不等同于完整教育诊断模型。
- 文件型存储适合首版验证，不代表最终大规模机构后台方案。
- 教育工作台主要是查看和验收入口，复杂编辑能力尚未展开。
- Bridge 真正送达依赖外部平台配置和 adapter 可用性。
- 当前教育版不提供班级、组织、家长账号、权限分层和成绩册。

## 15. 后续建议

- 增加教师可编辑画像和路径的界面。
- 为不同学科扩展画像抽取样例和评估规则。
- 将教育数据访问层迁移到可查询、可索引、可备份的统一存储。
- 增加资源包模板库和教师审核流程。
- 增加真实 Bridge 平台的端到端交付回执。
