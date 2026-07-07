# P3 Course Builder — 实施计划

审批：用户已授权自主决策（"完成p3，流程思路和p2类似，你自己做决定，记得交叉审查"）→ 计划由总指挥（Fable）批准生效。
执行模式：模式 B 变体（沿用 P2）——Codex 写后端，Fable 写前端，双向交叉审查。

## 批次划分（最小 demo 先行）

### Batch 1 — 最小 demo（R1 + 前端骨架）

**Codex（后端）**：
1. `plugins/education-core/lib/education-ids.ts` — 新增 `assertSafeCourseId` / `assertSafeBuildId`（沿用现有函数风格）。
2. `plugins/education-core/lib/course-knowledge/course-store.ts`（新）— `maybeCreateCourseStore(ctx)`；`saveCourse` / `listCourses` / `readCourse`（course.json + files.json + index.json，atomic write，写入顺序 files/index → course.json；revision 从 1 起）。bare-ctx → null store。
3. `plugins/education-core/routes/course-workspace.ts` — 追加 `POST /course-workspace/courses`、`GET /course-workspace/courses`、`GET /course-workspace/courses/:courseId`（复用现有 readBody/校验/rootPath 限制；bare-ctx → `stored:false`，绝不 500）。
4. 测试：`tests/learnos-course-store.test.ts`（新）+ 扩展 `tests/learnos-course-workspace-routes.test.ts`（create/list/detail + bare-ctx + unsafe courseId）。

**Fable（前端）**：
5. `plugins/education-core/routes/page.ts` — nav 加「课程构建」tab + `education-panel-course-builder` 面板。
6. `plugins/education-core/assets/education-page.js` — renderCourseBuilder（课程列表 + 状态 chip）、创建表单（含「用示例课程快速创建」）、`learnos:test-course-builder` 钩子。

**Demo 验证**：live server 创建课程 → 列表 → 详情 coverage。跑通后进 Batch 2。

### Batch 2 — 扩写（R2 + R3 + 完整审查 UI）

**Codex（后端）**：
1. `plugins/education-core/lib/course-knowledge/course-builder.ts`（新）— 纯函数 `buildCourseDraft` + 质量门 adapter `reviewCourseDraftItem`（映射进 reviewResourceCandidate）。
2. course-store 扩展：`saveBuild` / `readBuild` / `listBuilds` / `applyItemReview` / `publishCourse`（revision 检查、发布前重读、build 状态 superseded 处理）。
3. 路由：build / builds list+get / item review / publish，按 analysis.md 的 409 语义。
4. 测试：`tests/learnos-course-builder.test.ts`（确定性 build、general_supplement → revise、objectives 兜底）+ 路由 409 状态机全覆盖（draft publish、published build、published review、stale build、pending item publish）。

**Fable（前端）**：
5. 课程详情视图：「生成构建草稿」按钮 → 草稿逐项审查（章节分组、质量裁决 chip、通过/退回按钮）→ 全通过后「发布课程」；409 → 中文提示。
6. 中文标签层：draft→草稿 · in_review→审查中 · published→已发布 · pass→通过 · partial→部分达标 · revise→需修改 · pending→待审查 · approve→已通过（教师）· revise(teacher)→已退回。
7. DOM 契约测试（learnos-page-dom.test.ts 或新文件）：中文-only、审查按钮 data 属性、发布状态流转。

### Batch 3 — 交叉审查 + 收官

1. Fable 审 Codex 后端 diff（契约红线、安全、降级）；Codex 审 Fable 前端 diff（resume session）。
2. 修复 → 全量验证：LearnOS 套件 + 教育矩阵 + typecheck + eslint。
3. live server 端到端：创建 → build → 逐项审查 → publish → 复查 GET。
4. roadmap P3 标记阶段性 done（注明 deferred：多模态摄取、模板实例化、模型采样正文）；task.json 收官；分批 commit（backend / frontend / docs+task）。

## 红线（对 Codex builder 强调）

- ⛔ 只改分配的后端文件；不碰 assets/education-page.js、routes/page.ts、learnos-replay.ts、DRIFT_FIELDS。
- ⛔ /course-workspace/index 请求/响应零改动；新响应字段只加不改。
- ⛔ bare-ctx 降级，绝不 500；错误码 snake_case。
- 测试跑绿后才算完成：`npx vitest run tests/learnos-course-*.test.ts`。

## 风险与缓解

- 并发 read-modify-write → revision 单调递增 + 保存时校验（Batch 2 实现，Batch 1 预留字段）。
- 前后端契约漂移 → 每批次后端先落地，前端按实际响应对齐；交叉审查兜底。
- files.json 大文件 → 沿用现有 120 文件/512KB 上限。
