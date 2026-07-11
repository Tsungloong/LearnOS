# Fable 5 前端实现把关

## 角色边界

Fable 5 负责前端设计、交互规范与视觉方向把关；Codex/Sol 负责执行计划、实现和功能信任链验收；用户在 Codex Desktop 以真实截图作最终视觉放行。

## 有效审查结论

Fable 5 通过 `claude-fable-5` 对当前真实文件做了只读检查，结论是：

- **前端代码层可进入 Desktop 截图验证。** 本轮没有新的前端 Critical。
- 模型目录四态与 stale session model 都已进入门卡；发送侧只接受 `ready + 精确模型匹配`，旧模型快照不再 fail-open。
- `/xing` 已复用材料 grounding guard；失败不发 WebSocket、不清草稿。
- Esc 已尊重 `defaultPrevented`，并以 workspace container 实际宽度匹配 CSS container breakpoint。
- overlay 已为 composer 留出空间；是否在附件行、状态条导致输入卡增高时仍不遮挡，必须由真实截图验证。
- `learnos-prompt-guard.ts` 是真实的 143 行职责模块；`InputArea.tsx` 当前仍约 1991 行，不能把前者误报成巨型组件已完成拆分。

## Fable 5 指出的非阻断风险

1. `interject`（流式中插话）当前不重新走 LearnOS grounding；放到截图放行后的信任链小阶段处理。
2. gate overlay 的底部留白依赖 `--input-card-h`；必须在 Desktop 用真实草稿、附件/状态行验证不遮挡。
3. 普通聊天勾选材料与 LearnOS 语音/材料语义仍需后续回归；本阶段 LearnOS 原生语音已隐藏并硬拦截。

## 无效重试说明

一次关闭所有读取工具的紧凑重试生成了与真实文件、`19/19` 定向测试和 `tsc --noEmit` 直接矛盾的虚构仓库状态。该输出没有可验证工具证据，已明确丢弃，不参与任何前端或工程判断。

## 当前结论

前端规范把关允许进入截图闸门，但视觉状态保持 **未验收**。只有用户在 Codex Desktop 核对交接清单并放行后，才能继续下一小阶段。
