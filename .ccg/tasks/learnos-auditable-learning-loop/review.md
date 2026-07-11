# 审计汇总与交接裁定

## 总体裁定

LearnOS 有可落地基础，但当前只能把“本地材料驱动的可信学习工作台”作为近期产品，不应把完整个性化教学闭环视为已完成。

最重要的产品风险不是模块缺失，而是系统会把活动代理指标写成学习结果，使未被真实评估的用户看起来已经提升。继续堆叠角色、工作流和面板会放大这一错误信号。

## 已成立的地基

可信研学对话 v1 已完成并通过现有任务终审：

- citation refs 按 assistant entry ID 持久化；
- 跨轮、工具循环、插话边界、异常、历史 hydrate 和跨 session 归属有定向测试；
- Reader 使用完整 ref 精确定位 chunk，失效后诚实降级；
- grounded replay 在没有重新 preparation 时 fail closed；
- 既有里程碑记录为 8 个文件、133 个测试通过，并有真实 Electron A/B 会话截图。

边界：截图通过实际 education API 和应用 store 构造可控历史消息，不是一次真实模型生成过程；因此它证明引用身份与 UI，不证明真实模型黄金路径或 claim-to-ref。

## 当前 Critical

### C1 无证据 mastery

`LearnOSStudioPanel.tsx` 在保存笔记、生成 Quiz/类比/实操卡和辩论成功后直接写入 85/88/82/70/92。

影响：活跃度被呈现为掌握度，任何后续画像、能力图或个性化策略都会继承污染数据。

### C2 主工作台没有真实作答闭环

assessment-engine 可以处理 scored evidence，但主 React 工作台没有 learner response -> scoring -> assessmentId -> pathId 的完整入口。纵向测试直接提交预填 `score: 0.35`。

影响：测试证明模块状态转换，不证明学生答题后系统能诊断和适配。

### C3 HTTP 资源包可能假 ready

actions fallback 生成合成 fileId，本地 stage adapter 回显 id；非空回显即可 ready。

影响：UI 和事件可能宣布资源可用，但没有真实文件或子任务产物。

## 当前 Warning

### W1 Grounding preparation 非原子

`/learnos/turn` 注册 next-turn context 和 WebSocket prompt 是两次独立操作。发送失败或并发消息可能造成错误消费。

### W2 引用不是 claim-to-ref

当前 refs 证明回答前检索和注入了哪些材料，不证明回答中每个断言实际使用哪一段。

### W3 课程与主对话断开

课程 workspace 可构建、审核、发布，但 UI 明确提示课程材料暂不支持勾选进对话。

### W4 两套教育交互面

education plugin page 有建议采纳操作，主 LearnOS Sidecar 主要是只读观察；真实用户主线仍割裂。

### W5 发行链未收口

- GitHub workflow 仍验证 `HanaAgent-*`；
- auto updater 仍指向 `liliMozi/openhanako`；
- GUI smoke 证据 generatedAt 为 2026-06-18，且只覆盖 onboarding；
- demo course 未见明确安装包资源声明；
- npm 对 `.npmrc` 的 `min-release-age` 给出版本兼容 warning。

### W6 部署边界必须显式

课程 route 接受任意存在的绝对 rootPath 并递归读取支持文件。在明确的本地 owner 模式下可作为产品能力；若开放远程或多用户，这是发布阻断项。

## 2026-07-11 本轮验证

- HEAD：`1a3484bb`。
- 工作树存在其他工作流进行中的模块拆分；本审计未修改其文件。
- 定向纵向测试：7 files / 47 tests passed。
- `npm run typecheck`：通过。
- 目标 LearnOS 文件 ESLint：1 error / 156 warnings；error 位于 `plugins/education-core/routes/debate.ts:50` 的 `no-control-regex`。
- `.learnos-dev` 已配置 DeepSeek provider，模型名为 `deepseek-v4-pro`、`deepseek-v4-flash`，凭据存在；任务记录称连接验证通过。
- 未发现新的“真实模型完成整条学习黄金路径”的验收证据。

## CCG 接手顺序

1. 先处理 C1/C3，阻止继续制造错误数据和假状态。
2. 设计原子 preparationId 契约，避免可信引用地基在真实并发中错绑。
3. 完成单题微练习纵向闭环；这是本任务的核心交付。
4. 再归一课程、来源和资产。
5. 最后处理发行与远程部署边界。

不要从“再增加什么功能”开始。每项实现必须回答：它改变了哪条用户可观察因果链，以及用什么证据证明改变确实发生。
