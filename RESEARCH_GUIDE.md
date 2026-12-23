# 私人研究工作台与实验操作 · Research workspace and experiment guide

[中文](#中文) · [English](#english)

## 中文

## 入口和权限

直接打开 `/research`，用你的独享账号在专属登录表单登录。也支持业务网站同一分页已有的登录。普通业务导航没有研究入口。所有研究 API 都调用 getStaff 验证有效员工，再校验服务端 `RESEARCH_ADMIN_PHONE`，经理角色也不能自动取得权限。未配置时拒绝所有人。不要把管理员账号借给被试。

部署前运行现有数据库迁移命令，新增迁移 `007_research.sql` 只添加研究表，不改写业务记录。在服务器私密环境变量中配置 `RESEARCH_ADMIN_PHONE` 为授权手机号的完整 +852 格式；本地使用 `.env.local`，Cloudflare 使用 Wrangler secret。不要把密码写进文档或 Git。

## 研究工作台 2.0

在 `/research` 的「概覽」切换业务概览与自愿研究总览。业务日期和回看时段仅作用于业务监测，研究分析按方案与快照统计。进入「研究實驗室」管理方案、参与、样本质量和原有取样时间表。选择「統計與決策」检查分组数据、工人聚类不确定性及 MCDA。试点显示组与未显示组仅用于观察，不能据此推荐策略。切换栏目保留快照，导出前在「數據與報告」核对快照编号与截止时间。

### 历史样本

从「數據與報告」打开「歷史樣本與演示」。旧地址 `/research/lab` 和历史书签仍可使用。首次部署前执行数据库迁移并核对导出审计表。

- 选择「模擬數據」检查 30 次提交，其中排除 6 次，待覆核 2 宗，已覆核 22 宗，首次退回 5 宗（22.7%）。演示只在页面内生成，不写数据库，也不可导出。
- 在原工作台结束并锁定取样，再进入研究中心选择快照。已锁定的 `first-review-v1` 样本用于内部描述分析。分组来自分配记录，未知分组单列。旧数据无法验证实际展示、响应或新研究参与资格。请勿据此作因果推断或启动新研究采集。
- 「匯出研究檔案 ZIP」从服务器重新读取指定锁定快照。解压后运行 `sha256sum -c checksums.sha256` 校验文件，运行 `python3 describe.py` 复核分母、退回率及中位数。化名只在当前快照内有效。服务器记录管理员、生成时间、取样编号和观测表校验值。

## 已实现的测量范围

- 创建实验：先写研究问题、比较条件、主要指标和改进内容；开始后才能纳入案件；封存后不能追加观测。
- 用 CT-MNA 编号主动纳入案件，确认许可记录，标记基线／改进期和预先评定的难度。当前分组是手工记录，**没有随机分配**。
- 纳入后的成功业务事件来自现有审计，不收集键盘、摄像头或隐藏的连续监控。历史事件不追溯计入，旧案件不等于完整过程。
- 双方人工分钟由观察者计时或人员回报填入。空值表示未知，不是零。已知只花零分钟才能填 0。实际维修劳动、排队和系统等待应另行记录在观测说明，不可把页面打开时长当成人工成本。
- 每次修正追加观察版本，界面统计使用最新版本；导出保留全部版本。正式分析时按每个案件最新 observation 选取，不可把修订版本当新案件。
- 记录失败、未完成、独立质量评分与人工原因。没有自动生产力评分、自动因果推断或自动学习。
- 数据匯出包含研究别名、分组、观测数值、版本、AI 分类与模型版本，以及研究内稳定的人员代号和事件时间线；不导出姓名、手机号、地址或自由文本。时间线会在不同观察版本重复，分析时按案件去重。研究数据仍需保密，化名不等于无法识别。

## AI

研究工作台顶部的「AI 改善助手」读取当前日期范围的汇总指标，生成一项改进及验收建议。维护表单在 B 期显示可离线使用的规则提示。云端使用 Cloudflare Workers AI 的 `@cf/qwen/qwen3.8-27b`，是 Cloudflare 为即将下架的 Qwen3 30B 推荐的替代模型。核实账户免费计划后，通过 Wrangler secret 配置 `RESEARCH_AI_ENABLED=1`。如需在本地 Node 环境调用同一个模型，在服务器端环境文件中配置 `RESEARCH_AI_ENABLED=1`、`RESEARCH_AI_CLOUDFLARE_ACCOUNT_ID` 和具有 Workers AI 权限的 `RESEARCH_AI_CLOUDFLARE_API_TOKEN`，然后重启。凭据不进入网页或版本库。

每份观察可由管理员主动点击分析，先确认文字已经脱敏并允许处理。只发送这份观察的 evidence 字段，不发送人员身份、客户资料、照片、人工分类或质量参考答案。模型只分类返工原因，并引用输入原文；服务端校验分类枚举与引用是否存在，**引用存在不证明推断正确**。无证据可输出 unknown。保存模型名、提示词版本、输入哈希和结果。同一观察成功分析后复用结果；修正证据需要新增观察版本。

应用每天最多 100 次请求尝试（UTC 00:00，香港 08:00 重设），失败也计数，无自动重试、无付费模型回退。Cloudflare Free 账户的免费额度是全账户共享；服务商可能先限流或耗尽额度，因此 100 次是应用上限而非可用量保证。按官方当前价，2000 输入 token + 500 输出 token 约 24.49 neurons；10000 neurons 理论约408次，但输入长度、推理输出、其他调用与限制都会改变结果。不要在正式实验中途换模型或提示版本。

目前模型只处理文字，属于文本证据分析，不能写成已实现图片多模态研究或持续训练。

## 一次可执行的预试

1. 建立“合成资料演练”实验；用测试案件验证纳入、时间线、观测、AI、重新登录后读取、导出。演练与正式资料分开。
2. 与公司和导师确定：研究仅看资料交接，员工知情并可拒绝；明确数据保留和撤回流程，完成机构需要的研究审批。管理界面隐藏不代表研究采集对参与者保密。
3. 建立正式实验，预先写清主要问题。例如“模型能否正确识别资料返工原因”；先划分资料缺漏、要求变化、技术故障、其他、未知。允许真实原因复杂，先记录再商议编码。
4. 观察少量完整案件建立编码手册。记录开始／停止时刻、人工分钟、等待、案件难度；请独立评审依据完整证据标注参考答案，尽量在看 AI 结果前完成。
5. 将用于调整提示的开发案件和评估案件分开。同一案件及其修订必须在同一集合。由于人员少，不能把同一人员多次记录当成多个独立被试。
6. 固定模型与提示后，在保留的评估案件上分析分类准确率、每类错误和 unknown 比例。不能把你自己的修正当成独立真值。若研究证据界面 A/B 的帮助，另安排相同初始 AI 分类、难度平衡和顺序平衡的核查实验；此后台本身未实现 A/B 被试界面。
7. 第一轮先找一项可行动的流程问题，例如“设备与工作项目难以对应”。和公司决定一个具体改进，写入下一实验的方案；保持其他主要流程稳定。
8. 用相似难度、相近人员配置收集改进期案件，比较双方人工分钟和质量，同时保留失败和未完成情况。当前前后比较属于观察性初步证据，不能单独证明因果。
9. 报告人员数、案件数、缺失率、模型错误、失败案例、工人与办公室各自的时间变化。若只是把工作从办公室转给工人，应如实说明。

## 向公司汇报

每轮只交付一页：观察到的问题 → 证据 → 一项流程修改 → 质量与耗时变化 → 局限与下一步。没有验证的 AI 猜测标记“待核查”。不要以研究后台做员工排名。

## 部署验收

运行 `npm test`、`npm run typecheck`、`npm run typecheck:cloudflare`、`npm run build:vinext`；应用迁移后，用普通员工验证研究 API 为 403，用管理员验证数据可重载。先用合成脱敏文字试一次云端 AI，并检查 Workers Free 计划；不得升级付费。AI 不可用时观测仍可保存。

官方依据（2026-09-28 核对）：
- https://developers.cloudflare.com/workers-ai/platform/pricing/
- https://developers.cloudflare.com/workers-ai/models/qwen3.8-27b/
- https://developers.cloudflare.com/changelog/post/2026-11-05-planned-model-deprecations/
- https://developers.cloudflare.com/workers-ai/platform/data-usage/
- https://ai.google.dev/gemini-api/docs/available-regions


## 多因素工作台（第二版）

入口继续使用本人账号自动进入，公开登录页不显示研究入口。新迁移 `008_research_factors.sql` 增加人工核查和流程改进历史，不改写业务单据。

1. 流程概览：显示两期最新观察及纳入后的退回次数。展开难度与测量方式表，可分别查看观察计时和人员回报；仅完整测得双方分钟的案件进入时间均值。
2. 案件证据：点击“查看时间线”，看四张多因素证据卡。首次提交至首次确认是经过时间，含等待及非工作时段。缺少起止事件或时间线截断时不计算；退回次数不是人员犯错次数。
3. 多因素 AI：Qwen3 提示版本 `rework-factors-v2`，可提出1至5个有引文的可能因素和待核实问题。只处理管理员确认脱敏的观察文字，系统事件和人工评分不自动送入模型。旧版本结果原样保留，不自动重算。输出长度上限改为1024 token，单次耗额可能高于旧版本估算；每日100次是应用上限，并非供应商可用量保证。
4. 人工核查：认可、部分认可或不认可，并填写理由。每次追加记录并保存当时模型结果快照、模型名和提示版本。它用于追溯审查过程，不作为独立评审标签，不触发模型训练。
5. 改进记录：写清改进内容、证据、实施日期和主要指标。保存不会自动修改业务界面，也不会自动把案件移到改进期。继续在纳入案件时指定阶段；有变更时追加新记录。
6. 导出版本2保留多因素类别、人工核查判断历史、改进ID/日期/指标；不包含引文、核查自由文本或改进说明，避免夹带个人资料。正式分析按最新观察去重，并按时间选择对应改进版本。

这里的“多因素”表示结合多种过程证据，不代表已经执行多变量因果模型或多模态分析。样本量和设计不足时，不输出提高效率的因果结论。实验封存后不能追加观察、核查或改进记录。


### 研究可视化

流程概览包含双方平均人工用时、平均资料错漏的零起点条形图，可按难度和测量方式筛选；筛选写入当前网址。每图标明有效样本与缺失数，零与未知分别显示。分组均值按实际有效样本加权，不把组均值直接平均。案件完成情况图覆盖整个实验，旁边有各状态的数字，不受前两图筛选影响。均值图不呈现个案分布或置信区间，不能用作显著性或因果证据；正式统计应使用脱敏导出数据。

## English

> Machine translation for reference. Check the Chinese original for technical terms, thresholds and deployment instructions.

## Access and Permissions

Open `/research` directly and log in with your only account number on the exclusive login form. Support is also provided for existing log-in on the same page of the business website. There is no research portal for normal operating navigation. All research API calls getStaff to verify valid employees, recheck `RESEARCH_ADMIN_PHONE` service end, and the manager role does not automatically get permission. Rejects all people when not configured. Do not lend the administrator account to be tested.

The existing database migration order is operated prior to deployment and the new migration `007_research.sql` is only added to the study form and does not rewrite the business records. Configure `RESEARCH_ADMIN_PHONE` in the server's private environment variable in complete +852 format for authorized cell phone numbers; Locally use `.env.local`, Cloudflare use wrangler secret. Do not write passwords in documents or Git.

## Research workbench 2.0

Open `/research` and switch between business and voluntary research overviews. Business date filters do not change study snapshots. Use the laboratory for protocols, participation, quality and sampling. Statistics and decisions includes worker-cluster uncertainty and MCDA. Shown versus unshown groups are observational only. Check the selected snapshot and cutoff under reports before exporting.

### Historical samples

Open history and demo under reports. Legacy bookmarks still work. Apply migrations and verify the export audit table before deployment.

- Select “模擬數據” to inspect 30 submissions. Six are excluded and two await review. Five of the 22 reviewed cases were returned (22.7%). The demo stays in the browser and cannot be exported.
- End and lock a sampling period in the workbench, then select its snapshot in the lab. Use `first-review-v1` for internal descriptive checks only. Assignment records cannot establish actual display, response or eligibility for a new study. Unknown assignments appear separately.
- “匯出研究檔案 ZIP” reads the locked snapshot on the server. After extraction, run `sha256sum -c checksums.sha256` and `python3 describe.py` to verify files, counts, return rate and medians. Pseudonyms apply within one snapshot. The audit log records the administrator, generation time, sampling period ID and observation checksum.

## Measured range achieved

- (b) Creation of experiments: first to write research questions, comparative conditions, key indicators and improvements; (a) Be included in the case only after the beginning; No additional observations can be made after storage.
- CT-MNA numbers were used to proactively include cases, confirm licensing records, mark baseline/improvement periods and pre-evaluating difficulties. The current grouping is manual,**not distributed at random**.
- Successful business events that have been included are from existing audits and do not collect keyboards, cameras or hidden continuous monitoring. Historical events are not retroactively accounted for and old cases do not amount to complete processes.
- Each party is filled in by the observer time or personnel return. Empty value is unknown, not zero. It is known that it will take only a few minutes to fill in 0. Physical maintenance work, queuing and system waiting should be recorded separately in the observations, and the length of page opening should not be considered a labour cost.
- Additional observation versions for each amendment, with the latest version of the interface statistics; Export to retain all versions. The official analysis is based on the latest available information on each case and the revised version cannot be considered new.
- Record failures, incompleteness, independent quality rating and manual reasons. There is no automatic productivity rating, automatic causal extrapolation or automatic learning.
- Data transfer includes study aliases, subgroups, observations, versions, AI classifications and model versions, as well as a stable human code and event time line within the study; No name, cell phone number, address or free text are exported. Timelines are repeated in different observation versions and analysed on a case-by-case basis. Research data still need to be kept confidential, and aliases do not amount to being unidentifiable.

## AI

The "AI Improvement Assistant" at the top of the research desk reads aggregate indicators of the current date range and produces a recommendation for improvement and acceptance. Maintains the table displays the offline hint of the rule in stage B. The cloud uses `@cf/qwen/qwen3.8-27b` of Cloudflare Workers AI, an alternative model recommended by Cloudflare for Qwen3 30B, which is about to go down. After verifying the account free plan, configure `RESEARCH_AI_ENABLED=1` via Wrangler secret. If the same model is to be called in the local Node environment, `RESEARCH_AI_ENABLED=1`, `RESEARCH_AI_CLOUDFLARE_ACCOUNT_ID` and `RESEARCH_AI_CLOUDFLARE_API_TOKEN` with Workers AI privileges are configured in the server-end environment file and restarted. Could not close temporary folder: %s

Each observation can be analysed by the administrator by means of an active click to confirm that the text is dissensitized and allowed to be processed. Only this observation field is sent, and no person identification, customer information, photographs, manual classification or qualitative reference answers are sent. The model only categorizes the reasons for return to work and refers to the original language; Service end check for classification count and references,**references do not prove correct.**No evidence to output unknown. Saves the model name, the text of the hint, the entry of the Hash and the results. The results of the same observation were successfully analysed and reused; An additional observation version is required to amend the evidence.

The application of up to 100 requests per day (UTC 00:00, Hong Kong 08:00 reset) has also failed to count, without automatic re-testing and a no-pay model. The free amount of the Cloudflare Free account is full account sharing; The service provider may have been pre-empted or depleted, and therefore 100 times the ceiling was applied instead of the available level of assurance. 2000 input token + 500 output token approximately 24.49 neurons at official current prices; The 10000 neurons theory is about 408 times, but input length, reasoning output, other calls and restrictions change the result. Do not change the model or hint version in the official experiment.

The current model is only text-processing and is part of the text evidence analysis and cannot be written as a multi-modular study or ongoing training of a completed picture.

## One pre-enforceable test

1. (b) The establishment of a “synthetic data exercise” experiment; Test case validation for inclusion, time line, observation, AI, read and export after re-entry. The exercise was separated from the official information.
2. (b) Determination with companies and mentors that the research involves only the exchange of information and that employees know about it and can refuse to do so; Clear data retention and withdrawal processes and complete the research and clearance required by the institution. The management interface hides that research collection is not confidential to participants.
3. Establish a formal experiment to pre-empt the main problems. For example, “Can the model correctly identify the reasons for returning to work”; First, we divide missing information, changes in requirements, technical malfunctions, others, unknown. Allows the real cause to be complex, before recording it and consulting the code.
4. A code manual to observe a small number of complete cases. (b) Recording of start/stop times, manual minutes, waiting, difficulty of the case; The independent evaluation should indicate the answer based on complete evidence and should be completed before the AI results are considered as far as possible.
5. Development cases and evaluation cases to be used to adjust the alerts are separated. The same case and its revision must be brought together in the same pool. Owing to the small number of personnel, the same person ' s multiple records could not be tested as independent.
6. After a fixed model and tip, the classification accuracy rate, the error per category and the unknown ratio are analysed in the case of the assessment of the reservation. Your own amendment cannot be considered as independent. (b) If assistance from the evidence interface A/B is studied, separate verification experiments with the same initial AI classification, difficulty balance and sequence balance are arranged; The subsequent station itself did not achieve the A/B test interface.
7. The first round involves finding an actionable process problem, such as “the difficulty of matching equipment with work projects”. and the company decided on a specific improvement to be included in the next pilot programme; Maintaining stability of other major processes.
8. The collection of improved-period cases with similar difficulty and staffing close to each other compares the manual minutes and quality of the parties while retaining failures and incompleteness. The current comparison is of a prima facie nature and cannot be independently demonstrated as cause or effect.
9. Number of reported personnel, number of cases, rate of missing, model errors, cases of failure, time changes between workers and offices. If the work is simply transferred from the office to the worker, it should be so stated.

## Reporting to the company

Each round delivers only one page: the observed problem  ⁇  evidence  ⁇  a process modification  ⁇  mass and time-consuming changes  ⁇  limits and next steps. No validated AI guess mark " to be verified " . Don't rank employees in the backstage of research.

## Deployment of receiving and inspection

Run `npm test`, `npm run typecheck`, `npm run typecheck:cloudflare`, `npm run build:vinext`; After the migration, the API is used to validate the research with a regular employee and the data is remountable with an administrator. Try cloud-based AI first with synthetic de-sensitization text and check the Workers Free project; No promotion fees may be paid. AI observations can be kept when they are not available.

Official basis (2026-09-28 check):
- https://developers.cloudflare.com/workers-ai/platform/pricing/
- https://developers.cloudflare.com/workers-ai/models/qwen3.8-27b/
- https://developers.cloudflare.com/changelog/post/2026-11-05-planned-model-deprecations/
- https://developers.cloudflare.com/workers-ai/platform/data-usage/
- https://ai.google.dev/gemini-api/docs/available-regions


## Multifactor Workstation (second edition)

Access continues to be automatic using one ' s own account, and the research entrance is not shown on the public login page. New migration `008_research_factors.sql` adds manual verification and process improvement history without rewrite of business documents.

1. Overview of processes: Shows two issues of latest observations and the number of times they are returned after incorporation. (a) A table showing the difficulty and the measurement method, which allows for separate observations of the timing and personnel returns; Only a complete measurement of the average entry time of the two parties was obtained.
2. Case evidence: Click on “See the time line” to see four multifactorial evidence cards. The first submission to the first confirmation is time-consuming, including waiting and non-working periods. (b) When no stop-evening event or time line is available for calculation; The number of corrections returned is not the number of errors made by personnel.
3. Multifactors AI: Qwen3 tip version `rework-factors-v2` can raise 1 to 5 possible factors with quotations and questions to be verified. Only observational text identified by the administrator as dissensitized is processed, and system events and manual ratings are not automatically sent to the model. The result of the old version is retained as it is, and is not automatically recalculated. The output length limit should be changed to 1024 token, with a single depletion likely to be higher than the old version ' s estimate; A maximum of 100 times a day is applied and is not guaranteed by the availability of the supplier.
4. Manual verification: approval, partial approval or non-acceptance, with justification. Each additional record is added and the current results of the model are kept in snapshots, model names and hint versions. It is used for the retrospective review process, does not act as an independent evaluation label and does not trigger model training.
5. Improvement of records: development of improved content, evidence, implementation dates and key indicators. The saving does not automatically modify the business interface, nor does it automatically move the case to the improvement period. (a) Continue to designate the stage for inclusion in the case; New records added when change occurs.
6. (a) The release of the pilot book 2 retains a multifactor category, manual verification of the history of judgement, improvement of ID/date/indicator; It does not contain quotations, verification of free texts or improved instructions to avoid the inclusion of personal data. The formal analysis is weighted according to the latest observations and the revised version is selected according to time.

The “multi-factors” here indicate a combination of process evidence and do not mean that a multi-variant cause-effect model or multi-modular analysis has been implemented. When sample quantities and designs are inadequate, the causal conclusion of efficiency gains is not exported. No additional observation, verification or improvement of records can be made after the experiment has been sealed.


### Research visualization

An overview of the process includes a zero-start bar map of the average time spent manually on both sides, with the average information missing, which can be screened for difficulty and measurement; Filters to write to the current web site. Each chart indicates the number of valid samples and missing, with zero and unknown. Grouping averages are weighted according to actual valid samples and do not mean group averages directly. The case completion chart covers the entire experiment, with numbers for each state, and is not affected by the screening of the first two. The average figure does not show a case distribution or confidence interval and cannot be used as evidence of prominence or causation; Official statistics should use dissensitized export data.
