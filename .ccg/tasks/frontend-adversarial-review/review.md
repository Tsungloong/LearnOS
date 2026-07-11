# 前端对抗审查记录（2026-07-08）

方法：8 维并行审查 workflow（确认镜+反驳镜双向验证，分歧终审）+ Fable 对 education-page.js 全文（2102 行）第一手通读交叉复核 + 完备性批评员兜底。
基础设施说明：8 个维度中 7 个 finder 因网关 524/429 失败（xss 维度被安全护栏误拦），由 Fable 第一手通读补齐 state-rerender / perf-network / architecture / xss 维度；error-ux 维度 8 条发现全部走完双镜验证（6 确认 / 1 推翻 / 1 未决）；完备性批评员的 2 条关键新发现（desktop 契约错位、CSS 令牌分裂）已由 Fable 独立 grep 复核实锤。

## Critical（1）

- C1 建议卡主 CTA 是死的：page.ts:88-89 「采纳建议/先不使用」写死 disabled，education-page.js 全文件无任何启用路径（全部 11 处 disabled 赋值点均不指向 [data-education-suggestion]）。整条 accept/dismiss → POST /sidecar/suggestion 闭环从 UI 不可达，而 updateSuggestionCard 还在更新"采纳后：……"的引导文案。双镜确认。
  - 根因（H4）：tests/education-core-page-dom.test.ts:142 的 fixture 是手抄 HTML，没抄 disabled，测试里 accept.click() 通过，"验证"了一个生产中不可能发生的交互。

## High（6）

