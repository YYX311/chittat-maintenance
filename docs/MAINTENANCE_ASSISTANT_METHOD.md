# 从使用证据到可验证维护任务 · Turning observations into maintenance tasks

[中文](#中文) · [English](#english)

## 中文

版本：2026-11-06；研究设计建议，未证明效果或独创性。

本次沿用 Cloudflare Workers 与 Supabase 部署代码。研究管理员权限不变；维修业务流程不改为 AI 决策。后台将实际问题的发现、说明和交付作为研究对象。

## 方法与可检验创新

推荐研究机制为“证据保真的维护交接”：将同一组运行证据转换成非专业人员可理解的问题卡，再生成保留证据、未知项、验证步骤和回滚约束的维护任务。创新候选是这条转换链能否降低非专业维护者的诊断与交接成本，同时减少错误修改。不是创造新的流程挖掘理论，也不是证明 LLM 能自动确定根因。

理论依据包括：流程挖掘对案件事件的组织；HEART 的目标、信号、指标映射；Human–AI Interaction 对能力说明、人工纠错和控制的要求。对应原始资料：

- https://www.tf-pm.org/resources/manifesto
- https://research.google/pubs/measuring-the-user-experience-on-a-large-scale-user-centered-metrics-for-web-applications/
- https://www.microsoft.com/en-us/research/publication/guidelines-for-human-ai-interaction/

## 已实现的分析

只接收有授权研究记录、且实验正在收集的案件。浏览器针对已存在案件的保存、提交、退回、确认、重新修改、上传与生成文件操作提交最小记录；服务器校验身份和案件访问权。未纳入案件不落库。字段限定为操作类型、状态类别、耗时、客户端版本、研究案件关联及服务器接收时间；不发送表单文字、照片、任意 URL、客户资料或密码。记录用途与研究同意应在正式试用前告知参与者。

记录是客户端报告，并非服务端完整链路追踪。没有请求送达、关页、未登录、创建首个案件失败、纯前端校验、未覆盖接口都可能不可见。断网后不持久重传诊断记录，避免诊断模块阻塞业务；业务草稿逻辑不受影响。每账号每日最多 1,000 条记录，避免无限收集；重复事件 ID 不重复落库。存在多个收集中的实验时，同一案件记录可分别进入这些实验，不能把跨实验副本当独立样本。

分析每次读取最近 2,000 条运行记录和最近 2,000 条业务事件，超过上限显示截断。时间为服务器收到记录的时间，耗时为客户端测量；不能据此推断员工工作时长。每项同时报告事件数与不同研究案件数。不同症状可重叠，因此条形图不是百分比构成图。

规则：HTTP 5xx 表示技术错误现象；409 表示待核查冲突；其他 4xx 表示请求被拒，不能自动认定 UX 差；未取得回包可能为网络、超时或取消；至少 5 秒作为慢请求的初始检查门槛；同一案件至少两次退回作为流程重做线索。这些阈值是产品检查规则，需在预实验校准，不是统计显著性。

Qwen3 只读取服务器生成的数字与症状摘要，返回候选因素和引用。引用不在摘要中则拒绝输出。仍使用已有免费模型及共享每日 100 次应用上限；相同证据快照复用结果，不自动改用付费模型。摘要可能不足以推断原因，因此允许 unknown；UX 的理解困难必须由观察或访谈补充。

维护说明包含观察事实、证据 ID、数据窗口、客户端版本、核查方法、验收条件及人工发布要求。不是自动补丁，不自动执行模型命令。说明只包含结构化证据与模型候选因素，不外发客户内容。交给其他 AI 编程服务前仍需人工检查。

## 推荐实验

比较 A：同一套日志由人整理；B：规则图表＋维护说明；C：B 加 AI 候选解释。资源不足先做 A/B，把 AI 的单独贡献留给后续。采用不同但匹配难度的故障任务、平衡顺序，避免同一个任务重复学习。非专业维护者与专业开发者分层报告。

主要指标：每份经独立盲评认可的问题报告耗时（含阅读、提问、核查和修正）；次要指标：证据忠实度、误归因率、复现成功率、修复通过率、回归缺陷数、人工干预次数及总维护成本。规则、模型和提示版本固定；评审不能只由作者完成，也不能把模型结论当标准答案。

以案件/参与者为分析单元考虑重复测量，不能把大量点击当独立样本。小规模现场研究先报告可行性、效应区间与失败案例；不预先宣称能发表或提高百分之多少。若比较修改前后，记录人员经验、案件难度、网络及发布版本，避免将时间变化直接解释为因果效果。

净节省人工分钟＝原维护流程耗时－新流程耗时－AI 核查与回归测试新增耗时。成本换算需真实时薪及运行费用。分析更快但修改错误更多，不算有效降本增效。

## 后续工程

进一步增加端到端请求关联、合法的匿名体验反馈、按操作类型与设备分层的时延、症状趋势、明确的数据保留/删除策略与独立评审界面。扩大采集前先确认范围与权限，不把本次收集范围悄悄扩展为全员行为录像或按键监控。

## 降低界面认知负担的修订

默认入口只呈现问题或一个下一步。未纳入案件、等待记录、暂未触发规则分别显示不同提示，避免用户把“没有数据”误解成“没有问题”。研究设置独立为另一个页面视图。问题清单、单项处理建议、维护说明按顺序出现，统计图和原始记录按需展开；不会同时展示整套研究流程。

检查顺序采用透明的分级规则：先看失败、网络、冲突和拒绝，再看等待和返工；同组按涉及案件数、次数和稳定键排序。此排序只是维护优先检查的产品策略，不是经过验证的风险评分。AI 默认仅分析选中的问题；证据变更时不沿用旧解释。无需增加新的专用模型训练。

设计依据为渐进披露（https://www.nngroup.com/articles/progressive-disclosure/）和识别优于回忆（https://www.nngroup.com/articles/recognition-and-recall/）。这些原则指导界面组织，不能替代本系统的实测效果。后续用“找到首个问题、正确解释证据、导出维护说明”三个任务，测首次无帮助完成率、耗时、误操作和求助次数；与旧界面对比后才判断认知负担是否下降。

## English

> Machine translation for reference. Check the Chinese original for technical terms, thresholds and deployment instructions.

Version: 2026-11-06; Research design proposal, unproven or original.

This time, use the Cloudflare Workers and Supabase deployment codes. The authority of the research manager remains unchanged; The maintenance business process is not changed to AI decision-making. The background identifies the discovery, description and delivery of practical problems.

## Methodology and testable innovations

The proposed research mechanism is “Evident evidence preservation interface”: conversion of the same set of operating evidence into a non-professionally understandable problem card and generation of preservation tasks for preservation of evidence, unknown items, certification steps and rollback constraints. The innovative candidate is whether this chain of transformation can reduce the diagnostic and cross-cutting costs of lay defenders, while reducing errors. It's not the creation of new process mining theories, it's not proof that LLM can automatically determine the root causes.

Theorems are based on the organization of process excavations of events in the case; (a) The goal, signal, indicator map of HEART; Human-AI Interaction requires capability descriptions, manual error correction and control. Corresponding source:

- https://www.tf-pm.org/resources/manifesto
- https://research.google/pubs/measuring-the-user-experience-on-a-large-scale-user-centered-metrics-for-web-applications/
- https://www.microsoft.com/en-us/research/publication/guidelines-for-human-ai-interaction/

## Analysis achieved

Only those cases that are documented by authorized research and are being collected by experiments are accepted. Browsers submit minimum records for the preservation, submission, return modification, confirmation, re-modification, uploading and generation of files in respect of existing cases; Server verification of identity and case access rights. Cases not included are not in the inventory. Fields are limited to operation type, status category, time-consuming, client version, research case connection and server time; Do not send form text, photos, any URL, customer information or password. The participant should be informed of the use of the record and the consent of the research prior to the formal trial.

The records are client reports and are not complete service-end links. The absence of a request for service, a closed page, a failure to log in, the failure to create the first case, a pure front-end verification, and the failure to cover the interface may be invisible. (b) Not repeat diagnostic records on a permanent basis after the net has been cut off and avoid blocking operations by diagnostic modules; The logic of the business draft is not affected. A maximum of 1,000 records per account per day to avoid unlimited collection; Repeat event ID does not drop library. When there are multiple experiments in collection, the same case records can be accessed separately from each other and cross-test copies cannot be treated as stand-alone samples.

Analyses each reading of the most recent 2,000 operating records and the most recent 2,000 business events, exceeding the ceiling display cut. Time is used to receive the records on the server and to measure the client; It is not possible to infer the length of the employee ' s work. The number of incidents reported and the number of cases studied at the same time. Different symptoms can overlap, so the bar chart is not a percentage composition.

(a) Rule: HTTP 5xx indicates a technical error; 409 indicates that the conflict is pending verification; Other 4xx indicates that the request is rejected and that the UX difference cannot be automatically determined; Failure to obtain a return package may be network, timeout or cancellation; At least 5 seconds as the initial check threshold for slow requests; The same case was returned at least twice as a result of the modification as a result of which the process had been retraced. These thresholds are product inspection rules, which require pre-test calibration, not statistical prominence.

Qwen3 Reads only a summary of the numbers and symptoms generated by the server, returns the candidate and references. The reference does not appear in the summary and the output is rejected. (b) The continued use of existing free models and the sharing of 100 application ceilings per day; The same evidence quickly replicates the result and does not automatically change to a pay model. The summary may not be sufficient to infer the reason, so unknown is allowed; The UX difficulties of understanding must be supplemented by observations or interviews.

The maintenance statement includes observation of facts, evidence ID, data windows, client versions, verification methods, acceptance and inspection conditions, and manual publication requirements. is not an automatic patch and does not automatically execute a model command. The description contains only structured evidence and model candidate factors and does not distribute customer content. A manual check is still required before handing over to other AI programming services.

## Recommended experiments

Comparison A: The same log is organized; B: Rule charts + maintenance instructions; C:B plus AI candidate explanation. Inadequate resources to start with A/B, leaving separate AI contributions to follow up. Different, but difficult, tasks are broken and sequenced to avoid repetition of the same task. Non-professional defenders and professional developers report at a hierarchical level.

Key indicators: Time-consuming (including reading, questioning, verification and amendment) for each report of an issue endorsed by an independent blind assessment; Secondary indicators: evidence integrity, error factor rate, relapse success rate, pass rate, number of regression defects, number of manual interventions and total maintenance cost. Fixed versions of rules, models and tips; The evaluation cannot be done by the author alone, nor can model findings be considered a standard answer.

The case/participant analysis module considers double measurements and cannot be used as a stand-alone sample for a large number of hits. Small-scale on-site research reports first on feasibility, inter-effect and failure cases; No advance announcement or percentage increase. When comparing changes, recorders ' experience, case difficulty, network and releases avoid interpreting time change as a direct causal effect.

Net savings in manual minutes = time-consuming for the original maintenance process - time-consuming for new process - additional time-consuming for verification and regression testing. Cost conversion requires real hourly pay and operating costs. A faster analysis with more errors is not an effective reduction of efficiency gains.

## Follow-up works

Further increase end-to-end request linkages, legitimate anonymous experience feedback, time lags by type of operation and equipment layer, symptoms trends, clear data retention/deletion strategies and independent evaluation interfaces. The scope and authority are confirmed before the collection is expanded, and the collection is not quietly extended to a full-time behavioural video or key-button monitoring.

## Revision to reduce the cognitive burden of interfaces

The default entry only presents a problem or a next step. Unincorporated cases, waiting records, and pending trigger rules show different tips, avoiding the user's misinterpretation of “no data” as “no problem”. Study settings are set to another page view. Lists of issues, individual recommendations for processing, maintenance instructions appear sequentially and statistical maps and original records are carried out as required; The entire research process will not be displayed at the same time.

(b) Transparent classification rules for the order of inspections: first, failure, network, conflict and rejection, then waiting and returning to work; The group is sorted by the number of cases involved, the number of cases and the stabilization key. This sorting is only a priority product strategy, not a validated risk rating. AI defaults to analyse only selected issues; Old explanations are not used to change evidence. No new specialized model training is required.

The design was based on progressive disclosure (https://www.nngroup.com/articles/program-disclosure/) and better identification than memory (https:// www.nnngroup.com/articles/recognition-and-recall/). These principles guide the organization of the interface and are not a substitute for the measured effects of the system. Follow-up on the three tasks of “Find first question, correctly explain evidence, export maintenance instructions”, measuring the first failure rate, time-consuming, mishandling and number of calls; It is only when compared with the old interface that the cognitive burden is judged to fall.
