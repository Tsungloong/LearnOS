# HanaAgent 底层代码与架构深度分析

> 基于 user-guide 技能与代码库逆向分析
> 生成时间：2026-06-10 00:57

---

## 一、项目所有主要代码模块 / 包及其职责

HanaAgent 的代码分层结构如下（从 bundle/index.js 反编译及文件系统探针所得）：

### 1.1 桌面层（Electron Main Process）
**路径：`resources/app.asar`（打包为 asar 归档）**

| 文件/模块 | 职责 |
|-----------|------|
| Electron 主进程 | 管理窗口生命周期、系统托盘、菜单栏、文件对话框、原生系统交互 |
| 窗口管理 | 创建/销毁主窗口、窗口状态持久化（位置/大小/最大化状态 → `window-state.json`） |
| 原生菜单 | 文件/编辑/视图/帮助菜单，快捷键注册 |
| 系统托盘 | 托盘图标、右键菜单、后台驻留 |
| 自动更新 | electron-updater 检查 GitHub Release 更新 |
| GPU 加速检测 | `gpu-startup.json` 记录 GPU 信息，用于 WebGL/Canvas 加速决策 |

### 1.2 服务层（Node.js Backend Server）
**入口：`resources/server/bundle/index.js`（~3MB 单文件 bundle）**

| 内部模块 | 职责 |
|----------|------|
| **Hono Web 框架** | HTTP 路由框架（轻量级类 Express 框架，基于标准 Web API Request/Response）|
| **WebSocket 服务** | 基于 `ws` 库，支持双向实时通信（对话流式传输、事件推送） |
| **Plugin 管理器** | 插件发现、加载、生命周期管理、权限控制、热更新 |
| **Agent 会话管理器** | 会话创建/恢复/销毁、上下文构建、token 估算 |
| **记忆系统** | 多层衰退记忆（事实库、编译摘要、滚动摘要、置顶记忆） |
| **工具执行器** | 工具定义注册、参数校验、执行调度、结果格式化 |
| **模型路由** | 多 Provider 管理、模型选择、请求路由、fallback 策略 |
| **技能加载器** | Skill（Markdown 知识文件）发现、加载、匹配、格式化 |
| **配置管理器** | YAML 配置读写、分层合并（全局→Agent→会话） |
| **沙箱管理器** | 文件系统访问控制、敏感路径保护 |
| **认证存储** | token/OAuth 凭证加密存储（`auth.json`） |
| **搜索适配器** | 多搜索引擎适配（Tavily / Brave / Serper / 浏览器搜索） |
| **国际化** | 多语言字符串资源（zh-CN / zh-TW / ja / ko / en） |
| **日志系统** | 分级日志、敏感信息脱敏（PII 检测） |
| **网络代理** | HTTP/HTTPS/SOCKS5 代理配置与自动检测 |
| **自动化调度** | Cron/At/Every 定时任务，下次执行时间计算 |

### 1.3 前端渲染层（Desktop Renderer）
**路径：`resources/server/desktop/dist-renderer/`**

| 模块 | 职责 |
|------|------|
| **React SPA** | 单页应用主界面（聊天、书桌、设置、预览面板） |
| **WebSocket 客户端** | 与服务端 WebSocket 建立双向通信 |
| **主题引擎** | 多主题渲染（Warm Paper / Midnight / Grass Aroma / High Contrast 等） |
| **i18n 运行时** | 前端国际化字符串加载与切换 |
| **Service Worker** | 离线缓存（`sw.js`） |
| **移动端适配** | `mobile.html` 手机端访问 |

### 1.4 插件系统

| 插件 | 路径 | 职责 |
|------|------|------|
| **image-gen** | `plugins/image-gen/` | 图片/视频生成（Seedream / GPT Image / FLUX / SD） |
| **mcp** | `plugins/mcp/` | MCP 连接器管理（本地/远程 MCP 服务） |
| **office** | `plugins/office/` | Office 文档读写（docx、xlsx、pptx、pdf 导出） |
| **beautify** | `plugins/beautify/` | 代码格式化 |

### 1.5 预装技能

| 技能 | 路径 | 职责 |
|------|------|------|
| **user-guide** | `skills2set/user-guide/` | 用户说明书 |
| **skill-creator** | `skills2set/skill-creator/` | 技能创建与评测 |
| **office-documents** | `skills2set/office-documents/` | Office 文档操作指南 |
| **quiet-musing** | `skills2set/quiet-musing/` | 安静沉思技能 |
| **hana-plugin-creator** | `skills2set/hana-plugin-creator/` | 插件创建指南 |

### 1.6 共享库（`resources/server/shared/`）

| 文件 | 职责 |
|------|------|
| `cover-gallery-presets.ts` | 头像封面画廊预设 |
| `error-bus.ts` | 错误事件总线 |
| `errors.ts` | 错误类定义 |
| `hana-root.ts` | Hanako 根路径解析 |
| `log-redactor.ts` | 日志敏感信息脱敏 |
| `network-proxy.ts` | 网络代理配置 |
| `safe-fs.ts` | 安全的文件系统操作 |
| `tool-categories.ts` | 工具分类定义 |

### 1.7 核心定义（`resources/server/core/`）

