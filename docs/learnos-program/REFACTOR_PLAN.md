# LearnOS 总体重构方案 v2（Master Plan）

> 版本: v2 · 2026-07-04 · 任务追踪: `.ccg/tasks/learnos-education-refactor/` · 分支: `codex/learnos-mainline`
> 本文档是唯一总纲，取代 v1。融合了：Phase 4 实施成果、产品空心化审查、Reviva 源码对表、上游 openhanako 分叉战略。

---

## 0. 一句话定位

**LearnOS = NotebookLM 的三栏交互 × Reviva 的资产沉淀 × 自有的引用溯源 + 教学审计。**
本地优先、可审计的个人教育 Agent 系统。不是"像谁"，三者叠加后是独立物种。

四大差异化支柱：
1. **本地优先可审计** — 学习数据在设备上；教学建议附触发依据与审查状态
2. **七角色教学团队** — 衡/砚/岚/启/舟/灯/隅，多智能体协作是教学过程的一等公民
3. **可审计学习闭环** — 画像 → 路径 → 评估 → 资源建议 → 一次性策略注入
4. **chunk 级引用溯源** — citation anchor（页码/标题/偏移），优于 Reviva 的全文注入

---

## 1. 现状：已完成与已验证（Phase 4 主体）

**验证基线全绿**：typecheck ✅ · 教育矩阵 751/751 ✅ · 前端 1535/1535 ✅ · build:renderer ✅

### 后端 Layer 1（Codex 实施，Claude 审查）
| 任务 | 产出 |
|------|------|
| 契约 | `shared/learnos-sources.ts`（Metadata/Chunk/CitationAnchor/Search/Turn 扩展） |
| registry | 文件型来源库 + 状态机 pending/parsing/ready/error + 原子写 |
| parser/chunker | pdf(unpdf, 25页)/md/txt/html；1000 字符 chunk + 160 重叠 + 页码/标题锚点 |
| routes | `/api/plugins/education-core/sources`（CRUD/reindex/search，TF scoring + chunk citation） |
| turn 接入 | `/learnos/turn` 接受 sourceIds/sourceQuery，来源片段注入下轮（向后兼容） |
| 品牌清洗 L1 | 17 文件用户可见文案 HanaAgent→LearnOS；HANA_HOME/hana_session 等协议键零触碰 |
| legacy 隐藏 | ProductProfile.hiddenLegacySurfaces + server-identity 下发 |

### 前端 FE-1~8（Claude 实施）
| 任务 | 产出 |
|------|------|
| 设计系统 | crystal-studio 水晶学术风 `--lo-` token 双主题；Riso 硬编码色全量映射 |
| 状态/API 层 | education-slice + educationApi + ingestFileAsSource 完整灌入链 |
| 三栏工作台 | 拖拽灌入→解析状态→水晶卡片→勾选 Grounding→锁定门（ready 且选中） |
| Sidecar | 真实观察流 + 触发依据 + 审查状态 |
| Studio | 回答风格 chips（苏格拉底/结构化/应试/循循善诱，Reviva 借鉴） |
| 教学团队页 | 七角色卡片 + /teacher-templates 动态档案 + 协作记录流 |
| 品牌清扫 | 显示名 Hanako→LearnOS；`[hana-launch]`→`[learnos]` |

---

## 2. 审查结论：三个必须正视的问题

### 2.1 "真实的部分不可见，可见的部分不真实"（最高优先）
- **含金量最高的后端能力（chunk citation）在 UI 上一处都看不见**：聊天无引用角标，来源卡片点击无响应（activeSourceId 无消费者），无阅读器面板
- **最显眼的 Studio 是演出道具**：辩论频道是硬编码剧本 + setTimeout；自测/类比卡片是罐头；掌握度是乐观假值
- **诚信风险**：mock 文案 name-drop 了 LanceDB/MinerU/PaddleOCR/讯飞听见——代码库里都不存在（真实栈 unpdf + TF scoring），必须清除
- **核心闭环未接通**：ChatPage 发送路径没有把 selectedSourceIds 传给 /learnos/turn——锁定门守护着一个不存在的承诺
- 雷达图六维是 UI 侧发明的，未验证画像 read-model 真实字段，大概率永远为空

