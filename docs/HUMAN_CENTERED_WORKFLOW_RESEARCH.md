# 人因情境支持的 IMS 工作流改善：研究與產品設計 · Human factors in maintenance workflows

[中文](#中文) · [English](#english)

## 中文

日期：2026-11-10。狀態：研究原型與可檢驗假設；未證明能減少工傷或已產生投資回報。

## 1. 要回答的問題

當維修師傅與辦公室在同一 IMS 中反覆補填、等待或提交失敗，管理者如何更快分辨工具問題、任務要求與現場處境，並選擇有用且不增加負擔的改進？

擬議研究題目：**情境證據能否幫助非技術管理者更準確、有效率地改善企業工作流？一項人機協作的 IMS 現場研究。**

主張不是「從滑鼠軌跡讀取心理狀態」，而是「可觀察現象與候選原因分層，人工補足情境，AI 整理可追溯建議，再驗證改動」。此組合是待做文獻比較與實驗驗證的研究貢獻，不能先宣稱全球首創。

## 2. 理論依據如何變成產品

| 依據 | 本系統的具體實現 | 不能推出的結論 |
| --- | --- | --- |
| HSE 人因與 performance influencing factors | 用工具、任務、環境、組織、人員分類核查線索；區分操作失誤與可能的促成條件 | 重試多不代表能力差；停留久不代表疲勞 |
| SEIPS 工作系統觀點 | 分開記錄人、任務、工具、環境與組織協作，並允許多因素重疊 | SEIPS 起源於醫療場景，本研究是遷移應用；不能聲稱已在機電維修驗證 |
| 人與 AI 互動指南 | 說清楚資料來源、限制；人能拒絕建議、核對證據；保存版本 | 不把 AI 推測變成已確定原因，不自動發布修改 |
| 工作負擔測量 | 首版可選填單題 1–5「填寫有多費力」，未知保持空白 | 此單題不是 NASA-TLX，不是疲勞量表，不應用來診斷健康或評定工作資格 |
| PDCA／受控迭代 | 每次只試一個可撤回的變更，記錄版本、基線與效果 | 前後均值下降不能直接證明因果或節省費用 |

參考原始資料：

- HSE, [Managing human failures](https://www.hse.gov.uk/humanfactors/topics/humanfail.htm)。用於區分 slips、lapses、mistakes 及促成因素。
- HSE, [Fatigue](https://www.hse.gov.uk/humanfactors/topics/fatigue.htm)。支持疲勞值得關注，但不提供由本系統點擊資料診斷疲勞的依據。
- Holden et al. (2013), [SEIPS 2.0](https://pmc.ncbi.nlm.nih.gov/articles/PMC3835697/)。提供工作系統分析架構。
- NASA, [Task Load Index](https://www.nasa.gov/human-systems-integration-division/nasa-task-load-index-tlx/)。正式評估可選用完整工具；需固定版本、語言及計分程序，不能用自訂單題替代。
- Amershi et al. (2019), [Guidelines for Human-AI Interaction](https://www.microsoft.com/en-us/research/project/guidelines-for-human-ai-interaction/)。支持能力說明、糾正與使用者控制。

## 3. 修正原始構想中尚無依據的部分

- 觸控偏差、重試和反應時間受手套、螢幕、網絡、任務難度、熟悉度等混雜因素影響。沒有獨立參照與驗證前，只能作為互動困難線索。
- 不採用「7±2 在惡劣環境固定縮成 3±1」作為規則。步驟數量以任務分析和實測可用性決定。
- 長按、拖動或圖形題不等於恢復警覺或強制切換到 System 2；它們可能增加操作成本、排斥動作受限者，或變成習慣性通關。
- 不使用心理能量槽、安全分數、受傷概率；不預設黃黑動效、強震動或語音一定更安全。先做可讀性、可及性與打斷負擔測試。
- 不把施工程序做成只能看下一步的「盲盒」。任何後續簡化模式必須保留進度、必要上下文、返回查看和人工退出；安全 SOP 由公司專業人員管理。
- 不在高空、帶電或其他危險作業期間誘導填問卷、閉眼休息、玩確認遊戲。研究回報安排於安全完成作業後。

## 4. 首版 UX：打開就能知道下一步

沿用淺灰背景、白色卡片、深色操作按鈕、橙棕色導航重點。一般資訊為中性色，只有明確提出安全跟進才以紅色強調。紅色不代表模型已診斷風險。

首頁只有三個路徑：

1. **流程哪裡卡住？** 系統記錄定位請求失敗、版本衝突、等待與退回。空資料不顯示成功率或虛構圖表。
2. **當時發生什麼？** 管理員在取得相應許可後，代錄本人自願回報或研究者的現場觀察。選案件、角色、步驟、來源和有限情境選項，不用寫新實驗。
3. **改了有沒有更好？** 查看同方法、相近難度的人工時間與錯漏；AI 建議不能當作實施結果。

「現場因素」顯示來源覆蓋和因素長條圖。點一項才顯示一個改善候選、驗證方法與下載試行建議。沒有層層折疊說明。

管理報告新增「減輕操作負擔」，用同一批核查彙總生成簡短報告。人可選其他管理方向。報告出錯、未配置或額度用完時，統計與規則建議仍可看。

## 5. 資料與算法：首版確實做了甚麼

### A. 自動系統證據

保留原有已納入案件的角色、步驟、成功／錯誤類型、客戶端耗時、版本與業務流轉。只代表軟體操作，不代表現場全部工作、注意力、肌肉控制或認知狀態。未納入案件不因此次更新而開始收集。

### B. 經許可的人工情境

新增受管理員權限保護的情境核查：研究案件、角色、步驟、來源、多選因素、自願費力程度、安全跟進回報、同意記錄、業務版本及規則版本。沒有姓名、觸控軌跡、鏡頭、麥克風、精確位置或生理訊號的新收集。

疲勞感、時間壓力與費力程度只能是當事人自願回報；觀察者不能代猜。首次使用需確認同意範圍涵蓋此類情境和 AI 彙總分析，拒絕不影響業務使用。

記錄採追加方式，保留修正歷史。首頁統計按「案件×角色×步驟」取最新核查，以免反覆修正膨脹樣本量；因素可多選，總數不能加成百分比。這個統計單位既不是獨立員工，也不是所有事故次數。原始歷史可匯出，匯出移除案件內部 ID、同意編號及管理員身份；代碼化資料仍非保證匿名，不能直接公開。

安全跟進欄位只記錄有人提出需要跟進，不是自動報警，沒有值不能顯示「安全」。即時問題仍須走公司現場通報程序。

### C. 分析與 AI 的邊界

1. 確定性規則計數與分類，不由 LLM 算統計。
2. 顯示資料缺口，不能把 null 當 0；未知原因保持未知。
3. 為各因素提供預設可檢驗建議，例如打斷對應恢復填寫位置、網絡對應斷線恢復測試。
4. Qwen 僅按所選方向讀取彙總指標，回傳現象、建議與驗證方式，引用有效指標 ID。情境明細和主觀負擔分值不放入此提示。
5. 模型與提示版本、資料快照和用量沿用原有紀錄。人因核查不等於模型訓練標籤；人工確認不是獨立 ground truth。

本版沒有實施：隱式疲勞識別、個人健康預測、工人端自動變換介面、模型在線自訓練、自動修改程式或安全 SOP。這些不能因為有 AI 報告就宣稱已完成。

## 6. 論文的主線與可執行實驗

### 先研究「幫助分析的人」，再驗證工人介面

主研究問題：加入情境核查和可追溯 AI 建議，是否改善非技術維護者的問題定位與決策？

可先在合成案例做受控比較，避免以真實危險工作製造條件：

| 條件 | 參與者看到甚麼 | 要拆分的作用 |
| --- | --- | --- |
| A | 操作日志＋基礎統計 | 現有分析方式 |
| B | 同一類日志＋情境核查＋AI 建議與引用 | 整套輔助方式的價值 |

使用難度配對但內容不同的案例，平衡順序、安排相同訓練；不要讓同一人連續看到同一案例的兩個版本而直接比較時間。由獨立專業評審預先標出合理因素、仍未知的部分和不可採用的建議，評審不看條件標籤。記錄分歧而非硬造唯一答案。

預註冊一個主要終點：**正確識別需優先核查之問題的比例**。次要終點只保留：完成排查的人工時間、使用者主觀負擔。共三個指標，全部需事先定義分母和評分規則。錯誤歸因與拒絕建議可作訪談材料，不再增加一堆主要假設。

這個兩條件設計只估計整套輔助方式的效果，無法分離 AI 和情境資料各自的貢獻。後續有資源才加「情境＋規則、無 AI」作第三條件；第一輪不做。

管理員很少時，先做探索性可用性研究，不能把多宗案例當作大量獨立參與者。估計效應量與不確定區間；分析需考慮同一人、同一案例類型和順序效應。是否使用混合效應模型，應依可識別性與資料量決定，不能用複雜模型彌補沒有足夠獨立樣本。

### 再做單樓盤現場可行性驗證

預計少於十名師傅、少於五名辦公室人員：先記錄當前流程，再選一個可撤回的軟體改動，例如「被打斷後恢復填寫位置」。不主動誘發疲勞，不剝奪休息，不在安全關鍵工作做危險分組。

記錄難度、角色、時間段、網絡條件、版本、缺失與退出。保持資料品質及必要覆核不下降。前後比較只能作初步證據；同期工作量、熟悉效應、選樣與回報意願都可能影響結果。

若需正式負擔測量，使用合適語言與程序的完整 NASA-TLX，另行研究審批與計分，不和首版單題混用。不從這個小樣本估計工傷下降或保險成本節省。

## 7. 自適應不是不受控的自動學習

第一階段：通用的透明規則＋情境核查，收集哪些建議被接受、拒絕或撤回的理由。

第二階段：累積資料後，按相近角色、步驟與任務難度建立企業內的基線，只調整「哪些案件先值得檢查」，不輸出疲勞診斷。時間切分留出未來資料做評估，保留原規則作對照。閾值調整需要版本、驗證與回退。

第三階段：只有在有足夠、獨立標註且獲許可的資料後，再評估簡單可解釋的統計模型是否優於規則。不必先訓練專門大模型。標籤來自可信評審和實際效果，不可讓 AI 自己的報告反覆當正確答案。

後續工人端輔助需明示可選，例如「大字填寫」「恢復進度」；顯示為何提供、能立即退出、保持布局穩定。不改安全檢查和施工步驟。若要自動切換，先驗證誤觸發、退出率、資料品質和認知負擔，且將它視為新的實驗處置。

## 8. 企業價值如何計算

可以測量：管理員診斷時間、雙方整理及覆核時間、資料錯漏、合理／不合理退回、修復後復發、資料恢復成功率。等待歷時要與人工分鐘分開。

在確認資料可比、取得實際人工成本之後，才可作情境估算：

> 每月潛在淨收益 = 可歸因的人工分鐘減少 × 適用人工成本／分鐘 × 案件量 − 培訓、分析、維護及基礎設施成本。

這是模型估算而非已實現節省；應提供低／中／高假設並披露不確定性。工傷、保險、停工成本另需真實長期資料與獨立因果分析，不能套用這個公式虛構結果。

## 9. 實施與研究檢查

- 研究管理員獨立授權，不能僅靠隱藏連結保護資料；新表啟用 RLS，不向普通員工提供研究讀寫。
- 新收集只對已納入案件、仍在收集中的研究生效；新增情境需額外確認同意範圍與記錄編號。
- 正式收集前確定資料保留期限、撤回與刪除程序、誰可查看以及研究倫理審批；現有界面不等於倫理批准。
- 上線驗證：無資料狀態、不同來源限制、失敗保留輸入、刷新持久化、修正不重複計數、手機顯示、越權拒絕、匯出最小化、AI 無額度降級。
- 變更採 Git commit、資料庫追加遷移及部署版本；回退 UI 不刪研究歷史。

## English

> Machine translation for reference. Check the Chinese original for technical terms, thresholds and deployment instructions.

Date: 2026-11-10. Status: study of prototypes and testable assumptions; There has been no evidence of a reduction in injuries at work or a return on investment.

## 1. Questions to answer

How can managers more quickly distinguish between tools, mission requirements and the situation on the ground and choose useful and burden-free improvements when maintenance staff are repeatedly filled, waiting or failed to submit in the same IMS as the Office?

Proposed research topic: **Case evidence will help non-technical managers to improve business flow more accurately and efficiently? An IMS field study of human collaboration. **

The idea is not to "read the psychological state from the mouse track" but to "segregate observable phenomena from candidate causes, artificially fill the situation, AI collate retroactive recommendations and verify changes." This combination is a research contribution to be compared and tested in literature and cannot be the first to claim global pioneers.

## 2. How the theoretical basis becomes a product

| Basis| Specificization of the system| The Unworkable Conclusion|
| --- | --- | --- |
| HSE personal influencing facts| Verification trails using tools, tasks, environment, organization, personnel classification; Distinguishing between operational errors and possible enabling conditions| Re-testing does not mean that capacity is poor; Staying long doesn't mean weary.|
| SEIPS Worksystem Perspective| Separate records of people, tasks, tools, environment and organization, and allow multiple factors to overlap| SEIPS originated from a medical scene and the study was a migration application; We can't claim to have been certified for electromechanical maintenance.|
| Guidelines for People to AI Interaction| Clear information sources, limitations; (b) The ability of a person to refuse advice and to verify evidence; Save Version| Do not convert AI presumptions into established reasons, and do not automatically publish changes|
| Workload measurement| First edition of the optional list, 1-5 "How hard it is to fill in," unknown blank.| This is not a NASA-TLX, not a fatigue score, and should not be used to diagnose health or to evaluate job qualifications|
| PDCA/controlled iteration| Only one revocable change at each time, record version, baseline and effect| The decline in the average value does not directly support the causality or cost savings|

References:

- HSE, Managing human failures。 To distinguish between slips, lapses, mistakes and contributing factors.
- HSE, Fatigue。 Supporting fatigue is a concern, but does not provide a basis for the system to access information to diagnose fatigue.
- Holden et al. (2013), SEIPS 2.0。 Provide a working system analysis structure.
- NASA, Task Load Index。 (b) The full tools available for formal assessment; A fixed version, language and scoring procedure are required and cannot be replaced by a self-ordered title.
- Amershi et al. (2019), Guidelines for Human-AI Interaction。 Support capability description, correction and user control.

## 3. Amendment of the unsupported elements of the original concept

- Touch deviations, re-testing and reaction times are influenced by a mix of gloves, screens, networks, mission difficulty, familiarity, etc. Without independent reference and validation, it serves only as an interactive and difficult thread.
- The rule is not "7 ±2 fixed to 3 ±1" in bad circumstances. The number of steps is determined by mission analysis and realistic availability.
- Long presses, drags or graphics do not restore vigilance or force switch to System 2; They may increase operational costs, exclude people from movement restrictions, or become customary customs clearances.
- (a) Refrain from the use of psychoenergy tanks, safety scores, probability of injury; There is no certainty that yellow- and black-activated, vibrating or voice-based speech will be safer. Readability, accessibility and burden-brokering tests are first performed.
- It is not a construction program that can only be used as the next blind box. Any subsequent simplified model must retain progress, necessary context, return viewing and manual exit; SOP is managed by company professionals.
- Do not induce questionnaire filling, closed eyes rest, and play validation games during high altitude, electrical or other hazardous operations. The return on the study is arranged after the safe completion of the operation.

## 4. First edition UX: Open to know the next step

Use light grey background, white cards, dark-colour operating buttons, orange brown navigation focus. The general message is neutral, and only explicit security follow-up is highlighted in red. The red does not represent a diagnosis of risk.

There are only three paths to the front page:

1. **Where's the process stuck?**The system records failure of location requests, conflicting versions, waiting for and returning changes. Empty information does not show success rates or fictional charts.
2. **What happened at the time?**Administrator, with the appropriate permission, recorded his own voluntary return or on-site observations by researchers. Selection of cases, roles, steps, sources and limited situation options, without writing new experiments.
3. **Is it better to change it?**See how difficult it is, how difficult it is to work and what it is wrong; AI recommendations cannot be considered as an outcome of implementation.

The "field factor" shows a long list of sources and factors. A pilot proposal to improve candidate, validation method and download is shown only on a point basis. No layers folded.

The management report adds a new "reduced operational burden" and produces short reports using the same verification summary. People can choose other management directions. Statistical and rules recommendations are still visible when there is an error in the report, when not configured or when the amount is exhausted.

## 5. Information and algorithms: What did the first edition do?

### A. Evidence of automated systems

Retain roles, steps, types of success/mistakes, client time, version and business flow as they were included in the case. It represents only software operations and does not represent all work, attention, muscle control or cognitive status on the ground. The non-inclusion of cases did not lead to the start of the collection.

### B. Licensing of artificial situations

Add new situational verifications protected by administrator authority: research cases, roles, steps, sources, multiple selection factors, degree of voluntary effort, return on security follow-up, consent records, business version and version of the rules. No new collections of names, tactile tracks, lenses, microphones, precise locations or biological signals.

(b) The sense of fatigue, time pressure and effort can only be the voluntary return of the person concerned; Observers cannot guess. The first use requires confirmation that the consent scope covers such situations and AI summary analysis and refuses to affect operational use.

Record the additions and keep the history of the amendment. The first page shows the latest verification by the "Case x Role x Step" to avoid repeated revisions to the swelling sample volume. The factors are multiple and the total cannot be added as a percentage. This statistical unit is neither an independent employee nor the number of accidents. Original history can be remitted to remove the internal ID of the case, the consent number and the administrator ' s identity; The coded information is still not guaranteed to be anonymous and cannot be directly disclosed.

The security follow-up column only records that the need for follow-up has been raised, that it is not automatic, and that it is not of any value to show " safety". Immediate problems still require on-site notification procedures for companies.

### C. Analysis of the boundaries with AI

1. The definitive rule count and classification is not counted by LLM.
2. Shows the data gap, and does not allow the Null to be zero; Unknown cause remains unknown.
3. Pre-set testable recommendations are provided for each factor, such as interrupting the corresponding restoration location, and the network circuit recovery test.
4. Qwen only reads aggregated indicators in the selected direction, returns phenomena, suggestions and validations, citing valid indicators ID. The situational details and subjective burden-sharing are not included in this reminder.
5. Models and alert versions, snapshots of information and usages are maintained as previously recorded. (a) People are not trained in model labels because of verification; Artificial confirmation is not independent ground truth.

This version was not implemented: hidden fatigue recognition, personal health predictions, worker-end automatic transformation interfaces, model online self-training, automatic modification program or SOP. These cannot be declared completed by having an AI report.

## 6. Main lines of the papers and enforceable experiments

### First, we'll study the person who helped with the analysis, then we'll verify the worker interface.

Main research issues: Are there any improvements in the location and decision-making of non-technical defenders by incorporating situational verification and retroactive AI recommendations?

Controlled comparisons can be made in synthetic cases, avoiding the creation of conditions for real and dangerous work:

| Conditions| What did the participants see?| The function to be divided.|
| --- | --- | --- |
| A | Operating log + basic statistics| Existing analytical modalities|
| B | The same logs + situation verification + AI recommendations and references| Value of the package of aids|

(b) Use of difficult pairs of cases with different content, balancing the order and scheduling of the same training; The same person should not be allowed to see two versions of the same case in succession and compare the time directly. An independent professional evaluation pre-specifies reasonable factors, unsure parts and unworkable recommendations, and does not look at conditions labels. It's not the only answer to record differences, it's the only answer.

One major end point for pre-registration:**Percentage of issues requiring priority verification correctly identified**. The secondary endpoints are reserved only for manual time to complete the screening, and the subjective burden on the user. A total of three indicators, all of which require prior definition of denominator and scoring rules. Error attribution and rejection of recommendations can be used as interview material without adding a host of key assumptions.

The design of these two conditions only estimates the effects of the support package and cannot separate the respective contributions of AI and situational information. After all, there are resources to add the "Situation+Rules, No AI" as the third condition. Don't do it in the first round.

Very few managers do exploratory usability studies, and many cases cannot be considered as a large number of independent participants. (b) The estimated amount of effect and uncertainty; The analysis needs to take into account the same person, the same type of case and the sequential effect. Whether or not to use a hybrid effect model should be determined by the degree of identifier and amount of information, and complex models cannot be used to compensate for the lack of sufficiently independent samples.

### Then we'll do a single-bedroom proof of viability.

It is expected that fewer than ten technicians and less than five office staff will be able to record the current process and select a reversible software change, such as "to be interrupted and returned to the filling position". Do not proactively induce fatigue, do not deny rest and do not make hazard groups for critical security work.

Recording difficulties, roles, time periods, network conditions, versions, missing and exits. Maintaining the quality of the information and the necessary clearances do not decline. Only prima facie evidence can be used for back-to-back comparisons; The workload, familiarization effects, sampling and willingness to pay back during the same period may affect the outcome.

If a formal burden measure is required, the full text of the NASA-TLX is used in the appropriate language and procedure, with separate studies of approval and scores, and not mixed with the first version of the list. No reduction in injuries or savings in insurance costs are estimated from this small sample.

## 7. Self-adaptation is not uncontrolled auto-learning

Phase I: generic transparency rules + situational verification, collection of reasons for acceptance, rejection or withdrawal of recommendations.

Phase II: Once the data is accumulated, the baseline within the enterprise will be established according to comparable roles, steps and mission difficulties, with only " those cases that are worth examining first" adjusted to do not produce fatigue diagnosis. Time-scatters allow for future information to be assessed and the original rule to be contrasted. The threshold adjustment requires a version, validation and regression.

Phase III: Assesses whether simple and interpretable statistical models are superior to rules only after sufficient, independent and licensed information is available. There is no need to train specialized mega-models. The labels come from credible evaluations and practical effects, and AI ' s own report cannot be repeated as the correct answer.

Follow-up worker support needs to be explicitly optional, such as "reduce " , "recovering progress " . This is why it is available, can exit immediately, and can stabilize the layout. No changes to security checks and construction steps. For automatic switching, the error trigger, exit rate, quality of information and cognitive burden are verified and considered as a new experimental disposal.

## 8. How the value of the enterprise is calculated

It can be measured: time of diagnosis by the administrator, time of preparation and review by the parties, missing information, reasonable/unreasonable return of modifications, recovery of recovery of information, success rate. The waiting period is separated from the manual minutes.

Only when the information is comparable and actual labour costs are obtained can the situation be estimated:

> Potential net monthly gains = attributable reduction in manual minutes x application of manual cost/min x caseload − training, analysis, maintenance and infrastructure costs.

This is a model estimate rather than a realized saving; Low/medium/high assumptions should be provided and uncertainties disclosed. In addition, real long-term information and independent causal analysis are required for work injuries, insurance, and cut-off costs, which cannot be applied to the fictional results of this formula.

## 9. Implementation and research inspections

- Research managers are independently authorized to protect information by hiding links alone; The new table is enabled by RLS, which does not provide research and writing to ordinary staff.
- The new collection is only effective for studies that have been included in the case and are still being collected; Additional confirmation of consent and record number is required for the new situation.
- (b) Establish the duration of the data retention, the procedure for withdrawal and deletion, who can see it and the ethical approval of research prior to formal collection; The current interface is not the same as ethical approval.
- Up-line verification: no information status, different source limits, failed retention of input, refreshing and permanence, correction of non-repeat count, cell phone display, ultra vires refusal, minimization of remittances, AI without a nominal downgrading.
- Change the Git community, additional migration and deployment of the database; UI doesn't delete history.