| 文件 | 职责 |
|------|------|
| `media-adapter-registry.ts` | 媒体适配器注册表 |
| `media-runtime-contract.ts` | 媒体运行时契约（类型定义） |

---

## 二、系统架构关系

### 2.1 整体层次架构

```
┌──────────────────────────────────────────────────────────┐
│                     Electron 桌面层                        │
│  ┌──────────────┐  ┌──────────────┐  ┌───────────────┐  │
│  │ 窗口管理器    │  │  系统托盘     │  │  自动更新      │  │
│  ├──────────────┤  ├──────────────┤  ├───────────────┤  │
│  │ 文件对话框    │  │  原生菜单     │  │  GPU 加速     │  │
│  └──────────────┘  └──────────────┘  └───────────────┘  │
└──────────────────────────┬───────────────────────────────┘
                           │ IPC / WebSocket
┌──────────────────────────▼───────────────────────────────┐
│                      Web 服务层                            │
│  ┌──────────────────────────────────────────────────┐    │
│  │              Hono HTTP Server + ws WebSocket      │    │
│  │  ┌──────┐ ┌──────┐ ┌──────┐ ┌──────────────────┐│    │
│  │  │ REST │ │WS    │ │Plugin│ │Static Files      ││    │
│  │  │ API  │ │Event │ │Route │ │(dist-renderer)   ││    │
│  │  └──────┘ └──────┘ └──────┘ └──────────────────┘│    │
│  └──────────────────────────────────────────────────┘    │
└──────────────────────────┬───────────────────────────────┘
                           │
┌──────────────────────────▼───────────────────────────────┐
│                    核心业务层                              │
│                                                          │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌────────┐ │
│  │ Agent    │  │ 记忆系统  │  │ 会话管理  │  │ 工具   │ │
│  │ 管理器   │  │ (7层)    │  │          │  │ 执行器  │ │
│  ├──────────┤  ├──────────┤  ├──────────┤  ├────────┤ │
│  │ 技能     │  │ 模型路由  │  │ 配置管理  │  │ 沙箱   │ │
│  │ 加载器    │  │          │  │          │  │ 管理器  │ │
│  └──────────┘  └──────────┘  └──────────┘  └────────┘ │
└──────────────────────────┬───────────────────────────────┘
                           │
┌──────────────────────────▼───────────────────────────────┐
│                     数据持久层                             │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌────────┐ │
│  │ SQLite   │  │ 文件系统  │  │ 内存缓存  │  │ 索引   │ │
│  │ (facts+  │  │ (jsonl   │  │ (LRU)    │  │ (FTS5) │ │
│  │  sessions)│  │ 会话,memo)│  │          │  │        │ │
│  └──────────┘  └──────────┘  └──────────┘  └────────┘ │
└──────────────────────────────────────────────────────────┘
```

### 2.2 组件依赖关系图

```
Electron Main Process
    │
    ├── 启动 Server 子进程 (resources/server/index.js)
    │       │
    │       ├── Hono HTTP Server（端口动态分配）
    │       │       ├── REST API 路由（设置、会话、插件等）
    │       │       ├── 静态文件服务（dist-renderer 前端）
    │       │       └── 插件路由注册（full-access 插件可注册）
    │       │
    │       ├── WebSocket Server (ws)
    │       │       ├── 对话流式传输
    │       │       ├── 桌面状态同步
    │       │       └── 事件推送
    │       │
    │       ├── PluginManager
    │       │       ├── 发现插件（builtin / user / dev）
    │       │       ├── 加载插件（按阶段：tools → skills → commands → routes → ...）
    │       │       ├── 权限控制（restricted / full-access）
    │       │       └── 生命周期管理（load / unload / reload / activate）
    │       │
    │       ├── AgentManager
    │       │       ├── Agent 创建/配置/销毁
    │       │       ├── Yuan 思维模板加载
    │       │       ├── Ishiki 人设加载
    │       │       └── Experience 经验系统
    │       │
    │       ├── MemorySystem
    │       │       ├── FactStore (SQLite facts.db)
    │       │       ├── CompileEngine (today.md / week.md / longterm.md)
    │       │       ├── RollingSummary (会话滚动摘要)
    │       │       ├── LRU Cache (内存缓存)
    │       │       └── PinnedMemory (pinned-memory.json)
    │       │
    │       ├── ToolRegistry
    │       │       ├── 内置工具（read / write / edit / bash / grep / find / ls / browser / ...）
    │       │       ├── 插件工具（动态注册）
    │       │       ├── MCP 工具（通过 MCP 连接器）
    │       │       └── ToolCategories（分类管理）
    │       │
    │       ├── SkillsLoader
    │       │       ├── 内置技能（skills2set/）
    │       │       ├── 用户技能（~/.hanako/skills/）
    │       │       ├── 插件技能
    │       │       └── 外部兼容技能（.claude/skills / .codex/skills / .openclaw/skills）
    │       │
    │       ├── ModelRouter
    │       │       ├── pi-ai 模型调用框架
    │       │       ├── pi-coding-agent 工具调用框架
    │       │       ├── Provider 管理（DeepSeek / OpenAI / Anthropic / 火山引擎 / ...）
    │       │       └── 模型角色（chat / utility / utility_large / embedding / vision）
    │       │
    │       └── SearchAdapter
    │               ├── Tavily API
    │               ├── Brave Search API
    │               ├── Serper API
    │               └── 浏览器搜索 fallback（Bing / Google / DuckDuckGo）
    │
    └── 前端界面 (dist-renderer)
            ├── React SPA（聊天、书桌、设置、预览、自动化）
            ├── WebSocket → 服务层
            ├── i18n 运行时
            └── 主题引擎
```

