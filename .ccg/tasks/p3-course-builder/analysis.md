# P3 Course Builder — 双模型分析

## Frontend 分析（Fable）

### 放置位置：新增第 8 个 tab「课程构建」

- 沿用 P2 加「教学轨迹」tab 的成熟路径：`routes/page.ts` nav 加 `<button data-education-nav="education-panel-course-builder">课程构建</button>` + 对应 `<article id="education-panel-course-builder">`。
- **不改动**现有 `learnos-course-workspace` 课程知识空间 demo 面板（有独立 DOM 测试 learnos-course-page-dom.test.ts 覆盖；红线：只加不改）。构建器完全住在新 tab。

### 工作台交互流（单面板状态机）

1. **课程列表**：GET /course-workspace/courses → 卡片列表，状态 chip（草稿/审查中/已发布）+ coverage 摘要（N 份资料 · M 条笔记）。
2. **创建课程**：表单（标题、学科）+「用示例课程快速创建」按钮（复用现有 demo manifest+files 作为种子数据，方便 bare demo 跑通）。
3. **课程详情**：章节列表 + 覆盖统计 +「生成构建草稿」按钮 → POST build。
4. **草稿审查**：build items 按章节分组，每项显示 材料类型（中文）/ 依据来源 chips / 质量门裁决 chip（通过/部分达标/需修改）+ 操作按钮「通过」「退回」。
5. **发布**：全部通过后「发布课程」可用 → POST publish → 状态 chip 变已发布；409（未全部通过）→ 中文提示不落 500。

### 中文标签层（不暴露内部命名）

- 课程状态：draft→草稿 · in_review→审查中 · published→已发布
- 质量裁决：pass→通过 · partial→部分达标 · revise→需修改
- 审查决定：pending→待审查 · approved→已通过 · revision_requested→已退回
- 材料类型沿用 displayCourseFileKind 风格新增映射（lesson_outline→课程讲纲 等，以后端最终枚举为准）

### 实现约定

- IIFE 内新增 renderCourseBuilder / loadCourseBuilder / bindCourseBuilderActions，复用 byId/escapeHtml/postJson/apiUrl/compact。
- 按钮绑定沿用 dataset 防重绑模式（`dataset.learnosBound`）。
- 测试钩子：`learnos:test-course-builder` CustomEvent；DOM 契约测试新文件或并入 learnos-page-dom.test.ts，断言中文-only（expectCleanChinese 惯例）、状态 chip、审查按钮 data 属性。

### 前端风险

- 面板内多级视图（列表→详情→审查）用局部状态变量 + 重渲染，不引框架；注意 innerHTML 重绘后按钮重新绑定。
- token/session 查询参数透传已由 apiUrl 处理，无新增。

## Backend 分析（Codex，SESSION 019f3d13-1ba0-79f1-8fe0-762424bcdb32）

### 数据布局（推荐方案 B：课程级目录 + 独立 build 记录）

```
<dataDir>/courses/<courseId>/
  course.json    # 轻量状态：status/manifest/indexSnapshot/currentBuildId/revision/时间戳
  files.json     # 文件内容快照（path+content，不作真实落盘路径）
  index.json     # CourseWorkspaceIndex 快照
  builds/<buildId>.json  # 构建记录（items + qualityReview + teacherReview），保留审查历史
```

- 课程是课程级可复用实体，**不挂 students/<id>/ 下**；学生侧未来只引用 courseId。
- 写入顺序：先 files/index/builds，最后 atomic rewrite course.json 作为可见状态提交点。
- 方案 A（build 嵌入 course.json）被否：文件膨胀、审查重写大对象、历史难追溯。

### 实体形状

- `PersistedCourse { schemaVersion:1, courseId, status: draft|in_review|published, manifest, indexSnapshot, fileCount, currentBuildId?, revision, createdAt, updatedAt, publishedAt? }`
- `CourseBuildRecord { schemaVersion:1, buildId, courseId, status: in_review|superseded|published, createdAt, indexRevision, items:[{ itemId, chapterId, objective, title, sourceRefs, draftMaterial, qualityReview{status: pass|partial|revise, reasons, writeBoundary}, teacherReview{decision: pending|approve|revise, decidedAt?, comment?} }] }`

### 端点（全部只加不改，/course-workspace/index 保持无状态 preview）

- R1: `POST /course-workspace/courses`（manifest/files/rootPath → 落盘+索引，bare-ctx → `stored:false` 200）；`GET /course-workspace/courses`；`GET /course-workspace/courses/:courseId`
- R2: `POST .../:courseId/build`（draft/in_review 可 build，build 后进 in_review；published → 409 course_published）；`GET .../builds`、`GET .../builds/:buildId`
- R3: `POST .../builds/:buildId/items/:itemId/review`（decision approve|revise；409 course_published / stale_build；404 build/item_not_found）；`POST .../:courseId/publish`（409 invalid_course_state / build_not_ready / stale_build / course_published）

### 纯函数核心

- `buildCourseDraft({courseId, index, buildId, createdAt, chapterIds?}) → CourseBuildRecord`：遍历章节×objectives（无 objectives 用章节标题兜底），调 selectCourseSourceRefs 取 refs，生成结构化草稿骨架（目标/来源摘录/教学动作/检查题），**不调模型**。
- 质量门 adapter `reviewCourseDraftItem`：把课程草稿语义映射进 reviewResourceCandidate（hasCourseSource、hallucinationRisk 由 grounding 推导、matchesLearnerProfile 恒 true），不直接暴露原函数。

### 风险

- 新增 `assertSafeCourseId` / `assertSafeBuildId`（同 assertSafeStudentId 级别，防路径穿越）；files[].path 只存 JSON 快照。
- atomicWriteSync 不保证 read-modify-write 串行 → revision 检查防丢更新。
- 发布前重读 course + current build，不信任请求体。
- store 层 `maybeCreateCourseStore(ctx)`，bare-ctx 全链路降级。
- rootPath 摄取沿用现有大小/数量上限，不扩大读取面。

## 综合结论

双方分析无冲突。采纳：方案 B 存储布局、409 状态机语义、纯函数 builder + 质量门 adapter、前端新 tab「课程构建」全中文标签层。最小 demo = R1 后端 + 列表/创建 UI。
