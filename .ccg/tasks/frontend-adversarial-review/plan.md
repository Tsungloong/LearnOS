# 前端修复迭代方案（最小验证切片，2026-07-08 提交待批）

原则：每个迭代独立可交付、可回滚；修复前先让 bug 变成红测试（验证先行）；流程沿用 P2/P3（Codex 后端 + Fable 前端，双向交叉审查，live server 必验，分域提交）。

## F1 止血（Critical + 数据丢失）— 最小切片，最先做

- F1.0 测试根基【验证先行，本迭代的"最小验证"骨架】：DOM 测试改为调用 page.ts 真实模板函数产出 HTML 喂 JSDOM，删除手抄 fixture；补一条不设 __LEARNOS_TEST_HOOKS__、跑完整 main() 的冒烟用例。预期效果：C1 死按钮在改代码之前先被新测试暴露（红）。
- F1.1 修 C1：建议按钮按 sidecar 数据启用；乐观更新移到 POST 成功之后，失败回滚卡片状态。
- F1.2 修 H1（Codex 后端为主）：POST /course-workspace/courses 对已存在 courseId 返回 409 course_exists；saveCourse 加 published 守卫；slugifyCourseId 碰撞加 hash 后缀（含 "course" 兜底）；前端提交按钮防重复 + course_exists 中文映射 + 显式覆盖确认。
- 验证 gate：新回归测试先红后绿；education 矩阵 + plugin-routes 全绿；live server 手工点通建议卡闭环与同名课程创建 409。

## F2 诚实数据（页面呈现 = 真实状态）

- F2.1 修 H6a：demo 课程 seed 移出 main()；课程知识空间改读真实课程（GET /courses + 选中课程 index），无课程渲染诚实空态；latestCourseSourceRefs 只允许来自真实索引。
- F2.2 修 H6b/M4：turn/resource-choice 的 resourceGateMode 改读控制项真值；伪造计数改后端推导或不上送；页面加载不再自动 POST /learnos/turn 写轨迹（改显式触发或只读投影端点，Codex 评估后端配合面）。
- F2.3 修 H3/H5/M3：refreshData 改 Promise.allSettled 按面板独立降级；main() catch 补齐四个遗漏面板 + 重试按钮；动作成功与刷新失败分离文案（"已保存，但刷新失败"）；课程知识空间失败渲染明确错误态且不覆写 sourceRefs。
- 验证 gate：DOM 测试注入单端点失败断言面板独立降级；live 验证纯页面刷新下 trace 条目零增长；停掉一个端点验证其余面板可用。

## F3 契约单一事实源（系统性病灶）

- F3.1（Codex）shared/education-contract：响应类型 + 错误码表 + 中文标签映射，desktop TS 直接 import；修 H2 四处错位（items/state.events/courses 路由）；失败判定改逐项 partial。
- F3.2 education-page.js 消费同一错误码/标签映射（构建期生成常量或路由注入 JSON）；statusText/courseActionErrorText 等兜底改固定中文（修 M1）。
- F3.3 契约测试：真实 route handler 响应喂两端解析器，形状漂移即红。
- 验证 gate：typecheck + desktop vitest + renderer build + 新契约测试。

## F4 体验与主题

- F4.1 修 M2：learnos-* 令牌统一到 --education-*；接 data-hana-theme 深色；补/删未定义变量。
- F4.2 修 M5：启动瀑布并行化 + 面板骨架屏；loadCourseBuilder 请求序号防护；renderEvents 去突变；escapeHtml 补单引号转义。
- 验证 gate：深浅主题 renderer 冒烟；DOM 竞态测试（延迟 mock 乱序返回）；全量矩阵。

排序依据：F1 阻断用户可见破坏与不可逆数据丢失；F2 恢复产品核心承诺（可审查、可追溯）；F3 消除病灶防复发；F4 打磨。F1+F2 合计约等于一个 P3-core 的体量，F3 视 Codex 契约梳理结果可能拆两批。
