# 維修服務單首次覆核的取樣方法 · Sampling first reviews

[中文](#中文) · [English](#english)

## 中文

**研究問題**　維修人員提交新單後，在首次覆核中被退回的比例是多少？有自評的工單中，填單費力程度與首次退回是否相關？

## 使用順序

1. 在「概覽」按香港日期查看日常監測，預設今天。修改日期只改變查詢。另列的八週走勢用作歷史參考。舊版建立的時段可在「按日曆查看」清單回看。
2. 在「研究實驗室 → 實驗取樣」開始一次有名稱的取樣。先在研究計劃記下預定結束時間、主要指標和排除規則，避免看過結果才決定停止。所有時段以資料庫時間為準，含起點、不含終點。一次只允許一個進行中的時段。
3. 取樣期間自動讀取日常業務記錄。結束時確認鎖定。保存 CSV 和同名 JSON，兩者都來自同一份快照。之後的補傳、覆核和新單不會回填。日常監測和各端業務繼續運作。
4. 用左側時間表回看已鎖定取樣。日期分析、AI 訓練資料和舊版時段是不同用途的監測資料，不能當作鎖定樣本。

## 分母與排除規則 first-review-v1

以期間內未刪除、來源為師傅的工單提交事件為起點。按以下順序逐項排除，每次提交只記一個原因。

| JSON 欄 | 計數規則 |
| --- | --- |
| submitted | 期間提交總次數，包含補交 |
| test | 測試標記、TEST 前綴、[TEST] 或指定灰度測試文字標記。沒有標記的模擬單仍可能進入樣本 |
| repeat | 同一工單已有更早的提交，包括期前提交 |
| carryover | 在取樣開始前建立的單 |
| withdrawn | 首次決定前已撤回或被另一提交取代 |
| pending | 截止時未見首次覆核決定 |
| rows | 其餘每張新單的首次退回或確認，僅計一次 |

核對公式為 submitted = test + repeat + carryover + withdrawn + pending + rows.length。首次退回率為 return 筆數除以 rows.length，無樣本時不估計。越接近終點提交的工單越可能還在等待，報告需列出 pending。可另外報告將所有待覆核都視為通過或退回時的比例上下界。這是敏感度檢查，不改動主樣本。

## CSV 每行一宗已覆核新單

| 欄位 | 含義 |
| --- | --- |
| workerCluster | 同一次取樣內的師傅代號，用於辨認重複觀測。不同取樣的相同代號不可連結 |
| reviewMinutes | 提交至首次決定的自然分鐘，包含排隊與非工作時間 |
| result | return 退回，confirm 通過 |
| group | 提交前唯一可辨認的核對卡分組 check 或 control。缺失或衝突留空。不能以此斷言隨機分派或確實看見提示 |
| effort、fatigue | 本人提交後、首次覆核前回報的費力程度 1–9 和疲倦程度 1–7。各取首次回答，缺失留空 |
| activeMs、idleMs、hiddenMs | 本人建單至提交前有明確分段的操作估計、前台靜置及背景毫秒。跨取樣起點片段不計，未測到留空。沒有操作無法判定是休息或現場工作 |

**分析限制**　列出工單數、師傅人數及各欄缺失比例。比較自評時另列有自評的分母，保留缺評工單在主要退回率中。同一師傅的多張單可能相關。取樣功能不改變助手分派策略，不能直接推論 AI 造成差異。正式研究前確認員工知情、資料使用範圍及所需審查，小組代號及個別觀測應限權保存。

## English

**Questions.** What fraction of new technician orders are returned at first review? For orders with a self-rating, is reported effort associated with a return?

### Collect a sample

1. Overview uses Hong Kong dates and defaults to today. Changing dates only filters the view. The eight-week trend and older calendar periods are historical references.
2. In Research Lab → Sampling, name a window. Record the planned end, primary metric and exclusions before examining results. Only one window can run at a time. Database time includes the start and excludes the end.
3. Business events flow in automatically. Confirm the lock at the end and save both CSV and JSON from the same snapshot. Late uploads, reviews and new orders cannot change it. Monitoring and business operations continue.
4. Reopen locked samples from the timeline. Calendar views, AI training data and legacy periods serve separate purposes.

### first-review-v1

Start with submissions of undeleted technician orders in the window. Apply exclusions in order, assigning at most one reason per submission.

| Field | Rule |
|---|---|
| submitted | All submissions including resubmissions |
| test | Test flag, TEST prefix, [TEST] or designated pilot text. Unmarked simulations may slip through |
| repeat | A prior submission exists, including before the window |
| carryover | Created before the window |
| withdrawn | Withdrawn or superseded before the first decision |
| pending | No first decision by cutoff |
| rows | Each remaining new order contributes one first return or approval |

Divide first returns by reviewed orders. Report the number of orders, unique technicians and missingness for each variable.

| Variable | Interpretation |
|---|---|
| workerCluster | Technician identifier within one sample only |
| reviewMinutes | Elapsed minutes from submission to first decision including queues and off-hours |
| result | return or confirm |
| group | Unique pre-submission check or control assignment. Leave conflicts and missing data blank. Assignment alone proves neither randomization nor exposure |
| effort, fatigue | First self-reports after submission and before review, scored 1–9 and 1–7 respectively |
| activeMs, idleMs, hiddenMs | Segmented active, idle foreground and background time before submission in milliseconds. Omit segments crossing the window start. Missing values stay blank. Inactivity cannot distinguish rest from field work |

Use a separate denominator for self-reports while retaining unrated orders in the primary outcome. Account for repeated orders per technician. Sampling leaves assistant assignment unchanged and cannot establish causality. Confirm staff notification, permitted uses and review requirements before research. Restrict access to individual observations and cluster codes.
