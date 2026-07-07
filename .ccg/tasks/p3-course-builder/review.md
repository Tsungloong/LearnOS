# P3 Course Builder — 交叉审查记录（Round 1，最终轮）

## Fable 审 Codex 后端 → PASS（无 Critical）

- 契约红线：/course-workspace/index 零改动；新端点响应只加字段；bare-ctx 全链路降级（create/list → stored:false 200，detail/build 相关 → 404/degraded），无裸 500（意外异常 → 503 course_store_unavailable）。
- 状态机：saveBuild 拒绝 published(409)、旧 build 标 superseded、course→in_review；applyItemReview 校验 currentBuildId(stale_build 409)；publishCourse 重读 course+build、全 approve 才发布。写入顺序 builds → course.json 符合"course.json 是提交点"的设计。
- 安全：assertSafeCourseId/BuildId 防路径穿越（live 探针 400）；files[].path 只存 JSON 快照。
- **Critical（live demo 发现，已由 Fable 修复）**：CourseStoreError 使用 TS parameter property（`constructor(public code...)`），vitest 可编译但插件运行时为 strip-only 模式，导致 course-workspace.ts 整个路由文件加载失败（404）。已改为显式字段赋值，重启后 live e2e 全通过。教训：**新 lib 代码必须过 live server 验证，单测绿不代表 runtime 能加载**。
- Warning（非阻塞，记录备查）：
  - course-builder.ts hallucinationRisk 三元两分支同为 "high"（冗余，语义无误）。
  - slugifyCourseId 对拼音表外的中文标题回落 "course"，不同标题可能合并为同一 courseId（upsert 语义）。demo 走显式 courseId 不受影响；后续可加唯一化。
  - 中文长目标与课程材料的 token 匹配偏严，live demo 中 refs 落 general_supplement → 质量门 revise（诚实行为，教师可人工通过；单测覆盖了 grounded → pass 路径）。

## Codex 审 Fable 前端 → PASS with warnings（无 Critical）

- 契约对齐 / 产品红线（无内部枚举可见泄漏）/ 事件委托与重绘 / XSS 转义：均无发现。
- Warning 3 条全部采纳并已修复：
  1. 属性泄漏无覆盖 → 已加 title/aria-label 枚举扫描断言。
  2. 409 中文映射只测 build_not_ready → 已加 stale_build 审查路径测试。
  3. 审查后重绘未断言 → 已断言 "1 / 2 项已通过" 与"已通过" chip。

## 质量门结果

- Critical: 1（strip-only runtime 加载失败，已修复并 live 复验）
- Warning: 6（3 条前端测试覆盖已修复；3 条后端记录为后续项，非阻塞）
- Info: 契约对齐、红线、XSS 各维度无发现

## 验证快照

- learnos-* + education-* 测试矩阵：48 文件 203/203 全绿（含新增 course-store 7、course-builder 5、routes 14、builder DOM 8）
- plugin-routes.test.ts 57/57；typecheck 0 错误；eslint 0 error（57 no-explicit-any warning，库内惯例）
- live e2e（端口 18127）：创建(UTF-8 往返)→build(2 items)→逐项 approve→publish；409 探针 invalid_course_state / build_not_ready / stale_build / course_published / 发布后 build 全部正确
