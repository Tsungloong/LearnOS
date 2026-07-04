# 实施计划 — LearnOS 教育 Agent 系统重构

> Phase 3 产出 · 前端规划: Claude · 后端规划: Codex（见下半部分）
> 分工：Claude = 前端实施 + 编排 + 审查；Codex = 后端实施

## 总体架构决策

1. **信息架构 A**：三栏工作台（来源库 | Studio | 对话+旁注）即首页，顶部薄导航切换 工作台/教学团队/设置
2. **设计系统**：crystal-studio theme.css 水晶学术风为准（双主题 + 金树 #b8935a），放弃"暖智"色系
3. **前端骨架**：以在制品 LearnOSWorkspace 为骨架，注入 crystal-studio 设计 token 与组件，mock 数据替换为真实 API
4. **后端**：方案 A 最小改动 — sources API MVP + 品牌 L1 清洗 + L2 别名层 + legacy 隐藏
5. **契约先行**：sources API 的 TS 类型定义先落 shared/，前后端按契约并行

---

## 前端实施计划（Claude）

### FE-Layer 1（无依赖，可先行）

**FE-1 设计系统落地**（~250 行 · 低风险）
- [NEW] `desktop/src/react/styles/learnos-theme.css` — 移植 crystal-studio theme.css，token 全量保留（--canvas-bg/--glass-panel-bg/--color-brand-gold/--font-serif 等），挂 :root + [data-theme="dark"]
- [MODIFY] `desktop/src/styles.css` — 已追加的 750 行 learnos 样式改用新 token；不触碰原 4026 行通用样式
- [NEW] 金树 GoldenTreeIcon 组件移植（品牌标识）

**FE-2 workspace store**（~120 行 · 低风险）
- [NEW] `desktop/src/react/stores/workspace-slice.ts` — 移植 useWorkspaceStore（sources/activeSourceId/currentStage/theme）并入现有 store 体系
- [NEW] `desktop/src/react/stores/education-slice.ts` — profile/paths/assessments/sidecarObservations/resourcePacks/courseWorkspace + fetch actions
- [NEW] `desktop/src/react/types/source.ts` — SourceAsset 类型（与后端契约对齐，从 shared/ 引用）

**FE-3 教育 API hooks**（~200 行 · 低风险，可对 mock 先行开发）
- [NEW] `desktop/src/react/hooks/use-education-api.ts` — useProfile/usePaths/useAssessments/useSidecar/useReflection/useCourseWorkspace/useLearnOSTurn
- [NEW] `desktop/src/react/hooks/use-sources-api.ts` — useSources/useSourceUpload(带进度)/useSourceSearch，按契约开发，后端未就绪时走 mock adapter

### FE-Layer 2（依赖 L1）

**FE-4 SourcesPanel 升级**（~300 行 · 中风险）
- [MODIFY] `LearnOSSourcesPanel.tsx` — 用 crystal-studio SourcesPanel + SourceCardSelector + Cards/(Pdf|Web|Video)Card 替换简易列表；拖拽上传接真实 upload → sources API，ingest 进度从状态机轮询（pending/parsing/ready/error）
- 保留画像雷达区（接 useProfile 真实数据）

**FE-5 工作台主框架打磨**（~200 行 · 中风险）
- [MODIFY] `LearnOSWorkspace.tsx` — sources 状态迁到 workspace store；锁定门逻辑接真实 sources；选中来源 sourceIds 传入对话（learnos/turn）
- [MODIFY] `AppPages.tsx` — 顶部导航：工作台 / 教学团队 / 设置；plugin:* 路由保留

**FE-6 Studio + Sidecar 接真**（~350 行 · 中风险）
- [MODIFY] `LearnOSStudioPanel.tsx` — 苏格拉底研学/评估触发接 learnos/turn + assessments API；雷达数据从 profile 计算
- [MODIFY] `LearnOSSidecarPanel.tsx` — 接 sidecar API：教学观察流 + 采纳/跳过 + 触发依据与审查状态（可审计性）

**FE-7 教学团队页**（~250 行 · 低风险）
- [NEW] `desktop/src/react/components/learnos/TeacherTeam.tsx` — 七角色卡片（衡/砚/岚/启/舟/灯/隅，CSS 单字头像+金树色系）、identity.md 详情、sidecar 事件流协作记录

