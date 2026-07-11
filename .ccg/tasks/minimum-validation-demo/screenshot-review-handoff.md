# 最小 Demo 截图审核交接（2026-07-11）

## 闸门结论

当前截图是**真实失败证据**，不是成功验收照。按使用者要求，任务停在此处，等待 Codex Desktop 可视化审核后再继续。

## 审核文件

- 主截图：`.artifacts/minimum-validation-demo/live-capture/01-before-click.png`
- 导航对照：`.artifacts/minimum-validation-demo/live-capture/02-after-learnos-click.png`
- DOM 与控制台证据：`.artifacts/minimum-validation-demo/live-capture/state.json`

捕获条件：Electron `BrowserWindow` + `webContents.capturePage()`，1440×900；真实 Vite + LearnOS server；runtime home 为 `.cache/learnos-min-demo-20260711-0015`，由既有 Demo home 只读复制后隔离运行。截图完成后 5173 与后端进程均已停止。

## 截图直接证明的事实

1. React 根成功挂载，`.learnos-workspace` 存在，没有 Vite error overlay，也没有 `Invalid hook call` / `Rendered more hooks` / `Rendered fewer hooks`。
2. 既有 Demo home 中有 ready 来源，但冷启动界面仍显示 `0 份材料`，对话保持锁定，说明默认挂载没有在服务就绪后完成来源水合。
3. 顶部直接出现 `笔记装载失败：hanaFetch ... server connection not ready`，把内部调用路径和原始错误泄漏给用户。
4. 控制台同时记录 workspace watcher 对 `C:/Users/Tsung-long lee/Desktop/OH-WorkSpace` 的失败；它不是本次最小链路的首个阻塞。
5. 顶部「LearnOS」按钮的真实 `data-tab` 是 `plugin:education-core`；「聊天」页才承载 React `LearnOSWorkspace`。两个入口同名不同页，容易把正常卸载误判为渲染崩溃，长期需要统一信息架构。

## 已完成的 hook 修复

用户所指的 hook error 最终定位为 Claude Code CCG hook，而非 React Hook。`C:/Users/Tsung-long lee/.claude/settings.json` 中 4 条命令对含空格的用户目录未加引号，Node 实际报：

`Cannot find module 'C:\Users\Tsung-long'`

四条脚本路径已补引号；`SessionStart`、`workflow-state`、`skill-router`、`subagent-context` 均实际执行并以退出码 0 结束。

## 放行后的最小修复边界

只处理截图已经证明的首个因果链：

- `useEducationData()` 不应在 server 未连接时发请求；连接转为 ready 后必须触发一次真实装载。
- `LearnOSStudioPanel` 不应在同一挂载期独立抢跑 `listNotes()` 并泄漏原始错误；笔记装载应复用同一连接门禁/数据流。
- 修复后重用同一隔离 home 截图，目标是 ready 来源可见且被选中、对话入口解锁、无原始 server-not-ready 文案。

不在下一小步处理 token 全量换肤、窄屏 R2、citation anchor R3 或双入口长期合并。

## Fable 5 状态

本机 Fable 5 CLI 已恢复，但把 CCG 记录或截图发送到外部 Claude 服务需要使用者明确授权。当前没有上传任何仓库记录或截图，也没有用其他模型冒充评审结果。
