# 交接内容审核

审核对象：`.ccg/tasks/minimum-validation-demo/screenshot-review-handoff.md`（最新，2026-07-11）。同时检查了其引用的 PNG、`state.json`、冷启动日志与隔离 runtime home。

## 结论

交接文件可作为“暂停、禁止宣称验收完成”的续作依据；不能作为最终验收通过证明。主要判断方向正确，但有两项现场状态/证据表述需要修订。

## Findings

### Warning — 捕获尺寸表述不一致

交接第 13 行写的是 1440×900；实际两张 PNG 均为 1418×818，且 `state.json` 的工作区宽度也是 1418。应改为实际捕获尺寸，或重新生成并重新记录证据，避免后续把视口基线误当成 1440×900。

### Warning — “ready 来源”证据未在交接引用中闭合

`state.json` 只证明冷启动画面显示 0 份材料；它没有证明隔离 home 里存在 ready 来源。该事实可由 `.cache/learnos-min-demo-20260711-0015/plugin-data/education-core/students/self/sources/*/metadata.json`（status=`ready`）补强，建议把该路径列入审核文件或明确标注为 runtime home 的旁证。

### Critical — 运行状态与交接陈述不一致

审核时仍发现 LearnOS 进程在监听 `127.0.0.1:49670`（PID 23160）和 `127.0.0.1:5173`（PID 48188），命令行均指向本工作区的 server/Vite。交接第 13 行称截图后服务和后端均已停止，因此该陈述至少已过时。未执行终止操作，避免误杀用户进程；恢复任务前应先确认这两个进程是否属于本次 Demo，再决定是否清理。

### Info — 其他核心判断有证据支持

- `state.json` 与截图支持 React workspace 挂载、无 Vite error overlay、点击 LearnOS 后切换到 `plugin:education-core` iframe，以及原始 `server connection not ready` 文案泄漏。
- 冷启动日志支持隔离 runtime home、0 个模型与未配置模型的 fail-closed 背景。
- 交接提出的最小修复边界清晰，没有把 token 换肤、窄屏或 citation anchor 混入当前闸门。

## 放行建议

维持暂停状态。恢复前先修正尺寸/证据链接，核对并处理上述两个监听进程；随后再按交接中的最小修复边界重跑真实 UI 截图。当前不应标记 task completed、写最终验收结论或归档主任务。
