# LearnOS

> 独立声明：LearnOS 是独立教育 Agent 产品，基于 [openhanako](https://github.com/liliMozi/openhanako) fork 演进。项目保留对 openhanako 与原作者 liliMozi 的 Apache-2.0 致谢，同时自 `1.0.0-beta.1` 起按 LearnOS 产品主线独立发展。

LearnOS 是一个面向自学与课程演示的本地优先个性化教学智能体系统。它把本地 Agent 运行时、记忆、工具、插件、课程资料和学习工作台组织成一条可审计的学习闭环：识别学习信号，形成学习画像，生成下一步路径，记录评估证据，并在用户确认后给下一轮对话注入一次性的教学策略。

[English](README_EN.md)

[![License](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-lightgrey.svg)](https://github.com/liliMozi/openhanako/releases)

## 项目定位

LearnOS 不是给通用聊天助手套一层教育皮肤。它的产品中心是课程、知识点、练习、评估证据、学习反思和下一步行动。聊天只是交互入口，真正的学习记录由结构化画像、路径、评估和资源建议承载。

当前 demo 目标是一个简单但完整的教学智能体闭环：

1. 用户输入真实学习信号，例如“我在 TypeScript 泛型约束上总是混淆”。
2. LearnOS 从当前对话或显式表单中提取学习画像。
3. 系统生成可执行的学习路径和评估记录。
4. 系统生成资源建议，并保留审查和来源边界。
5. 用户采纳建议后，下一轮主对话获得一次性教学策略，而不是永久改写底层助手人格。

## 演示路线

推荐演示顺序：

1. 启动 LearnOS，进入学习工作区。
2. 在工作区输入一段学习目标、当前主题和卡点证据。
3. 点击一键更新，展示画像、路径、评估和资源建议。
4. 采纳一条建议，展示下一轮一次性教学策略。
5. 打开课程知识区，展示 AI 导论 demo 课程材料和“笔记”展示规则。
6. 说明审计边界：临时建议、教育画像投影和长期记忆是分层处理的。

## 核心能力

**学习画像**  
从对话、摘要和评估证据中提取学习目标、主题、知识基础、掌握程度、薄弱点、易错模式、认知风格和学习偏好。

**学习路径**  
根据画像、目标和当前进度生成可执行步骤，默认包含复习、练习和评估。

**学习评估**  
把练习、测验、代码运行结果或自我反思归一化为掌握度变化，并回写画像和路径状态。

**资源建议**  
围绕主题或课程目标生成讲解文档、概念图、练习题、阅读建议和代码实操等材料建议。资源建议默认需要审查，不直接变成自动推送。

**一次性教学策略**  
用户采纳建议后，LearnOS 只给下一轮对话注入短策略。策略消费后会被标记为已使用，避免污染长期提示词。

**课程知识空间**  
课程 manifest、章节材料、笔记、讲义、练习和案例可以被索引，用于演示资源建议的课程依据。内部文件名如 `jian.md` 在前端显示为“笔记”。

**本地优先运行时**  
桌面端、服务端、会话、文件、插件和桥接能力都在本地运行。用户数据默认进入 LearnOS 运行目录，旧数据目录仅作为迁移兼容入口。

## 开发与验证

```bash
npm install
npm run dev:renderer
npm run start:vite
```

常用验证命令：

```bash
npm run test:education
npx vitest run tests/education-agent-loop.test.ts
npx vitest run tests/learnos-source-package-identity.test.ts
npm run typecheck
npm run build:renderer
```

Windows 环境可使用 `npm.cmd` / `npx.cmd`。

## 目录结构

```text
core/           Agent/session/model/plugin 等核心编排
desktop/        Electron 与 React 前端
server/         Hono HTTP + WebSocket 服务
hub/            事件总线、频道路由和后台调度
plugins/        内置插件，当前教学核心在 plugins/education-core
shared/         跨进程共享协议与运行时路径
lib/            记忆、文件、沙盒、桥接等基础库
docs/           LearnOS 计划、产品边界、demo 课程和迁移资料
tests/          Vitest 测试
scripts/        构建、打包、smoke 和发布辅助脚本
```

## 兼容说明

LearnOS 正处在从通用本地 Agent 运行时迁移为教育产品主线的阶段。源码中仍保留 HanaAgent / OpenHanako 兼容层，包括旧 CLI alias、旧数据目录迁移、部分内部文件名和历史参考文档。这些兼容入口用于保护已有用户数据和插件生态，不代表当前产品定位。

面向演示和源码包评审时，请优先阅读：

- [PRODUCT.md](PRODUCT.md)
- [docs/learnos-program/product-boundaries/education-product-boundary.md](docs/learnos-program/product-boundaries/education-product-boundary.md)
- [docs/learnos-program/roadmap/p0-p4.md](docs/learnos-program/roadmap/p0-p4.md)
- [docs/learnos/demo-course/ai-intro/course-manifest.json](docs/learnos/demo-course/ai-intro/course-manifest.json)

## 许可与致谢

LearnOS 使用 Apache-2.0 许可。项目复用了并改造了 HanaAgent / OpenHanako 本地 Agent 运行时的部分能力；相关历史资料保存在 `docs/learnos-program/legacy/hana-reference/`，作为迁移与兼容参考。

仓库和 release URL 在迁移期仍可能保留旧 `openhanako` 地址，后续仓库重命名会单独处理。
