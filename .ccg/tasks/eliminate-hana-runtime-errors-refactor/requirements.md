# 需求增强：运行时错误、Hana 兼容收口与职责化重构

## 目标

在保留当前未提交教育 Demo / 前端重设计成果的前提下，修复当前 LearnOS Web 运行时可复现的重复错误，消除会影响行为、用户界面、日志和开发环境的 Hana/Hanako 旧默认值，并把本任务实际修改的生产源文件按职责拆分到每个文件不超过 700 行。

“不超过 700 行”的验收口径为：本任务创建或修改的生产 `.ts/.tsx/.js/.cjs/.css` 文件最终均不得超过 700 行；原本超过 700 行且本任务必须修改的文件必须先按领域职责拆分，禁止机械按行号切片。与本任务无关且未修改的历史巨石文件不在本次一次性全仓拆分范围内。

## 已确认的根因

1. **开发实例端口并非单一事实源**：Vite、注入配置和预览 URL 各自默认 5173，第二实例即使监听 5191，也可能把 API 请求串到 5173 的主实例。
2. **默认 LearnOS 代理没有既有数据迁移**：日常 `~/.learnos-dev/agents/learnos/config.yaml` 仍保存 `agent.yuan: hanako`；`/api/health` 又以 `hanako` 为 fallback，因此主实例和隔离实例行为分叉。
3. **无 utility 模型被当成异常重试**：每次 `listAgents()` / WebSocket 初始化都会再次生成缺失的 description，持续记录 `_refreshDescription(learnos) failed`。
4. **dev-web 子进程所有权不完整**：父启动器或 stdout pipe 消失时，后端可能继续运行并残留 `server-info.json`；历史日志记录两次 EPIPE。
5. **隔离 runtime home 仍绑定真实桌面**：首次启动无条件创建 `~/Desktop/OH-WorkSpace`，导致 smoke / 截图 home 并不隔离，并触发浏览器平台不支持的 workspace watcher 告警。
6. **仓库内 runtime home 未被可靠忽略**：`.artifacts/**/home*/` 可残留 `server-info.json`、设备凭据和安全授权文件。
7. **前端启动竞态和 Web watcher 误报**：education API 在 server connection ready 前发起、notes 重复请求；Web fallback 暴露一个必然返回 false 的 watcher。该组文件目前由正在运行的 `frontend-redesign` R1 工作流处理，本任务只在其落地后审计和集成，不并发覆盖。
8. **Hana 兼容散落**：`HANA_*`、`hanakoHome`、`HanaEngine`、旧配置注释及用户可见错误混在业务实现中，现有品牌测试用 allowlist 放行，无法防止回归。
9. **`tutor` 只完成了半条链路**：first-run 与 Agent 内部默认使用 tutor，但 Yuan registry、视觉、创建 UI、角色卡导入导出、电话提示和 locale 仍 fallback 到 hanako。
10. **新 LearnOS 会复制 Hanako 人格文件**：仓库缺少 LearnOS/tutor identity 与 public-ishiki 模板，first-run 明确回退到 hanako 模板并持久化。
11. **已删除的 legacy agent 仍可能成为 primary**：first-run / preferences 扫描未一致排除 tombstone，可能反复启动失败。

## 功能要求

### A. 多实例和生命周期

- 引入 `LEARNOS_DEV_WEB_PORT` 作为开发 Web 端口唯一输入，同时驱动 Vite listen port、客户端注入端口、API base URL 和 preview URL。
- 在 5173 已运行时，显式以 5191 启动第二实例必须做到：页面 origin、代理后端、runtime home 和 server identity 全部属于第二实例，绝不回连主实例。
- dev-web 启动的 server 必须记录 dev-web owner 身份和 owner PID；owner 消失时仅关闭自己拥有的 server，不误杀复用的 standalone / desktop server。
- 避免通过 `shell: true` 启动 Vite，消除 Node `DEP0190`。
- 正常或异常退出后删除本实例 `server-info.json`；EPIPE 不再作为产品 ERROR 无限留存。

### B. 运行目录隔离与凭据安全

- `ensureFirstRun` 支持显式默认 workspace resolver/root。
- dev、smoke、截图等隔离环境默认 workspace 必须位于对应 runtime home 内；正常桌面产品仍可使用用户配置的工作区。
- `.artifacts/**/home*/` 和所有已知 runtime 凭据文件必须被 Git 忽略。
- 增加守门测试，确保敏感 runtime 文件不会被纳入仓库交付清单。

### C. 默认代理迁移与重复日志

