# Fable 5 前端截图终审：可信研学对话 v1

日期：2026-07-11  
模型：`claude-fable-5`  
材料：四张真实 Electron 截图、`state.json`、既定 citation 前端裁定  
调用约束：只读 `Read`，未调用 Antigravity，未修改文件

## 裁定

- 总体：`PASS`
- Critical：None
- Warning：2 项，均不阻断
- 里程碑是否可放行：Yes

Fable 5 确认四个核心不变量已由截图与机器状态互证：

1. 同一会话两条 assistant 各有自己的 chip，第一条未被第二条覆盖。
2. 点击历史 chip 打开“气压与沸点｜课程讲义”的 exact 片段。
3. B 会话为 0 个可见 chip，Sidecar 显示无最新回答依据，A 的 refs 没有泄漏。
4. A → B → A 后，第二条回答的 chip exact 打开另一份“高海拔烹饪｜实验记录”。

## Warning 与处理

### 1. 同屏两枚 `[1]` 缺少截图可见的材料身份

Fable 5 认为纯数字可能让使用者误以为是同一引用，建议至少有 hover title。

处理：现有 `CitationChips` 已提供包含标题与 locator 的原生 `title`，并提供完整 aria label；这属于截图证据不足，不再改变既定的从属 chip 视觉。后续若要增强可发现性，应先做 hover/焦点态截图，不在本里程碑增加常驻材料标签。

### 2. “已选择 N 份作为本轮回答依据”把检索候选说成既成依据

处理：已按 Fable 5 的诚实语义改为“已选择 N 份作为检索候选”。同时把 Sidecar 的“最近依据”收紧为“最新回答依据”。修正后的 A/B 截图已重新生成：

- A：`已选材料 2 份 / 最新回答依据 1 条`
- B：`已选材料 2 份 / 最新回答依据 尚无`

## Info / 证据边界

- 截图不能证明 aria 名称、键盘可达性、焦点环或精确对比度；代码与定向测试负责这些不可见事实。
- grounded regenerate 的隐藏由组件测试与 `state.json` 证明，四张截图没有 hover 态，因此不把它包装成视觉证明。
- Reader 当前从点击上下文进入，没有“返回具体消息”的反向链接；可作为后续候选。
- 当前整段 chunk 高亮与 exact 命中范围一致；未来若引入 sub-chunk claim citation，需要改为文内高亮。

## Fable 5 的最终原话摘要

> 四个核心不变量——依据随消息不随游标、历史 chip 携带自身 ref、缺失即沉默、跨 session 零泄漏——均在真实 Electron 截图中得到与机器状态互证的视觉确认。

完整请求见 `fable5-message-bound-citation-screenshot-review-request.md`；本文件保留可执行裁定与处理结果，避免把冗长模型输出当作规范正文。
