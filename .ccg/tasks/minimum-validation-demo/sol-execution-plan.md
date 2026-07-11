# Sol 执行计划：LearnOS「可触达的证据」

日期：2026-07-10  
负责人：Sol（Codex，项目主导）  
设计依据：`design-brief.md`  
协作依据：`codex-lead-plan.md`

## 0. 当前结论与停点

Stage 1 的最后一项红灯已按真实启动契约修正：页面加载不会伪造一次 `/learnos/turn`，只有真实学习动作才触发 turn。定向测试 14/14 通过，完整测试 6,702 通过、0 失败、4 跳过；其余 Stage 1 门禁此前已通过。

**当前停点：Stage 1 技术 PASS，等待使用者在 Codex Desktop 审核。** 在使用者放行前，不进入下列任何实施阶段；尤其不启动真实模型 E2E。

## 1. 执行原则

1. 北极星只有一条：`导入真实材料 → 选中 → 真实提问 → 仅在依据注入成功后发送 → 真实回答 → 点击引用定位原文`。
2. 失败是正式产品状态：保留输入与附件、说清原因、只给一个下一步、不创建未发送的 optimistic message。
3. 每个阶段只交付一个可独立判断的结果；自动门禁与可视化证据完成后立即停止，等待使用者放行。
4. 不用假模型回答、seed 或手写引用冒充验收数据。测试 fixture 可以验证契约，但不能作为真实 UI 验收证据。
5. 所有用户可见文案使用自然中文；内部词汇不进入 UI；视觉强调只服务 ready、pending、error、selected、locked/unlocked。
6. 密钥不进入仓库、报告、截图、终端摘要或 artifact。隔离验收环境不读取或覆盖使用者日常数据。

## 2. 阶段总览与使用者闸门

| 阶段 | 单一结果 | 使用者审核点 |
| --- | --- | --- |
| S1（已完成技术门禁） | 全部门禁恢复为绿灯 | 审核 `stage-1-report.md`、测试修正与本计划；决定是否放行 S2 |
| S2A | 模型路线与隔离环境可用性已确认 | 审核配置方式、密钥边界、健康检查结果 |
| S2B | 真实材料能稳定达到 ready、自动选中并解锁聊天 | 审核干净环境中的材料/选择/解锁证据 |
| S2C（条件阶段） | 真实 grounded answer、citation chip 与原文定位闭环 | 审核黄金路径截图与真实运行记录 |
| S2D | fail-closed 与窄屏信任链均可见、可操作 | 审核失败证据、输入保留证据与窄屏证据 |
| S2E | 本轮验收报告与证据索引形成 | 审核 FULL PASS 或 LIMITED PASS 的诚实结论 |
| S3A | 术语、可访问性与遗留视觉债清理 | 审核中文化、无 emoji 信息依赖、quiet surface |
| S3B | turn 后画像/路径/评估刷新真实可见 | 审核刷新前后状态与失败降级 |
| S3C | 内测形态通过小规模真实任务验证 | 审核内测任务记录与问题分级 |
| S4A | 首次启动与 provider 健康检查可用 | 审核新用户路径及错误恢复 |
| S4B | 数据迁移、恢复与回退可验证 | 审核迁移前后数据一致性 |
| S4C | 完整 GUI smoke 与发布包验证通过 | 审核发布候选证据，再决定提交/归档/发布 |

## 3. S2：证明完整信任链

### S2A — 模型决策与隔离环境预检（当前阻塞）

进入条件：使用者先从下列三条路线中明确选择一条。

#### 路线 A：真实 provider + API key

使用者提供：provider、模型名，以及密钥如何进入隔离环境的授权方式。Sol 只在既有安全配置入口写入或引用凭据，不把密钥复制到任务文件或命令输出。

执行结果：

- 新建或复用 `.artifacts/minimum-validation-demo/` 内的隔离 `LEARNOS_HOME/HANA_HOME`。
- 用独立端口与干净浏览器 profile/origin，避免旧 localStorage 污染截图。
- 运行 provider/model 健康检查：配置可读、模型可列出、一次最小真实请求成功、错误信息不泄密。
- 立即停止并交付预检结果，等待使用者放行 S2B。

#### 路线 B：本地模型（仅在现有架构支持时）

使用者提供：本地服务类型、endpoint、模型名、启动责任归属，以及是否为 OpenAI-compatible API。

执行结果：

- 先做只读兼容性检查：现有 provider adapter、流式响应、工具/文本能力与 WebSocket 链路是否支持该 endpoint。
- 支持时，按路线 A 的隔离和健康检查协议继续。
- 不支持时立即停止，输出最小能力缺口；不在本任务顺手开发新的 provider adapter。使用者再选择路线 A 或 C，或另立适配任务。

#### 路线 C：本轮降级为仅 fail-closed 证据

不配置模型，不尝试伪造黄金路径。

执行结果：