### 2.2 用户资产不沉淀（Reviva 对表结论）
基于 Reviva b01ea8b（beta-v0.0.2）源码逐文件分析：

| 能力 | Reviva | 我们 | 判定 |
|------|--------|------|------|
| 文档解析+状态 | SQLite documents 表 | registry 状态机 + chunk citation | ✅ 我们强 |
| 聊天引擎 | langchain ChatEngine | ChatPage（流式/工具/多模态） | ✅ 我们强 |
| 多智能体 | agents 表 + 审查模型 | 七角色模板 + sidecar 审计 | ✅ 我们强 |
| 检索 | ContextManager 全文拼 prompt | chunk 检索 + 溯源 | ✅ 我们强 |
| **笔记树持久化** | notes/note_folders 表 | Studio 卡片是 useState，关软件即失 | ❌ 我们的洞 |
| **产出库** | artifacts/outputs | 无 | ❌ 我们的洞 |
| **多资料空间** | spaces 表 | 单一 studentId=self（course-workspace 后端已有概念未接 UI） | ⚠️ 半个洞 |
| SQLite/登录/任务/翻译 | 有 | — | ➖ 不模仿 |

**模仿原则：拿产品骨架（资产沉淀三件套），不拿实现（Vue/SQLite/langchain）。**

### 2.3 上游影响未做战略切割（openhanako 分叉审查）
实测：分叉点 2026-06-20；上游已至 v0.351.4 且日更；分叉后上游最热目录是 desktop（451 文件）——恰是我们改造最深处。

**战略定案：宣布独立（hard fork）。上游从"父亲"降为"供应商"：引擎层稳定性修复照单收，UI 层只参观不购买。**

深耦合残留（待处理）：版本号沿用上游序列；`lib/ishiki-templates/` 住着上游人格（hanako/butter/ming）而教学角色住插件——主次颠倒；channels/diary/character-cards 等通用助手器官还参与构建；package.json 署名仍是上游作者。

---

## 3. 路线图（唯一优先级队列）

### 第一战役：让产品心跳（小步快跑，全绿基线兜底）

**P0 问答有据 🔴（产品灵魂，~2-3 工作单元）**
1. ChatPage 发送接 `/learnos/turn` + selectedSourceIds（兑现锁定门承诺）
2. 回答渲染引用角标 [1][2]（数据源：后端已返回的 sourceRefs：title/excerpt/locator）
3. 点击角标 → 中栏切换阅读器视图（activeSource 的 chunk 列表 + 命中高亮）；Studio 挪到可折叠抽屉
4. 验收：30 秒演示"扔 PDF → 问一句 → 带页码引用的回答 → 点引用回原文段落"

**P1 持久化三件套（Reviva 模仿核心，~2 工作单元）**
- notes API（education-core routes + 文件型存储，沿用 registry 原子写模式，支持文件夹树）
- artifacts API（产出库：总结/测验/辩论记录落盘）
- Studio 卡片写穿到 notes——学生创造物变成可沉淀资产

**P2 辩论真实化（~1 工作单元）**
- 岚/隅 identity + model.sample，基于选中 chunk 生成一轮真实观点交锋（一轮，控制成本延迟）
- 结果存为第一种 artifact；这是"多智能体可见"的时刻

**P3 诚实化与空间（~1 工作单元）**
- 清除全部虚构技术 name-drop，Studio 文案改为真实栈描述
- 雷达：验证画像真实 shape，能映射则映射，否则换成评估历史时间线（宁缺毋假）
- course-workspace 作为"资料空间"接左栏切换（零成本借用 Reviva spaces 概念）

### 第二战役：器官移植（大手术，需第一战役全绿后进行）

**P4 独立宣言技术动作**
- 版本纪元重置 `1.0.0-beta.1` + 自有 CHANGELOG + NOTICE 致谢 openhanako（Apache-2.0 合规）
- 人格换心：七角色升格进核心 ishiki-templates，hanako/butter/ming 降为 legacy
- package.json 署名独立
- 教育发行版构建裁剪：ProductProfile 驱动构建期排除 bridge/channels/diary/character-cards（从"藏"到"切"）
- education-core 从插件升格为核心一等模块（插件机制留给真第三方）

