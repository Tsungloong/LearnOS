# 教育工作台功能说明书

## 1. 产品定位

教育工作台是 MyTeacher 教育版建立在 HanaAgent 原有能力之上的学习辅助入口。它不做传统 LMS、成绩册、班级管理系统、机构后台或独立资源中心，而是把 HanaAgent 原有的对话、记忆、工具、workflow、角色牌和 Bridge 能力组织成一个面向当前用户自学与自我反思的工作台。

已审核基线如下：

- 软件对象只有一个：当前用户；当前用户同时也是学习者。
- 产品语义默认使用 `self`。代码接口可以保留 `studentId` 字段作为兼容层，但不引入教师端、学生端、班级端或机构后台。
- 教育功能和对话绑定，默认提供观察、评估和建议，不默认接管 HanaAgent 主提示词，也不直接污染主对话上下文。
- 画像系统复用原版长期记忆。`sessions/*.jsonl` 保存原始学习过程，`memory/facts.db` 保存长期可检索教育事实，`profile.json` 保存结构化教育画像投影。
- 资源推荐是学习建议的一部分，不作为首版独立资源中心主线。
- 视频和动画生成暂缓，当前只保留脚本、分镜或后续专项标记。
- 多智能体能力复用原版助手角色牌、workflow 和子任务机制，不新增一套脱离 HanaAgent 的多智能体外壳。

核心目标是让当前用户在同一条学习工作流中完成：

- 从自然语言对话中形成长期学习画像。
- 生成可执行学习路径。
- 根据练习、反思和评估证据更新掌握度、知识短板和易错模式。
- 生成讲解文档、概念图、练习题、拓展阅读、代码实操等资源建议。
- 把教育建议作为侧向辅助，用于自学、公平获取教育支持和持续自我进步。

## 2. 用户与使用背景

首版默认对象就是当前使用软件的人。这个人既是账号用户，也是学习者，不再额外建“教师/学生/班级/机构”角色体系。

典型场景：

当前用户正在学习 TypeScript 和数据结构。TA 偏好中文讲解和例题驱动，最近在递归 base case、调用栈和 Big-O 分析上反复出错。系统应从对话和评估中沉淀这些长期信号，形成“先补前置知识、再专项练习、最后评估反馈”的路径，并在触发阈值足够高时给出资源建议，而不是几句话就频繁插入干预。

## 3. 功能总览

| 模块 | 功能 | 用途 | 当前实现位置 |
| --- | --- | --- | --- |
| 教育工作台页面 | 汇总画像、路径、评估、资源建议 | 给当前用户提供自学查看入口 | `plugins/education-core/routes/page.ts`、`assets/education-page.*` |
| 学习画像 | 从对话、摘要、评估中提取稳定维度 | 形成长期学习记忆投影 | `tools/analyze-student-profile.ts` |
| 学习路径 | 根据画像、目标和薄弱点生成步骤 | 转化为可执行学习计划 | `tools/plan-learning-path.ts` |
| 学习评估 | 汇总证据、计算掌握度、更新画像 | 让练习结果反哺后续学习 | `tools/assess-learning.ts` |
| 资源建议编排 | 拆分或编排学习资源产物 | 生成可采纳的学习支持材料 | `tools/orchestrate-learning-pack.ts` |
| 自动化事件 | 对画像、评估、资源事件做后续处理 | 推动 todo、通知、资源收敛 | `lib/education-automation.ts`、`resource-pack-convergence.ts` |
| Bridge 交付 | 将 ready 资源建议同步到目标会话 | 用于跨会话学习延续 | `bridge.send` capability 与 orchestration adapter |
| 后端数据管理 | 文件型读写、快照、安全 ID | 管理教育数据生命周期 | `lib/education-data-access.ts` |

## 4. 教育工作台页面

页面默认按 `self` 读取并展示四类信息：

- 学习画像：学习目标、主题、知识基础、掌握程度、知识短板、易错模式、认知风格、学习偏好。
- 学习路径：课程目标、步骤、状态和待办项。
- 学习评估：评估历史、掌握度变化、错误模式。
- 资源建议：建议状态、交付协议、产物数量、子任务数量。

页面通过 `studentId` 查询参数兼容历史接口，默认学习者为 `self`。页面是只读聚合入口，写入行为集中在教育工具和 action route 中，便于审计。

## 5. 学习画像

`analyze-student-profile` 用于分析当前用户的学习信号，并生成结构化画像投影。输入可包含：

- `studentId`
- `conversationText`
- `summary`
- `assessmentResult`

