# Codex Desktop 截图审核请求：引用 exact-hit

## 当前闸门

Codex CLI 已完成本小阶段实现、定向验证与只读审查，并在此停止。**CLI 没有启动 GUI、没有生成修复后截图，也没有宣告真实黄金路径通过。** 下一步由使用者在 Codex Desktop 操作真实页面并审核截图。

## 这次真正修的因果断点

回答返回的引用原本已有 `chunkId + anchor`，但 citation 点击只保存 `sourceId`；reader 随后重新搜索整份来源，所以同一来源的第二条引用可能落回第一条。现在点击会保存完整 ref，reader 先按 `sourceId + chunkId` 精确取回并只高亮该片段；目标 chunk 不存在时才做正相关 fallback，并明确说明是“相近段落”。

## 本阶段修改范围

- `shared/learnos-sources.ts`：来源搜索请求新增可选 `chunkIds`。
- `plugins/education-core/routes/sources.ts`：服务端同时按 source 与 chunk 精确过滤。
- `desktop/src/react/stores/education-slice.ts`：保存完整 active citation；普通打开、返回与删除会清除它。
- `desktop/src/react/components/chat/CitationChips.tsx`：点击传完整 ref；aria label 改为中文。
- `desktop/src/react/components/app/LearnOSReaderPanel.tsx`：exact-first、honest-nearby、仅 exact 使用金色高亮。
- 两个既有测试文件：锁定 chunk 契约、点击状态、exact 高亮与 stale fallback。

## CLI 已完成的最小检查

- 相关后端 + 前端：2 个测试文件，13/13 用例通过。
- 审查修正后聚焦复验：3/3 用例通过，其余 7 个无关用例跳过。
- 独立只读审查：0 Critical；1 Warning（nearby 零阈值）已修复。

没有运行全量测试；本阶段按约定以真实 UI 截图为下一门禁。

## Codex Desktop 入口

- 仓库：`F:\Antigravity-Workspace\LearnOS`
- 隔离 runtime home：`F:\Antigravity-Workspace\LearnOS\.cache\learnos-min-demo-20260711-0015`
- 冷启动脚本：`.artifacts/minimum-validation-demo/start-cold-demo.ps1`
- 进入顶部「聊天」页；该页才是当前 React `LearnOSWorkspace`。
- 顶部另一个「LearnOS」仍是 `plugin:education-core` iframe，不是本小阶段审核入口。

## 截图前置条件：不要用 fixture 冒充

有效截图必须来自真实 ready 材料、真实 `/learnos/turn` 注入和真实模型回答。测试 fixture、手写 assistant 消息、seed citation 都不能作为 UI 验收证据。

当前隔离 home 仍没有已批准的真实模型配置，因此若 Codex Desktop 中也没有安全可用的 provider / 本地模型，本门禁只能标为 **BLOCKED**，不能用截图宣告通过。此时需先确定模型路线：

- A：通过既有安全配置入口给隔离环境使用真实 provider；密钥不贴进对话、截图或任务文件。
- B：使用项目现有架构已经支持的本地模型，并先做最小健康检查。
- C：明确接受 LIMITED PASS，跳过真实回答 / citation 黄金路径，保留为未完成项。

## 有真实回答时，截图必须证明

1. ready 且已选材料、真实问题和真实回答属于同一轮可辨认上下文。
2. 回答下方出现真实 citation chip；点击某一 chip 后打开「回答依据」reader。
3. reader 中只有被点击的原文片段使用金色命中样式，正文与 citation excerpt / locator 对得上。
4. 如果同一来源有两条 citation，优先点击第二条：它必须落到第二条对应片段，不能滚回第一条。
5. 点击「返回学习工作台」后正常返回；再从普通来源卡打开时，不应残留上一条 citation 的金色命中。
6. 控制台没有第一方 `Invalid hook call`、rendered hooks mismatch、reader search 400/500 或 RegionalErrorBoundary 错误。

stale-ref 的 honest-nearby 分支已由定向测试覆盖；不要为了造截图修改真实材料或伪造引用。

## 失败时只保留首个证据

若出现错段落、多个金色片段、无命中、原始服务错误或返回后残留高亮，请保留：

1. 当前页面截图；
2. 控制台第一条相关错误；
3. 被点击 citation 的序号与来源标题。

不要连续尝试多项修复。把这三项交回 CLI，下一轮只修第一条证据对应的首个原因。

## 审核后指令

- 上述事实成立：回复 `go`，CLI 才进入下一小阶段。
- 无模型配置：回复 A / B / C 的路线选择；此时不要把当前门禁称为通过。
- 任一项失败：交回截图 + 第一条相关控制台错误，CLI 只处理该首因。
