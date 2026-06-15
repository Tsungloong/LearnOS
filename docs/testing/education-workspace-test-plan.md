# 教育工作台测试计划

## 1. 测试目标

本文档用于验证 MyTeacher 教育工作台在真实自学场景中的主链路质量。测试对象包括教育核心插件 `education-core`、教育工作台页面、四个教育工具、文件型教育数据访问层、事件自动化、资源建议交付、Bridge 同步，以及教育版发布验收门禁。

本计划关注三类结果：

- 当前用户能围绕学习画像、学习路径、学习评估和资源建议完成一条自学与反思工作流。
- 后端能稳定保存和读取教育数据，并正确处理不安全 ID、隐私内容、异步资源产物和事件。
- 教育版发布前的自动化测试、手工冒烟和验收记录可追踪。

## 2. 测试范围

### 2.1 范围内

- 教育工作台页面 `/api/plugins/education-core/page` 的展示、导航、数据加载和空状态。
- 学习画像分析工具 `analyze-student-profile`。
- 学习路径规划工具 `plan-learning-path`。
- 学习评估工具 `assess-learning`。
- 学习资源建议编排工具 `orchestrate-learning-pack`。
- 教育数据接口：`/profile`、`/paths`、`/assessments`、`/resource-packs`、`/health`。
- 教育数据持久化目录：`students/{studentId}/profile.json`、`paths/*.json`、`assessments/*.json`、`resources/*.json`。
- 教育事件：`education.profile.updated`、`education.assessment.done`、`education.resource_pack.ready`。
- 与原系统能力的集成：memory、plugin、workflow、bridge、desktop settings。
- 教育版 RC 和 Windows 打包前验收链路。

### 2.2 范围外

- 独立 LMS、成绩册、班级管理后台。
- 第三方平台真实推送的端到端稳定性承诺。
- 大规模教学数据迁移、账号体系、机构权限模型。
- 完整安装包在全部目标 OS 上的人工回归。发布时仍需另行补充安装包级验收。

## 3. 测试依据

- 自动化矩阵入口：`npm run test:education`。
- 教育冒烟模板入口：`npm run smoke:education`。
- 教育 RC 文档入口：`npm run rc:education`。
- 手工冒烟清单：`docs/testing/education-smoke-checklist.md`。
- 发布候选说明：`build/education-release-candidate.md`。
- 插件清单：`plugins/education-core/manifest.json`。
- 核心实现：`plugins/education-core/`。

## 4. 测试环境

- Node.js：满足 `package.json` 中 `>=24.12.0 <25`。
- 依赖：已执行 `npm install`。
- 自动化测试：Vitest。
- 本地页面验收：
  - 先运行 `npm run dev:renderer`。
  - 再运行 `npm run start:vite`。
  - 在 Electron 内进入教育工作台页面。
- 发布验收：
  - 先运行 `npm run test:education`。
  - 再运行 `npm run smoke:education` 生成 `build/education-smoke-status.json`。
  - 手工填写每步 `status / evidence / notes`。
  - 需要 Windows 包时运行 `npm run dist:win:education`。

## 5. 测试数据设计

| 学习者 | 教育背景 | 画像信号 | 测试用途 |
| --- | --- | --- | --- |
| `self` | TypeScript 入门 | 喜欢中文讲解和例题，递归和复杂度薄弱 | 学习画像、路径规划、评估闭环 |
| `stu-201` | 大学算法课 / 图遍历 | 学习 BFS/DFS，需要讲解文档、练习和概念图 | 标准资源建议编排 |
| `stu-202` | 期末复习 / 综合专题 | 需要复杂资源建议、评分量规和 Bridge 发送 | workflow 编排和 Bridge 同步 |
| `stu-pending` | 待生成材料 | 子任务尚未返回文件 | 资源建议 pending 状态和异步收敛 |
| `stu-secret` | 隐私保护样例 | 学生输入中包含密码或敏感片段 | PII 脱敏与存储安全 |
| `../escape` | 非法输入 | 路径穿越 ID | 安全拒绝与无落盘 |

