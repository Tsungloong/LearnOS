# 实施计划

## 已确认事实

- 上一提交已修正 desktop 对 `items`、`state.events` 和 `/course-workspace/courses` 的直接错位，本次不重复改这些字段。
- desktop 仍有八个请求只统计六个失败、遗漏 resource packs、课程列表和 sidecar event 视图模型继续读错字段的问题。
- `education-page.js` 仍本地维护状态与错误中文表，未知值会原样泄露英文；对象形态的 sidecar 错误会退化成 `[object Object]`。
- 两套 DOM 测试仍依赖手写壳层，其中课程构建测试完全绕过 `main()`。
- 浏览器 IIFE 无法直接 import TypeScript，需由真实 page route 安全注入可序列化契约，再由轻量浏览器适配器解析。

外部 antigravity/Claude 调用因私有源码外发风险被安全审查拒绝；分析阶段改由两个只读本地代理交叉检查，未向外部后端传输仓库内容。

## Layer 1：底层契约与真实壳层测试

1. 新建 `shared/education-contract.ts`：
   - 关键 response envelope 类型。
   - 声明式 response 字段路径与运行时校验。
   - 稳定错误码、中文错误标签、通用状态标签。
   - 可安全序列化给浏览器的 runtime contract。
2. 新建 `plugins/education-core/assets/education-contract-browser.js`：
   - 只读取页面注入的 contract JSON。
   - 暴露与 shared 对齐的 collection/value/error/label 解析 API。
3. 重构两套 DOM 测试直接通过 `Hono + registerEducationPage()` 获取真实 HTML：
   - `tests/education-core-page-dom.test.ts` 增加无测试钩子的完整 `main()` 冒烟，断言无启动 POST、关键 GET 完成与 ready 信号。
   - `tests/learnos-course-builder-dom.test.ts` 保留细粒度测试钩子，但 DOM 来自真实页面壳层。
   - 用条件等待替代固定多次 `setTimeout(0)`。

## Layer 2：三端接线

1. 服务端：关键教育路由的成功响应使用 shared response 类型校验，课程与 sidecar 的稳定错误码引用 shared 常量；先兼容现有字符串和对象两种错误 envelope，不做破坏性格式迁移。
2. 桌面端：
   - 新建无 React 依赖的 `education-response-parser.ts`，直接委托 shared runtime parser。
   - `use-education-api.ts` 移除关键路径的裸 `as T`，补 resource packs 请求与 store 写入，八个请求全部参与 `ready / partial / error` 判定。
   - 课程列表和 sidecar event 映射读取真实 `courses`、`summary`、`triggerSource` 字段。
3. 浏览器端：
   - `page.ts` 安全注入 runtime contract，并保证浏览器适配器先于主脚本加载。
   - `education-page.js` 使用适配器解析关键列表、状态和错误；未知值显示固定中文，不再透传英文或 `[object Object]`。

## Layer 3：契约回归与最小验证

1. 新增真实 Hono route response 契约测试，同一 payload 同时喂给 desktop parser 与 browser adapter；覆盖 paths、assessments、resource packs、sidecar、course list、稳定错误码以及负向字段漂移。
2. 定向运行 DOM 与契约测试一次；失败时只修对应失败，不重复跑无关套件。
3. 通过后运行一次 `tsconfig.test`、项目 typecheck、renderer/server build 或教育矩阵中与改动直接相关的验证。
4. 启动开发页面，用浏览器截图检查中文、关键面板、深浅主题、布局无重叠，并保存验收截图。
5. 双模型外部审查若仍受安全策略拒绝，则使用本地只读审查代理交叉审查 `git diff`；Critical 修复后只重跑受影响的定向验证。

## 文件归属

- Layer 1A：`shared/education-contract.ts`、`plugins/education-core/assets/education-contract-browser.js`
- Layer 1B：`tests/education-core-page-dom.test.ts`、`tests/learnos-course-builder-dom.test.ts`，必要时教育矩阵精确清单
- Layer 2A：服务端关键 routes
- Layer 2B：desktop parser、hook、store 与两个显示消费者
- Layer 2C：`page.ts`、`education-page.js`
- Layer 3：新契约测试与仅由测试要求触发的最小修正
