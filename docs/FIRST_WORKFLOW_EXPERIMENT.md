# 第一輪小實驗：AI 輔助能否讓問題排查更輕鬆？ · First experiment on AI-assisted troubleshooting

[中文](#中文) · [English](#english)

## 中文

版本：2026-11-10。這是可行性研究方案，不是已得到的研究結果。

## 只研究一件事

讓非技術人員查看維修系統的問題，判斷「先查哪裡、下一步做甚麼」。看新的工作台有沒有幫助。

不研究疲勞診斷，不測受傷概率，也不讓系統自動改現場作業。

## 只比較兩種方式

| A：原來方式 | B：輔助方式 |
| --- | --- |
| 看操作記錄與基本統計 | 看記錄、簡短現場情況和 AI 整理的建議 |

先準備六個安全的模擬案例，配成三對相近難度的任務，例如提交超時、缺漏反覆退回、被打斷後漏填。由懂業務與軟體的人先核查每題有哪些合理答案；證據不足也可以是正確答案。

每位參與者用 A 看三題、B 看另外三題。同一題只看一次；不同人交換題組和先後順序，避免只是第二次更熟悉。不需要讓師傅做額外維修，也不能刻意讓人疲勞或接觸危險條件。

## 只記三個指標

1. **有沒有找對問題**：由不知使用哪種方式的評審按事先規則判分。這是主要指標。
2. **用了多久**：從題目呈現到提交判斷的排查時間；記錄計時方式。
3. **覺得多費力**：每種方式完成後問一次 1–5 分。這是自訂主觀題，不能叫疲勞量表或 NASA-TLX。

沒做完、判錯和沒回答都保留。不要只留下成功案例。

## 師傅與辦公室要做甚麼

正常使用維修系統即可。獲研究許可的案件會記錄軟體操作；必要時在安全完成工作後，自願補充「剛才是否被打斷、提示是否不清楚」。不要求他們選模型或建立實驗。

正式測工作台時，邀請少量辦公室或其他非技術同事做上述看題任務。維修師傅提供的情境可用於構造去識別化案例，不必同時承擔另一套實驗。

## 你在後台怎樣做

1. 「研究設定」加入已有同意的案件。
2. 「現場因素」用有限選項記錄情況；不知道就選「尚未查明」。
3. 「管理報告 → 減輕操作負擔」讓 AI 整理候選建議，核對其依據。
4. 匯出研究資料，另用一張表記錄題目、A/B、先後順序、判分、排查秒數及費力程度。當前後台未自動完成實驗分組、看題計時或獨立評審。

如果後續要試一個實際 UI 改動，只選一項，例如恢復被打斷前的填寫位置。記錄實施版本，再用「成效比較」看相近任務；不要一次更改字號、配色、流程和提醒。

## 最後可以說甚麼

先看每位參與者在 A/B 下的差異，再看整體；同一人的多道題不是多名獨立參與者。人數很少時，報告個體差異與可行性，不宣稱已證明適用所有企業。

這一輪估計的是「情境＋AI 工作台」的整體效果，不能單獨歸因於 AI。只有測得人工時間變化、合理對照和實際成本後，才能估算潛在節省；不能宣稱已減少工傷或保險費用。

正式開始前，與導師確認研究審批、同意方式、資料保留與撤回安排。先用合成資料試跑，不自動把現有員工當作受試者。

## English

> Machine translation for reference. Check the Chinese original for technical terms, thresholds and deployment instructions.

Version: 2026-11-10. This is a feasibility study programme and not the results of the research already undertaken.

## Just one thing.

In addition, it is not possible to find out where to start, what to do next, but also what to do. See if the new workstation helps.

The system does not study fatigue diagnosis, does not predict the probability of injury, and does not automatically change the system to an on-site operation.

## Only two ways to compare.

| A: The original approach| B: Auxiliary approach|
| --- | --- |
| Look at the operating records and basic statistics.| Read the records, short live situations, and AI's suggestions.|

Six safe simulations were prepared, combined with three pairs of tasks of comparable difficulty, such as the submission of time overruns, the recurrence of omissions and corrections, and interruptions and omissions. (a) Check the reasonable answers to each question first by those who know business and software; Insufficient evidence can also be the correct answer.

Each participant used A to see three questions, B to see three more questions. One reading of the same subject only once; The exchange of subject groups and sequences between different people avoids being only a second time more familiar. There is no need for additional maintenance by the technician, nor is there any deliberate fatigue or exposure to dangerous conditions.

## Just three indicators.

1. **Is there a question to be asked**: the evaluation of which method is not known is based on the prior rule. This is the main indicator.
2. **How long has it been? **: the time between presentation of the subject and submission of judgement; Record the timing.
3. **It's too hard to ask **: one to five minutes after each of the modes has been completed. It's a subjective question. It can't be called fatigue scoring or NASA-TLX.

The failure to complete, miscalculation and failure to answer are reserved. Let's not just leave a case of success.

## What's the technician and the office gonna do?

Normal use of maintenance systems is sufficient. The software operation is recorded in cases where research permission is granted; If necessary, after the safe completion of the work, the voluntary addition "is it interrupted just now or is it not clear whether the hints are clear?" They are not required to choose models or create experiments.

A small number of offices or other unskilled colleagues are invited to perform the above-mentioned task at official workshops. The situation of the maintenance staff can be used to construct a de-identification case without having to undertake another set of experiments at the same time.

## What did you do backstage?

1. "Study Design" to add cases that have already been agreed.
2. The "on-site factor" is recorded using a limited option. I don't know what I'm talking about, but I don't think it's yet to be identified.
3. "Managing the report reduces the operational burden" allows AI to collate the candidate proposal and check its basis.
4. Remittance of research material and use of a table to record the title, A/B, sequence, fraction, number of seconds and effort. Experimental clusters, problem-timers or independent reviews are not automatically completed at the current backstage.

If a practical UI change is to be followed, select only one item, for example, to restore the filling position before the interruption. Recording the implementation version, and seeing the tasks closer to them with a `comparison of results'; Do not change a word, colour, process and alarm at a time.

## What can I say at last?

First, look at the differences under A/B for each participant, then at the whole; The multiple issues of the same person are not many independent participants. When the number is small, individual differences and feasibility are reported, and there is no claim that all enterprises have been shown to be applicable.

This round is estimated to be the overall effect of the Situation+AI Workstation and cannot be attributed to AI alone. Potential savings can only be estimated if changes in labour time, reasonable comparisons and actual costs are measured; It cannot be claimed that the costs of work injury or insurance have been reduced.

Prior to the official launch, the arrangements for the approval, approval, retention and withdrawal of the research were confirmed with the mentors. Tests with composites do not automatically treat existing staff as candidates.