## 6. 自动化测试计划

### 6.1 教育矩阵

执行命令：

```bash
npm run test:education
```

覆盖层：

| 层级 | 覆盖来源 | 通过标准 |
| --- | --- | --- |
| bridge | `tests/bridge-*.test.ts` | 教育消息或资源建议不会破坏既有 Bridge 发送、会话关联和回执策略 |
| plugin | `tests/plugin-*.test.ts(x)` | `education-core` 可被插件系统发现、加载、授权和展示 |
| memory | `tests/memory-*.test.ts` | 学习画像事实、pin 候选和会话归属写入正确 |
| workflow | `tests/workflow-*.test.ts` | 复杂资源建议可走 workflow，且文件交付仍由父流程统一处理 |
| desktop-settings | `PluginsTab.test.tsx` | 教育插件在桌面设置和插件页不破坏原有插件管理行为 |

### 6.2 教育核心专项

建议在矩阵之外重点关注以下测试文件：

- `tests/education-core-profile.test.ts`
- `tests/education-core-learning.test.ts`
- `tests/education-core-orchestration.test.ts`
- `tests/education-core-data-access.test.ts`
- `tests/education-core-automation.test.ts`
- `tests/education-core-plugin.test.ts`
- `tests/education-release-contract.test.ts`

通过标准：

- 所有测试通过。
- 不出现写入仓库外路径、跨 Agent 会话归属、未脱敏敏感内容、资源建议误标记 ready 的问题。
- `education-release-contract` 能约束 RC 所需文档和命令入口。

## 7. 手工冒烟测试计划

### 7.1 准备

1. 执行 `npm run test:education`。
2. 执行 `npm run smoke:education`。
3. 启动 `npm run dev:renderer`。
4. 启动 `npm run start:vite`。
5. 打开桌面端，进入教育工作台。
6. 使用 `build/education-smoke-status.json` 记录证据。

### 7.2 主链路

| 步骤 | 操作 | 教育样例 | 期望结果 |
| --- | --- | --- | --- |
| 新建 Agent | 创建用于学习辅导的 Agent 并进入会话 | “我想整理 TypeScript 自学状态” | Agent 可进入会话，后续工具有 `agentId` 和 `sessionPath` |
| 开启记忆 | 在会话中记录当前用户长期学习信号 | `self` 喜欢例题，递归薄弱 | memory 可写入事实和 pin，教育画像事件可被触发 |
| 分析画像 | 调用画像分析 | 输入 TypeScript、递归、复杂度、中文讲解偏好 | 生成 goals、subjects、knowledge_base、mastery、weaknesses、error_patterns、cognitive_style、preferences 八类维度 |
| 生成路径 | 调用路径规划 | 目标：“掌握递归基础并能分析时间复杂度” | 生成 review、practice、assessment 三段式路径，状态为 `planned` |
| 完成评估 | 调用学习评估 | 递归题 6/10，base case missing | 写入评估记录，画像 mastery、weaknesses 和 error_patterns 更新，路径部分步骤完成 |
| 触发自动化 | 观察教育事件后的后续动作 | 画像更新或评估完成 | todo 或跟进提示被请求，不破坏原 automation |
| 交付资源建议 | 编排学习资源建议 | BFS/DFS 讲解文档、练习、概念图、阅读、代码实操 | 资源建议进入 `ready` 或 `pending_artifacts`，stage files 信息正确 |
| Bridge 发送 | 配置 Bridge 目标并同步资源建议 | 发给目标会话 | 仅当资源建议 ready 且有目标时触发 Bridge 同步 |

## 8. 功能级测试样例

### 8.1 学习画像分析

样例输入：

