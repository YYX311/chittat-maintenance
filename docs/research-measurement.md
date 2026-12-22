# 維修協作工作台：量測與圖表口徑 · Measurement and chart definitions

[中文](#中文) · [English](#english)

## 中文

把每宗案件的時間、動作、角色與結果串起來，再找出交接中可改善的地方。這採用 [IEEE 工作小組的流程探勘事件日誌框架](https://www.vdaalst.com/publications/p658.pdf)：案件、活動及順序是主要資料。下列欄位是依維修工作選取的操作指標，尚未驗證為心理量表。

| 工作步驟 | 埋點與用途 | 解讀限制 |
| --- | --- | --- |
| 填寫與儲存 | 前景畫面活動、欄位清空、連點、儲存及相片請求，找出值得重現的操作 | 閒置逾 30 秒不繼續計時；清空或連點也可能是正常操作 |
| 核對與提交 | 欄位攔截、提示曝光和點擊前往、提交結果，區分資料缺漏與請求失敗 | 點擊提示不代表已完成修改；慢請求不一定是弱網 |
| 覆核與補交 | 以同案的伺服器記錄串起提交、覆核、退回、補交和確認 | 首次退回率只以有首次覆核結果的案件為分母；交接歷時包含等候 |
| 確認與文件 | 量測確認與生成請求的結果及耗時 | 無法從伺服器判斷使用者是否已閱讀或列印 |

日常觀察不需要試行排程。公司完成一次許可設定，員工從自己的帳戶同意後，新案件才自動納入；舊案件不追溯。日常資料的期別為 `OBS`，四期比較只用 A1、B1、A2、B2。總覽只在分頁開啟且可見時約每 20 秒更新一次，無網絡時可能稍後才收到已暫存的事件。

原版的每日圖、操作流和畫面排行分別放在總覽及改進建議。心理橋樑使用先於覆核的本人回報，分開呈現心累、活動時間與首次退回。多因素頁把四期比較、情境分組和自評分開。單後順手分是單題回報，不當成 UMUX-Lite；期末工作負荷使用 [NASA-TLX 的六個分項](https://www.nasa.gov/human-systems-integration-division/nasa-task-load-index-tlx/) 做未加權平均。兩者均保留樣本數，不能從點擊或等待推定疲勞。

需要估計控制其他變項後的差異時，下載「案件成效」CSV 並使用 R 腳本。腳本對樣本過少、模型不收斂或奇異擬合保留提示；模型可估計時才產生帶近似 95% 區間的係數圖。四期的日曆安排仍可能混入學習、時間趨勢或案件變化，圖表不證明因果。

## English

> Machine translation for reference. Check the Chinese original for technical terms, thresholds and deployment instructions.

In each case, the time, action, role and outcome are linked together to identify areas where improvements can be made during the transition. This follows the IEEE working group process survey incident log framework: cases, activities and sequencing are the main information. The following columns are selected operational indicators based on maintenance work and have not yet been certified as psychological scores.

| Working steps| Event Recording and Use| Interpretation restrictions|
| --- | --- | --- |
| Filling and Storage| Foreground image activities, field clearing, connections, storage and photo requests, and identification of operations worthy of recurrence| (b) Inactivity exceeds 30 seconds and does not continue to count; Emptying or connecting can be normal operations.|
| Reconciliation and submission| Column intercepts, alerts and clicks to go, results presented, distinguishing between missing information and failed requests| Clicking on the hint does not represent a change that has been completed; Slow requests are not necessarily weak webs.|
| Review and resubmission| Serialized submission, review, return of modifications, resubmission and confirmation by co-supplier| (b) The rate of return of the amendment for the first time is based only on the case with the first audit results; Include waiting while you're meeting.|
| Identification and Documentation| Measuring the results and time-consuming for recognition and generation of requests| Could not determine from the server whether the user has read or printed|

Day-to-day observation does not require a pilot schedule. A company completes a licence and a staff member agrees from his or her own account before a new case is automatically included; Old cases are not retroactive. The day-to-day information period is `OBS` and the four issues of comparison are A1, B1, A2, B2. The overview is only updated every 20 seconds when the page is open and visible, and a pending event may be received later when no network exists.

The original daily drawings, operating streams and graphic rows are placed in the overview and proposed improvements, respectively. The psychological bridge is used before the individual ' s return was examined, with a breakdown of the effort, the time of the activity and the first return of the modification. The multifactor pages separate the four issues of comparison, situational clustering and self-assessment. Single-posted is a single-issue return and is not considered UMUX-Lite; End-of-life load use six sub-items of NASA-TLX as unweighted average. In both cases, the sample numbers are retained and no presumption of fatigue can be derived from clicking or waiting.

Download CSV and use R scripts when you need to estimate differences in control over other variables. Scripts for small samples, models that are not condensed or oddly formulated; The model produces a coefficient map with a approximation of 95% of the area. The four-issue calendar still has the potential to blend into learning, time trends or case changes, and the chart does not prove cause and effect.