### 2.3 启动流程

```
1. Electron 启动
   │
2. 初始化 Electron 主进程
   ├── 注册 IPC 通道
   ├── 加载窗口状态（window-state.json）
   ├── 初始化系统托盘
   ├── 注册全局快捷键
   └── 自动更新检查
   │
3. 启动 Server 子进程
   ├── 解析数据目录（~/.hanako/ 或 HANA_HOME 环境变量）
   ├── 加载配置（config.yaml → 分层合并）
   ├── 初始化日志系统
   ├── 初始化模型路由
   │   ├── 加载 models.json / added-models.yaml
   │   └── 初始化各 Provider
   ├── 初始化认证存储（auth.json）
   ├── 初始化数据库（SQLite facts.db）
   │   ├── 创建表结构
   │   ├── 执行 schema 迁移（user_version 追踪）
   │   └── 创建 FTS5 全文索引
   ├── 初始化 Session 管理器
   │   ├── 扫描 sessions/ 目录
   │   └── 加载 session-meta.json
   ├── 初始化 Agent 管理器
   │   ├── 扫描 agents/ 目录
   │   └── 为每个 Agent 加载配置
   ├── 初始化技能加载器
   │   ├── 扫描 skills2set/（内置）
   │   ├── 扫描 ~/.hanako/skills/（用户）
   │   └── 扫描外部兼容技能目录
   ├── 初始化插件管理器
   │   ├── 扫描 builtin 插件目录
   │   ├── 扫描 user 插件目录
   │   └── 按顺序加载插件（每个插件分阶段加载）
   ├── 初始化 WebSocket 服务
   ├── 初始化沙箱
   │   └── 设置文件系统访问边界
   ├── 启动 HTTP 服务器（Hono）
   │   ├── 注册 API 路由
   │   ├── 注册静态文件服务
   │   └── 注册插件路由
   └── 通知 Electron 主进程服务器就绪
   │
4. Electron 创建浏览器窗口
   ├── 加载 dist-renderer/index.html
   ├── React SPA 挂载
   ├── WebSocket 连接服务端
   └── 显示主界面
```

### 2.4 请求处理链路

#### 对话消息链路

```
用户输入消息
    │
    ├── React SPA WebSocket 发送
    │
    ├── WebSocket Server 接收
    │       │
    │       ├── SessionManager 恢复/创建会话
    │       ├── 构建上下文（BuildSessionContext）
    │       │   ├── 对话历史 → JSONL
    │       │   ├── 记忆（memory.md / today.md / week.md / longterm.md）
    │       │   ├── 置顶记忆（pinned-memory.json）
    │       │   ├── 技能（formatSkillsForPrompt）
    │       │   ├── 工具定义（ToolRegistry）
    │       │   ├── Agent 配置（Yuan + Ishiki）
    │       │   └── 系统提示
    │       │
    │       ├── Token 估算（estimateTokens）→ 上下文环显示
    │       ├── 模型调用（createAssistantMessageEventStream）
    │       │   ├── pi-ai → LLM API
    │       │   ├── 流式返回 → WebSocket → 前端流式渲染
    │       │   └── 工具调用分支
    │       │       ├── 工具选择 → 参数校验 → 执行 → 结果返回
    │       │       └── 工具结果注入上下文 → 继续模型调用
    │       │
    │       └── 会话持久化
    │           ├── JSONL 追加
    │           └── session-meta.json 更新
    │
    └── 返回完成 → 前端渲染完整回复

    后台异步记忆处理：
    ├── 滚动摘要（每 N 轮自动生成摘要）
    ├── 当日编译（每日首次空闲时 compileToday）
    ├── 周编译（每周 compileWeek）
    ├── 长期记忆编译（compileLongterm）
    └── 事实提取（compileFacts → 写入 facts.db）
```

---

## 三、记忆功能的实现机制

> 引用 **user-guide 第 5 节「记忆」**：
> "HanaAgent 的记忆系统是多层级的，模拟人类记忆的自然衰退"

### 3.1 记忆层级结构

| 层级 | 存储介质 | 文件/表 | 生命周期 |
|------|----------|---------|----------|
| **对话记忆** | 内存 + JSONL | `sessions/<id>.jsonl` | 当前会话期间 |
| **滚动摘要** | JSONL + 分析结果 | `summaries/<session>.json` | 每 N 轮更新 |
| **当日编译** | 文件 | `memory/today.md` | 每天更新 |
| **周编译** | 文件 | `memory/week.md` | 每周更新 |
| **长期记忆** | 文件 | `memory/longterm.md` | 持续积累 |
| **事实库** | SQLite | `memory/facts.db` | 持久存储 |
| **置顶记忆** | JSON | `pinned-memory.json` / `pinned.md` | 用户主动固定 |

### 3.2 存储介质

