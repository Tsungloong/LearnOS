# Codex Desktop 截图审核请求：最小 readiness 修复

## 当前闸门

Codex CLI 已完成本小阶段实现并停止。**尚未做修复后截图，也未宣告 UI 通过。** 下一步由使用者在 Codex Desktop 进行真实页面截图审核。

## 本阶段修改

1. `desktop/src/react/hooks/use-education-api.ts`
   - `useEducationData()` 订阅真实 `connected` 状态。
   - 未连接时不发 education-core 批量请求。
   - 连接成功后自动执行一次装载；连接中断会使在途结果失效。
2. `desktop/src/react/components/app/LearnOSStudioPanel.tsx`
   - 移除独立的 `listNotes()` 挂载请求。
   - 笔记、来源及其他教育数据统一由父级 `useEducationData()` 装载，消除双请求与抢跑原始错误。
3. `desktop/src/react/__tests__/use-education-data.test.tsx`
   - 增加“未连接不请求、连接后装载”的定向覆盖。

## CLI 已完成的最小检查

- `npx vitest run desktop/src/react/__tests__/use-education-data.test.tsx`
- 结果：1 个测试文件通过，3/3 用例通过。

没有运行全量测试；本阶段按使用者要求以真实 UI 截图为主门禁。

## Codex Desktop 复核环境

- 仓库：`F:\Antigravity-Workspace\LearnOS`
- 隔离 runtime home：`F:\Antigravity-Workspace\LearnOS\.cache\learnos-min-demo-20260711-0015`
- 冷启动脚本：`.artifacts/minimum-validation-demo/start-cold-demo.ps1`
- 旧失败基线：`.artifacts/minimum-validation-demo/live-capture/00-before-fix.png`
- 旧失败状态：`.artifacts/minimum-validation-demo/live-capture/00-before-fix-state.json`

请从冷启动进入顶部「聊天」页；该页才是当前 React `LearnOSWorkspace`。顶部另一个「LearnOS」是 `plugin:education-core` iframe，属于后续信息架构合并问题，不是本小阶段审核对象。

## 新截图必须证明

1. 页面显示既有 ready 学习材料，而不是 `0 份材料`。
2. ready 材料自动恢复为已选择，本轮回答依据数量大于 0。
3. 右侧研学对话入口已解锁，不再停在“先添加一份可信材料”。
4. 顶部不出现 `笔记装载失败` 或任何 `server connection not ready` 原始文案。
5. 控制台没有 `Invalid hook call`、`Rendered more/fewer hooks` 或 `RegionalErrorBoundary app-pages`。

workspace watcher 对旧 `OH-WorkSpace` 路径的警告可以单独记录，但它不阻止本小阶段 readiness 放行；后续归入运行时清理任务。

## 审核后指令

- 五项成立：明确回复 `go`，Codex CLI 进入下一小阶段。
- 任一项失败：保留截图与控制台第一条相关错误，回复失败现象；Codex CLI 只修该证据对应的首个阻塞。
