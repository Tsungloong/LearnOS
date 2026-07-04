# LearnOS 独立品牌重构 — 从 hana-agent 蜕变为教育 Agent 产品

## 问题诊断

经过对整个代码库的深入审查，结合上游 HanaAgent 最新版本（v0.323.0）和 2026 教育 AI 竞品分析，我识别出以下核心问题：

### 问题 1：前端与上游 hana-agent 一致，没有自己的教育产品特色

| 现状 | 根因 |
|------|------|
| [App.tsx](file:///f:/Antigravity-Workspace/LearnOS/desktop/src/react/App.tsx) 的 shell 布局完全是通用聊天助手结构 | 从 hana-agent 继承的 sidebar + chat + titlebar 布局 |
| 欢迎页 [WelcomeScreen.tsx](file:///f:/Antigravity-Workspace/LearnOS/desktop/src/react/components/WelcomeScreen.tsx) 虽有 LearnOS 模式卡片，但底部仍是通用工作区选择器和记忆开关 | 教育入口只是在通用欢迎页上叠加了薄层 |
| 全局 CSS [styles.css](file:///f:/Antigravity-Workspace/LearnOS/desktop/src/styles.css) 共 4026 行，全部是通用聊天/编辑器/频道样式 | 没有独立的教育设计系统 |
| 侧边栏 [ChatSidebar.tsx](file:///f:/Antigravity-Workspace/LearnOS/desktop/src/react/components/app/ChatSidebar.tsx) 显示 Bridge/Activity/Automation 等通用面板入口 | 教育功能没有侧边栏位置 |
| 标题栏 [AppTitlebar.tsx](file:///f:/Antigravity-Workspace/LearnOS/desktop/src/react/components/app/AppTitlebar.tsx) 只有通用频道标签和控件 | 没有教育导航 |

### 问题 2：教育功能被锁在插件 iframe 中

| 现状 | 根因 |
|------|------|
| 教育页面由 [page.ts](file:///f:/Antigravity-Workspace/LearnOS/plugins/education-core/routes/page.ts) 返回纯 HTML 字符串，在插件 iframe 中渲染 | 作为 plugin contributes 的 `page` 资源 |
| 教育页面的 JS/CSS 是独立的 [education-page.js](file:///f:/Antigravity-Workspace/LearnOS/plugins/education-core/assets/education-page.js)(68KB) 和 [education-page.css](file:///f:/Antigravity-Workspace/LearnOS/plugins/education-core/assets/education-page.css)(30KB)，与主 React 应用完全隔离 | iframe 沙箱导致无法共享状态 |
| 教育状态与主对话不联动——想看学习画像必须手动切换到 `plugin:education-core` 标签 | iframe 架构限制了深度集成 |

### 问题 3：评委抓不到教育重点

| 现状 | 根因 |
|------|------|
| 首屏是通用聊天空状态 + 三个学习模式按钮 | 学习画像/路径/评估全部隐藏在插件页面 |
| Bridge/Activity/Automation 等通用功能在侧边栏显著位置 | 教育功能没有 first-class 入口 |
| 多智能体协作（教学角色：衡/砚/岚/启/舟/灯/隅）只在教育插件页的下拉选择框中 | 强大能力被当作设置项隐藏 |
| 课程知识空间只在插件页底部一个小节中 | 无法体现课程驱动的产品定位 |

### 问题 4：源码中大量 hana-agent 残留

前端源码中超过 200 个文件包含 `hana` 引用（日志前缀 `[hana-launch]`、API 函数 `hanaFetch`、内部变量名等），给评委直观感受仍是上游项目的改名版。

---

## 竞品分析与差异化定位

> [!NOTE]
> 以下基于 2026 年 6 月最新的教育 AI 产品市场调研。

| 竞品 | 优势 | LearnOS 差异化 |
|------|------|------|
| **Khanmigo** (Khan Academy) | 苏格拉底式引导式教学，不直接给答案 | LearnOS 有 **结构化学习画像** 和 **多智能体协作**，Khanmigo 没有 |
| **ChatGPT Study Mode** | 最通用的 AI 辅导 | LearnOS 是 **本地优先、可审计的**，数据完全在用户手中 |
| **Cogniti** | 课程专用 AI Agent | LearnOS 有 **七个专业教学角色** + 课程知识空间 |
| **Duolingo Max** | 个性化语言学习反馈 | LearnOS 覆盖 **所有学科**，不限语言学习 |
| **Microsoft Copilot Education** | 机构集成 | LearnOS 面向 **个人学习者**，不需要机构部署 |

**LearnOS 核心差异化**：
1. 🏠 **本地优先** — 学习数据在用户设备上，不上传云端
2. 👥 **七角色教学团队** — 衡/砚/岚/启/舟/灯/隅各司其职
3. 📊 **可审计学习闭环** — 画像→路径→评估→资源建议→策略注入
4. 🎓 **课程知识空间** — 结构化课程材料索引
5. 🔒 **一次性教学策略** — 不污染长期提示词，克制且可信

---

## 2026 教育 AI 产品设计最佳实践

基于浏览器调研的最新设计趋势：

| 原则 | 应用到 LearnOS |
|------|------|
| **意图驱动 UX** — 用户表达目标，AI 自主规划 | 首屏不是空聊天框，而是"你想学什么？" |
| **决策优先布局** — 首屏 5 秒内看到核心信息 | 学习仪表盘展示当前状态、掌握度、下一步 |
| **渐进式披露** — 先 3-5 个关键项，详情按需展开 | 画像摘要 → 点击展开完整维度 |
| **透明度与推理可见** — 展示 AI 的思考过程 | 教学建议附带"触发依据"和"审查状态" |
| **平静 AI** — 减少摩擦而非增加噪音 | 旁路教学提示而非弹窗干扰 |
| **苏格拉底式教学** — 引导思考而非直接给答案 | 教学角色用引导方式而非灌输 |
| **全键盘可达** — 无障碍设计 | 所有交互元素键盘可达 |

---

## 总体架构方案

> [!IMPORTANT]
> 核心思路：**不是把教育功能从插件"移出"到前端，而是在前端建立教育产品层，让后端教育引擎（来自 education-core 的成熟逻辑）直接服务于原生 React 组件，绕过 iframe 隔离。**

```mermaid
graph TB
    subgraph "当前架构（问题所在）"
        A1["App Shell<br/>(hana-agent 通用布局)"] --> B1["Chat Page<br/>(通用聊天)"]
        A1 --> B2["Plugin iframe<br/>(education-core)"]
        B2 -.->|"iframe 隔离"| C1["教育页面 HTML/JS<br/>(68KB JS, 30KB CSS)"]
    end

    subgraph "目标架构（方案）"
        A2["LearnOS App Shell<br/>(教育优先布局)"] --> B3["学习仪表盘<br/>(首页, React 原生)"]
        A2 --> B4["对话学习<br/>(Chat + 教育旁注)"]
        A2 --> B5["课程空间<br/>(React 原生)"]
        A2 --> B6["教学团队<br/>(React 原生)"]
        B3 --> C2["education-core HTTP API<br/>(profile/paths/assessments/sidecar)"]
        B4 --> C2
        B5 --> C2
        B6 --> C2
        C2 --> D1["core/ 引擎层<br/>(agent/session/model/memory)"]
    end
```

教育核心后端（`plugins/education-core/lib/` 和 `routes/`）**保持不动**，它们提供的 HTTP API 已经很成熟：

| API 端点 | 功能 | 调用方式 |
|------|------|------|
| `/api/plugins/education-core/profile` | 学习画像 | GET |
| `/api/plugins/education-core/paths` | 学习路径 | GET |
| `/api/plugins/education-core/assessments` | 评估记录 | GET |
| `/api/plugins/education-core/resource-packs` | 资源建议 | GET |
| `/api/plugins/education-core/sidecar` | 教学旁注状态 | GET/POST |
| `/api/plugins/education-core/reflection` | 学习反思镜 | GET |
| `/api/plugins/education-core/course-workspace` | 课程知识空间 | GET |
| `/api/plugins/education-core/learnos/turn` | LearnOS 控制循环 | POST |
| `/api/plugins/education-core/learnos/review` | 资源审查 | POST |
| `/api/plugins/education-core/actions/*` | 画像/路径/评估/资源操作 | POST |

前端通过 `fetch` 直接调用这些 API，完全不需要 iframe。

---

## 分阶段实施计划

### 阶段 1：教育优先布局重构（最关键 🔴）

重构应用 shell，让评委打开软件第一眼看到的就是教育产品。

---

#### [MODIFY] [App.tsx](file:///f:/Antigravity-Workspace/LearnOS/desktop/src/react/App.tsx)

- 将应用默认首页从 `chat` 改为 `learn`（学习仪表盘）
- 用 `LearnOSNav` 替代当前的 `ChannelTabBar`
- 导航项：**学习仪表盘** | **对话学习** | **课程空间** | **教学团队** | **设置**

#### [NEW] `desktop/src/react/components/learnos/LearnOSDashboard.tsx`

学习仪表盘首页——用户打开软件看到的第一个页面：

```
┌─────────────────────────────────────────────────────┐
│  LearnOS                    [学习仪表盘] [对话学习] [课程空间] [教学团队]  │
├──────────────────────┬──────────────────────────────┤
│                      │                              │
│  学习状态卡           │   学习画像摘要               │
│  ┌──────────────┐    │   ┌────────────────────────┐ │
│  │ 当前目标:     │    │   │ ● 掌握度: 45%          │ │
│  │ TypeScript   │    │   │ ● 薄弱点: 类型收窄     │ │
│  │ ⬤⬤⬤⬤○○○   │    │   │ ● 易错: 泛型约束       │ │
│  │ 进度: 57%    │    │   │ ● 认知风格: 例题驱动   │ │
│  └──────────────┘    │   └────────────────────────┘ │
│                      │                              │
│  教学观察             │   学习路径                    │
│  ┌──────────────┐    │   ┌────────────────────────┐ │
│  │ 🔵 砚发现你在  │    │   │ ✅ 1. 复习基础类型     │ │
│  │ 类型收窄上卡   │    │   │ 🔵 2. 练习类型守卫     │ │
│  │ 住了3次      │    │   │ ○ 3. 评估: 综合测验    │ │
│  │              │    │   │ ○ 4. 泛型约束实操      │ │
│  │ [采纳建议]    │    │   └────────────────────────┘ │
│  └──────────────┘    │                              │
│                      │                              │
│  ┌──────────────┐    │   快速行动                    │
│  │ 开始学习对话  │    │   ┌────────────────────────┐ │
│  └──────────────┘    │   │ [开始对话] [查看评估]    │ │
│                      │   │ [浏览课程] [更新画像]    │ │
│                      │   └────────────────────────┘ │
└──────────────────────┴──────────────────────────────┘
```

直接调用 education-core HTTP API：
- **学习状态卡片**：显示当前学习目标、掌握度进度环、最近学习时间
- **学习画像摘要**：从 `/profile` 拉取，显示知识基础/薄弱点/易错模式
- **学习路径进度**：从 `/paths` 拉取，显示当前路径步骤和完成度
- **教学观察卡片**：从 `/sidecar` 拉取最新建议，带"采纳"按钮
- **快速行动区**：四个主要入口按钮

#### [NEW] `desktop/src/react/components/learnos/LearnOSNav.tsx`

顶部导航栏（替代 ChannelTabBar）：
- LearnOS logo + 品牌名（左侧）
- 五个导航标签：学习仪表盘 / 对话学习 / 课程空间 / 教学团队 / 设置
- 当前学习状态指示灯（右侧）

#### [NEW] `desktop/src/react/components/learnos/LearningChat.tsx`

教育增强的对话页面——**包装**原有 Chat 而非替换：

```
┌───────────────────────────────────────────────────────────┐
│  对话学习                                                  │
├─────────────────────────────┬─────────────────────────────┤
│                             │  教学旁注面板                │
│                             │                             │
│  [原有 Chat 对话组件]        │  ┌─ 教学观察 ─────────────┐ │
│                             │  │ 砚：你在类型收窄上反复   │ │
│  用户：我在 TypeScript       │  │ 卡住。建议先复习...     │ │
│  类型收窄上总是搞混...       │  │ [采纳] [跳过]          │ │
│                             │  └───────────────────────┘ │
│  Agent：让我来帮你...        │                             │
│                             │  ┌─ 学习画像快照 ──────────┐ │
│                             │  │ 当前主题: 类型收窄      │ │
│                             │  │ 掌握度: ⬤⬤○○○ 40%    │ │
│                             │  └───────────────────────┘ │
│                             │                             │
│  ┌─────────────────────┐    │  ┌─ 资源建议 ──────────────┐ │
│  │ 输入你的学习问题...   │    │  │ 📝 推荐: 类型守卫练习  │ │
│  └─────────────────────┘    │  │ 📖 补充: 官方文档 §3.2  │ │
│                             │  └───────────────────────┘ │
└─────────────────────────────┴─────────────────────────────┘
```

- 左侧：原有 Chat 组件（保留 hana-agent 的完整对话能力）
- 右侧教育旁注面板（取代 Jian 面板位置）：
  - 实时教学观察（每轮对话后自动更新）
  - 教学建议卡片（可折叠，带"采纳"/"跳过"按钮）
  - 学习画像快照（当前对话相关的维度）
  - 资源建议浮动卡片

#### [NEW] `desktop/src/react/components/learnos/CourseSpace.tsx`

课程知识空间页面：
- 课程列表/网格视图（从 `/course-workspace` API 拉取）
- 课程详情：章节树、材料索引、笔记（内部 `jian.md` 显示为"笔记"）
- 课程与学习路径的关联展示
- AI Intro demo 课程作为默认展示

#### [NEW] `desktop/src/react/components/learnos/TeacherTeam.tsx`

多智能体教学团队可视化——**这是评委最期待看到的多智能体协作展示**：

```
┌────────────────────────────────────────────────────────────────┐
│  教学团队 — 七位教学智能体各司其职                                │
├────────────────────────────────────────────────────────────────┤
│                                                                │
│  ┌──────┐  ┌──────┐  ┌──────┐  ┌──────┐                      │
│  │  衡  │  │  砚  │  │  岚  │  │  启  │                      │
│  │评估纠│  │审题拆│  │类比图│  │微练习│                      │
│  │ 错   │  │ 题   │  │ 解   │  │      │                      │
│  │🟢活跃│  │⚪待命│  │⚪待命│  │🟡准备│                      │
│  └──────┘  └──────┘  └──────┘  └──────┘                      │
│                                                                │
│  ┌──────┐  ┌──────┐  ┌──────┐                                 │
│  │  舟  │  │  灯  │  │  隅  │                                 │
│  │项目实│  │复盘日│  │对抗审│                                 │
│  │ 操   │  │ 志   │  │ 查   │                                 │
│  │⚪待命│  │⚪待命│  │⚪待命│                                 │
│  └──────┘  └──────┘  └──────┘                                 │
│                                                                │
│  ── 最近协作记录 ──────────────────────────────────────────────  │
│  衡 → 发现用户在泛型约束上掌握度偏低 (2分钟前)                    │
│  启 → 生成了3道类型收窄微练习 (15分钟前)                         │
│  灯 → 整理了今天的学习复盘日志 (1小时前)                         │
│                                                                │
│  ── 协作模式说明 ──────────────────────────────────────────────  │
│  教学团队根据学习画像和当前对话自动协作，你可以点击任意角色         │
│  查看 TA 的身份定义和最近贡献。                                  │
└────────────────────────────────────────────────────────────────┘
```

- 七个教学角色以角色卡片形式展示（中文名 + 擅长领域 + 活跃状态）
- 每个角色卡片可点击展开详情（来自 `agent-templates/*/identity.md`）
- 最近协作记录（来自 sidecar 事件流）
- 协作模式说明（用自然语言解释多智能体，而不是技术术语）

#### [MODIFY] [AppPages.tsx](file:///f:/Antigravity-Workspace/LearnOS/desktop/src/react/components/app/AppPages.tsx)

- 添加 `learn`（学习仪表盘）、`course`（课程空间）、`team`（教学团队）标签页路由
- 保留 `chat`（对话学习）和 `channels`（通信频道，低优先）
- 保留 `plugin:*` 兼容路由（不破坏其他插件）

#### [NEW] `desktop/src/react/stores/education-slice.ts`

教育状态 Zustand slice：
- `learningProfile`：学习画像数据
- `learningPaths`：学习路径数据
- `assessments`：评估记录
- `sidecarObservations`：教学观察
- `resourcePacks`：资源建议
- `activeTeacher`：当前活跃教学角色
- `courseWorkspace`：课程知识空间
- 对应的 fetch/refresh actions

---

### 阶段 2：品牌清洗与视觉重塑

#### [NEW] `desktop/src/learnos-design-system.css`

LearnOS 独立设计系统——以"暖智"为基调，区别于 hana-agent 的纸质纹理风格：

| Token | 值 | 语义 |
|------|------|------|
| `--lo-primary` | `hsl(224, 52%, 32%)` | 深蓝靛 — 知识/信任 |
| `--lo-accent` | `hsl(38, 85%, 52%)` | 琥珀金 — 进步/成长 |
| `--lo-success` | `hsl(162, 48%, 42%)` | 薄荷绿 — 掌握/成功 |
| `--lo-warning` | `hsl(25, 75%, 55%)` | 暖橙 — 注意/薄弱点 |
| `--lo-danger` | `hsl(0, 55%, 48%)` | 柔红 — 错误/待改进 |
| `--lo-bg` | `hsl(220, 20%, 97%)` | 学术纸白 |
| `--lo-surface` | `hsl(220, 15%, 99%)` | 卡片面 |
| `--lo-text` | `hsl(220, 15%, 18%)` | 正文色 |

教育专用组件样式：
- 进度环/掌握度指示器
- 学习路径时间线
- 角色头像卡片（CSS 生成初始化头像 + 中文单字）
- 画像雷达图容器
- 评估报告卡片

#### [MODIFY] [styles.css](file:///f:/Antigravity-Workspace/LearnOS/desktop/src/styles.css)

- 引入 LearnOS 设计 token 作为覆盖层
- 保留通用布局和组件样式的合理部分
- 纸质纹理系统保留但设为可选

#### [MODIFY] [main.tsx](file:///f:/Antigravity-Workspace/LearnOS/desktop/src/main.tsx)

- `[hana-launch]` 日志前缀改为 `[learnos]`

#### 品牌清洗

- 用户可见文案中所有 "HanaAgent"/"Hana"/"Hanako" → "LearnOS"
- `hanaFetch` 保持不变（内部 API 客户端名），添加 `learnosFetch` 别名
- About 页面只展示 LearnOS 品牌信息

---

### 阶段 3：教育工作流原生集成

将 education-core 插件页面中的关键交互提升到主 React 应用。

#### [NEW] `desktop/src/react/hooks/use-education-api.ts`

教育 API React Hooks——直接调用 education-core HTTP routes：
```typescript
export function useProfile(studentId = 'self') { ... }
export function usePaths(studentId = 'self') { ... }
export function useAssessments(studentId = 'self') { ... }
export function useResourcePacks(studentId = 'self') { ... }
export function useSidecar() { ... }
export function useReflection() { ... }
export function useCourseWorkspace() { ... }
export function useLearnOSTurn() { ... }  // POST /learnos/turn
export function useLearnOSReview() { ... } // POST /learnos/review
```

#### [NEW] `desktop/src/react/components/learnos/LearningSignalInput.tsx`

学习信号输入组件（从插件页的 `education-action-form` 提升为原生 React 组件）：
- 嵌入在学习仪表盘和对话页面中
- 学习信号、目标、主题、证据四个字段
- 一键触发：更新画像 / 生成路径 / 记录评估 / 同步对话
- 复用 [actions.ts](file:///f:/Antigravity-Workspace/LearnOS/plugins/education-core/routes/actions.ts) 中的真实信号验证逻辑

#### [NEW] `desktop/src/react/components/learnos/ProfileVisualization.tsx`

学习画像可视化：
- 八个画像维度的卡片/标签展示
- 每个维度显示 `values`/`evidence`/`confidence`/`status`
- 掌握度进度条
- 知识短板和易错模式高亮
- 历史变化趋势（如果有多次更新）

#### [NEW] `desktop/src/react/components/learnos/PathTimeline.tsx`

学习路径时间线：
- 纵向时间线展示学习步骤
- review（蓝）/ practice（金）/ assessment（绿）三种步骤类型用不同颜色和图标
- 当前步骤高亮，已完成步骤打勾
- `todoItems` 作为子步骤展示

#### [NEW] `desktop/src/react/components/learnos/AssessmentReport.tsx`

评估报告组件：
- 评估历史列表
- 掌握度变化指示器
- 错误模式分析标签
- 与画像更新的关联展示

---

### 阶段 4：教育插件轻量化

> [!NOTE]
> education-core 插件的后端逻辑（lib/、tools/、routes/ 中的 API）**不做任何改动**。只简化前端暴露方式。

#### [MODIFY] [manifest.json](file:///f:/Antigravity-Workspace/LearnOS/plugins/education-core/manifest.json)

- 设置 `"hidden": true`，不再在插件列表中暴露教育核心
- 保留所有 capabilities、tools、routes——它们现在由原生 React 组件通过 HTTP API 消费
- 保留 `"activationEvents": ["onStartup"]`——后端必须启动

#### [MODIFY] [page.ts](file:///f:/Antigravity-Workspace/LearnOS/plugins/education-core/routes/page.ts)

- 保留为内部调试/开发页面
- 主要教育 UI 已由 React 原生组件承担

---

## Open Questions

> [!IMPORTANT]
> **Q1：首页默认标签**
> 启动后默认显示"学习仪表盘"而非"对话聊天"，这样评委第一眼看到教育功能。你同意这个方向吗？

> [!IMPORTANT]
> **Q2：品牌色系选择**
> 我建议使用"暖智"色系（深蓝靛 + 琥珀金 + 薄荷绿），传达"学术但有温度"的品牌感。如果你有其他品牌色偏好，请告知。色系示意：
> - 深蓝靛 `hsl(224, 52%, 32%)` → 知识/信任
> - 琥珀金 `hsl(38, 85%, 52%)` → 进步/成长
> - 薄荷绿 `hsl(162, 48%, 42%)` → 掌握/成功

> [!IMPORTANT]
> **Q3：多智能体教学团队展示方式**
> 七个教学角色（衡/砚/岚/启/舟/灯/隅）目前有 `identity.md` 定义但无头像。我计划用 CSS 生成初始化头像（单字 + 品牌色背景），后续可以替换为设计稿。你有已有的角色头像设计吗？

> [!IMPORTANT]
> **Q4：课程演示数据**
> 目前只有 `docs/learnos/demo-course/ai-intro/` 作为演示课程。评委演示时是否需要更丰富的课程数据？

> [!IMPORTANT]
> **Q5：实施优先级与截止时间**
> 阶段 1（教育优先布局）直接决定评委第一印象，是最关键的。如果时间紧张，我建议优先完成：
> 1. 学习仪表盘首页
> 2. 教育增强对话页
> 3. 教学团队面板
> 
> 你的比赛截止时间是什么时候？这会影响我的实施节奏。

---

## Verification Plan

### Automated Tests

```bash
# 确保后端教育逻辑不被破坏
npm run test:education

# 全部单元测试
npm run test

# 类型检查
npm run typecheck

# 构建验证
npm run build:renderer
```

### Manual Verification

1. **首屏 5 秒测试**（2026 UI 最佳实践）：启动后 5 秒内，能否回答"这个软件是做什么的？"——答案应该是"教育 Agent"
2. **教育闭环演示**：按 README 演示路线完整走一遍
3. **品牌纯净度**：所有可见界面不出现 HanaAgent/OpenHanako
4. **教育旁注联动**：对话中输入学习信号，右侧旁注面板实时更新
5. **教学团队可见性**：评委能直观看到多智能体协作是教学过程的一部分
6. **苏格拉底式教学**：教学角色用引导方式而非直接给答案
7. **可审计性**：教学建议附带触发依据和审查状态

---

## 风险与边界

| 风险 | 缓解 |
|------|------|
| 改动前端 shell 可能破坏现有通用功能 | 保留所有现有组件，新功能叠加在上面；通过 tab 路由隔离 |
| education-core 的 HTTP API 路径变化 | API 路径不做任何改动，只是换了消费方 |
| 品牌清洗遗漏 | 不做全局搜索替换，仅改用户可见文案和日志前缀 |
| 上游 v0.323 有新功能没合并 | 当前不合并上游新版本，专注于教育产品差异化；后续可按需 cherry-pick |
| 多智能体角色缺少设计资源 | CSS 生成初始化头像（单字 + 色背景），后续可替换 |
