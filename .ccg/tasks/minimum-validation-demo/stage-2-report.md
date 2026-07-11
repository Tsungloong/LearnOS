# minimum-validation-demo：Stage 2 执行报告

## 结论

本轮在 **S2A（模型路线与隔离环境预检）提前停止**，最终判定为 **stopped-at-S2A**，不是 FULL PASS，也不是 LIMITED PASS。

停止原因符合使用者给定的硬条件：默认日常 `LEARNOS_HOME` 缺少可复制的 provider/model 配置。为避免越界搜索使用者文件、修改日常 home 或让密钥进入仓库与 artifact，本轮没有尝试真实模型调用，也没有继续 S2B–S2E。

## S2A — 预检结果

状态：**STOPPED**

只读检查结果：

- `LEARNOS_HOME` 环境变量：未设置。
- 默认生产 home：`C:\Users\Tsung-long lee\.learnos`，不存在。
- 默认开发 home：`C:\Users\Tsung-long lee\.learnos-dev`，存在。
- 开发 home 中存在的模型配置文件名：`added-models.yaml`、`auth.json`、`models.json`。
- `added-models.yaml` provider 条目名：无。
- `auth.json` auth 条目名：无。
- 没有发现可供隔离验收环境复用的 provider/model 条目。

密钥边界：

- 未读取、输出或写入任何密钥值。
- 未修改日常 home。
- 未向 `.artifacts/minimum-validation-demo/` 复制 `added-models.yaml`、`auth.json` 或任何 credential-bearing 内容。
- 对既有隔离 `home/` 做了只输出条目名与布尔判断的安全审计；其中 provider、auth、model provider 条目均为空。
- 未进行 provider 健康检查，API 调用次数为 **0**，未消耗模型额度。

技术判断：当前 LearnOS 没有受支持的 provider 配置路径覆盖，也没有 `added-models.yaml` secret-reference 解析。符号链接、硬链接或目录 junction 都可能在迁移、OAuth 刷新或模型同步时造成日常配置被写入，不能作为安全绕过方式。若不把密钥写进隔离 home，当前运行时无法直接复用日常 API-key/OAuth 配置完成隔离聊天。

## S2B–S2E — 未执行

| 子阶段 | 状态 | 原因 |
|---|---|---|
| S2B 确定性材料链 | NOT RUN | S2A 未通过，按提前停止规则不启动 UI 验收 |
| S2C 黄金路径 | NOT RUN | 无可用真实 provider/model 配置；未生成回答或引用 |
| S2D fail-closed + 窄屏 | NOT RUN | 使用者要求本轮完整信任链一次验收；S2A 已停止 |
| S2E 验收包 | NOT RUN | 没有完整双证据，不能形成 FULL/LIMITED 验收结论 |

证据索引：`.artifacts/minimum-validation-demo/00-evidence-index.md`。

## 后续已知风险

本轮只读代码审计另外发现两项 Critical 风险；它们不是本轮执行证据，但在下一次 S2 前必须处理或验证：

1. 引用 chip 当前只传递 `sourceId`，reader 会重新搜索，未携带被点击引用的 `chunkId`/`anchor`。因此一般情况下不能保证 citation chip 与 reader 落点是同一 chunk；单 chunk 材料只能证明特例，不能满足通用 exact-hit 契约。
2. LearnOS 工作台使用固定宽度列并由根容器裁切，缺少窄屏响应规则；材料、聊天与 reader 在窄视口下可能不可同时触达，当前不能预判 S2D 窄屏为 PASS。

相关文件：

- `desktop/src/react/components/chat/CitationChips.tsx`
- `desktop/src/react/components/app/LearnOSReaderPanel.tsx`
- `desktop/src/styles.css`
- `scripts/run-learnos-gui-smoke.mjs`（现有 smoke 只覆盖 onboarding，不能替代 S2B–S2D 证据）

## 需要使用者决定

若要恢复路线 A，需要使用者提供下列任一明确授权/输入：

1. 在默认日常 `LEARNOS_HOME` 中完成 provider/model 配置后重新执行；或
2. 明确授权把凭据复制到隔离 home（会让密钥进入 `.artifacts/`，不建议）；或
3. 另开实现阶段，为 LearnOS 增加受测试的 provider 配置路径与环境/命令式 secret reference，再重新执行 S2。

在使用者决定前，不进行真实模型 E2E。