**FE-8 前端品牌清洗**（~100 行 · 低风险）
- 用户可见文案 HanaAgent/Hanako → LearnOS；`[hana-launch]` → `[learnos]`；About 页

### 前端验证
- npm run typecheck && npm run build:renderer && npm run test（前端相关）
- 首屏 5 秒测试；来源锁定门 → 上传 → 解析进度 → 对话引用闭环人工验证
- 双主题切换无样式泄漏

---

## 后端实施计划（Codex — 全文见 backend-plan.md）

架构决策：sources API 走 plugin route proxy（`/api/plugins/education-core/sources...`），不改主路由表；ingest 只接受 session_file/inline_text（不接受任意路径，防越权）；MVP 文件型 registry（metadata.json + chunks.json，不引入 SQLite/向量库）；TF scoring 检索，citation anchor 设计可升级。

### BE-Layer 1（9 个任务，可并行）

| # | 任务 | 关键文件 | 行数 | 风险 |
|---|------|---------|------|------|
| L1-1 | API 契约 | [NEW] shared/learnos-sources.ts | 120-180 | 低 |
| L1-2 | plugin ctx 只读 session-file 查询 | core/plugin-context.ts, core/engine.ts | 35-60 | 中 |
| L1-3 | source registry + 状态机 | [NEW] lib/sources/source-registry.ts 等 | 220-320 | 中 |
| L1-4 | parser + chunker MVP (pdf/md/txt/html, unpdf, 1000char/160overlap) | [NEW] lib/sources/source-parser.ts 等 | 260-420 | 中 |
| L1-5 | sources routes (POST/GET/DELETE/reindex/search) | [NEW] routes/sources.ts | 220-340 | 中 |
| L1-6 | course source-refs 扩展 chunk citation | lib/course-knowledge/* | 60-110 | 低 |
| L1-7 | /learnos/turn 接 sourceIds（向后兼容） | routes/learnos.ts, dynamic-loop.ts | 120-190 | 中 |
| L1-8 | 品牌清洗 L1（17 文件白名单式替换；HANA_HOME/hana_session 等协议键不动） | cli/server/lib/core 各处 | 120-220 | 低-中 |
| L1-9 | legacy 隐藏（ProductProfile.hiddenLegacySurfaces + server-identity 下发） | shared/product-profile.ts 等 | 50-90 | 低 |

### BE-Layer 2（依赖 L1）

| # | 任务 | 行数 | 风险 |
|---|------|------|------|
| L2-1 | sources e2e + 教育矩阵接入 | 120-200 | 中 |
| L2-2 | LearnOS alias 层（LEARNOS_HOME 优先、LearnOSEngine/LearnOSCliClient 导出别名） | 70-130 | 中 |
| L2-3 | 品牌残留回归测试（白名单式，防误删协议键） | 80-130 | 低 |
| L2-4 | sources 安全/性能边界（尺寸限制、不返回 realPath、422 不 500） | 80-150 | 中 |

契约 TypeScript 全文（LearnOSSourceMetadata/Chunk/CitationAnchor/SearchRequest/TurnWithSourcesRequest 等）见 backend-plan.md 末尾，前端 hooks 按此开发。

---

## 实施顺序与并行

```
契约定稿(shared/types) ──┬── Claude: FE-1..3 (并行)──→ FE-4..8
                        └── Codex:  BE-Layer1 (并行)──→ BE-Layer2
汇合点：FE-4/FE-6 接真实 API ← BE sources API 就绪
收尾：双侧品牌清洗 → Phase 5 Ralph Loop 双模型交叉审查
```

## 测试策略

- 每个 Layer 完成即跑 typecheck；BE 每子任务跑 test:education
- 契约变更必须同步 shared/ 类型并双侧通知（Claude 把关）
- Phase 5：Codex reviewer（安全/性能/错误处理）+ Claude（可访问性/设计一致性）+ verify-security/quality/change 质量关卡

## 风险与缓解

| 风险 | 缓解 |
|------|------|
| 接口漂移 | 契约先行，shared/ 单一事实源 |
| 样式污染 | module CSS / learnos- 前缀；不动原 4026 行 |
| L3 协议误改 | Codex 白名单约束 + Claude diff 审查把关 |
| 解析流水线复杂度失控 | MVP 只做 pdf/md/txt/html，其余留状态机 error+TODO |