#### 3.2.1 SQLite (facts.db) — 核心结构化存储

**位置：** `~/.hanako/agents/<agent>/memory/facts.db`

**建表 SQL（从 bundle 中逆向）：**
```sql
CREATE TABLE IF NOT EXISTS facts (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    fact       TEXT NOT NULL,
    search_text TEXT NOT NULL DEFAULT '',
    tags       TEXT NOT NULL DEFAULT '[]',
    time       TEXT,
    session_id TEXT,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_facts_time ON facts(time);
CREATE INDEX IF NOT EXISTS idx_facts_session ON facts(session_id);

-- 全文搜索虚拟表
CREATE VIRTUAL TABLE facts_fts USING fts5(
    fact,
    search_text,
    content=facts,
    content_rowid=id,
    tokenize='unicode61'
);
```

**SQLite 性能优化（构造器中执行）：**
```sql
PRAGMA journal_mode = WAL;        -- WAL 模式：读不阻塞写
PRAGMA synchronous = NORMAL;       -- 平衡性能与安全
PRAGMA cache_size = -16000;        -- 16MB 缓存
PRAGMA temp_store = MEMORY;        -- 临时表存内存
PRAGMA mmap_size = 30000000;       -- 30MB 内存映射
```

**FTS5 触发器**（保持全文索引与主表同步）：
```sql
CREATE TRIGGER facts_ai AFTER INSERT ON facts BEGIN
    INSERT INTO facts_fts(rowid, fact, search_text) VALUES (new.id, new.fact, new.search_text);
END;

CREATE TRIGGER facts_ad AFTER DELETE ON facts BEGIN
    INSERT INTO facts_fts(facts_fts, rowid, fact, search_text) VALUES ('delete', old.id, old.fact, old.search_text);
END;

CREATE TRIGGER facts_au AFTER UPDATE ON facts BEGIN
    INSERT INTO facts_fts(facts_fts, rowid, fact, search_text) VALUES ('delete', old.id, old.fact, old.search_text);
    INSERT INTO facts_fts(rowid, fact, search_text) VALUES (new.id, new.fact, new.search_text);
END;
```

#### 3.2.2 文件系统存储

| 路径 | 格式 | 用途 |
|------|------|------|
| `memory/memory.md` | Markdown | 主记忆注入文件（agent prompt 的一部分） |
| `memory/today.md` | Markdown | 当日编译结果 |
| `memory/week.md` | Markdown | 周编译结果 |
| `memory/longterm.md` | Markdown | 长期记忆 |
| `memory/facts.md` | Markdown | 事实摘要（agent prompt 用） |
| `pinned-memory.json` | JSON | 置顶记忆持久化 |
| `pinned.md` | Markdown | 置顶记忆文本（agent prompt 用） |
| `memory/summaries/*.json` | JSON | 滚动摘要存档 |
| `memory/today.md.fingerprint` | 文本 | 哈希指纹（用于检测是否需要重新编译） |
| `memory/week.md.fingerprint` | 文本 | 同上 |
| `memory/longterm.md.fingerprint` | 文本 | 同上 |

#### 3.2.3 LRU 内存缓存

基于 `lru-cache` 库，用于：
- 标签搜索语句缓存（`_tagSearchCache`，Key 为 `"tagCount:dateRangeType"`）
- 模型查询结果缓存
- 编译结果缓存（`cacheGroup: "memory.compile.today"` 等）

### 3.3 检索方式

#### 3.3.1 标签搜索（精确匹配，OR 逻辑）

```sql
SELECT f.*, COUNT(DISTINCT je.value) as matchCount
FROM facts f, json_each(f.tags) je
WHERE je.value IN (@tag0, @tag1, ...) {AND time >= @dateFrom} {AND time <= @dateTo}
GROUP BY f.id
ORDER BY matchCount DESC, f.time DESC
LIMIT @limit
```

- 使用 `json_each()` 精确匹配 JSON 标签数组
- 按匹配标签数降序排序（匹配越多越靠前）
- 支持日期范围过滤
- Prepared Statement 按 `(tagCount, dateRangeType)` 缓存

#### 3.3.2 全文搜索（FTS5）

```sql
SELECT f.*, rank
FROM facts_fts fts
JOIN facts f ON f.id = fts.rowid
WHERE facts_fts MATCH ?
ORDER BY rank
LIMIT ?
```

- 使用 FTS5 `unicode61` 分词器
- 搜索字段：`fact` + `search_text`（事实文本 + 标签文本拼接）
- 搜索失败时自动降级为 `LIKE` 搜索

#### 3.3.3 记忆编译注入

会话构建时，以下文件按顺序注入上下文：

```
1. pinned.md（置顶记忆，永不衰退）
2. facts.md（高频/重要事实摘要）
3. memory.md（当前活跃记忆，包括今日 + 本周 + 长期）
4. today.md（当日编译，如有更新）
5. week.md（周编译，如有更新）
```

### 3.4 衰退机制

> **引用 user-guide 第 5 节「记忆」的 config 注释：**
> "高斯衰减：score = score × e^(-λ × t²)，t = days since last access。前几天慢、中间加速、尾部趋零，约两周自然归零。"

**公式：** `new_score = old_score × e^(-λ × days²)`

