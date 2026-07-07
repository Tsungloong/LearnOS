# P3 Course Builder — Requirements (阶段性收官范围)

Date: 2026-07-07 · Branch: feat/p2-dynamic-teaching-workflow (P3 将开新 commit 序列于同分支或按需切分)
Mode: 沿用 P2 — Fable 总指挥兼前端，Codex 后端，双向交叉审查；最小 demo 先行。

## 背景（调研结论）

现有 P3 相关基础设施是**孤岛**：

- `/course-workspace/index` 是一次性无状态索引器（UI 里喂的是硬编码 demo manifest），**没有持久化课程实体**、没有课程 CRUD/列表。
- `lib/sources/`（学生来源库，PDF/MD/TXT/HTML）与 course-workspace（课程文件）是两套独立语料，互不连接。
- 资源包生成（`/actions/resource-pack` → orchestrateLearningPack → convergence）状态机是机器驱动（pending_artifacts→ready），**没有教师创作/审批/发布工作流**。
- `reviewResourceCandidate`（规则审查门）只在 LearnOS turn 循环里用，构建产物没有质量门。
- teacher-templates 只是 7 个 agent 人格卡的只读列表，不是课程模板。
- chapters 的 prerequisites 字段存了但没人消费；没有 lesson-plan 生成。

## 目标

把一次性索引 demo 升级为**可持久化、可构建、可审查、可发布的课程构建器工作流**：

课程（persisted）→ 构建（按章节生成有据可查的教学材料草稿 + 质量门裁决）→ 教师审查（逐项通过/退回）→ 发布（状态机收敛）。

## 交付轮次（最小 demo 先行）

- **R1（最小 demo）**：课程存储 + CRUD 路由。`courseStore`（文件持久化，沿用 dataDir + atomic write 惯例）；`POST /course-workspace/courses`（manifest+files 落盘并索引）、`GET /course-workspace/courses`、`GET /course-workspace/courses/:courseId`。跑通：创建→列表→详情（含 coverage）。
- **R2**：构建流水线（纯函数核心）。`buildCourseDraft(index)`：按章节生成材料草稿（objectives × 匹配的 source refs × 摘录骨架），每项过 `reviewResourceCandidate` 风格的质量门得 pass/partial/revise 裁决。`POST /course-workspace/courses/:courseId/build` 产出持久化 build 记录。**不调模型采样**——确定性、可测、bare-ctx 可跑（与 P0/P2 的可审计哲学一致）。
- **R3**：教师审查与发布状态机。build item 逐项 approve/revise；全部通过→ `POST .../publish`，课程状态 draft → in_review → published。409 语义对齐现有 gate 惯例；裁决与状态迁移持久化。
- **R4（前端，Fable）**：「课程构建」workbench——替换硬编码 demo 面板：创建课程、课程列表、触发构建、逐项审查草稿（中文标签，不暴露内部枚举）、发布。DOM 契约测试 + test hooks 惯例沿用 P2。

## 明确出范围（deferred，写入 roadmap 备注）

- 图片/音频/视频/docx 摄取（现有 parser 只支持 PDF/MD/TXT/HTML，多模态扩 parser 是独立迭代）。
- 模板→课程实例化（teacher-templates 仍是 persona 卡）。
- 模型采样生成正文内容（构建产物是结构化草稿骨架；正文生成继续走现有 /actions/resource-pack 通道）。
- prerequisites 排序消费。

## 红线（沿用 P2 契约纪律）

- 现有 /course-workspace/index、/learnos/*、/actions/* 响应字段只加不改。
- bare-ctx（无 dataDir）→ 优雅降级（如 `recorded:false` / `stored:false` 语义），绝不 500。
- 路由层薄、核心逻辑纯函数（lib 层 IO-free 或明确 store 层）。
- 教师 UI 不暴露内部命名（枚举/id 全部中文映射）。
- studentId/courseId 走 assertSafeStudentId 同级校验，防路径穿越。

## 验收标准

1. LearnOS/教育测试矩阵全绿 + 新增单测（store、builder 纯函数、路由、DOM）。
2. typecheck 0 错误，eslint 0 error。
3. live server 端到端：创建课程 → build → 逐项审查 → publish → GET 显示 published + 裁决历史。
4. 双向交叉审查通过（Codex 审前端，Fable 审后端）。
5. roadmap P3 标记阶段性 done（注明 deferred 项）。

## 需求完整性评分

目标明确性 3/3 · 预期结果 3/3 · 边界范围 2/2 · 约束条件 2/2 → **10/10，通过**
