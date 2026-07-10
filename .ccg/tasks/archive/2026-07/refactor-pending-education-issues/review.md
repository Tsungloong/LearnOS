# 审查与验收

## 结论

- 结果：通过，无遗留 Critical。
- 外部 antigravity / Claude 双模型调用在安全审查中因私有仓库源码外发风险被拒绝；未绕过策略，改由两个本地只读代理对同一 diff 交叉审查。
- 审查发现的请求竞态、桌面 HTTP 错误退化、内部枚举泄露、分散错误码与缺失 hook 回归均已修复。
- 最终真实浏览器检查额外发现静态脚本 URL 未版本化，导致旧 JS 可跨重启复用；已增加资源 revision，并重新启动服务截图验证当前源码。

## 代码审查

- shared contract 成为关键教育 response shape、错误码和中文标签的单一来源；服务端、桌面 parser 与浏览器 adapter 消费同一份声明。
- desktop 请求序列阻止旧 refresh 覆盖新结果，八类数据完整参与 `ready / partial / error` 判定，非 2xx 错误保留稳定中文语义。
- 两套 DOM 测试从真实 Hono page route 建壳；主冒烟不依赖测试钩子，也不在启动阶段写数据。
- 浏览器可见层不再显示内部 API 路径、`sessionPath_unavailable`、`workbench_state`、`profile_projection`、`normal` 或 `none`。
- `git diff --check` 通过；变更范围只覆盖教育契约、教育前端/桌面消费者及对应测试矩阵。

## 定向验证

- 核心定向回归：5 个测试文件，25 个测试通过。
- desktop 审查修复回归：3 个测试文件，7 个测试通过。
- 最终增量：页面 DOM 3/3、发布契约 9/9 通过。
- TypeScript：主项目、Node、test tsconfig 均通过。
- 构建：renderer 与 server 均通过；server 构建确认复制 `shared/education-contract.ts`。

## 真实截图验收

- 实际地址：`http://127.0.0.1:5173/api/plugins/education-core/page`。
- 浅色与深色均在 1280px 视口检查，页面 scroll width 为 1265px，无横向溢出。
- 首屏状态为“我的学习工作区已同步。”；课程构建器显示真实稳定空态；记忆不可用原因已转换为中文。
- 截图：`.artifacts/learnos-education-top.png`、`.artifacts/learnos-education-course-builder.png`、`.artifacts/learnos-education-dark.png`。

## 有意保留的边界

- 课程选择器现在消费真实 course summary，不再伪造 `files` / `materials`。课程列表接口本身不承诺材料详情，因此本次不扩展额外详情请求；这是独立产品功能，不属于本次契约修复。