- H1 课程创建静默覆盖数据（error-ux 双镜确认，反驳镜发现比原报告更糟）：前端创建表单不带 courseId → course-manifest.ts:82 slugifyCourseId(title) 派生；拼音表仅 12 字，多数中文标题坍缩为兜底 "course" → 不同标题互相覆盖；course-store.ts saveCourse(183-213) 无 course_exists 冲突检查、无 published 守卫（对比 saveBuild/applyItemReview/publishCourse 均有 409 守卫），用空 files/index 直接覆写既有课程快照；前端无条件报「课程已创建」，提交按钮不防重复提交。静默不可逆数据丢失。
- H2 desktop React 侧 4 处契约错位（批评员发现，Fable grep 复核实锤）：use-education-api.ts:211 读 .paths、:230 读 .assessments（后端返回 {items}）、:214 读 .observations（后端返回 {state}）→ 永远空数组；:80 GET /course-workspace 路由不存在 → 恒 404 被 allSettled 吞掉；失败判定 ===6 全挂才报错 → 部分失败一律 'ready'。desktop 原生教育视图有数据也永远空白且无报错。
- H3 首屏全有全无 + 四面板永久假加载（双镜确认）：refreshData 的 Promise.all(1248-1255) 任一端点失败整体抛出；main() catch(2067-2078) 遗漏 events/trace/course-builder/course-workspace 四个 section → 永久停留在「正在加载…」，无重试入口。
- H4 测试根基失真（批评员发现，与 C1 互为因果）：四套 DOM 测试没有一套渲染 page.ts 真实输出；全部经 __LEARNOS_TEST_HOOKS__ 合成事件驱动，main()/refreshData 失败路径、表单重复提交等已确认 bug 所在路径在测试中根本不执行。shell 与脚本之间的结构性契约破坏测试全绿放行。
- H5 动作成功被误报失败诱导重复写入（双镜确认）：POST /actions/* 成功后 refreshData 失败 → catch 统一显示「动作失败/动作没有完成」；后端评估无幂等键（assessment-${randomUUID()}），按提示重试即产生重复记录。bindControlActions 更糟：成功文案在 refreshData 之后才写。
- H6 生产路径播种伪造数据、教学轨迹被页面自身污染（批评员+Fable 双源）：loadLearnOSCourseKnowledge(1598-1619) 每次启动 POST 硬编码 demo 课程「ai-intro/人工智能导论」冒充真实课程，其伪造文件经 latestCourseSourceRefs(1547) 送进 /learnos/resource-choice 的审查依据(1526)；refreshLearnOSProjection(1345-1358) 每次页面加载/动作后 POST /learnos/turn，resourceGateMode 硬编码 "strict_review"（无视教师控制项）、evidenceCount 凭空捏造，而 routes/learnos.ts:388 对每个 turn 都 recordTrace → 教学轨迹被页面刷新噪声持续填充（500 条上限会挤出真实教学决策）。「一切建议可审查、来源可追溯」的核心卖点在数据源头失真。

## Medium（5）

- M1 中文-only 约定在降级路径系统性失守（双镜确认）：renderMemory 整段英文（"long-term memory unavailable"/"memory off"/interface/status）、策略按钮 copy/"used once"、后端英文 snake_case reason 直接渲染；statusText(128) `map[value] || value` 对未映射枚举原样透出；courseActionErrorText(1746) 未映射错误码回落原始英文消息。
- M2 CSS 两套设计令牌（批评员发现，Fable grep 复核实锤）：learnos-* 规则用未定义的 --background/--accent(#2563eb) 永远浅色；:root color-scheme: light 写死；data-hana-theme 无任何选择器引用 → 深色主题下页面撕裂；--education-accent-soft(:1072)/--education-surface(:1088) 只用未定义 → 声明失效。
- M3 课程知识空间加载失败渲染成正常空态（双镜确认）：catch 只 console.warn，渲染与真实空课程同形的「0 份资料/0 条笔记」，且失败时覆写 latestCourseSourceRefs 为 general-supplement 兜底 → 错误被掩盖成另一种正常状态。
- M4 资源机关控制项装饰性（批评员发现，与 H6 同根）：education-resource-gate-mode 下拉只有 session-sync 读取，真正的 turn/resource-choice 调用一律硬编码 strict_review + 伪造计数；教师选「关闭」照样出建议。
- M5 状态与竞态（Fable 第一手，自我校准过严重度）：loadCourseBuilder 无请求序号防护（刷新按钮不禁用，与详情加载并发时终态视图与 courseBuilderView 状态可脱节）；renderEvents(317-318) 在渲染函数里原地突变 sidecar.state.events（当前调用点无功能性破坏，属埋雷）；全文件无 AbortController；main() 启动为 5 段串行瀑布（session-sync → 6 并行 GET → memory → trace → turn POST → index POST → courses GET），慢连接下课程构建 tab 长时间空白。

## 被反驳推翻（1）

- stored:false 环境「课程已创建」与列表消失自相矛盾 → 不可达：不可写目录走 503 错误路径而非 stored:false；bare-ctx 只存在于测试挂载。残余为防御性瑕疵（toast 未读 stored 字段），不列问题单。

## XSS 维度（Fable 第一手通读结论）

- education-page.js 全部 innerHTML 插值点均经 escapeHtml，含属性位置（data-course-id 等）；style width 经 Number 钳制。未发现未转义 sink。
- 潜在雷：escapeHtml 不转义单引号，当前全部属性用双引号所以安全；若未来有人写单引号属性即成注入点。建议在 escapeHtml 补 &#39; 或加 lint 约束。

## 系统性诊断（完备性批评员，Fable 认可）

同一套产品契约存在至少四份手工维护、互不校验的副本：后端路由 JSON 形状、iframe vanilla JS 的裸属性访问、desktop use-education-api（抄错 4 处）、JSDOM 测试手抄 shell HTML（抄丢 disabled）。没有共享 schema、没有类型边界、没有渲染真实 shell 的测试 → 任何一端演进只产生运行时静默失真。叠加"演示数据播种在生产启动路径"的习惯性病灶，页面呈现与真实存储/策略状态系统性脱钩。修复方向不是逐条打补丁，而是契约收敛单一事实源 + 测试渲染真实 shell + demo seed 全部移出 main()。