```json
{
  "studentId": "stu-001",
  "conversationText": "学生正在学 TypeScript 函数，目标是通过数据结构课程。TA 喜欢用例子理解概念，偏好中文解释。最近递归和复杂度分析容易错，但编程练习完成度较高。",
  "summary": "学习者目标：数据结构课程；偏好：例子驱动；薄弱点：递归、复杂度。",
  "assessmentResult": {
    "subject": "computer-science",
    "mastery": { "TypeScript": 0.7, "recursion": 0.35 },
    "errorPatterns": ["base case missing", "Big-O confusion"]
  }
}
```

检查点：

- 返回 `status=profile_analyzed`。
- 画像包含八个已审核维度：goals、subjects、knowledge_base、mastery、weaknesses、error_patterns、cognitive_style、preferences。
- 本地写入 `students/stu-001/profile.json`。
- `snapshots` 增加一条记录。
- 触发 `agent:memory-write`，事实标签包含 `education.profile`、`student:stu-001` 和 `dimension:<key>`。
- 触发 `education.profile.updated`。
- 包含敏感内容时，落盘 evidence 不应保留原始密码、token 等敏感片段。
- `studentId="../escape"` 时应抛错且不落盘。

### 8.2 学习路径规划

样例输入：

```json
{
  "studentId": "stu-001",
  "courseGoal": "掌握递归并能完成二叉树遍历题",
  "currentProgress": { "weakTopics": ["base case", "call stack"] },
  "subjects": ["data structure", "recursion"]
}
```

检查点：

- 返回 `status=path_planned`。
- 路径包含 `Review prerequisites`、`Practice`、`Assess progress` 三个步骤。
- `dependencies.profile` 和 `dependencies.assessments` 指向同一学生。
- `todoItems` 与步骤数量一致。
- 写入 `students/stu-001/paths/{pathId}.json`。
- 无画像时仍可用输入目标生成路径。

### 8.3 学习评估

样例输入：

```json
{
  "studentId": "stu-001",
  "pathId": "path-demo",
  "topic": "recursion",
  "evidence": [
    { "topic": "recursion", "score": 6, "maxScore": 10, "errorPattern": "base case missing" },
    { "topic": "call stack", "correct": true }
  ]
}
```

检查点：

- 返回 `status=learning_assessed`。
- 生成 `assessmentId`，写入 assessments 目录。
- mastery 计算为 0 到 1 之间的小数。
- errorPatterns 去重写入画像 weaknesses。
- 若绑定路径，掌握度达到阈值的 topic 或 review 步骤会更新为 completed。
- 触发 `education.assessment.done`。
- 非法 `pathId` 应被拒绝。

### 8.4 资源建议编排

标准资源建议样例：

```json
{
  "studentId": "stu-201",
  "title": "Graph traversal suggestion",
  "topic": "BFS and DFS",
  "artifacts": [
    { "kind": "lesson_plan", "fileId": "sf_lesson" },
    { "kind": "exercise_set", "fileId": "sf_exercises" }
  ]
}
```

检查点：

- 默认拆分 lesson_doc、concept_map、exercise_set、reading_list、coding_case 五类建议；video_script 仅在显式请求时出现。
- 简单或标准场景走 subagent。
- 文件统一通过 `stage_files` 交付。
- 有 staged files 时资源建议状态为 `ready`。
- 通知 payload 包含标题、学生和 `contextPolicy=record_when_delivered`。

复杂资源建议样例：

```json
{
  "studentId": "stu-202",
  "title": "Exam review suggestion",
  "complexity": "complex",
  "requestedArtifacts": ["lesson_plan", "exercise_set", "concept_map", "video_script", "case_study", "rubric"],
  "bridgeTargets": [
    { "platform": "telegram", "chatId": "teacher-chat", "sessionKey": "tg_dm_teacher@hana" }
  ]
}
```

检查点：

- `complexity=complex` 或 `workflow` 时走 workflow。
- Bridge 同步保持为父流程职责，子任务不能直接发外部平台。
- 没有 staged files 时不得标记 ready。
- 异步子任务返回文件后，pending 资源建议可收敛为 ready。
- `education.resource_pack.ready` 包含 `resourcePack`、`delivery` 和 `notificationHandled`。

