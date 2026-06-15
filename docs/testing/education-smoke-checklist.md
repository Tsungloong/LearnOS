# 教育主线实机冒烟清单

本清单用于验证教育核心插件是否真正进入对话式学习闭环。验收对象只有一个：当前用户同时也是学习者，默认 `studentId=self`。不要把首版验收改成教师端、班级端、资源中心或另起产品骨架。

## 验收前准备

- 先运行 `npm run test:education`，确认教育分层矩阵通过。
- 运行 `npm run smoke:education`，生成 `build/education-smoke-status.json`。
- 运行 `npm run dev:renderer` 并保持 Vite 渲染器存活。
- 运行 `npm run start:vite` 启动 Electron。
- 如果无法启动本机 UI，状态应保持 `not-run` 或标记 `blocked`，并写明阻塞原因。

## 主线步骤

1. 打开教育工作台
   在对话所在会话中进入教育工作台，确认页面显示当前学习者为 `self`，并能看到画像、路径、评估、资源建议、事件流、记忆管理、反思镜等区域。

2. 建立学习画像投影
   输入或触发一段真实学习信号，例如“我是计算机专业学生，正在学 TypeScript 泛型，容易把 `T extends keyof U` 的约束关系理解错”。确认工作台生成不少于 6 个画像维度，并且画像只作为 education-core 的结构化投影，不默认写入 HanaAgent 长期人格。

3. 生成学习路径和评估
   通过显式按钮或工作台动作生成学习路径和评估记录。确认路径有下一步动作，评估能记录薄弱点或错误模式，并能回流到画像/能力差异展示。

4. 查看反思镜和能力差异
   打开“从旁观视角看这次学习”区域，确认能看到温情但理性的气泡提示、6 项能力差异条、原因链和边界说明。这里应给用户第三者视角，而不是重复普通聊天回答。

5. 触发严格阈值的侧边建议
   在 `strict_review` 下，确认不会因为几句话自动推送资源。只有在明确学习意图、薄弱证据、复杂问题或显式按钮同时成立时，侧边学习卡片才提出建议。若使用 `test_mode`，必须在界面和状态中显式标注“测试模式降低阈值”。

6. 采纳一次性下一轮策略
   点击采纳侧边建议，确认系统注册一次性 next-turn strategy，策略应带有教育核心插件来源、当前主题、建议教师视角和边界说明。它只影响下一轮，不直接改写 HanaAgent 人格设定。

7. 确认策略消费且不污染长期记忆
   发送下一轮对话后，确认策略状态变为 `consumed`，事件流记录 `next_turn_context_consumed`。若记忆策略不是 `confirm_long_term` 且用户未确认，不应写入长期记忆；临时建议只保留在侧边卡片和教育工作台事件中。

## 记录要求

- 每一步都要在 `build/education-smoke-status.json` 写入 `status / evidence / notes`。
- evidence 应包含至少一种可复核证据：截图、URL、接口返回、日志片段、生成文件路径或明确的操作结果。
- 未执行时保持 `not-run`，不要把自动化测试通过冒充为实机通过。
- 如果任何步骤阻塞，`manualStatus` 标记为 `blocked`，并写清楚 blocker。

## 通过标准

- `npm run test:education` 通过。
- Electron 实机入口可以打开教育工作台。
- 上述 7 步至少完成一次端到端记录。
- `build/education-smoke-status.json` 不再是 `not-run`，且 release candidate 引用的是最新状态。