**参数：**
- `decay_per_day`（λ）：默认 0.02，控制衰减陡度
  - λ = 0.01 → 约 19 天归零（慢，记忆广）
  - λ = 0.02 → 约 14 天归零（默认）
  - λ = 0.04 → 约 10 天归零（快，聚焦近期）
- `hit_bonus`：默认 5，每次命中（被检索到）加的分值
- `base_importance`：默认 10，新记忆的初始分数
- `compile_threshold`：默认 4.5，低于此阈值的记忆不进入 memory.md
- `forget_speed`：默认 1.0，遗忘倍率（2.0 = 忘得快一倍）
- `token_budget`：默认 2500，控制 memory.md 能装多少 token 内容

### 3.5 上下文窗口管理

> 引用 **user-guide 第 3 节「上下文环」**：
> "输入框旁有个小圆环，显示当前对话已用了多少上下文（token）。快满的时候圆环会变色，点击它可以快速压缩对话。"

> 引用 **user-guide 第 14 节「用 Compact 省钱」**：
> "聊久了上下文会很长，输入 `/compact` 可以压缩历史，保留重点，减少 token 消耗。"

管理策略：
1. **Token 估算**：`estimateTokens()` 实时估算上下文 token 用量
2. **上下文环 UI**：前端显示实时用量
3. **自动压缩**：接近上下文限制时触发内置压缩
4. **手动压缩**：`/compact` 命令触发
5. **滚动摘要**：每 N 轮对话自动生成摘要，旧轮次内容被摘要替换
6. **Token 预算**：记忆注入受 `token_budget` 限制，超出部分截断

---

## 四、Web 服务能力

### 4.1 HTTP 框架和服务器

**框架：Hono**（轻量级类 Express 框架，基于标准 Web API）

从 bundle 逆向确认：
- HonoRequest 类实现了参数解析、查询字符串、请求体、headers 等
- `compose` 函数实现中间件链式执行（`KA` 函数）
- `HTTPException` 异常类支持状态码和响应体
- 完整支持 `app.get/post/put/delete/use` 路由注册

**服务器：**
- HTTP 服务器：Node.js 原生 `http.createServer` + Hono 路由处理
- WebSocket 服务器：`ws` 库的 `WebSocketServer`
- 端口：动态分配（自动寻找可用端口），通过 IPC 通知 Electron 主进程

### 4.2 路由 / 中间件结构

**路由框架**：Hono 的三角形路由（TrieRouter）
- 支持路径参数：`/posts/:id`
- 支持通配符：`/api/*`
- 支持正则参数：`/posts/:id{[0-9]+}`
- 支持可选参数：`/posts/:id?`

**内置中间件链（Hono compose）：**
```javascript
// 典型路由注册模式
app.use('*', cors())           // 跨域
app.use('*', logger)           // 请求日志
app.onError(handleError)       // 全局错误处理
app.notFound(handle404)        // 404 处理

// 功能路由
app.get('/api/sessions', ...)
app.post('/api/sessions', ...)
app.get('/api/agents', ...)
app.post('/api/chat', ...)
// ... 以及其他 API 路由
```

**插件路由**：full-access 插件可以在 `routes/` 目录下注册 Hono 路由，通过 `_loadRoutes()` 加载，并使用 `_refreshRouteRegistryForId()` 刷新路由注册表。

### 4.3 API 设计风格

**RESTful API**，主要端点：

| 端点 | 方法 | 用途 |
|------|------|------|
| `/api/sessions` | GET/POST | 会话列表/创建 |
| `/api/sessions/:id` | GET/DELETE | 会话详情/删除 |
| `/api/agents` | GET | Agent 列表 |
| `/api/chat` | POST/WS | 对话（WebSocket 流式传输） |
| `/api/settings` | GET/PUT | 配置读写 |
| `/api/tools` | GET | 工具列表 |
| `/api/memory` | GET | 记忆读取 |
| `/api/plugins` | GET | 插件管理 |
| `/api/files` | POST | 文件上传 |
| `/api/bridge` | GET/POST | Bridge 状态管理 |

**文件传输**：HTTP + multipart/form-data 上传，WebSocket JSON 消息传输结构化数据。

### 4.4 认证与安全机制

#### 沙箱控制
> **引用 user-guide 第 13 节「沙箱」：**
> "HanaAgent 默认运行在沙箱中，限制了它能访问的文件范围和系统操作。敏感目录（.ssh、.aws、.gnupg 等）默认被保护。"

#### 访问模式控制
> **引用 user-guide 第 3 节「访问模式」：**
> "- **操作**：允许 HanaAgent 直接使用会改动系统的工具
>  - **询问**：默认模式。读文件、搜索等信息类工具直接允许；写文件、运行命令、安装技能等动作会先询问
>  - **只读**：只能阅读、搜索、查看，不允许写入、运行会改动系统的工具"

#### 插件权限分级
- **restricted**：只能提供 skills、tools、commands
- **full-access**：可以注册 routes、extensions、providers、pages、widgets、settingsTabs

**权限声明：** 插件的 manifest.json 中可以声明 `permissions` 和 `capabilities`，PluginManager 据此校验。

