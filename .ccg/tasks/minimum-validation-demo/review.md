# 引用 exact-hit 小阶段审查

## 范围

本轮只审查“当前干净会话中的最新回答引用”：点击具体 citation 后，完整 `LearnOSSourceRef` 必须贯穿到 reader；reader 以 `sourceId + chunkId` 精确取回并只高亮被点击片段。引用位置失效时才做相近搜索，并明确降级、不使用 exact-hit 金色语义。

## 结果

- Critical：0
- Warning：1，已修复
- Info / 后续风险：1，明确延期

独立只读审查发现，nearby fallback 曾显式传入 `minScore: 0`，会把零相关片段误报成“相近段落”。现已移除该参数，让服务端使用正相关默认阈值；定向用例同时证明 fallback 返回不同 chunk 时会显示诚实提示，且没有 `.hit` 金色样式。

## 已核对的因果链

1. `/learnos/turn` 返回的 ref 原本就包含 `sourceId`、`chunkId` 与完整 `anchor`。
2. 旧断点是 citation 点击只保存 `sourceId`，reader 再按同来源的全部 refs 重搜，因此第二条 citation 可能滚回第一条。
3. 现在 citation 点击保存完整 ref；搜索契约接受 `chunkIds`；reader 精确请求只接受目标 chunk，并在客户端再次核对返回的 chunkId。
4. exact 结果才产生 `.hit`；stale ref 的二次搜索使用 `nearby` resolution，永不套用 exact 金色高亮。
5. 普通来源打开、reader 返回、删除当前来源都会清除 active ref，避免旧 citation 污染普通浏览。

## 最小验证

- `npx vitest run tests/education-sources-route.test.ts desktop/src/react/__tests__/learnos-grounding.test.tsx`
  - 2 个文件通过，13/13 用例通过。
- 审查修正后：
  - `npx vitest run desktop/src/react/__tests__/learnos-grounding.test.tsx -t "keeps the exact citation|loads and highlights only the exact|falls back without exact-hit"`
  - 1 个文件通过，3/3 相关用例通过，7 个无关用例跳过。

没有运行全量测试；依使用者约定，本阶段下一门禁是真实 UI 截图。

## 明确延期的关键风险

`lastTurnRefs` 仍是全局瞬时状态，没有绑定到具体 message/session。当前修复保证“干净环境、当前最新单轮回答”的点击定位，但历史回答、多会话切换与重启后的 citation provenance 仍不可靠。下一阶段应把完整 refs 固化到 assistant message，再讨论持久化；不能把当前单轮通过描述成长期引用可追溯已经完成。

## 外部设计审查边界

本轮未把仓库记录、代码 diff 或截图发送给 Fable 5。此前外部调用因会传输私有仓库内容而被安全边界拒绝；在使用者明确授权可发送的资料范围前，不绕过该限制。现有 `design-brief.md` 的 exact-hit / honest-nearby 规范已用于本轮实现。

---

# 主线归位与诚实双门小阶段审查

## 审查发现与修复

- Critical：模型目录在 loading/error 时保留旧模型快照，曾可能继续发送。已改为只有 `modelCatalogState === 'ready'` 且会话模型 `(id, provider)` 精确匹配才可发送。
- Critical：`/xing` 与原生语音曾绕过 LearnOS grounding。`/xing` 现与普通 prompt 共用独立的 `learnos-prompt-guard.ts`；语音在 grounding 未实现前隐藏并硬拦截。
- Warning：stale session model 文案已从“环境未配置”改为“当前会话绑定模型已不可用”。
- Warning：idle 不再冒充 loading；提供真实的读取动作。pending/error 来源颜色也已按 Fable 5 语义修正。

## 最小验证

- `learnos-grounding.test.tsx`：19/19 通过。
- `tsc --noEmit`：通过。
- targeted ESLint：0 error，7 个既有 warning。
- `git diff --check`：通过。

## Fable 5 前端把关

有效的 `claude-fable-5` 只读审查确认：本阶段无新的前端 Critical，代码层可以进入 Desktop 截图闸门；视觉仍未验收。详细记录见 `fable5-implementation-review.md`。

## 明确延期

- `interject` 是否必须重新 grounding。
- `lastTurnRefs` 绑定 assistant message/session 与跨会话持久化。
- 约 1991 行 `InputArea.tsx` 的职责拆分；本次只把新增 guard 抽成 143 行模块，未虚报完成整体拆分。

---

# 可信研学对话 v1 里程碑终审

## 代码与机制

- 初审发现 1 个 Critical：原实现按 captured leaf 后“最后一个 assistant”提交 refs，插话可能造成错绑。
- 修正后以“第一个新 user 到第二个 user 之前”为唯一归属段；工具循环中的所有 assistant 分别写 exact-ID record，interject 截断。
- prompt 失败后若保留部分 assistant，只绑定该部分；失败前没有 assistant 则不写。
- `/learnos/turn`、WS echo、History hydrate 使用共享有界 normalizer。
- Pi 内部 tool continuation 保留 refs；显式 interject 与外层 run 边界清空。
- grounded replay 在任何 branch/reset/event/submit 前按 exact assistant ID fail closed；UI 同步隐藏对应 regenerate/edit。

独立复审：Critical 0，Warning 0。

## 最小验证

- 合并聚焦验收：8 files / 133 tests passed。
- 对应 renderer / node / test TypeScript 检查通过。
- scoped ESLint：0 errors。
- `git diff --check`：通过。
- 新增与实质模块均低于 700 行。

## 截图交叉验收

- Codex：Pass。
- Fable 5 (`claude-fable-5`)：Pass；Critical None；milestone release Yes。
- Fable Warning“检索候选被写成回答依据”已修复；Sidecar 同步改为“最新回答依据”，真实 Electron A/B 截图已重拍。
- 四图证明双轮消息绑定、历史 exact Reader、B 会话零泄漏、A → B → A 后另一条 exact Reader。

详细报告：`trustworthy-grounded-dialogue-v1-report.md`。按用户要求，里程碑通过后停工，不启动下一阶段。