输出画像包含八个已审核维度：

- `goals`：学习目标。
- `subjects`：学科或主题。
- `knowledge_base`：知识基础。
- `mastery`：掌握程度。
- `weaknesses`：知识短板。
- `error_patterns`：易错模式。
- `cognitive_style`：认知风格。
- `preferences`：学习偏好。

每个维度保留 `values/evidence/updatedAt`，并带有 `confidence/sourceRefs/status`。这些字段用于区分“可沉淀事实”“稳定观察”和“仍需复核的推断”。

画像写入 `students/{studentId}/profile.json`。该文件是教育画像投影，不是第二套长期记忆。长期可检索事实通过 `agent:memory-write` 写入原版 `facts.db`，并带 `education.profile`、`student:<id>`、`dimension:<key>`、`schema:education-profile-v2` 标签。

## 6. 学习路径

`plan-learning-path` 根据当前画像、课程目标、进度和主题生成学习路径。默认路径由三类步骤组成：

- review：补前置知识。
- practice：围绕薄弱点或重点主题练习。
- assessment：对阶段目标做评估。

每个步骤同步生成 `todoItems`，便于后续自动化或工作台展示。路径写入 `students/{studentId}/paths/{pathId}.json`，后续评估可根据掌握度推进步骤状态。

## 7. 学习评估

`assess-learning` 根据练习、测试、代码运行或自我反思证据生成评估结果。系统会把分数、正确/错误、passed 等证据归一化为 0 到 1 的掌握度，并汇总 `errorPattern`。

评估会同时：

- 写入 `students/{studentId}/assessments/{assessmentId}.json`。
- 更新画像中的 `mastery`。
- 将错误模式同步到 `weaknesses` 和 `error_patterns`。
- 如果绑定了路径，则按掌握度推进相关步骤。
- 触发 `education.assessment.done`，供后续自动化生成学习建议。

## 8. 资源建议编排

`orchestrate-learning-pack` 是历史兼容工具名，产品语义是“资源建议编排”。它围绕当前学习者、主题或课程目标生成建议性学习材料。首轮默认资源类型为：

- 讲解文档 `lesson_doc`
- 概念图 `concept_map`
- 练习题 `exercise_set`
- 拓展阅读 `reading_list`
- 代码实操 `coding_case`

`lesson_plan`、`practice_set`、`case_study` 等旧名称继续作为兼容别名。`video_script` 和 `animation_storyboard` 只在显式请求时使用，不作为默认资源类型；真实视频和动画生成暂缓到后续专项。

系统会根据复杂度选择编排方式：

- 简单资源建议：拆分为多个 subagent 子任务。
- 复杂或 workflow 资源建议：交给 workflow 协调。

所有最终文件统一由父流程通过 `stage_files` 交付。子任务不得直接外发文件。

## 9. 对话绑定与触发阈值

教育功能的方向是对话侧向辅助，而不是主 Agent 人格替换。已审核触发机制如下：

- P0 依赖显式按钮和工作台状态，例如刷新观察、生成路径、记录评估、生成资源建议、采纳建议、调整思考强度、调整资源机关模式和调整记忆策略。
- 高质量自然语言只作为辅助触发，例如“我想系统学”“我一直卡住”“帮我判断哪里薄弱”“给我练习/材料/项目案例”。
- 触发后由 education-core 读取教育会话状态，生成可审查的教育事件，而不是单纯把变量塞进提示词后等待自然触发。
- 触发阈值要高，避免几句话就推送资源或污染上下文。
- 建议应基于画像、记忆检索、评估结果、近期上下文、问题复杂度、持续性和用户选择的思考强度综合判断。
- 默认不直接干预 HanaAgent 主提示词；需要影响回答风格时，优先作为建议或可选上下文，且仅在用户确认后产生一次性短提示。
- 原有 HanaAgent 逻辑链、记忆系统、提示词和人格编排继续复用。

当前实现链路必须保持可审查：桌面端只为 `education-core` 插件页面和教育拓展卡片绑定当前 `sessionPath`，普通插件不自动获得会话路径；插件页面把 `sessionPath` 传给 education-core；用户采纳建议后，education-core 通过 `session:set-next-turn-context` 注册一条 `education-sidecar` 下一轮策略；`session-coordinator` 在下一次该会话 prompt 时合并并消费它，之后不再重复注入。这个链路是显式按钮 + 工作台状态 + 事件流的实现，不是依赖几个自然语言变量自行触发。