#### 数据存储安全
> **引用 user-guide 第 13 节「数据存储」：**
> "所有数据存储在本地...不会上传到任何第三方服务器（API 调用除外，那是你自己配置的模型供应商）"。

#### 敏感信息脱敏
`log-redactor.ts` 实现 PII（个人身份信息）检测和脱敏。
写入 facts.db 前也会检查 PII：
```javascript
const { cleaned: n, detected: r } = td(t.fact);
r.length > 0 && log.warn(`PII detected (${r.join(", ")}), redacted before storage`);
```

#### Bridge 认证
> **引用 user-guide 第 9 节「Owner 与访客模式」：**
> "除微信外，如果你没有设置「主人」（Owner），通过社交平台发来的消息会被当作访客处理。访客模式下：没有工具权限、没有记忆、没有完整人格、没有深度思考。"

---

## 五、所有外部依赖

### 5.1 运行时依赖（package.json 声明）

| 依赖 | 用途 |
|------|------|
| `@mariozechner/pi-ai` (v0.70.5) | AI 模型调用核心框架（LLM API 客户端、流式生成、OAuth、模型路由） |
| `@mariozechner/pi-coding-agent` (v0.70.2) | 工具调用、Agent 会话、Agent 构建上下文、Skill 加载、Token 估算 |
| `better-sqlite3` (v12.6.2) | SQLite 数据库引擎（facts.db 事实库） |
| `ws` (v8.19.0) | WebSocket 服务（实时对话流式传输、桌面状态同步） |
| `node-pty` (v1.1.0) | 伪终端（Terminal 工具，交互式 Shell 会话） |
| `@node-rs/jieba` (v2.0.1) | 中文分词（用于 FTS 搜索、文本处理） |
| `@larksuiteoapi/node-sdk` (v1.59.0) | 飞书（LarkSuite）Bridge 适配 |
| `node-telegram-bot-api` (v0.67.0) | Telegram Bot API（Telegram Bridge） |
| `proxy-agent` (v6.5.0) | HTTP/HTTPS/SOCKS5 代理自动检测与连接 |
| `undici` (v7.24.7) | 高性能 HTTP 客户端（替代内置 http/https，支持代理） |
| `exceljs` (v4.4.0) | Excel 文件读写（xlsx 文档处理） |
| `mammoth` (v1.11.0) | Word 文档转 Markdown（docx 文档处理） |
| `jsdom` (v29.0.2) | DOM 解析（HTML 渲染预览、网页内容提取） |
| `qrcode` (v1.5.4) | 二维码生成（设备配对、Bridge 登录） |
| `js-yaml` (v4.1.1) | YAML 配置文件解析（config.yaml） |
| `lru-cache` (v11.2.7) | LRU 内存缓存（编译缓存、搜索缓存） |

### 5.2 Electron 原生依赖

| 依赖 | 用途 |
|------|------|
| Electron | 桌面应用容器（窗口、托盘、原生菜单、自动更新） |
| electron-updater | 自动更新（GitHub Release 检查、增量/全量更新） |

### 5.3 外部服务（非 NPM 包）

| 服务 | 用途 | 配置方式 |
|------|------|----------|
| DeepSeek API | 对话模型 Provider | api.provider + models.chat |
| OpenAI API | 可选 Provider | added-models.yaml |
| Anthropic API | 可选 Provider | added-models.yaml |
| 火山引擎 | 图片生成/可选模型 | added-models.yaml |
| Ollama | 本地模型 | 独立配置 |
| Tavily Search API | 网页搜索 | search.api_keys.tavily |
| Brave Search API | 网页搜索 | search.api_keys.brave |
| Serper API | 网页搜索 | search.api_keys.serper |
| Telegram Bot API | Telegram Bridge | 社交平台设置 |
| 飞书 API | 飞书 Bridge | 社交平台设置 |
| QQ Bot API | QQ Bridge | 社交平台设置 |
| 微信 (iLink) | 微信 Bridge | 社交平台设置 |
| MCP 服务 | 外部工具/数据源 | 连接器设置 |

---

## 六、配置系统与环境变量管理

### 6.1 配置文件层次

```
层次 1：全局默认配置
    resources/server/lib/config.example.yaml（模板）
    
层次 2：agent 配置（按 Agent 隔离）
    ~/.hanako/agents/<agent>/config.yaml

层次 3：用户全局配置
    ~/.hanako/user/preferences.json（用户偏好）
    
层次 4：运行时可编辑
    设置页面的实时修改 → 持久化到 config.yaml
```

### 6.2 配置内容结构（config.yaml）

```yaml
agent:
  name: Hanako              # 助手名称
  yuan: kong                # 思维模板（hanako/butter/ming/kong）

user:
  name: loong               # 用户名

api:
  provider: deepseek        # 主模型 Provider

embedding_api:
  provider: ""              # Embedding Provider（可为空，使用主 Provider）

models:
  chat: deepseek-v4-flash   # 对话模型
  utility: ""               # 轻量工具模型
  utility_large: ""         # 重型工具模型（记忆编译等）
  embedding: ""             # 向量模型
  embedding_dimensions: 1024

memory:
  enabled: true             # 记忆开关
  token_budget: 2500        # memory.md token 预算
  decay_per_day: 0.02       # 高斯衰减系数
  hit_bonus: 5              # 命中加分
  base_importance: 10       # 初始分数
  compile_threshold: 4.5    # 编译阈值
  forget_speed: 1.0         # 遗忘倍率

search:
  provider: auto            # 搜索引擎
  api_keys:
    tavily: ...
    brave: ...
    serper: ...

skills:
  enabled: [skill-creator, office-documents, user-guide]

desk:
  heartbeat_enabled: false  # 巡检开关
  heartbeat_interval: 31    # 巡检间隔（分钟）
  home_folder: F:\OH-WorkSpace  # 工作目录

tools:
  disabled: [dm, beautify, workflow]  # 禁用的工具

experience:
  enabled: false            # 经验系统
```

