# 综合分析 — LearnOS 教育 Agent 系统重构

> Phase 2 产出 · 后端分析: Codex (session 019f2884-24aa-7f91-9ccc-e1b57219708b) · 前端分析: Claude（Gemini 因免费配额限速，经用户确认改由 Claude 负责前端）

## 分工（用户已确认）

| 角色 | 负责 |
|------|------|
| Claude | 总编排 + **前端重构实施** + 交叉审查 |
| Codex (GPT) | 后端分析/规划/实施 |

## 一、后端分析结论（Codex）

### 品牌残留分层（server/lib/core/cli：177 文件 / 1177 处）

| 层 | 例子 | 处置 |
|----|------|------|
| L1 用户可见 | cli/entry.ts:38 "Starting local HanaAgent Server"、server/index.ts:1054、core/agent.ts:1166 prompt 自称、lib/llm/provider-client.ts User-Agent、package.json 发行元数据 | **必须改**（低-中风险） |
| L2 API/命名 | HanaEngine(core/engine.ts:208)、HanaCliClient、hanakoHome、hanaFetch | **加 LearnOS 别名**渐进迁移 |
| L3 协议/配置键 | HANA_TOKEN/HANA_PORT、hana_session cookie、X-Hana-* header、hana-theme | **双读双写**，绝不直接改名 |
| L4 纯内部变量 | 局部变量、内部帮助函数 | 最后改或长期保留 |

不可动清单：持久化记录类型（hana-background-result 等）、sandbox 名称（com.hanako.sandbox.*）、旧配置兼容键。

### 教育引擎缺口：NotebookLM 式"来源库"

现有 education-core API（profile/paths/assessments/sidecar/reflection/course-workspace/learnos-turn）成熟，但缺：
- sources CRUD（上传/列表/删除/重索引/状态）
- 文档解析流水线（PDF/DOCX/HTML/MD 统一解析+进度+错误态）
- chunk/citation 溯源（source-refs.ts 现只有 token-scoring excerpt）
- /learnos/turn 缺 sourceIds 输入 → 来源与对话循环未闭合

**复用路径**：server/routes/upload.ts(:297) + lib/session-files/session-file-registry.ts 做 ingest 入口；plugins/education-core/lib/course-knowledge/ 扩展为索引层。lib/memory 不做来源库（职责混淆）。

### 旧路由处置

- 保留：chat/sessions/models/providers/config/upload/resources/fs/usage、plugins/skills（隐藏管理UI）、agents（教育化）
- 隐藏不删：bridge、channels、dm、character-cards、experiments
- 删除候选：diary（需先解 engine.writeDiary 依赖）

### 方案选择：**A（最小改动）获推荐**
品牌清白名单 + 别名层 + sources API 薄层 + 前端隐藏 legacy。方案 B（彻底重构协议/存储）留到 sources MVP 稳定后。

## 二、前端分析结论（Claude 一手核查）

### crystal-studio 复用评估：直接移植，价值高

| 资产 | 结论 |
|------|------|
| theme.css (105行) | **整体采用**为 LearnOS 设计系统：水晶学术风双主题（纯白/碳黑）、金树品牌色 #b8935a、Inter+JetBrains Mono+Noto Serif SC、CSS 变量完备。放弃 IMPLEMENTATION_PLAN 的"暖智"色系（用户已确认以 crystal-studio 为准） |
| SourcesPanel + Cards | 移植。类型系统 SourceAsset(pdf/web/video) 清晰；拖拽上传+ingest 进度 UI 现成，把 mock 定时器换成真实 upload + sources API 轮询即可 |
| ChatPanel | 不移植——desktop 已有功能完整的 ChatPage，套 crystal 皮肤即可 |
| ViewerPanel/Layout | 参考其布局思想；在制品 LearnOSWorkspace 已实现更完整的三栏+折叠 |
| useWorkspaceStore (zustand) | 移植并扩展（sources/activeSource/stage/theme），与 education-slice 合并 |
| module CSS | 优点：天然隔离，不会与 4026 行 styles.css 冲突。移植组件保持 module CSS 方案 |

### 在制品判定：**以在制品为骨架继续，注入 crystal-studio 皮肤与组件**

LearnOSWorkspace.tsx(132行) 已实现：三栏布局+左右折叠、无来源锁定门（好设计：来源为空时锁定对话）、真实 ChatPage 复用、Sidecar 审计停靠位。LearnOSStudioPanel(325行)/SourcesPanel(183行)/SidecarPanel(70行) 结构完整但数据全 mock。
→ 骨架保留，三步走：换设计 token → 移植 crystal 组件替换简易版 → mock 换真实 API。

### 信息架构（供规划定稿）

- 方案 A：**三栏工作台即首页**（NotebookLM 式）+ 顶部薄导航（工作台/教学团队/设置）。5 秒认知最强，评委即开即懂。
- 方案 B：仪表盘首页 + 工作台二级页（IMPLEMENTATION_PLAN 原案）。信息全但首屏认知负担大。
- **推荐 A**：画像雷达已在工作台左栏，教学团队做独立页，仪表盘要素融入左栏/Studio 栏。

### API 消费面 & 状态

- 消费：profile/paths/assessments/sidecar/reflection/course-workspace/learnos-turn + 新 sources API
- 状态：desktop 现有 useStore + 新增 education/workspace slice（zustand 模式与 crystal-studio 一致，迁移无摩擦）

## 三、风险与验证

| 风险 | 缓解 |
|------|------|
| styles.css 全局样式污染移植组件 | module CSS + learnos- 前缀作用域；theme.css 变量挂 :root 不覆盖既有变量名 |
| sources API 与前端并行开发接口漂移 | 先定 API 契约（TS 类型共享 shared/），前后端按契约并行 |
| 品牌清洗破坏协议 | 严格执行 L1-L4 分层，L3 双读双写 + 迁移测试 |
| 旧路由隐藏破坏 desktop 引用 | 只动导航入口，不动 route 挂载 |

验证：npm run typecheck / test:education / test / build:renderer + 首屏5秒人工测试。
