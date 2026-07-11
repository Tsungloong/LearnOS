# 實施計畫

## Layer 1：可靠性

1. 在 `desktop/src/react/components/InputArea.tsx` 解析完整 `sourceContext`。
2. WebSocket 不可用時在來源注入前停止。
3. 來源上下文未成功注入時停止發送、保留輸入並顯示中文提示。
4. 只有成功預檢後才清空輸入、建立 optimistic message 並發送。

## Layer 2：可重複狀態

1. 在 `desktop/src/react/stores/education-slice.ts` 保存已選來源 ID。
2. 來源清單重新載入時恢復仍存在且 ready 的來源。
3. 新來源 ready 後自動選中；刪除與失效時同步清理。

## Layer 3：誠實介面

1. 更新 `LearnOSWorkspace.tsx` 的鎖定說明與中文控制文案。
2. 更新 `LearnOSSourcesPanel.tsx` 的主標題與來源使用說明。
3. 更新 `LearnOSSidecarPanel.tsx`，移除未實現的「即時」宣稱與內部術語。
4. 更新 `LearnOSReaderPanel.tsx` 的英文文案與 aria 標籤。

## Layer 4：測試與實機驗證

1. 擴充 `learnos-grounding.test.tsx`，覆蓋成功與所有 fail-closed 分支。
2. 新增來源選擇恢復測試。
3. 執行定向 Vitest、`npm run test:education`、`npm run typecheck`、`npm run build:renderer`。
4. 啟動真實 LearnOS 介面，匯入材料、驗證選擇與降級，保存截圖。
5. 依測試與截圖做最終審查；Critical 問題修正後重跑。

## 2026-07-11 恢復策略：最小截圖門禁優先

1. 先用隔離 runtime home 冷啟動真實頁面，排除舊 Vite / React Refresh 狀態造成的假性 hook error。
2. 只根據控制台第一條錯誤與實際頁面狀態做最小修復；不以全量前端重構作為 Demo 前置條件。
3. 第一個門禁只要求一條可核驗鏈路與一組真實截圖成立；自動化僅保留直接相關的底線檢查，不以測試數量代替 UI 證據。
4. Claude/Fable 5 責責長期戰略、創意方向、前端規範與遠景評審；Sol 負責實施、測試與驗收。向外部模型傳送 CCG 記錄或截圖前須取得使用者明確授權。
5. 最小門禁通過後，再依截圖暴露的最高價值缺口逐階段擴寫；每階段均以真實截圖回看，不調用 Antigravity。