### 6.3 模型配置文件

| 文件 | 作用 |
|------|------|
| `added-models.yaml` | 用户手动添加的模型/Provider 定义 |
| `models.json` | 当前生效的模型配置（设置页生成） |
| `models-cache.json` | Provider 模型列表缓存 |
| `lib/default-models.json` | 内置默认模型配置 |
| `lib/known-models.json` | 168KB 已知模型数据库 |
| `lib/known-model-fallbacks.json` | 模型 fallback 规则 |

### 6.4 环境变量

| 变量 | 作用 |
|------|------|
| `HANA_HOME` | 覆盖数据目录（默认 `~/.hanako/`） |
| `HTTP_PROXY` / `HTTPS_PROXY` | 代理配置（自动检测） |
| `NO_PROXY` | 代理例外列表 |

---

## 七、插件的加载与生命周期管理

> **引用 user-guide 第 11 节「技能与插件」：**
> "插件比技能更强大，可以添加新工具、新命令、新功能。"

### 7.1 插件发现

**来源：**
- **builtin**：`resources/server/plugins/` 目录
- **user**：`~/.hanako/plugin-data/` 目录（用户安装）
- **dev**：`~/.hanako/plugin-dev-sources/` 目录（开发模式）

**发现流程：**
```
_reconcilePluginDirectories()
  → 扫描上述三个目录
  → 读取每个子目录的 manifest.json
  → 创建 PluginEntry 记录
```

### 7.2 加载阶段（`_loadPlugin()`）

每个插件按以下阶段顺序加载，每阶段有超时保护（cancel token 机制）：

```
Plugin 加载流水线：

1. 初始化 ctx（context 对象）
   ├── pluginId, pluginKey, source
   ├── pluginDir, dataDir
   ├── bus（事件总线）
   ├── accessLevel（restricted / full-access）
   ├── registerSessionFile
   └── logSink

2. 加载 tools/     → _loadTools()       → 注册到 _tools 数组
3. 加载 skills/    → _loadSkillPaths()   → 注册到 _skillPaths 数组
4. 加载 commands/  → _loadCommands()     → 注册斜杠命令

5. [仅 full-access] 加载 routes/    → _loadRoutes()    → Hono 路由注册
6. [仅 full-access] 加载 extensions/ → _loadExtensions() → 扩展模块
7. [仅 full-access] 加载 providers/  → _loadProviders()  → 模型 Provider
8. [仅 full-access] 加载 page       → _loadPage()      → 前端页面
9. [仅 full-access] 加载 widget     → _loadWidget()    → 前端 widget
10. [仅 full-access] 加载 settingsTab → _loadSettingsTab() → 设置 Tab
11. [onStartup 事件] 激活入口 → _activatePluginEntry()
```

### 7.3 生命周期状态

```
UNKNOWN → DISABLED → LOADING → LOADED → ACTIVATING → ACTIVATED
                                   ↓
                                FAILED
```

- **UNKNOWN**：插件目录存在但未被注册
- **DISABLED**：已注册但被禁用
- **LOADING**：正在加载（_loadPluginWithBoundary）
- **LOADED**：加载完成（tools/skills/commands 就绪）
- **ACTIVATING**：正在激活（生命周期入口执行）
- **ACTIVATED**：完全激活（onload 完成）
- **FAILED**：加载失败

### 7.4 取消机制（Cancel Token）

```javascript
const n = Symbol(t.id);
t._loadToken = n;
t._loadCancelled = false;
// 每个阶段开始前检查：
_assertActiveLoad(t, n) → if (t._loadToken !== n || t._loadCancelled) throw Error("cancelled")
// 超时保护：
_withLoadTimeout(t, promise, stageName) → Promise.race([promise, timeoutPromise])
```

### 7.5 重要操作

| 操作 | 方法 | 说明 |
|------|------|------|
| 加载 | `_loadPluginWithBoundary()` | 带超时和取消的加载 |
| 卸载 | `unloadPlugin()` | 清理路由、工具、技能、页面 |
| 重载 | `reloadPlugin()` | 卸载再加载 |
| 禁用 | `disablePlugin()` | 持久化禁用状态 |
| 启用 | `enablePlugin()` | 恢复加载 |
| 激活 | `activatePlugin()` | 触发 onStartup/onPageOpen/onToolCall 事件 |
| 热重载（dev） | `reloadDevPlugin()` | 开发模式下热更新 |

### 7.6 权限控制

