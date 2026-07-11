# LearnOS 前端重设计：真实渲染截图审计索引

## 捕获条件

- 捕获方式：Electron `BrowserWindow` + `webContents.capturePage()`，不是 jsdom、手绘稿或 fixture。
- 缩放：强制 `deviceScaleFactor = 1`；PNG 像素尺寸与下表 viewport 完全一致。
- ready 环境：只读复制 `.artifacts/minimum-validation-demo/home/` 到 `.artifacts/frontend-redesign/home-ready/` 后运行，原 demo home 未启动、未写入。
- empty 环境：全新 `.artifacts/frontend-redesign/home-empty/`。
- 隔离：ready 使用 `http://127.0.0.1:5191/index.html`；empty 使用 `http://127.0.0.1:5192/index.html`；每次 Electron 捕获使用新的临时 profile。
- 真实 ready 来源：API 返回 1 份 `ready` 材料、1 个知识块。当前初始挂载没有把该 API 结果放进 UI；为审计 ready 布局，截图进程从同一真实 API 读取并调用生产 store 的 `setEduSources`，没有创建、改写或伪造材料。这个绕行本身是审计发现，不代表默认路径通过。

## 截图

| 编号 | 文件名 | Viewport | 应用状态 | URL / route | 捕获时观察 |
|---|---|---:|---|---|---|
| 01 | `01-chat-ready-sidecar-1440x900.png` | 1440×900 | 「聊天」tab；真实 ready 材料已选择；教学依据 sidecar 开启 | `http://127.0.0.1:5191/index.html` | 三列同时争抢空间；sidecar 右缘到 1492px，超出 viewport 约 52px；顶部出现一次 `notes ... server connection not ready` 提示。 |
| 02 | `02-learnos-ready-sidecar-1440x900.png` | 1440×900 | 生产 store 切到 `channels/LearnOS`；ready 材料已选择；sidecar 开启 | 同上 | 1440px 下出现大面积黑色/未绘制区域；无法作为正常 LearnOS 稳态，只作为渲染故障证据。 |
| 03 | `03-chat-ready-sidecar-1280x720.png` | 1280×720 | 「聊天」tab；ready 材料已选择；sidecar 开启 | 同上 | 右列固定 620px，边界到 1341px；至少 61px 被裁掉。中列被压至 400px，文字、卡片、输入区都拥挤。 |
| 04 | `04-learnos-ready-sidecar-1280x720.png` | 1280×720 | 生产 store 切到 `channels/LearnOS`；ready 材料已选择；sidecar 开启 | 同上 | sidecar 右缘到 1301px，超出 viewport 约 21px；聊天输入覆盖内容，右侧证据卡被截断。 |
| 05 | `05-reader-sidecar-1440x900.png` | 1440×900 | reader 打开；真实来源原文可见；教学依据 sidecar 开启 | 同上 | reader、聊天与 sidecar 同时存在；中心阅读宽约 449px，右侧仍被压缩。 |
| 06 | `06-reader-sidecar-1280x720.png` | 1280×720 | reader 打开；sidecar 开启 | 同上 | reader 缩至约 350px；右列与 sidecar 继续越界，阅读、对话和证据无法舒适并存。 |
| 07 | `07-reader-clipping-768x1024.png` | 768×1024 | reader 打开；窄屏审计 | 同上 | 左列 320px + 中列 400px 已占 720px；右列从 x=721 延伸到 1341px，几乎完全不可见，sidecar 完全在屏外。 |
| 08 | `08-reader-clipping-390x844.png` | 390×844 | reader 打开；手机宽度审计 | 同上 | 仅左列完整可见，中列只剩约 69px，reader 内容被纵向硬切；右列与 sidecar 完全不可达。 |
| 09 | `09-empty-locked-1280x720.png` | 1280×720 | 全新 empty home；「聊天」tab；locked first-run workspace | `http://127.0.0.1:5192/index.html` | 第一印象同时展示来源、工坊、锁定卡和侧栏按钮；信息密度高，锁定原因不占视觉主导；顶部同样出现一次 server-not-ready 提示。 |
| 10 | `10-learnos-click-stalled-1440x900.png` | 1440×900 | 对真实「LearnOS」按钮执行点击后 1.5 秒 | `http://127.0.0.1:5191/index.html` | DOM 中 LearnOS 变为 active，但 `.learnos-workspace` 已不存在；截图表面仍残留上一个合成帧。真实点击路径不是可验收稳态。 |

## 跨截图观察

1. 布局硬编码为 320px 左列、最少 400px 中列、620px 右列；1280px 已越界，768px/390px 没有 reflow、抽屉或可达替代入口。
2. 同一屏同时承担来源管理、掌握度、笔记、辩论、音频、聊天、教学依据和外围工作台，层级互相争抢，验证了“everything crammed together”的主观反馈。
3. ready 材料实际存在且 API 为 200，但默认挂载没有发出 education-data 请求；直接真实 API hydration 后才出现材料卡与 reader。
4. 真实点击 LearnOS tab 会卸载 workspace；另一次 store 驱动的 1440px 捕获出现黑色未绘制区。两者都应交给创意方向与后续实现计划共同处理，不能当成正常视觉基线。
5. 每个捕获进程都记录到同一条 console error：`[workspace-watch] watch failed: C:/Users/Tsung-long lee/Desktop/OH-WorkSpace`。没有捕获到 uncaught exception。

## 未捕获状态

- 真实模型回答与 citation：trust-chain 主线仍停在 S2A，本轮不调用模型。
- 稳定的真实点击 LearnOS workspace：点击后 workspace DOM 消失；以 10 号故障证据代替，不伪造成功状态。