### 持续机制：上游同步（每 2-4 周一次，按主题批量）

前置守门员：**L2-3 品牌残留回归测试必须先落地**（上游提交会带回 Hana 字符串）。

| 梯队 | 内容 | 动作 |
|------|------|------|
| 🟢 直接摘 | 流稳定性（stabilize streaming/settle stream state）、会话加固（session metadata/lifecycle）、Windows 修复（decode output/ACL/MinGit）、provider 元数据修复 | `git cherry-pick -x` + 五条基线验证 |
| 🟡 评估摘 | markdown 编辑器右键工具栏（喂 P1 笔记）、MCP drift 修复、skill install 审查改动（两条方向相反的要一起读）、Interactive Card（先调研） | 按需适配 |
| 🔴 不摘 | 右键菜单架构、PaperSnap 动画、CSS 9-tier token 重构 | 与三栏工作台/crystal token 正面冲突；只拿思路 |

配套：`docs/UPSTREAM_SYNC.md` 台账（commit/主题/冲突处理逐次记录）。

### 卫生债（穿插在战役间隙）
- BE-L2 余项：L2-1 sources e2e 矩阵、L2-2 LEARNOS_HOME 别名层、L2-4 安全边界（inline 200k/PDF 25页/query 500/context 8000/不返回 realPath/422 不 500）
- Phase 5 双模型交叉审查（Codex 额度恢复后）+ /ccg:verify-security/quality/change 质量关卡

### 后续增强（规划留白，本轮不做）
docx/pptx/音视频解析、OCR、向量检索升级（citation anchor 已兼容）、课程空间页深化、角色头像设计稿。

---

## 4. 风险与缓解

| 风险 | 缓解 |
|------|------|
| ChatPage 接 turn 改动对话主链路 | P0 改动走可选参数 + 无来源时行为完全不变；对话相关测试全跑 |
| 上游 cherry-pick 带回品牌残留 | L2-3 白名单回归测试先行，作为守门员 |
| 器官移植破坏 onboarding/默认配置 | 排在第一战役全绿之后；每步跑五条基线 |
| L3 协议键误改破坏旧数据 | 白名单固化在测试中；审查阶段 diff 复核 |
| Codex 额度不稳定 | 所有实施指令幂等可重发（backend-plan.md 模板）；Claude 可随时接管 |
| mock 诚信风险被评委发现 | P3 清除全部虚构 name-drop，宁缺毋假 |

## 5. 验证基线（每阶段必跑）

```bash
npm run typecheck
npm run test:education          # 751+ 全绿
npx vitest run desktop/src/react  # 1535+ 全绿
npm run build:renderer
rg -i "HanaAgent|OpenHanako|HanaAgentBot" cli server lib core  # 仅协议白名单
```

## 6. 分工与恢复口令

> 2026-07-04 分工变更：Codex 接管全栈实施，Claude 转为纯管理与质量角色。

| 角色 | 职责 |
|------|------|
| Claude (Fable 5) | **主管 + 审核 + 前端美术指导**：任务拆解与派发、每批 diff 逐一审查（范围/质量/品牌残留）、验证基线把关、美术规范制定与视觉验收（crystal 水晶学术风 --lo- token 是唯一标准，禁止硬编码色/新增字体/偏离双主题）。不直接写产品代码；仅在 Codex 产出 <10 行小瑕疵时可直接修正 |
| Codex (GPT) | **前后端全栈实施**：按 Claude 下发的任务卡写代码（含文件范围铁律 + 美术规范约束 + 验证命令），自跑测试后交付 |

工作循环：Claude 写任务卡（含美术规范）→ Codex 实施 → Claude diff 审查 + 视觉验收 → 不合格打回重做（最多 2 轮，仍不合格则升级用户裁决）→ 合格进下一批。

恢复口令：**"开工 P0"** / "做 P1" / "上游同步" / "器官移植"。开工前先探测 Codex 额度。任务状态见 `.ccg/tasks/learnos-education-refactor/task.json`。