- **restricted**：只能加载 tools、skills、commands
- **full-access**：全部权限（routes、extensions、providers、pages、widgets、settingsTabs）
- full-access 权限来源：builtin 插件 + user 插件 manifest.trust === "full-access"

---

## 八、Windows 特定实现

### 8.1 文件路径

**路径风格：**
- 内部统一使用 `node:path` 处理路径（跨平台）
- 数据目录：`%USERPROFILE%\.hanako\`（约 `C:\Users\<user>\.hanako\`）
- 工作文件夹：支持 Windows 风格路径（如 `F:\OH-WorkSpace`）
- config.yaml 中路径使用 Windows 反斜杠：`F:\OH-WorkSpace`
- 内部 JSONL 会话文件使用 ISO 时间戳命名：`2026-06-09T15-04-48-565Z_xxx.jsonl`

**沙箱文件保护（win32-sandbox-cleanup-v4.json）：**
Windows 特有的沙箱清理逻辑，路径包含驱动器号处理。

### 8.2 权限提升

- `resources/elevate.exe`：Windows 权限提升辅助工具
- 用于需要管理员权限的操作（如安装系统级工具）

### 8.3 GPU 加速检测

- `gpu-startup.json`：包含 Windows 平台的 GPU 信息（显卡型号、驱动版本）
- 用于 WebGL/Canvas 加速决策

### 8.4 进程管理

- Server 作为 Electron 子进程启动（Node.js 子进程）
- `node-pty` 用于创建伪终端（跨平台，Windows 下使用 winpty 或 ConPTY）
- Windows 下 spawn 可能因安全软件触发 EPERM 错误

### 8.5 窗口管理

- `window-state.json`：窗口位置、大小、最大化状态持久化
- 托盘图标：Windows 系统托盘支持
- 任务栏缩略图工具栏

### 8.6 自动更新

- 使用 electron-updater 配合 NSIS 安装程序
- `resources/app-update.yml`：更新配置
- GitHub Releases 检查

### 8.7 桥接适配

- **微信 iLink**：Windows 特定实现（基于私人账号通道，不需要 Owner 设置）
- **QQ Bridge**：Windows 下运行 QQ Bot

---

## 附录：关键数据流

### 会话 → 记忆 → 编译 异步流水线

```
用户对话
  │
  ├── JSONL 文件追加（持久化）
  │
  ├── 异步后台任务队列：
  │   ├── [1] Rolling Summary（每 N 轮）
  │   │       └── 写入 summaries/<session>.json
  │   │
  │   ├── [2] Compile Today（每日首次空闲）
  │   │       ├── 读取 summaries → 合并
  │   │       ├── 写入 today.md + today.md.fingerprint
  │   │       └── 缓存标记 cacheGroup: "memory.compile.today"
  │   │
  │   ├── [3] Compile Week（每周）
  │   │       ├── 读取 today.md 列表 → 合并
  │   │       ├── 写入 week.md + week.md.fingerprint
  │   │       └── 缓存标记 cacheGroup: "memory.compile.week"
  │   │
  │   ├── [4] Compile Longterm
  │   │       ├── 合并长期重要内容
  │   │       ├── 写入 longterm.md + longterm.md.fingerprint
  │   │       └── 缓存标记 cacheGroup: "memory.compile.longterm"
  │   │
  │   └── [5] Compile Facts
  │           ├── 从对话提取结构化事实
  │           ├── PII 检测 → 脱敏
  │           ├── 标签分类 → tags
  │           └── 写入 facts.db（SQLite 事务）
  │
  └── 记忆文件指纹比较（决定下次编译是否必要）

下一会话构建时：
  ├── 读取 pinned.md → 置顶记忆
  ├── 读取 facts.md → 重要事实
  ├── 读取 memory.md → 活跃记忆（token_budget 截断）
  ├── 读取 today.md / week.md → 近期编译
  └── 注入 Agent 系统提示 + 技能 → 构建完整上下文
```

### Agent 消息处理内部链路

```
WebSocket 接收消息
  │
  ├── 消息解析 → { role, content, sessionId }
  │
  ├── SessionManager.getOrCreateSession(sessionId)
  │   ├── 如果 session 已存在，恢复 JSONL 历史
  │   └── 如果不存在，创建新会话文件
  │
  ├── BuildSessionContext()
  │   ├── 系统提示（Yuan + Ishiki 模板）
  │   ├── 记忆注入（pinned + facts + memory + today + week）
  │   ├── 技能注入（formatSkillsForPrompt）
  │   ├── 工具定义注入（ToolRegistry.getToolsForAgent）
  │   └── 对话历史注入（最后 N 轮）
  │
  ├── estimateTokens(context) → 上下文环显示
  │
  ├── createAssistantMessageEventStream(context, model)
  │   ├── pi-ai → 模型 API 调用
  │   ├── 流式响应 → WebSocket → 前端渲染
  │   └── 工具调用分支：
  │       ├── 解析工具调用请求
  │       ├── 参数校验
  │       ├── 执行工具（read/write/bash/edit 等）
  │       ├── 工具结果格式化为消息
  │       ├── 注入上下文 → 继续模型调用
  │       └── 循环直到模型返回最终结果
  │
  └── 会话持久化
      ├── JSONL 追加（消息完整记录）
      └── session-meta.json 更新（时间戳、token 用量）
```