- S2C 明确跳过；S2B 与 S2D 仍执行。
- S2E 只能标记 **LIMITED PASS**：证明材料链与诚实失败，但不声称真实 grounded answer、citation 或完整设计验收已经完成。
- 黄金路径保持为显式未完成项，未来取得真实模型配置后补验。

S2A 验收：路线、环境位置、端口/profile 隔离、健康检查结果和密钥边界全部可解释；无敏感信息进入 Git diff 或 artifact。

### S2B — 确定性材料链

目标：先证明不依赖模型生成质量的前半条信任链。

执行：

1. 在干净隔离环境导入一份短小、事实明确、可人工核对的真实中文材料。
2. 验证状态真实经过 pending/parsing/ready；只有 ready 可选。
3. 验证首次 ready 自动选中、刷新后选择恢复、删除或失效后选择清理。
4. 验证 UI 同时显示材料总数、已选数量、ready 状态，聊天锁定门只在 ready 选择存在时解除。
5. 在窄屏预检材料入口、聊天入口与 reader 入口是否仍可到达；若主链不可用，将修复拆成独立小任务后再验。

自动验证：来源选择测试、source route/E2E、LearnOS honesty/grounding 定向集、类型检查。  
可视化证据：材料导入、ready + selected、刷新后仍选中、聊天解锁。  
停点：使用者审核前不进入回答闭环。

### S2C — 黄金路径：真实回答与可触达引用（路线 A/B 才执行）

目标：证明回答来自已选材料，引用可以落到准确原文，而不是只显示一个装饰 chip。

执行：

1. 提出一个答案能在材料中唯一定位的真实问题。
2. 核对 `/learnos/turn` 返回 `sourceContext.injected === true` 且 refs 非空。
3. 核对只发送一次 WebSocket prompt；发送前无 optimistic message，发送后才清空输入并建立 pending message。
4. 等待真实模型回答，确认回答含 citation chip，且没有伪造或补写答案。
5. 点击 citation chip，reader 必须打开对应 source，并以保存的 `sourceId/chunkId/anchor` 定位命中片段；人工比对 excerpt 与可见原文。
6. 若 reader 重新检索后落到不同 chunk，视为 Critical，先修复引用定位契约再重验。

自动验证：grounding 成功分支、单次 WebSocket 发送、refs 保存、citation click、reader exact-hit；相关定向集通过后串行跑完整门禁。  
可视化证据：提问与已选材料同屏、真实回答 + citation、点击后的命中原文。  
停点：交付黄金路径证据后等待使用者审核。

### S2D — fail-closed 与窄屏证据（所有路线必做）

目标：证明系统在信任链断裂时诚实停止，并且窄屏仍可完成主链操作。

自动覆盖至少包括：

- 无模型。
- WebSocket 不存在或非 OPEN。
- `empty_results`。
- `no_session_path`。
- `bus_unavailable`。
- `no_ready_sources`。
- `/learnos/turn` API 失败。

每个分支共同断言：0 次 WebSocket prompt、0 个假的 optimistic message、输入与附件保留、refs 清理、显示独立的中文「原因 + 一个下一步」。

真实 UI 至少保存一条可稳定复现的失败路径：输入内容清晰可见、失败原因清晰可见、对话区没有新增已发送消息。路线 A/B 仍须保留这份失败证据；黄金路径不能替代它。

窄屏检查：材料列表、选择状态、聊天输入、citation chip、reader 返回与命中位置全部键盘可达；交互控件有中文 aria label；不依赖 emoji 传达状态。

停点：失败证据与窄屏证据交付后等待使用者审核。

### S2E — 验收封板

Sol 汇总自动门禁、真实运行记录、截图索引、代码审查和未解决风险，形成验收报告：

- 路线 A/B：只有黄金路径与 fail-closed 两组证据都通过，才能标记 **FULL PASS**。
- 路线 C：只能标记 **LIMITED PASS**，并明确列出缺失的真实回答/citation 证据。
- 任一证据来自 fixture、假回答或旧污染环境时，验收为 FAIL。

使用者审核通过后，才决定是否进入 S3；本轮约束下不自行 stage、commit 或归档。

## 4. S3：形成可内测产品

### S3A — quiet surface、中文术语与可访问性

Claude 提供体验/视觉意图或必要的前端规范；Sol 负责拆分、实现、测试与验收。

范围按小任务依次处理：Noteboard emoji 信息依赖、残留 Grounding/Socratic/chunk 等内部词、装饰 glare/不真实动效、中文 aria、键盘路径、窄屏布局。每个小任务只改一类问题，定向视觉审核后才进入下一类。

### S3B — turn 后学习状态刷新

让画像、路径、评估与教学观察在真实 turn 后显示「刷新中 / 已更新 / 部分失败 / 未变化」的诚实状态；不宣称实时，不用乐观假数据。验证事件触发、接口响应、store 更新、UI 显示与失败降级是一条可追踪链。

