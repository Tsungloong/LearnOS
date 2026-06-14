# 教育版冒烟清单

本清单用于围绕教育版主链路执行人工验收，并与 `npm run test:education` 的分层测试矩阵配合收口。

## 验收前准备

- 先运行 `npm run test:education`，确认教育版 RC gate 的分层测试矩阵已执行。
- 先运行 `npm run dev:renderer`，并保持前端开发服务存活。
- 再运行 `npm run start:vite`，让 Electron 连接到当前 renderer。
- 运行 `npm run smoke:education`，生成 `build/education-smoke-status.json` 作为人工验收记录模板。
- 若尚未实际执行手工验收，状态应保持 `not-run`；若被环境阻塞，标记为 `blocked` 并写明原因。

## 主链路步骤

1. 新建 Agent
   确认可以创建用于教育场景的 Agent，并能进入会话。
2. 开记忆
   确认 Agent 可以打开 memory，并能写入和读取基础记忆。
3. 分析画像
   触发教育画像分析能力，确认得到结构化画像结果并能回写插件侧数据。
4. 生成路径
   触发学习路径规划，确认输出阶段化路径或可执行步骤。
5. 触发 automation
   验证教育事件或时间驱动 automation 至少成功触发一次，且不破坏原版 automation。
6. Bridge 发消息
   验证通过 Bridge 触达外部消息链路，确认消息触发、会话关联或回执符合预期。
7. 交付资源包
   验证教育资源包或学习包可以完成一次交付闭环，包括生成、查看或落盘。

## 记录要求

- 每一步都要记录 `status / evidence / notes`，来源统一落到 `build/education-smoke-status.json`。
- 未执行时保持 `not-run`，不要伪造“已通过”。
- 若 `npm run start:vite` 未实际跑通，release candidate 中的人工验收状态必须保持 `not-run` 或 `blocked`。
- 若存在限制，请同步更新 `build/education-release-candidate.md` 里的 known limitations，并说明证据来源。

## release candidate 通过标准

- `npm run test:education` 已执行，且结果可追溯。
- `npm run dev:renderer` 与 `npm run start:vite` 已按顺序执行。
- 上述 7 个教育主链路步骤完成一次人工验收，并在状态文件中留下证据。
- `build/education-smoke-status.json` 不再是 `not-run`，且 release candidate 已引用最新状态来源。