- 新默认 persona 为 `tutor`；health/identity/agent list 等无配置 fallback 一律为 `tutor`，不再输出 `hanako`。
- 对既有默认 `agents/learnos/config.yaml` 执行幂等迁移：仅迁移能确定为旧 LearnOS 默认签名的数据，不改名为 Hanako 的自定义 agent，也不误改用户明确选择的其他 persona。
- 迁移需保留 YAML 其余字段，失败时不破坏原文件，并可重复运行。
- 将 `tutor` 补齐为完整 canonical Yuan：registry 默认、创建 UI、视觉、locale、角色卡 round-trip 与 agent-phone guide 均不得再隐式降级为 hanako；合法旧值 `hanako` 继续可选和可读取。
- 新 LearnOS/tutor 必须使用独立 identity / ishiki / public-ishiki 模板；仅当既有文件可证明仍等于旧自动生成模板时才自动迁移，绝不覆盖用户手写人格。
- agent 目录扫描、primary 选择和修复流程统一排除 tombstoned agent；仅剩已删除 legacy `hanako` 时应创建/选择有效 LearnOS 默认代理而不是启动失败。
- description 生成在 utility/chat 模型不可用时视为预期 unavailable：按 agent + source hash 做负缓存或退避；provider/model 配置变化后可主动失效并重试。
- 同一无模型会话反复打开页面/刷新 agent list 不再产生重复 WARN/ERROR。

### D. Hana 兼容边界

- LearnOS 内部新代码、日志、错误、默认配置和 HTTP 输出使用 `LearnOS` / `learnosHome` / `LEARNOS_*` 等规范命名。
- 旧 `HANA_*` 环境变量和确有外部消费者的 `X-Hana-*` /事件名仅作为边界输入兼容，不在业务层继续传播；集中到明确的 compatibility adapter，并有契约测试。
- 旧兼容输入仍可启动；规范输入优先，二者冲突时以 `LEARNOS_*` 为准。
- 扩展品牌残留守门测试：禁止用户可见和运行时默认位置重新出现 Hana/Hanako；allowlist 只能指向集中兼容模块，不能列出散落符号。
- 本任务不以“大爆炸”方式删除所有外部协议兼容键，也不改写用户历史会话文本、第三方插件数据或文档档案。

### E. 职责化重构

- `server/index.ts` 拆为组合入口、runtime config、transport ownership、HTTP middleware/route registration、bus handlers、browser WS、server-info 和 shutdown 等职责模块；保持早占端口 + 初始化期 503、路由顺序、鉴权特殊分支、raw WS 互斥、ready 后写 server-info、Bridge 异步启动等契约。
- `core/agent-manager.ts` 抽出 agent catalog/description refresh/create-delete 等独立职责，使主类及新模块均小于 700 行；重复 description 错误修复落在独立服务或明确状态机中。
- 任何拆分都必须通过显式依赖注入或窄接口，子模块不得反向 import 组合入口。
- 不在结构重构提交中顺便改变无关 UX 或业务语义。

## 并发工作树约束

当前 `frontend-redesign` R1 正在修改教育前端、workspace watcher、notes 竞态和 token/CSS。以下已有改动必须保留，不得由本任务从 HEAD 覆盖：

- `desktop/src/react/components/InputArea.tsx`
- `desktop/src/react/stores/education-slice.ts`
- `desktop/src/react/components/app/LearnOS*`
- `desktop/src/react/__tests__/learnos-grounding.test.tsx`
- `scripts/dev-web.js`
- 当前已修改的 education / plugin DOM 测试

实施每一层前重新检查 `git status --short` 和目标文件 diff。若并发代理正在写同一文件，则等待其结束并以最新工作树为基线。

## 验收标准

- 新增定向测试先失败后通过，覆盖：端口单一事实源、双实例隔离、owner 丢失、workspace 隔离、default persona 迁移、description 负缓存、Hana 输出守门、凭据 ignore。
- 定向测试还必须覆盖：tutor 视觉/选择器/角色卡往返、LearnOS 独立人格模板、tombstoned hanako 不会成为 primary、仅设置 legacy `HANA_HOME` 时仍解析为同一个 canonical home。
- `npm run typecheck` 通过。
- `npm run build:server` 与 `npm run build:renderer` 通过。
- `npm run test:education` 通过。
- 完整 `npm test` 通过。
- 现场启动主实例和显式第二实例，验证二者 identity/home/port 不串线；重复连接不再生成同一 description warning。
- 本任务所有修改后的生产源文件均 `<=700` 行。
- `git diff` 仅包含本请求范围和被保留的既有并发成果，无密钥或 runtime home 内容。

## 非目标

- 不清理用户真实 `~/.learnos-dev` 数据；迁移由应用启动时安全执行。
- 不删除第三方插件仍依赖的协议兼容键。
- 不在本任务中一次性拆完所有 30 个与该故障链无直接关系的历史超长文件。
- 不修改或提交现有 `.artifacts` 中的 runtime 凭据。