### 8.5 教育工作台页面

访问样例：

```text
/api/plugins/education-core/page?studentId=stu-001
```

检查点：

- 页面加载 CSS 和 JS，不出现白屏。
- 顶部指标能显示画像维度数、路径数、评估数、资源建议数。
- 左侧或导航按钮能定位到画像、路径、评估、资源建议区域。
- 空数据时展示空状态，不抛前端错误。
- 接口 400 或 500 时展示数据加载失败信息。
- 主题、token、pluginSurfaceSession 参数能透传到资源请求和 API 请求。

### 8.6 后端接口

接口样例：

| 接口 | 样例 | 期望 |
| --- | --- | --- |
| `GET /health` | 无参数 | 返回 ok、plugin、tools、capabilities、eventTopics |
| `GET /profile?studentId=stu-001` | 已有画像 | 返回 profile、links、meta |
| `GET /paths?studentId=stu-001` | 已有路径 | 返回 items 和 count |
| `GET /assessments?studentId=stu-001` | 已有评估 | 返回 assessments 和 resourcePackCount |
| `GET /resource-packs?studentId=self` | 已有资源建议 | 返回资源建议 views；`resource-packs` 是兼容接口名 |
| `GET /profile?studentId=../escape` | 非法 ID | 返回 400 |

## 9. 非功能测试

### 9.1 安全

- 路径段 ID 只能是安全文件名片段，拒绝 `../`、绝对路径、路径分隔符。
- 敏感信息在画像 evidence 和 pin 写入前应脱敏。
- memory 写入必须绑定当前 Agent 和合法 sessionPath。
- Bridge 目标必须包含 platform 和 chatId，否则过滤。

### 9.2 可靠性

- 文件写入使用原子写入，避免半写状态。
- 每次 profile、path、资源建议记录更新保留 snapshots。
- 资源建议异步子任务失败时，不应误发通知或 Bridge。
- 数据目录不存在时应自动创建。

### 9.3 兼容性

- 教育版沿用原 HanaAgent 桌面、插件、打包和 Electron 启动链路。
- `education-core` 不应要求独立产品骨架。
- `dist:win:education` 必须先执行教育 RC gate，再复用现有 Windows 打包链路。

### 9.4 可观测性

- 手工验收结果写入 `build/education-smoke-status.json`。
- RC 文档引用最新验收状态。
- 自动化测试失败时能定位到 bridge、plugin、memory、workflow 或 desktop-settings 层。

## 10. 验收标准

发布前至少满足：

- `npm run test:education` 通过。
- `npm run smoke:education` 已生成验收模板。
- `npm run dev:renderer` 与 `npm run start:vite` 可支撑手工主链路。
- 7 个主链路步骤完成一次人工验收并记录证据。
- 教育工作台能读取并展示画像、路径、评估、资源建议。
- 资源建议不会在无文件时误标记 ready。
- 不安全 studentId、pathId、packId 被拒绝。
- 敏感信息不会原样写入画像 evidence 或 pinned memory。

## 11. 风险与补充测试

| 风险 | 影响 | 补充测试 |
| --- | --- | --- |
| 当前为文件型数据存储 | 大规模学生数据下性能和并发能力有限 | 构造 1000 个学生目录，测试列表读取和页面加载 |
| 前端文案和编码问题 | 中文显示可能受文件编码或构建影响 | 在 Electron 实机截图确认中文可读 |
| Bridge 依赖外部配置 | 本地无真实平台凭据时无法完整验收 | 使用 mock adapter 验证 payload，再做一轮真实平台抽样 |
| 异步子任务延迟 | 资源建议长时间 pending | 模拟 success、failed、aborted 三种 deferred event |
| 画像抽取规则仍偏启发式 | 教育语义覆盖有限 | 加入数学、英语、编程以外学科样例扩展回归 |
