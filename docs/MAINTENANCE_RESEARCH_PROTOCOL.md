# 维修异常交接：埋点与论文研究方案 · Instrumenting handoff exceptions

[中文](#中文) · [English](#english)

## 中文

## 建议研究问题

有维修业务经验、但没有软件开发背景的管理者，使用按步骤引导的维护助手，能否更快识别需要核查的操作，并在规定时间内交出可供技术人员复查的说明？把贡献放在「把运行证据变成非技术人员能核对并交接的报告」。第一轮检验界面和证据呈现；若两种界面同时改变了 AI 能力，不能把差异归因给界面。

界面对应三个任务：问题清单回答「先看哪项」；单项页面说明「发生了什么、先做什么」；交接页允许补充事实，再复制或下载。证据、分析方法与研究统计按需查看。AI 仅分析所选问题，呈现候选解释和依据。设计参考 HEART 的目标到指标映射，以及人机交互中对能力边界和可解释反馈的建议。

- [HEART 原论文](https://research.google/pubs/measuring-the-user-experience-on-a-large-scale-user-centered-metrics-for-web-applications/)
- [人机 AI 交互指南原论文](https://doi.org/10.1145/3290605.3300233)
- [渐进披露](https://www.nngroup.com/articles/progressive-disclosure/)

## 两类记录，分开使用

**业务运行记录（已有）**：已纳入研究的案件能记录提交、退回、确认、保存、上传和生成文件的结果与耗时。用于找候选现象、挑选研究任务。客户端未能上传的事件可能缺失；慢请求和重复退回不能直接当作故障原因。不要把每条请求当作一位独立参与者。

**参与者任务记录（建议下一阶段新增）**：只在明确启动的研究任务里采集。日常页面使用者不需要操作计时器。首轮可由主持人在试验表中记录，先确认流程能跑通，再实现自动记录。

| 记录时机 | 最小记录 | 用来回答什么 |
| --- | --- | --- |
| 开始任务 | 匿名参与者编号、任务编号、界面条件、顺序、开始时间、版本 | 两种界面是否在可比条件下使用 |
| 首次打开正确问题 | 时间、问题类型 | 找到相关异常花了多久 |
| 主动求助或打开证据 | 事件时间、事件类型 | 卡在哪一步；展开证据不等同于困难 |
| 提交研究任务报告或达到时限 | 结束时间、完成状态 | 是否在时限内交出报告；复制或下载不等于提交 |
| 技术评审 | 报告编号、各项分数、可复查与否 | 报告有没有把事实、依据与推测说清楚 |
| 任务结束后 | 参与者对任务费力程度的评价、主要困难 | 实际使用感受，不能由停留时间代替 |

正式收集前约定参与许可、用途、可访问人员和保存期限。用研究编号连接事件；避免采集键盘输入、客户信息、照片或录屏。若需要原始报告评分，先约定脱敏与保存方式。试运行用模拟案件，不写入真实客户资料。

## 最小可执行实验

1. 选两套不同但难度相近的模拟任务，来自已核实的真实类型，例如提交未成功、同案更新冲突。每套都保留正确事实、证据和足够的干扰项；根因未知就把「证据不足」设为合理答案。
2. 让同一位参与者各用一次旧版和简版。交替安排使用顺序，并轮换任务与界面的配对；给相同证据、说明、时限与 AI 条件。第一轮可两边均关闭 AI，单独评估界面。
3. 两位不知道报告来自哪种界面的技术评审（条件允许时）按预定表评分：现象是否准确、是否引用相关证据、是否给出复查步骤、是否把猜测当成事实。先用样例统一「可复查」标准。
4. 首要指标建议定为「时限内交出可复查报告的比例」。再报告首次定位时间、报告质量、求助和主观费力程度。时限前没有完成的任务保留在结果中，不只分析成功者的平均耗时。试点先看任务、埋点和评分是否可靠；正式样本量再根据预期效应和数据波动决定。

这一研究可以回答「该界面是否帮助非技术人员交接问题」，不能仅凭按钮点击或模拟实验声称公司整体节省了多少维修工时。AI 的单独价值可在第二轮使用相同简版界面，再比较有无 AI 解读。

## 用实际工作数据评估协作改善

工作台的「分析」页提供交接等待、退回重做和改善试点三个固定方向，切换方向不会新建研究或改变原始记录。「成效比較」同时显示两期各自的测量覆盖率；只有两个阶段都有测量、使用同一测量方式和同一难度时才显示差值。这个差值仅用于描述，不作为因果结论。

如果论文主轴是降本增效，建议优先做**维修提交 → 办公室首次复核**这一段。先用系统自带的「维修协作改善」预设，管理员确认案件获得研究许可后纳入。工作人员照常保存、上传、提交、退回、确认，不需要自己选择分析模型或填研究问卷。操作记录按维修师傅端和办公室端归类。管理员可调整今后的采集类型；研究导出分别保留业务交接记录、操作记录、阶段和采集配置版本。

选择一个具体改动，例如提交前缺项提示。改动前案件标为基线期，改动后案件标为改进期。主要指标可用每宗案件从首次提交到首次复核的历时；同步报告尚未看到复核的案件数、退回比例与资料错误，避免因处理更快而牺牲质量。固定观察窗口，并按难度与流程版本比较；有条件时分批引入改动，对照同一时期仍使用原流程的案件。不要把跨夜等待折算成工资；若要估算节约成本，另外抽样记录实际返工时间，再按经确认的成本口径计算。

后台先用统一规则，数据足够时显示企业自己的滚动比较：按提交顺序，以最近十宗有首次复核记录的案件，对照之前最多三十宗；以前少于十宗时不比较。这是探索用的动态基准，不是论文中固定的对照，也不是重训语言模型。正式分析应冻结分组、版本和指标，保存可复算的导出。后续可由人工标记退回原因，积累足够独立案件后按时间分训练与验证集；届时再检验是否值得做本企业预测模型。

## English

> Machine translation for reference. Check the Chinese original for technical terms, thresholds and deployment instructions.

## Suggested issues for study

Managers with maintenance experience but with no software development background, using step-by-step maintenance assistants, can they identify operations that require verification more quickly and hand over instructions for technical review within a specified time frame? (a) The first round of examination interfaces and presentation of evidence; If both interfaces change AI capabilities simultaneously, the difference cannot be attributed to the interface.

The interface corresponded to three tasks: the answer to the list of issues, “which one to look at first”; A single page describes "what happened, what happened first": The handover page allows for additional facts to be copied or downloaded. Evidence, analytical methods and research statistics are available on demand. AI analyses only selected issues, presenting candidate explanations and justifications. Design reference for HEART targets to indicator mapping, and recommendations for feedback on capability boundaries and interpretability in human interaction.

- HEART original paper
- Ambot AI interactive guide original paper
- Progressive disclosure

## Two types of records, separate.

**Operating records (where they exist)**: cases included in the study can record the results and time-consuming results of the submission, return of modifications, confirmation, preservation, uploading and generation of documents. It is used to identify candidate phenomena and to select research tasks. The failure of the client to upload may be missing; Slow requests and repeat returns of modifications cannot be considered as a direct cause of failure. Each request should not be treated as an independent participant.

**Records of participants ' missions (recommended to be added in the next phase)**: collected only in clearly initiated research missions. Daily page users do not need to operate timers. The first round could be recorded by the moderator in the trial form, first confirming that the process is running and then achieving automatic recording.

| Record timing| Minimum Record| It's for what?|
| --- | --- | --- |
| Start the mission.| Anonymous participant number, task number, interface conditions, sequence, start time, version| Whether the two interfaces are used under comparable conditions|
| First time to open the right question| Time, problem type| How long did it take to find the anomaly?|
| Actively seeking help or opening evidence| Event time, type of event| Where's the card? It's not like it's hard to start evidence.|
| Submission of study mission reports or meeting deadlines| End time, state of completion| Whether the report was submitted within the time frame; Copying or downloading is not equal to submitting|
| Technical review| Report number, scores, reviewability| Did the report clarify the facts, the basis and the assumptions?|
| After the mission.| Participants ' assessment of the level of effort, main difficulties| The actual use of feelings cannot be replaced by the time of stay.|

Prior to formal collection, participation permits, uses, visitors and the duration of storage are agreed. Linking events with research numbers; Avoids collecting keyboard input, customer information, photos or videos. If the original report is to be rated, the mode of dissensitization and preservation is to be agreed upon. The test runs the simulation case and does not include real customer information.

## Minimum Executable Experiment

1. Selecting two different but difficult sets of simulation tasks from verified real types, such as unsuccessful submission, and peer update conflicts. Each set retains the correct facts, evidence and sufficient interference items; The lack of evidence is the reason why the lack of knowledge is a reasonable answer.
2. The same participant was given one old and one short version each. (b) The use of rotational arrangements and the rotation of tasks with interface matching; The same evidence, description, time limits and AI conditions are given. The first round can be closed on both sides of AI, with a separate assessment interface.
3. The technical evaluation from which the report came (when conditions permit) was rated according to a pre-defined scale: whether the phenomenon was accurate, whether relevant evidence was cited, whether steps for review were given, and whether speculation was taken as a fact. A model to harmonize the "reversible" standard is used first.
4. The primary indicator is proposed to be "the proportion of reviewable reports submitted within the time frame". Report on the first time, the quality of the reports, the extent of recourse and subjective effort. The tasks that were not completed before the deadline were retained in the outcome, and not only the average time-consuming analysis of the successful. The pilot will first look at the reliability of the mission, the recording of events and the rating; The official sample volume is then determined on the basis of expected effects and data fluctuations.

This study can answer the question of whether the interface facilitates the handover of non-technical personnel and cannot claim that the company as a whole saved up on repair hours by clicking on the button or by simulated experiments alone. The individual value of AI can be used in the second round of the same simplified interface, and then compared with the interpretation of AI.

## Collaboration to assess improvements with actual working data

The "analytical" page of the workstation provides for handover waiting, return modification and improvement of the three fixed directions of the pilot, which do not lead to new studies or changes in the original records. The results of the comparison show the respective measurement coverage of the two issues. The margin is shown only at both stages when measured, using the same measurement method and having the same difficulty. The margin is used only for the description and not as a causal conclusion.

If the main axle of the paper is a reduction efficiency gain, it is recommended that priority be given to **maintenance to be submitted to the Office for the first review**. The first "maintenance collaboration improvement" is foreseen by the system itself, and the administrator confirms that the case was approved for study. Staff members do not have to choose between analytical models and study questionnaires, keeping, uploading, submitting, returning changes and confirming them as they normally do. The operating records are classified by maintenance staff and office end. Administrators can adjust future types of collection; The study produces configuration versions that preserve business handover records, operating records, phases and collections, respectively.

Select a specific change, such as a reminder before submission. The cases prior to the change were marked as baseline periods and the cases subsequent to the change were identified as improvement periods. Key indicators can be used for each case from the time of its first submission to the time of its initial review; Synchronization reports do not yet show the number of cases reviewed, the percentage of corrections returned and information errors, and avoid sacrificing quality by faster processing. Fixed observation windows and comparison of process versions with difficulty; Changes were introduced in batches when conditions so that the original process was still used against cases in the same period. (b) Do not convert overnight waiting to pay; To estimate the cost savings, the actual return time is recorded in a separate sample, which is then calculated at the confirmed cost calibration.

(b) Use the uniform rules as a back-office starting point and display the enterprise ' s own rolling comparison when sufficient data are available: in the order of submission, the most recent 10 cases with a first review record, compared with the previous maximum of 30 cases; Before, less than 10 cases were not compared. This is the dynamic benchmark used for exploration, not a fixed contrast in the paper, nor a model of repeated language. The formal analysis should freeze clusters, versions and indicators and save recalculated export. (a) Subsequent manual tags can be used to return the reasons for the amendment and to accumulate sufficient independent cases for training and validation over time; At that time, the test will be to see if it is worth making a model for the business.
