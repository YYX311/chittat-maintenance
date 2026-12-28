# 交接行為研究原型 v1.3 / Handoff behavior research prototype v1.3

[中文](#中文) · [English](#english)

## 中文

### v1.3 按日觀察交接負擔

**交接時要改得多的日子，師傅是否也覺得填單更費力？** 師傅登出時只問「今天填寫維修單有多費力？」。1 分很輕鬆，5 分很費力。單題量度當日填單的主觀費力，未驗證其量表效度，也不能單獨量度疲勞。取消登出不送出。略過不補零，同一裝置當日不再詢問。伺服器按帳戶和香港日去重，評分事件不寫入員工或工單編號。每日代碼只用於去重，不能承諾完全匿名。

1. **優先改哪個欄位？** 按首次提交的香港日期選單。N 為已有首次覆核結果的原單數。同一欄位每單只計一次，R 是要求師傅補正該欄的單數，C 是維修部直接改該欄的通過單數。優先分為 (aR + bC) / N。均衡用 50/50，重視退回用 75/25，重視代改用 25/75。分數越高，越值得檢查。多欄可同屬一單，分數不可相加。未標欄的退回計入全日退回，無法分配給某一欄。
2. **排序穩定嗎？** 在同一批原單改變權重，檢查首位欄位是否改變。權重是預設偏好，未經資料估計。參考[多準則分析手冊 §6.2.14](https://assets.publishing.service.gov.uk/media/5a790545e5274a2acd18b975/1132618.pdf)。欄位 CSV 保留分母、覆蓋、分項、權重及並列名次。
3. **和感受一起變化嗎？** 按日以全日退回單數及代改通過單數各自去重，代入同一公式。一日有至少 3 份自評，翌日才公開均值。至少 5 個日期同時有均值及已覆核原單才計算 Spearman 等級相關。日期等權，同值取平均名次，常數序列不估計。按日 CSV 提供各組權重、日計數、均值及相關係數。

門檻只控制顯示。自願填答、跨日覆核、工單難度和當值人員組成均可能影響結果。比較時保存匯出日期，待覆核後重算。評分者和提交者未逐人配對，結果只描述群體日變化，不能判定個人狀態或因果。每日評分與以下歷史專項的工單自評分開，不換算、不補值，也不作預測輸入。

### v1.1 歷史專項 · 一個可以實測的問題

**首次填單時被表單攔下的師傅，會否報告更高的費力程度？** 以同一位師傅在不同工單上的差異為主。次要問題是這些訊號在既有工單難度資料之外，能否幫助辨識首次退回。這是研究計畫與可操作原型，尚無現場效果結論。

**適合向導師展示的設計貢獻**　在正常報修流程中，將抽象的「填單吃力」拆成三種可以相互核對的證據。師傅操作留下事件，師傅在抽樣工單上回報自己的感受，維修部照常覆核提供獨立結果。研究者可檢查三者是否一致，也能找出反例。熟手主動改錯可能令重填增加而退回減少。這種反例值得觀察。

### 版本備註

- **行為觀察**以香港日期看真實交接、首次通過率及兩端表單活動。業務日期篩選不會改動已固定的研究資料。
- **因素分析**把操作定義、分布、缺失和首次覆核結果放到同一處。按「填寫受阻」或「反覆修改」即可對照有無該行為時的費力自評。多準則分析只在需要綜合比較時使用。
- **AI 訓練資料**檢查輸入覆蓋、標籤分布及能否按時間驗證。只有研究管理員能從合資格的鎖定快照匯出。保留原有研究協議、敏感度分析和舊連結，入口移到取樣設定或次級檢視。
- 不改服務單狀態、領單、報價或發票流程。沒有新增員工排名、硬性問卷或自動訓練。此版沿用原有資料表，部署不會自動開啟專項研究。

### 測量設計

單位為一張原始工單的首次提交及其首次覆核。以伺服器記錄配對，限對應研究範圍及參與條件。測試、重交、撤回、跨期與未覆核個案分開計數。日常時段、試點和正式樣本不得混在一起。完整定義見 [取樣 SQL](../lib/v1/research-sampling.ts) 與 [觀察轉換](../lib/v1/lab-data.ts)。

| 階段 | 訊號 | 可以回答甚麼 | 解讀界線 |
|---|---|---|---|
| 首次提交前 | 校驗攔截、同一欄位清空再填 | 哪些操作有額外步驟 | 資料更新也會重填。收到部分事件仍可能漏記 |
| 核對節點 | 提示展示、前往、同一節點後續修改 | 提示是否觸達、是否接續修改 | 觸發與展示不同，展示無法證明理解 |
| 提交後、首次覆核前 | 抽樣本人回報費力 1–9、疲勞 1–7 | 操作訊號是否與自評一致 | 兩題分開解讀。暫停可能是現場作業。缺答保留缺失 |
| 辦公室 | 首次退回或通過、通過前修正欄位數 | 是否須師傅重交、辦公室是否代改 | 通過也可能經修正，結果受覆核標準影響 |

費力題以 [Paas 的心理努力研究](https://research.utwente.nl/en/publications/training-strategies-for-attaining-transfer-of-problem-solving-ski-2/) 作為設計參考。這裡的中文用詞及疲勞單題仍需認知訪談和現場效度檢查。不得以時間、點擊或分數診斷個人心理狀態。

### 如何解讀 MCDA

在有核對項且提示展示狀態已知的工單中，比較有展示及未展示兩組。每組使用四項皆有測量的工單。R 為曾受阻比例，F 為曾重填比例，E、T 為費力及疲勞均值。均衡分為 **20R + 20F + 30(E−1)/8 + 30(T−1)/6**。0–100 分，越低表示此組按這套偏好的填單負擔越低。首次退回留作獨立結果。

依 [多準則分析手冊](https://assets.publishing.service.gov.uk/media/5a790545e5274a2acd18b975/1132618.pdf) 的加權思路，另比較重視感受（10/10/40/40）和重視操作（35/35/15/15）。權重是透明的設計假設，沒有經驗校準。兩題及操作指標可能相關，應同時報告原值、缺答、權重改變是否反轉結論。進階檢查保留歷史協議的可用樣本、中位數和組間極差標準化，兩者分數不可混用。

每組至少 5 宗、2 位師傅才顯示綜合分及行為配對的費力均值。這只是介面門檻。當日第 4 張起才可能觸發提示，故相同序號、項目數、核對數及時段可能沒有組間重疊。展示比較只說明關聯，不能據此宣稱提示有效。

### 研究與訓練的下一步

1. 先重演有攔截、無攔截、離線補送、重交及未作答。抽查事件順序、漏記和首次決定。確認審查、告知、參與和保存安排，試點與正式資料分開。參閱[研究部署](research-lab.md#中文)。
2. 用試點估計每人單量、題目回覆率和人內相關，據此模擬所需樣本。預先指定受阻與費力為主問題。可用序位混合模型，師傅設隨機截距，分開人內受阻變化和個人平均受阻比例，考慮工單項目數、時段、當日單序和網絡。用研究快照處理重複觀測，報告區間和缺答敏感度。樣本不足時只做描述。
3. 若下一步要估計提示的因果效果，在適當審查後，於同樣符合條件的任務中隨機分配額外提示，保留必要校驗。記錄分派與實際展示，按分派比較並處理重複觀測。此試驗尚未執行。
4. [候選資料包](../lib/v1/lab-training.ts)每行含提交前輸入與首次退回標籤（退回 1、通過 0）。只用項目數、核對數、攔截數、重填數、活躍時間分組和核對時離線狀態。截頂和分組見 manifest.json，缺失為 null。移除直接識別資料後仍須限制存取。簽核用途及退出處理後才可訓練。
5. 參照 [Datasheets for Datasets](https://arxiv.org/abs/1803.09010) 保存來源、分母、限制和檔案校驗碼。按香港提交日保留最後約兩成日期，依清單移除切點前仍未確知標籤的行。訓練集內擬合前處理，防止[資料洩漏](https://scikit-learn.org/1.1/common_pitfalls.html)。先比較只用項目和核對數的模型與加入操作訊號的模型，報告退回基準率、PR-AUC、校準及分組重疊。單一結果或日期不足時停止模型比較。不以行號、事後自評、覆核者活動或 MCDA 預測。候選包不含人員編號，若要驗證新員工泛化，須在受控研究環境另作分組切分。

## English

### v1.3 Daily handoff burden

**On days with more handoff rework, do technicians also report greater effort filling in forms?** Technicians may answer one item at sign-out, from 1 (very easy) to 5 (very demanding). It measures perceived effort for today's forms. Its validity has yet to be tested and it cannot also measure fatigue independently. Cancel sends nothing. Skipping leaves the score missing and hides the item on this device for the day. The server deduplicates by account and Hong Kong date. The event omits staff and order IDs. A daily lookup key is used for deduplication, so absolute anonymity is not guaranteed.

1. **Which field merits review?** Group original orders by first submission date in Hong Kong. N counts first reviews with known outcomes. R counts orders returned for the field and C counts approved orders edited by the office in that field. Count a given field once per order. Priority equals (aR + bC) / N, using balanced 50/50, return-focused 75/25 and edit-focused 25/75 weights. Higher values warrant closer inspection. Orders may contribute to several fields. Uncoded returns count toward daily returns only.
2. **Is the leader stable?** Vary the weights on identical observations. The profiles express design preferences. See the [multi-criteria analysis manual §6.2.14](https://assets.publishing.service.gov.uk/media/5a790545e5274a2acd18b975/1132618.pdf). The field CSV includes coverage, counts, weights, components and tied ranks.
3. **Do the measures move together?** For each day, count returned and office-edited approved orders once per order and apply the same formula. Means require three responses and a completed day. With at least five days containing both a mean and reviewed orders, calculate descriptive Spearman correlations across equally weighted dates. Average tied ranks and suppress estimates for constant series. The daily CSV includes profile weights, counts, means and correlations.

Thresholds govern display only. Voluntary responses, review delays, task mix and staffing can affect results. Save the export date and recalculate after pending reviews. Respondents and submitters are not individually matched. Comparisons describe group days and cannot establish individual states or causation. Daily ratings stay separate from the historical per-order protocol below and are never imputed, rescaled or used for prediction.

### v1.1 Historical protocol · Research question and contribution

**Does a technician report greater effort on orders where validation interrupted first submission?** Focus on variation within the same technician. A secondary question asks whether interaction signals add predictive information about first-review returns beyond order complexity. This is an instrumented prototype and a study plan. No field effect is claimed.

The design links three sources of evidence during normal work. Interaction events record interruptions, sampled responses capture perceived effort, and the office supplies an independent decision. Divergence is informative. A careful technician might correct an entry more often and receive fewer returns.

### Release notes

- Behavior observation displays daily operations, first-pass yield and activity on both sides in Hong Kong time. Calendar filters leave frozen research samples unchanged.
- Factor analysis connects measured actions, missingness, ratings and review outcomes. Select blocks or refills to compare effort with and without that action. MCDA is a secondary comparison.
- AI training data shows feature coverage, label counts and evaluation readiness. Only research administrators may export eligible frozen samples. Setup and secondary views retain existing protocols, sensitivity checks and bookmarks.
- No change to business approvals, claims, quotations or invoices. The release reuses existing tables. It introduces no employee ranking, mandatory questionnaire, automatic study activation or model fitting.

### Measurement

Pair each original submission with its first office review using server records and study participation rules. Account for tests, repeats, withdrawal, carryover and pending decisions separately. Keep ordinary periods, pilot data and formal samples separate. See [sampling](../lib/v1/research-sampling.ts) and [observation code](../lib/v1/lab-data.ts).

| Point | Measure | Interpretation and limit |
|---|---|---|
| Before first submission | Validation blocks and re-entry after clearing | Extra steps can be legitimate updates. Partial logging may miss events |
| Verification | Display, navigation and edits at the same node | Triggering, display and comprehension are distinct |
| After submission, before review | Sampled mental effort 1–9 and fatigue 1–7 | Keep missing answers missing. Pauses can reflect field work |
| Office review | First return or confirmation and corrected fields before approval | Office corrections can precede a pass. Standards may differ |

[Paas on mental effort](https://research.utwente.nl/en/publications/training-strategies-for-attaining-transfer-of-problem-solving-ski-2/) informs the effort item. Evaluate local wording and the single fatigue item through cognitive interviews and field validation. Avoid individual psychological inference.

### MCDA interpretation

Among eligible orders with known display status and four observed criteria, compare shown and unshown groups. R and F are the proportions with any block or refill. E and T are mean effort and fatigue. The balanced index is **20R + 20F + 30(E−1)/8 + 30(T−1)/6**. Lower values on the 0–100 scale indicate less group burden under the stated preferences. First return is a separate outcome.

Following the [MCDA manual](https://assets.publishing.service.gov.uk/media/5a790545e5274a2acd18b975/1132618.pdf), check experience-heavy (10/10/40/40) and interaction-heavy (35/35/15/15) assumptions. These weights are design choices. Report raw values, correlated criteria, missingness and reversals. Historical advanced analyses retain available cases, medians and group min–max scaling. Their scores are on a different scale.

The five-order and two-technician minimum for each burden estimate and paired effort mean is a display rule. A trigger requires at least the fourth task that day. Check overlap by task sequence, item and flag counts, and time band. Differences cannot establish prompt effects.

### Evaluation plan

1. Replay blocks, clean submissions, offline retries, repeats and skipped responses. Audit order, omissions and decision pairing. Verify review, notice, participation and retention arrangements before collection. See [deployment](research-lab.md#english).
2. Use pilot workload, response rates and within-person correlation to simulate sample requirements. Prespecify effort versus validation as primary. Consider an ordinal mixed model with technician intercepts, within- and between-person blockage terms, complexity, time, daily order and connectivity. Use restricted snapshots to account for repeated observations. Report intervals and missingness sensitivity. Stay descriptive with limited data.
3. To estimate a prompt effect later, consider approved random assignment of additional prompts within eligible cases. Preserve required checks. Log assignment and exposure separately and compare by assignment with repeated observations accounted for. This experiment has not been run.
4. Each [candidate](../lib/v1/lab-training.ts) contains pre-submission item count, flag count, blocks, refills, active time band, offline status and a separate first-review target (returned 1, confirmed 0). The manifest specifies caps and bands. Missing values are null. Direct identifiers are removed. Restrict access and separately verify training authorization and withdrawals.
5. Following [Datasheets for Datasets](https://arxiv.org/abs/1803.09010), retain provenance, denominators, limitations and file checksums. Hold out roughly the last fifth of submission days. Purge earlier lines with uncertain label availability at the cutoff. Fit transformations only on training rows to avoid [leakage](https://scikit-learn.org/1.1/common_pitfalls.html). Compare a baseline using items and flags with added interaction features. Report prevalence, PR-AUC, calibration and cluster overlap. Stop for inadequate days or a single outcome. Keep order, survey responses, reviewer activity and MCDA out of predictors. Evaluate unseen staff separately in the restricted environment because candidates contain no staff keys.
