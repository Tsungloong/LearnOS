# 教育版迁移说明

本文说明如何从 `openhanako` 基线切到当前教育版实施分支。原则保持不变：继续复用原版单体骨架，教育能力集中在 `plugins/education-core/`，不另起产品骨架。

## 新增目录

以下目录在当前仓库里确实存在，属于教育版新增承载面：

- `plugins/education-core/`
  教育版插件根目录，承载插件入口与 manifest。
- `plugins/education-core/tools/`
  承载教育工具入口，如画像、路径、评估、资源建议编排。
- `plugins/education-core/lib/`
  承载教育领域实现，如画像、路径、automation、资源建议收口。
- `plugins/education-core/routes/`
  承载教育插件的 HTTP 路由与页面入口。
- `plugins/education-core/assets/`
  承载教育版页面或资源建议交付需要的静态资源。

补充说明：

- 教育数据目前仍由 `plugins/education-core/lib/*` 内的访问层负责组织，不应在迁移文档里把仓库中不存在的目录写成既成事实。
- 如果后续要固化新的插件内数据目录，应先落仓，再更新本文档。

## 隐藏入口

- 保持原版插件管理骨架不变，系统级隐藏插件仍由 `core/plugin-manager.ts` 和 `server/routes/plugins.ts` 按 `hidden` 规则处理，不额外发明教育版插件中心。
- 教育版不新增独立产品壳；对外仍从原有桌面主入口进入，教育功能通过 `education-core` 的 page/route 暴露。
- 当前收口阶段把人工验收重点放在教育工作台、memory、automation、Bridge、资源建议交付主链路，不把无关入口扩展进首版 RC gate。

## 必补配置

- 插件配置：确保 `plugins/education-core/manifest.json` 能被原版插件系统扫描并加载，能力声明与 `PLUGINS_EN.md`、`core/plugin-manager.ts`、`server/routes/plugins.ts` 对齐。
- 默认教育角色：助手面板继续复用原有 yuan key 与角色牌资产，但面向教育版显示为 `启发教师 / 陪伴教师 / 严谨教师 / 元`。其中 `kong` 仍作为兼容 key 存在，用户可见名改为“元”，表示模型本来的样子，不额外扮演教师。
- 学习者语义：首版默认学习者为当前用户 `self`。工具和路由仍兼容 `studentId` 字段，但不迁移出教师端、学生端、班级端或机构后台。
- 画像持久化：沿用原版 `JSONL + facts.db` 记忆方案。`profile.json` 只保存结构化画像投影；长期可检索教育事实通过 `agent:memory-write` 写入 `facts.db`，并带 `education.profile`、`student:<id>`、`dimension:<key>` 标签。当前画像投影固定为八维：goals、subjects、knowledge_base、mastery、weaknesses、error_patterns、cognitive_style、preferences。
- 评估回写：`assess-learning` 写入评估记录后会保持/迁移 v2 画像投影，并把 `errorPattern` 同步到 `weaknesses` 与 `error_patterns`。
- 资源建议：默认资源类型为 `lesson_doc`、`concept_map`、`exercise_set`、`reading_list`、`coding_case`。视频和动画生成暂缓，显式请求时只作为脚本/分镜或后续专项标记处理。
- 测试入口：打包前运行教育版分层矩阵，覆盖 `memory / plugin / bridge / workflow / desktop settings`。
- 手工验收入口：先运行 `npm run dev:renderer`，再运行 `npm run start:vite`，围绕教育版 smoke checklist 做人工验收。
- 打包入口：教育版发布继续复用现有 `dist:win` 等打包链，只在前面增加教育版 smoke / RC 收口，不改 electron-builder 主结构。
- 状态记录：人工验收结果需要写入 `build/education-smoke-status.json`，RC 文档引用该状态文件，不得口头替代。

## 已知限制

- 当前迁移是“原版方案优先”的增量实施，不包含拆分独立教育产品壳，也不引入新的桌面启动骨架。
- 教育版 UI、automation、Bridge 等能力依赖 `plugins/education-core/` 的现有实现状态；Task 9 只做收口验证、说明和发布辅助，不负责重构这些业务逻辑。
- 首版发布候选围绕 `dev:renderer + start:vite` 的主链路准备人工验收；如果 `build/education-smoke-status.json` 仍是 `not-run` 或 `blocked`，则说明本地 Electron 人工验收尚未闭合。
