# Stage 1 门禁恢复报告

日期：2026-07-10  
分支：`feat/p2-dynamic-teaching-workflow`

## 结论

**Stage 1 门禁恢复已达到技术 PASS，等待使用者在 Codex Desktop 审核。** 完整测试、教育矩阵、类型检查、renderer build 与 server build 均已通过。没有 commit、stage、stash、checkout、clean，也没有启动 Stage 2。

## 串行门禁结果

所有命令均串行执行，没有并发运行。

| 门禁 | 结果 | 精确结果 |
| --- | --- | --- |
| `npm test`（首次原命令） | FAIL | 12 个测试失败，集中在 `tests/learnos-page-dom.test.ts` 与 `tests/learnos-course-page-dom.test.ts`，共同原因是 DOM fixture 没有加载真实教育契约适配器。 |
| `npm test -- --reporter=json`（最终完整套件复测） | PASS | 共发现 831 个测试文件；2,122/2,122 个 suite 通过；6,706 个测试中 6,702 通过、0 失败、4 跳过。 |
| `npm run test:education` | PASS | 73/73 个测试文件通过，764/764 个测试通过；耗时 6.71 秒。 |
| `npm run typecheck` | PASS | `tsc --noEmit`、`tsconfig.node.json`、`tsconfig.test.json` 三段检查全部 exit 0。 |
| `npm run build:renderer` | PASS | 4,891 个模块完成转换，Vite 于 19.72 秒完成构建；只有既有的非 module script 与大 chunk 警告。 |
| `npm run build:server` | PASS | 文件锁消失后重跑成功；1,017 个模块完成转换，bundle 构建耗时 6.38 秒，`better-sqlite3`、`jieba` runtime smoke 均通过，最终 exit 0。 |
| `git diff --check` | PASS | 0 个 whitespace error；仅有 Git 的既有 LF→CRLF 提示。 |

## 本阶段修复

### `tests/learnos-course-page-dom.test.ts`

- DOM fixture 在执行 `education-page.js` 前加载真实 `education-contract-browser.js`。
- 对没有真实 page shell 的最小 DOM 注入共享的 `EDUCATION_BROWSER_CONTRACT`。
- course list/detail fixture 补上契约要求的 `plugin: "education-core"`。
- 定向结果：6/6 通过。

### `tests/learnos-page-dom.test.ts`

- 采用相同的真实浏览器契约启动顺序。
- startup fixture 补齐 `studentId`、`meta.pluginId`、`meta.schemaVersion`、`resourcePacks` 等真实响应契约字段。
- 删除与生产启动契约相反的陈旧断言：页面初始化不会主动 `POST /learnos/turn`，只有真实学习动作才会触发 turn。
- 定向结果：8/8 通过。

两文件联合定向复测结果为 2/2 个文件、14/14 个测试通过。

## 最后一项红灯的处置

原失败项：

`LearnOS frontend projection > keeps runtime-rendered workbench panels free of upstream brand wording`

该测试标题与主要断言是运行时中文品牌文案，但同时要求页面启动一定发送一次 `POST /learnos/turn`。生产代码的 `main()` 明确规定页面加载不主动写入 turn；投影保持旁观默认态，等待真实学习动作触发。因此该断言既与当前启动契约相反，也会把“页面加载”伪装成一次真实学习行为。

主导决策：只删除这条陈旧断言，并把 fixture URL 恢复为无 session 的原始品牌测试环境；不修改生产逻辑。定向套件与完整套件均已通过。

## `build:server` EPERM 诊断

- 诊断时 `dist-server/win-x64` 仍存在，但没有 `hana-server.exe`、`learnos-server.exe`、Node 或 Electron 进程从该目录执行。
- 仓库关联进程只有当前 Codex wrapper 与其 shell；它们没有执行目标目录内的 server/native binary。
- Windows Restart Manager 的全目录查询登记了 30,595 个文件，但在 120 秒内未返回，因此没有据此采取任何动作。
- 随后对 19 个最可能造成 Windows 文件锁的 `.exe`、`.dll`、`.node` 文件执行缩小查询，结果为：**没有当前锁定进程**。
- 锁定进程的完整命令列：**无法取得**。直接原因是诊断开始前原锁定进程已经退出，历史进程命令列无法由当前系统状态恢复。没有伪造进程身份。
- 采取动作：**没有终止任何进程**。确认当前无锁后重跑 `npm run build:server`，构建成功，说明原 EPERM 是已经消失的瞬时 Windows 文件锁，而不是稳定可复现的打包错误。

## 代码审查与工作区边界

- 已审阅本阶段 fixture diff、完整工作区状态与 `git diff --check`。
- 未发现本阶段新增的生产运行时 Critical 问题；陈旧测试契约已按真实启动行为修正。
- 未修改 `.ccg/tasks/build-codex-auto-research-coder/`、`.ccg/tasks/frontend-adversarial-review/`，也未修改 `.artifacts/minimum-validation-demo/` 之外的 artifact。
- 所有原有交付变更仍保持未提交；本阶段也未 stage 或 commit 任何文件。

## Stage 2 开放风险与阻塞

1. **模型配置决策仍由使用者提供**：需要真实 provider 与密钥、本地模型（若当前架构支持），或明确接受本轮只保留 fail-closed 证据；本阶段没有读取、复制或伪造模型配置。
2. **真实引用闭环尚未验收**：真实提问 → 来源注入 → WebSocket → 模型回答 → citation chip → reader 定位仍未完成。
3. **最终视觉证据尚未完成**：未配置模型的 fail-closed 截图、真实引用截图与窄屏截图仍属于后续阶段，当前未执行。

---

**Stage 1 OVERALL：PASS（待使用者审核）**  
依据：完整测试 6,702 通过、0 失败、4 跳过；其余规定门禁与 server build 全部通过。