### S3C — 小规模内测验收

使用少量真实材料与真实问题覆盖：首次成功、连续两轮、无命中、来源切换、刷新恢复、窄屏。记录任务完成率、引用命中正确性、失败是否可恢复；Critical 修复后重跑，Warning 进入明确 backlog。使用者审核后才进入 S4。

## 5. S4：形成可发布产品

### S4A — 首次启动与 provider 健康检查

从全新 home 验证首启、模型配置、健康状态、错误恢复与无密钥日志；无模型时仍能理解下一步，不进入假聊天。

### S4B — 数据迁移、恢复与回退

建立旧 home 副本、迁移、崩溃中断恢复、选择状态清理、来源/笔记/引用一致性与回退验证。只对副本演练，不破坏使用者目录。

### S4C — 发布候选 GUI smoke

在实际打包产物验证启动、导入、选择、问答、引用、reader、失败降级、重启恢复、窄屏/窗口缩放与卸载边界。server/renderer/package 门禁串行通过，黄金与 fail-closed 证据齐全后，才提交使用者做发布决定。

## 6. 统一测试与验收协议

每个实施阶段按以下顺序执行，前一层未通过不进入后一层：

1. **改动局部验证**：修改文件对应的最小单测；失败最多修复 3 次，超过则停止并报告。
2. **模块验证**：LearnOS/education 定向测试与 `npm run test:education`。
3. **静态与构建**：`npm run typecheck` → `npm run build:renderer`；涉及 server/package 时再跑 `npm run build:server`。
4. **完整回归**：`npm test`，与其他 suite 严格串行。
5. **真实 UI 验证**：隔离 home、独立端口、干净 profile/origin；人工操作并保存证据。
6. **主导审查**：检查完整 diff、正确性、安全、契约、可访问性、范围与 secret 泄漏；Critical 修复后重跑。
7. **使用者闸门**：报告与证据交付 Codex Desktop，停止等待放行。

### 双证据最小集合

| 证据组 | 必须看见 | 必须证明没有发生 |
| --- | --- | --- |
| 黄金路径 | 真实材料 ready/selected、真实问题、真实回答、citation chip、点击后命中原文 | 未注入依据前发送、重复 WebSocket prompt、装饰性假引用 |
| fail-closed | 原输入/附件、明确中文原因、一个下一步、对话区无新增消息 | 清空草稿、创建 optimistic message、发送 prompt、泛化「出错了」 |

截图与运行记录只写入 `.artifacts/minimum-validation-demo/`，使用稳定编号并附一份索引；不修改其他 artifact。截图前清除旧 origin 状态或使用全新 profile，避免把旧工作台/localStorage 当作本轮证据。

## 7. 风险、决策与责任

| 风险/需要 | 影响 | 责任与处理 |
| --- | --- | --- |
| 模型路线未决定 | S2A/S2C 无法开始 | 使用者选择 A/B/C；Sol 在决定前停止 |
| provider 密钥、额度或网络不稳定 | 黄金路径可能失败或泄密 | 使用者授权凭据方式；Sol 做最小健康检查、脱敏与重试边界，不记录密钥 |
| 本地模型协议不兼容 | 路线 B 无法形成真实闭环 | Sol 只做兼容性预检并报告缺口；是否另立适配任务由使用者决定 |
| citation chip 与 reader 命中不同 chunk | 证据不可核验，核心价值失效 | Sol 视为 Critical，修复 anchor/chunk 定位后重验 |
| localStorage、旧端口或旧 profile 污染 | 截图无法证明本轮状态 | Sol 使用隔离 home + 新 profile/origin，并在报告写明环境 |
| Windows 打包目录再次被锁 | server build 可能 EPERM | Sol 先查完整命令列，只终止能证明属于本仓库的进程；不杀未知 Node/Electron |
| UI 窄屏三栏不可用 | 主信任链在移动/窄窗中断 | Sol 在 S2D 先验证；必要修复单独成阶段，Claude提供体验意图 |
| 路线 C 被误称完整验收 | 产生虚假完成感 | 报告固定使用 LIMITED PASS，黄金路径持续列为未完成 |
| 阶段范围膨胀 | 延迟可审核结果 | Sol 按单一结果拆分；发现跨模块需求时停止并另立阶段 |

角色边界：Sol 负责执行计划、实现、测试、代码审查与验收；Claude 负责战略、创意方向与前端体验意图，不写执行步骤、不跑测试、不验收；使用者负责模型/凭据决策与每阶段放行。

## 8. 下一步只需要一个动作

使用者先审核 Stage 1 报告与本计划。若放行，请同时选择 S2A 路线：

- A：真实 provider + API key；
- B：本地模型（提供 endpoint/模型信息，由 Sol 先确认现有支持）；
- C：本轮明确降级为仅 fail-closed 证据。

在收到该决定前，Sol 保持停止状态。
