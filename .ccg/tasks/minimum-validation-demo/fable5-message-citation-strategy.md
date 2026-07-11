# Fable 5：message-bound citation 前端战略裁定

模型：`claude-fable-5`

日期：2026-07-11

## 产品层关键问题

1. `/learnos/turn` 的 refs 证明的是生成前检索到的材料，不自动证明回答逐句实际使用了这些材料。因此本阶段的产品语义应是“本条回答的依据材料”，不能夸大成严格逐句 citation。
2. 历史 ref 必须锚定回答时刻的材料身份。材料删除、重切分或定位失败时，只能进入既有 honest-nearby / unavailable 语义，禁止伪装 exact-hit。
3. 持久化与渲染必须使用显式 message id 作为 join key；任何“最新一条 assistant”推断都会在持久层重演全局槽 bug。

## UI 裁定：REVISE

原定最小 UI 行为保留，并增加两条边界：

- 中止/失败回合不得把预先得到的 refs 残留给下一条回答；只有保留下来的部分 assistant message 才能保留自己的 refs。
- 历史 chip 必须把自身 ref 显式传入 Reader，Reader 不得从当前回合全局状态反查。

## 呈现规范

- chips 是消息正文下方的从属元数据；不新增分隔线、卡片、计数徽章或折叠器。
- refs 顺序稳定，换行即可；历史与最新回答使用完全相同的 DOM 与视觉语义。
- 无 refs、旧 session、损坏 custom entry：静默不渲染，无占位和警告。
- chips 组的可访问名称使用“本条回答的依据”；按钮名称包含材料标题与位置，不捏造命中精度。
- refs 可随流式消息外壳出现，但必须以该 message id 为宿主；不得使用 live region 打断流式阅读。

## Critical

1. 禁止以“最新 assistant”作 refs 投影键；必须显式 message id。
2. Reader 禁止读取全局当前 refs；点击历史 chip 必须打开该 chip 自己的 ref。
3. 失败/中止回合 refs 不得泄漏到下一轮。

## Codex Desktop 截图事实

1. 同屏两条以上 assistant 各自显示不同 chips，第一条不被第二轮覆盖。
2. 点击历史 chip 打开历史回合对应材料位置。
3. A -> B -> A 后 refs 不串 session。
4. 无 refs 的旧消息无 chips、警告或占位。
5. 流式回答的 chips 只绑定该流式消息，与历史消息彼此独立。

## 长期不变量

- 证据随消息，不随会话游标；身份是 `(message id, 回答时刻 ref 快照)`。
- 渲染层不存在全局 refs 真相源。
- refs 生命周期等于宿主消息生命周期；跨重启从 JSONL + custom entry 纯重建，不依赖顺序猜测。
- 缺失即沉默，失效即诚实降级；历史、最新、分支、重生成的交互语义一致。

视觉最终放行仍由用户在 Codex Desktop 真实截图完成。
