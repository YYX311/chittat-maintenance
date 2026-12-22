# 補填體驗：本地小型研究 · Phone number correction pilot

[中文](#中文) · [English](#english)

## 中文

## 只回答一個問題

聯絡電話漏填或格式不符時，「指出需修正的欄位、說明用途、直接定位」是否比普通提示更快幫助使用者補好，而且較少煩躁？

這是錯誤恢復介面的試行，不是疲勞診斷，也不是生成式 AI 成效實驗。固定提示先建立可比較的流程和資料品質，日後才能在同樣介面比較 AI 提示。

## 把設計假設放進介面

| 設計 | 目的 | 觀察方式 |
| --- | --- | --- |
| 明確指出缺少聯絡電話及用途 | 減少猜測錯誤原因 | 提示出現至補填通過的歷時 |
| 前往補填，保留已有內容 | 減少搜尋欄位及重填 | 欄位取得焦點、通過校驗 |
| 補好後只問一題，可略過 | 降低填答負擔 | 本人煩躁評分 1–7 與缺答數 |
| 提交向伺服器成功記錄核對 | 分清畫面操作與業務完成 | 提交成功事件 |

上述是可檢驗的設計假設，不能由點擊紀錄直接推斷情緒。單題煩躁不是完整 NASA-TLX，也不能替代心理或安全評估。

## 使用

1. 本地研究工作台 → 總覽 → 補填體驗研究。
2. 先按「試用員工介面」，比較 A 普通提示與 B 具體解釋。此試用不寫入研究資料。
3. 真實採集沿用已有研究範圍、參與設定及 A/B 排程，再啟用「補填採集」。兩端重新開啟案件後生效。
4. 已儲存的試行案件在基本資料頁留下空白電話或無效格式，並嘗試繼續。提示顯示後開始計時；修正通過後可填煩躁分或略過，再正常完成任務。兩端分開比較；若研究同時涵蓋漏填與格式不符，宜在受控試行固定錯誤類型，避免難度差異影響比較。
5. 按日期、維修人員／維修部分開查看；原始記錄可預覽、下載 CSV。沒有資料時不產生示範效應值。

## 資料口徑

每次補填有獨立 episode；記錄 shown、focus、resolved、submitted、rating/skip、left、offline/reconnect。事件 ID 去重，資料庫分開儲存參與者、案件、角色及條件。只傳操作與時間，不傳電話或欄位文字。

總歷時包括等待；畫面活動時間以可見頁面和近期活動估計，不等於人工工時。未完成不填零秒，未評分不填零分。保留離開及斷網，避免只留下成功者。離線事件暫存在本分頁工作階段並重試；關閉分頁可能失去未補傳資料，不應把它當成可靠的長期離線資料倉庫。

統計以範圍內首次提示為起點，結果也受截止日限制；超過分析上限時要求縮小日期範圍。使用化名代號配對同一人，這是去識別處理，不保證完全匿名。

## 簡單實驗

先用測試帳號排除功能問題，再邀請參與者在安全的填單情境試用。A/B 採用相同難度、不同內容的電話補填任務，平衡使用順序；記錄順序和任務差異。正式研究前固定主要指標為補填歷時，煩躁及完成比例作次要指標。不可為了實驗刻意破壞真實維修資料或影響現場安全程序。

目前產品沿用按日期排程，沒有實現隨機分派。順序 A/B 或 ABAB 會受熟悉、時間、任務差異影響，只能作先導觀察。先看每人的 A/B 中位時間、配對點圖、評分分布及缺失資料；小樣本不適合塞入大量回歸變項。需要正式因果推論或論文研究時，另訂分派及樣本量方案，履行適用的參與告知和研究審查。

第二個創新點可以表述為：把「可解釋的錯誤恢復介面」與「低負擔、可追蹤的微型評估」放在同一個操作節點，形成改版前後可核查的證據。是否具有文獻新穎性，仍須相關工作檢索及實證支持。

## 驗證與本地範圍

新增獨立資料表與管理員查詢 API；普通帳號只能寫入其獲准的事件。測試包含離線評分補傳、兩端角色分離、成功提交核對、日期邊界、未完成資料、介面試用不入庫及 CSV 排除電話內容。本版本未發布至 Cloudflare。

## English

> Machine translation for reference. Check the Chinese original for technical terms, thresholds and deployment instructions.

## Just one question.

If the contact phone is not filled out or the format is not in line, does the "note the fields to be amended, indicate their use, direct location" help the user to fill them out faster and less hurried than the usual hint?

This is an experiment to restore the bug interface, not a fatigue diagnosis, or an AI-based efficacy experiment. Fixed hints first create comparable process and information quality before comparing AI tips in the same interface at a later date.

## Put the design assumptions in the interface.

| Design| Purpose| Observation|
| --- | --- | --- |
| Make clear the lack of contact calls and their use.| Reduce the cause of guess errors| When prompting to fill through|
| Go to fill, keep what is already available| Reduce search field and refill| Focused, validated|
| I'll ask you one question once I've finished.| Lower the filling burden| I'm agitated. 1-7 with a gap.|
| Submits a successful check to the server| Clear image operation and business completion| Submit success event|

These are testable design assumptions and cannot be directly extrapolated from the click record. Unhappy monographs are not complete NASA-TLX, nor are they a substitute for psychological or safety assessments.

## Use

1. Local research stations General overview Completing experience studies.
2. First, you press the "Performance employee interface" to compare the A General Note to B for specific explanations. This trial is not included in the study.
3. The real collection follows the existing research scope, participatory design and A/B schedule and uses the "fill-up collection". Effective after reopening the case at both ends.
4. The stored pilot cases leave blank telephone calls or invalid formats on the basic information page and try to continue. Start timing when the hint is displayed; Once the amendments have been adopted, they can be filled in with irritating points or absconding, before the normal completion of the task. Separate comparisons between the two ends; If the study also covers leakages that do not match the format, it is advisable to try to fix the type of error under control to avoid a comparison of the impact of the difficulty.
5. Separated by date, maintenance staff/office; Original records can be previewed and downloaded from CSV. No demonstration effect values are produced when information is not available.

## Information caliber

Each filling has an independent episode; Records: Down, Focus, Resolved, Sub-committee, Rating/skip, left, offline/reconect. Event ID is heavy and the database is divided into participants, cases, roles and conditions. Passes only operations and times, and no calls or field text.

(a) The total duration includes waiting periods; The duration of the video activity is estimated on visible pages and recent activities, and is not equal to manual working hours. Zero seconds were not completed and zero was not rated. Keep away and break off the net, so that only successful ones are left behind. The offline event has a working phase of this page and is retried; The closing of the breakout page may have lost unrecovered information and should not be considered a reliable long-term offline data warehouse.

The statistics begin with a first reminder within the range and the results are also limited by the cut-off date; A reduction in the date is required when the analytical ceiling is exceeded. The use of aliases to match the same person is to identify and process and does not guarantee complete anonymity.

## Simple experiment.

The test account was used to rule out functional problems before participants were invited to experiment in a secure filing situation. A/B To use telephone fill-up tasks with the same difficulty and different content, and to balance the order of use; Recording order and mission differences. The main indicators fixed before the formal study are supplementary, and the irritation and completion ratios are secondary. The experiment must not deliberately disrupt real maintenance information or affect site security procedures.

The product is currently scheduled by date and is not distributed at random. Orders A/B or AAB are influenced by familiarity, time, mission differences and can only be observed first. See first the median time, pixmap, rating distribution and missing information for each person in A/B; Small samples are not suitable for insertion into a large number of regression variables. Where formal causal inferences or dissertation studies are required, separate assignment and sample volume programmes are developed to fulfil applicable participation notification and review of the study.

The second innovation point can be described as the "explainable error recovery interface" and the "low-burden, traceable microassessment" at the same operational node, creating verifiable evidence before and after the re-enactment. Whether or not it is innovative will still require both work search and empirical support.

## Validation and Local Scope

Add a new independent information sheet and administrator query API; The normal account number can only be entered into the event for which it is authorized. The tests included offline scoring supplements, separation of roles, successful submission of reconciliations, date boundaries, incomplete information, non-banking of interviews and CSV exclusion of telephone content. This version is not published to Cloudflare.
