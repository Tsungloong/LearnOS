# 需求文档 — LearnOS 教育 Agent 系统重构

> 任务: learnos-education-refactor · 策略: full-collaborate · 创建: 2026-07-03

## 原始请求

重构整个项目：前端由 Gemini 完成，后端唤起 Codex（GPT），Claude 主导编排。前端已有 crystal-studio 风格原型（评估复用）；后端有大量旧品牌（hana-agent/openhanako）混乱内容。目标：做一个类似 NotebookLM 的**独立、有自主特色的教育 Agent 系统**。参考例子：https://github.com/mingchen666/Reviva

## 目标（增强后）

1. **NotebookLM 式教育工作台**：三栏布局（来源/Sources — 对话/Chat — 工作室/Studio），以 crystal-studio 原型为 UI 基线，融入 LearnOS 教育特色（学习画像、路径、评估、七角色教学团队）
2. **品牌独立**：清除用户可见层的 hana-agent/openhanako/Hanako 残留（当前 desktop/server/lib/core 有 467 个文件含 `hana` 引用；策略：用户可见文案+日志前缀优先，内部 API 名渐进别名化，不做危险的全局替换）
3. **教育引擎原生化**：education-core 插件后端 HTTP API（profile/paths/assessments/sidecar/course-workspace/learnos-turn）**保持不动**，前端从 iframe 迁移为原生 React 消费
4. **自主特色**（区别于 NotebookLM/Reviva）：本地优先可审计、七角色教学团队（衡/砚/岚/启/舟/灯/隅）、画像→路径→评估→资源→策略注入闭环

## 现状关键事实

- 项目：Electron + React 19 + Vite + TS，fork 自 hana-agent（上游 v0.323）
- 分支：`codex/learnos-mainline`，工作区有未提交改动（9 修改 + 多个未跟踪的 LearnOS 面板组件，说明已有人开始做 LearnOS 工作台）
- 已有蓝图：`docs/learnos-program/IMPLEMENTATION_PLAN.md`（四阶段：教育优先布局→品牌清洗→原生集成→插件轻量化）——本次重构的基线，需与 crystal-studio 复用方案合并
- crystal-studio：独立 Vite+React19+zustand 原型，组件 SourcesPanel/ChatPanel/ViewerPanel/Layout + theme.css——结构与 NotebookLM 对齐，**复用其设计系统与布局，组件需移植进 desktop/src/react**（依赖极少，移植成本低）
- 未跟踪文件中已存在 LearnOSSourcesPanel/LearnOSStudioPanel/LearnOSSidecarPanel/LearnOSWorkspace.tsx——需评估与 crystal-studio 的关系（可能是移植中途产物）

## 约束

- 多模型分工：Gemini/Antigravity → 前端；Codex → 后端；Claude → 编排+审查+最终写入
- education-core 后端逻辑与 API 路径零改动
- 不破坏现有插件路由（plugin:* 兼容）
- 验证基线：`npm run typecheck`、`npm run test:education`、`npm run test`、`npm run build:renderer`

## 验收标准

1. 首屏 5 秒测试：打开即知是"教育 Agent 工作台"（NotebookLM 式三栏）
2. 用户可见界面零 Hana/Hanako/OpenHanako 残留
3. 教育闭环可演示：添加来源 → 对话学习 → 旁注观察 → 画像/路径更新
4. typecheck + 教育测试矩阵 + 渲染构建全绿
5. 与 Reviva/NotebookLM 有可说清的差异化（教学团队 + 可审计闭环）

## 需求完整性评分

- 目标明确性 3/3（重构方向、参照系、分工都明确）
- 预期结果 3/3（NotebookLM 式教育 agent 系统 + 已有实施蓝图）
- 边界范围 1.5/2（"整个项目"较泛，但蓝图划定了边界；Reviva 具体借鉴点待 Phase 2 分析）
- 约束条件 2/2（模型分工、后端不动、验证命令明确）

**总分 9.5/10 ≥ 7 → 通过，进入 Phase 2**

## 待确认（不阻塞，随计划一并呈现）

- 未跟踪的 LearnOS*Panel 组件与 crystal-studio 的取舍
- 品牌色系（蓝图建议"暖智"色系）与 crystal-studio theme.css 的合并方式
- 截止时间/优先级（蓝图 Q5）
