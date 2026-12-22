# 現場交接研究本地預覽 · Local handoff study preview

[中文](#中文) · [English](#english)

## 中文

`npm run preview:research` 在 localhost:3112 啟動系統並建立獨立的記憶體資料庫。終端會顯示三個臨時帳號及本次密碼。結束預覽後，測試資料會隨資料庫清除。

## 如何查看

- 研究管理員進入 `/research`。總覽顯示每日提交與確認、近期操作和研究參與者。分析頁的論證鏈說明研究脈絡，下方可切換「心理橋樑」「多因素分析」和「改進建議」。AI 改善助手從頁首開啟。
- 維修員可提交測試案件。維修部在退回補充時可以選填主要原因，原有欄位定位與補充訊息繼續送給維修員。
- 開始收集前，在「研究設定」儲存四期排程並登記公司許可。維修員和維修部各自在「我的帳戶 → 使用體驗研究」同意參與。參與者在排程內建立的案件會按香港日期自動入組，既有案件可沿用原先的手動加入方式。
- A1、A2 使用原流程，B1、B2 顯示防錯提示。案件留在原先分配的條件，跨期補交也沿用該條件。B 期使用該期開始前的已記錄退回欄位作為提示來源。
- 提交或覆核後可略過或填寫兩項 1–7 分回報。「我的帳戶」可補填背景資料及上一期的六項負荷評分。停止參與後，新操作不再納入，既有研究記錄保留。

## 資料與指標

預覽包含五宗交接測試案件、三筆情境回報與兩宗 ABAB 試行範例。日期和回報僅用於本機展示。預覽與其他環境共用畫面、API 和統計算法，使用獨立的資料庫。

交接分析讀取已納入研究的維修員案件及納入後的伺服器事件。分析從首次可見提交起算，保留第一次覆核決定及首次確認前的退回原因。沒有覆核決定的案件留在待處理計數。一次通過的分母是已收到首次退回或確認的案件。首次提交至首次確認的中位歷時包含等候。未分類的歷史退回仍計入。

試行案件 CSV 包含分配期別、可見畫面活動分鐘、摩擦次數、提示曝光、選填背景與回報。畫面活動以編輯頁的可見時間及操作估算，單次無操作間隔最多計 30 秒。摩擦分數是攔截、清空及連點的次數總和，弱網另外列出。維修員案件難度以首次提交時的工作項目數分組。心理橋梁使用首次覆核結果前收到的維修員回報。沒有量測的資料保留空值。

「研究設定」可下載案件、操作、階段工作負荷與其他 CSV，並下載 R 腳本。腳本以同一員工的重複案件為群組，檢查資料量及分組是否足夠後才擬合模型。單一樓盤的 ABAB 試行主要提供描述性比較與機制假設；評估中介或調節需另外考量時間趨勢、前後期影響與資料缺漏。

已開啟的表單離線時，可從本機讀取近期快取提示，欄位修改及研究事件會在重連後送出。首次開頁、提交和上傳附件需要連線。

日期以香港時間計。總覽和事件 CSV 看期間內發生的事件。交接比較及案件 CSV 看期間內首次提交的案件，並以結束日的進度為準。參與者用研究代號顯示。

方法參考：[NASA-TLX 六項負荷評分](https://www.nasa.gov/human-systems-integration-division/nasa-task-load-index-tlx/)、[lme4 模型文件](https://lme4.github.io/lme4/reference/lme4-package.html)、[AGReMA 中介分析報告指引](https://pmc.ncbi.nlm.nih.gov/articles/PMC8974292/)。

## English

> Machine translation for reference. Check the Chinese original for technical terms, thresholds and deployment instructions.

`npm run preview:research` activates the system and creates an independent memory database at localhost:3112. The terminal displays three temporary account numbers and this password. Once the preview is completed, the test information will be removed from the database.

## How to View

- Research administrator enter `/research`. The overview shows daily submissions and confirmations, recent operations and research participants. The analysis page's evidence chain describes the research context, which allows for the replacement of the "psychological bridge" "multifactor analysis" and "recommendations for improvement". AI Improvement Assistant opens from the header.
- The maintenance staff may submit a test case. The office may choose the main reasons for returning the modification, and the original column location and supplementary information continues to be sent to the maintenance staff.
- Before the start of the collection, four phases of the "Research Settings" storage schedule and registration of company licences were put in place. The maintenance staff and the office each agreed to participate in the study of my accounts and experience. The cases established by the participants in the schedule are automatically listed on the date of Hong Kong, and the existing cases are subject to the same method of manual participation.
- A1, A2 using the original process, B1, B2 displays the error-proof tips. The condition for the retention of the case in the original distribution is followed by the condition that the case be resubmitted over a period of time. Period B uses recorded return correction columns before the start of the period as a source of hints.
- Two returns of 1 to 7 may be omitted or completed after submission or review. My account can be supplemented with background information and six load ratings from the previous issue. After the cessation of participation, new operations are no longer included, with existing research records kept.

## Information and indicators

The preview consists of five cross-fertilization test cases, three situational returns and two AAB trial examples. Dates and returns are used only for the present presentation. Preview of images shared with other environments, API and statistical algorithms, using an independent database.

Hand over analysis to read the cases of the maintenance staff that were included in the study and the events of the server that were incorporated. The analysis begins with the first visible submission, the retention of the first audit decision and the reasons for the correction of the return prior to the first confirmation. The cases that were not reviewed were left pending. One adopted denominator was the first case of a return of the amendment or confirmation received. The median time between the first submission and the first confirmation includes waiting periods. Unclassified historical return modifications are still included.

The pilot case CSV includes distribution periods, visible video activity minutes, number of frictions, alerts, selected background and returns. The image activity is estimated by the time and operation of the editing page, with a maximum of 30 seconds of single inoperable intervals. The friction score is the sum of the number of interceptions, empties and connections, as shown separately by the weak web. The difficulty of the maintenance staff case is grouped by the number of items of work at the time of the first submission. Requisitions received from maintenance staff prior to the first audit of the use of the bridge. No data measured to retain empty values.

The Research Settings allows the downloading of cases, operations, phase loads and other CSVs, as well as downloading R scripts. Scripts are clustered in duplicate cases with the same staff member to check the adequacy of the information and grouping before the model is prepared. (a) AAB on a single building, which provides mainly descriptive comparisons and institutional assumptions; The assessment of intermediaries or reconciliations requires additional consideration of time trends, back-to-back effects and missing information.

When an open form is offline, you can read the Cachet for the immediate future from this machine, and the column changes and research events will be sent out after reconnection. The first page opening, submission and uploading of attachments require a link.

Date in Hong Kong time. General overview and events CSV looked at during the period of events. A comparison of the handover and the case CSV, the first case submitted during the period under review, is based on the date of completion. Participants are shown with a research code.

Methodological references: NASA-TLX six load ratings, lme4 model document, AGREMA Analysis Guidance for Intermediaries.