教育侧车的一次性策略只允许描述辅导策略，例如主题、目标、建议角色、资源机关和记忆边界。它不得重写 HanaAgent 人格，不得默认写入长期记忆，也不得把大段原始对话塞进上下文。

资源建议不是独立资源中心，而是信号驱动的小机关。资源机关模式分为 `关闭`、`手动`、`严格审查` 和 `测试模式`。`严格审查` 只提高审查密度，不代表自动注入或自动推送；`测试模式` 用于开发调试或客户演示，可以降低阈值，但必须在 UI 和事件流中显式标注“当前为测试模式/已降低阈值”。

记忆按三层管理：

- 临时建议：保存在对话旁建议卡或工作台观察气泡中，只影响当前或下一轮。
- 教育画像：由 education-core 持久化为结构化画像、路径和评估投影。
- 长期记忆：沿用 HanaAgent 原版记忆系统，只写稳定、跨会话有价值、经过确认或达到稳定证据阈值的教育事实。

## 10. 助手角色复用

默认助手面板复用原版角色牌机制，不新增独立多智能体壳。教育角色模板沿用原版 Agent 规格，后端保存为可直接迁移到原版 agents 目录的角色文件夹，前端提供打开保存目录的入口，方便用户拖入或登记新 Agent。

标准角色卡目录包含：

- `config.yaml`
- `identity.md`
- `ishiki.md`
- `public-ishiki.md`
- `description.md`
- 可选 `avatars/agent.png` 或 `avatars/agent.webp`

默认基础角色设定如下：

- `hanako`：启发教师，偏苏格拉底式追问与概念澄清。
- `butter`：陪伴教师，偏情绪支持、节奏管理和鼓励式反馈。
- `ming`：严谨教师，偏结构化推理、纠错和高标准练习。
- `kong`：兼容 key 保留，用户可见名为“元”，表示模型本来的样子，不额外扮演教师。

工作台还可以提供场景角色模板，用于 workflow 和 subagent 调用，例如 `砚` 审题拆题、`衡` 评估纠错、`岚` 类比图解、`启` 微练习、`舟` 项目实操、`灯` 复盘日志、`隅` 对抗审查。

这些角色本质上复用原版助手牌、workflow 和子任务能力，满足“多智能体协同”的工程表达，同时保持原系统自由度。头像和整体画风暂不定稿，后续继续审查；当前仅确认需要兼容原版角色规格，并保持教育产品体验一致。

## 11. 后端接口

- `GET /health`：确认教育插件加载、工具声明、能力声明和事件主题。
- `GET /profile?studentId={studentId}`：读取学习画像；省略 `studentId` 时默认 `self`。
- `GET /paths?studentId={studentId}`：读取学习路径。
- `GET /assessments?studentId={studentId}`：读取评估历史。
- `GET /resource-packs?studentId={studentId}`：读取资源建议交付状态。接口名保留 `resource-packs` 是兼容层。

## 12. 存储结构

当前教育版第一阶段使用文件型数据访问层：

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

`profile`、`path`、资源建议记录使用 wrapper 保存 `version/current/snapshots`。`assessment` 当前按单次记录写入。代码通过 `EducationDataAccess` 抽象隔离读写，后续迁移数据库时替换 data access 实现即可。

## 13. 发布与验收

教育版不替换原产品骨架，继续复用现有桌面、插件、Agent、memory、workflow、Bridge 和打包链路。发布前建议执行：

```bash
npm run test:education
npm run smoke:education
npm run dev:renderer
npm run start:vite
```

本轮开发不把全量手工 smoke 作为完成条件，当前重点是把已审核的教育共识落到实现和文档。

## 14. 当前限制

- 画像抽取以规则和启发式为主，不等同于完整教育诊断模型。
- 文件型存储适合首版验证，不代表最终大规模存储方案。
- 对话触发机制的原则已审核，仍需后续实现具体阈值计算、冷却、事件记录和上下文注入策略。
- 真实视频、动画、多模态生成暂缓。
- 当前教育版不提供班级、组织、家长账号、权限分层和成绩册。

## 15. 后续建议

- 做“对话绑定评估侧车”：读取近期对话、画像和 memory，达到阈值时才给 HanaAgent 提供建议。
- 为不同学科扩展画像抽取样例和评估规则。
- 将教育数据访问层迁移到可查询、可索引、可备份的统一存储。
- 增加资源建议的用户反馈入口，用反馈反向修正画像和路径。
- 后续专项解决视频/动画生成与可视化讲解。
