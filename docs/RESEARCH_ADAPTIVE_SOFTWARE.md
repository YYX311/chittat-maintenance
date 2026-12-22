# 面向企业维修工作流的证据驱动软件迭代研究方案 · Evidence-driven software iteration

[中文](#中文) · [English](#english)

## 中文

研究讨论稿 2026年11月5日

供研究人员、软件工程师和企业合作方讨论。基于高陞机电维修系统现有源码核对；未包含真实客户记录、账号密码或研究结果。本文件提出待验证的机制和实验，不宣称已证明降本增效，也不宣称提出了全新理论。

## 一 研究定位与核心主张

研究对象是企业软件的持续改进过程：能否从真实使用中的流程事件、技术故障与人工观察，发现反复出现的交接问题，以可追溯的证据辅助定位，并把改进效果反馈给下一轮决策。重点不是给员工打效率分，而是减少软件问题发现、整理、复现、归因和验证所需的人力，同时保持业务正确性。

建议论文主问题：与人工分析同一组使用证据相比，证据约束且允许拒答的人机协作诊断，能否减少形成一项经独立核验的问题报告所需的分析时间，同时维持或提高诊断质量？企业业务处理时间与返工变化作为后续现场研究，不能用软件分析提速直接替代。

候选论文题目：Evidence Grounded Human AI Diagnosis for Iterative Improvement of Enterprise Maintenance Workflows。可研究的贡献是跨角色、跨业务版本的证据组织与受控改进机制，以及小型企业现场的可行性和失败经验，不是简单把大模型装进仪表盘。

## 二 系统现状与能力边界

现有系统支持工人提交、办公室覆核、退回重提、版本确认、INDEX、服务单、报价及发票。源码已有审计事件、研究案件纳入、人工分钟和错误数量记录、基线及改进期分组、改进登记、Qwen3 文字证据分析及人工核查。研究管理员权限在服务端验证，不依赖隐藏按钮。

现有 AI 只分析管理员确认过的脱敏文字，能够提出多个因素并引用原文；尚不是持续自动分析全部点击的后台。现有审计日志主要记录成功的业务操作，不完整覆盖提交失败、前端验证、未送达请求、网络重试或真实工作时间。已有图表用于描述，不是自动因果分析。

当前案例纳入后的事件才能构成研究时间线。列表可能分页，不能把当前页计数称为全部案件统计。事件截断、未纳入和缺失测量必须显示，不得填零。软件运行正常与行为效率提高是两个不同问题。

## 三 理论基础与可检验机制

MAPE K 将系统适应划分为监测、分析、计划、执行和共享知识。本项目在执行前加入人工批准，并在执行后加入结果验证。该控制循环已有长期研究基础，不能作为独占创新。[1]

HEART 将产品目标转成体验信号和指标。本研究优先关注任务成功、完成质量和感知负担；点击量、停留时间与登录频率本身不代表生产力。[2]

流程挖掘使用案件标识、事件和时间戳重建工作路径。本项目可从直接跟随关系及退回循环开始；日志只显示发生过什么，不能单独证明为什么发生。[3]

人机交互设计强调明确能力边界、支持纠错和适当控制。[4] 认知强制机制研究提示，仅给出解释不一定避免过度依赖，可比较“先人工判断再看 AI”与“先看 AI”的差异；该机制有时间成本，不应预先假定必然优越。[5]

待检验机制链：证据可追溯性提高 → 审核者更容易识别无支持推断 → 错误归因减少 → 有效改进比例提高。每个箭头均需测量，不能从满意度或点击图直接推出。对“原因”的表达分为观察事实、相关因素、候选解释和经实验支持的机制四层。

## 四 推荐架构与后台界面

数据进入流程：最小化埋点 → 身份与研究许可核验 → 脱敏及去重 → 按案件和发布版本聚合 → 确定性规则筛查 → AI 证据分析 → 人工接受或驳回 → 改进登记 → 测试和预生产 → 批准发布 → 指标复核或回滚。

后台建议分六区。

1. 数据健康：最近收到事件时间、覆盖率、缺失率、样本量、业务版本和软件发布版本。先回答数据能否支持判断。
2. 工作流概览：提交到确认的历时分布、首次通过率、退回循环、阶段成功率和错误类型。图表显示分母、观察窗口和未完成数量。
3. 待核查队列：问题类型、影响案件数、证据链接、首次及最近出现时间、候选原因、反证及未知项。不能按员工姓名排名。
4. AI 诊断：原始事实、引用事件、候选解释、需要补充的测量、建议的最小修复。显示模型与提示词版本、失败及拒答。
5. 改进管理：提案、负责人、目标指标、风险、审核理由、补丁及测试链接、版本、发布时间、回滚条件。
6. 效果复核：按版本比较质量与时间，列出同期业务难度、人员及网络变化。支持“无改善”“证据不足”和“产生新问题”。

第一阶段在现有管理端提供研究案件范围内的流程复核入口，复用多因素分析和改进登记。自动技术错误采集、后台批处理、代码补丁生成与发布属于后续工程，不应把路线图写成已交付能力。

## 五 最小事件字典与采集规则

建议事件字段：event_id、schema_version、server_received_at、client_occurred_at、case_alias、role、session_alias、release_id、case_revision、screen、action、result、error_code、duration_ms、correlation_id、network_state、research_consent_scope。软件发布版本与报价修订版本必须分开。

建议 action 白名单：screen_open、step_attempt、validation_failed、submit_requested、submit_succeeded、submit_failed、review_returned、review_confirmed、preview_failed、download_prepared、file_write_completed。浏览器普通下载仅能确认已触发，不能据此宣称文件已保存到磁盘。

不采集密码、输入全文、电话、地址、图片内容、键盘录入或连续屏幕录像。校验只记录字段代码和错误类别。匿名关联值由服务端生成，身份映射分开保存；访问次数和留存期限由企业及研究协议共同确定。采集失败不能阻塞提交业务，限制队列长度、重试次数并记录丢失比例。

服务端成功写入才确认业务成功；客户端失败与服务器成功以 correlation_id 配对，区分请求失败、响应丢失和重复点击。只靠服务器日志会漏掉请求根本没发出去的情况。所有事件必须幂等去重；样本资料与真实业务数据分开。

## 六 算法路线与无需训练的起步方案

第一层是可解释的规则。例：同一案件发生两次以上退回，标为重复交接；同一发布版本内 PDF 预览失败次数和尝试次数均记录，再计算失败率。两次退回只是筛查阈值，不代表员工出错或界面有缺陷。阈值需在独立调试集确定并冻结。

第二层是统计监测。对稳定任务类型记录成功率及耗时分位数；样本少时显示原始点和分母。可用 Beta Binomial 平滑稀疏失败率，用 EWMA 监测稳定基线的变化。EWMA 定义 z_t = λx_t + (1−λ)z_(t−1)，λ 和报警界限需在先导数据中校准。病例构成改变时先分层，不能把变化报警叫作故障根因。

第三层是流程序列。建立直接跟随图，统计 submit → return → submit 的重复路径、遗漏和变体。等待维修材料、用户临时改要求和批准排队是合理路径；一致性检查必须有业务人员确认的参考流程。暂不使用强化学习在线探索真实客户流程。

第四层是证据约束的大模型分析。Qwen3 接收有界证据包：聚合指标、经过脱敏的日志片段、流程定义和获批的历史问题。输出结构化 JSON：observations、candidate_causes、evidence_ids、counterevidence、uncertainties、recommended_check、suggested_change、expected_metric、risk。每条引用必须对应真实证据，无法支持则拒答；JSON 合法不等于解释正确。

检索先采用错误码、页面和版本的精确匹配或关键词检索，数据量增长后才比较语义向量检索。检索的历史经验需限制为分析时已经存在的资料，防止把修复结果泄露给模型。日志中的指令属于不可信数据。

第五层是优先级。建议同时显示影响案例数、质量严重性、预计核查成本和证据完整程度；如需排序，可试用“影响数 × 严重性 × 证据完整度 ÷ 核查分钟”，但这只是可讨论的决策启发式，权重不具有已验证的科学含义。未知成本保留未知，不随意赋值以得到漂亮排行。

## 七 是否需要训练专门的 AI 引擎

当前人员少、问题样本有限，先不训练基础模型，也不微调。工程上建立的是诊断编排服务：规则、统计、检索、模型接口、证据校验、人工审批及版本记录。这已经可以形成可研究的系统。

积累稳定的专家标注、错误类型和独立测试集后，再比较提示词加检索、简单监督分类器及微调模型。没有足够标签时用复杂模型只会增加过拟合和维护成本。训练集按案件及时间隔离；同一案件的后续版本不能同时进训练和测试。

人工驳回可以写入经过批准的知识库，并用于离线更新规则或提示词。这是知识更新，不是模型权重自我学习。若未来微调，保留旧模型、验证集、版本和回滚。模型不得自己写答案再把答案当训练真值。

## 八 自动迭代的执行边界

允许自动执行的第一步是聚合、筛查、生成诊断草稿和测试建议。第二步可在隔离分支生成补丁，运行单元测试、权限测试、端到端测试和视觉回归，输出差异供人工审批。先用历史已解决问题做离线回放，比较是否复现原缺陷以及是否引入新问题。

真实发布需要人工批准。报价金额、权限、数据迁移、删除、历史单据与研究数据不进入无人值守修改范围。不能以删除校验、隐藏错误或放宽权限来降低失败率。试点通过率必须同时满足任务正确性、权限边界和数据完整性。

回滚以软件发布版本为单位，报价版本保留原有业务语义。发布前保存部署标识和兼容性说明；数据库迁移不能假定可逆。先用功能开关分小范围验证，异常立即关闭，检查未完成业务是否可继续。

## 九 实验一 诊断工作本身是否省时

比较条件 A：人工查看相同原始证据并填写结构化报告。条件 B：人工查看相同证据，加上规则筛查与 AI 引用支持的候选解释。可选条件 C：只有规则，无 AI，用于检验模型是否有额外价值。第一篇论文优先 A 与 B，避免样本过小却比较太多条件。

招募有相关经验的工程师或研究人员；维修人员用于理解业务与核验流程。按难度、问题类型构造不同但可比的问题包，参与者交叉体验不同条件，平衡顺序。同一人不在两条件反复看同一问题。真实案例需授权脱敏；合成故障明确标注，不混为真实现场证据。

主指标是经独立评审判为合格的问题报告的分析时间，同时报告全部任务的完成率与耗时，避免只保留成功任务。诊断质量为共同重要指标：证据准确性、定位正确性、替代解释覆盖与修复可操作性，每项制定评分锚点。盲审人员尽可能不知道实验条件，至少部分样本双人独立评分，分歧仲裁并报告一致性。

次指标包括无依据归因比例、错误建议接受率、人工改写量、正确拒答、主观工作负荷与可用性。AI 响应等待、核查与纠错时间计入总分析成本。不要仅比较模型推理时间。

小规模先导用于检验可行性、任务难度、时间方差和标注一致性。人数不能由“常见做法”自动保证统计效力；主实验在预先确定最小有意义差异后进行功效或精度设计。有关先导研究的报告原则可参考可行性研究文献，但临床报告指南不是 HCI 实验的直接模板。[6]

## 十 实验二 企业现场是否改善

场景为一个楼盘、少于十名维修人员和少于五名办公室人员，按用户提供的预计规模规划。先进行一周仪表校准，再收集两周基线，经批准实施一项具体改进，再观察两至四周；这是排期建议，不是保证能收集足够数据。

可随机分配的是独立任务上的低风险提示策略，而不是随意改变报价和权限。团队协作有干扰时，可采用按团队或时段分配，但团队数量少时不适合强因果结论。若只能前后比较，记录同期人员、工作量、难度、培训和网络变化，报告为现场初步证据。

每个案件登记难度、来源、任务类型、开始时间、软件发布版本、结果和缺失原因。主要业务指标建议选工人加办公室的资料整理及覆核人工分钟；现场施工、等待材料、排队和系统等待分开。退回次数、首次通过率、独立错误数、未完成及失败率为质量护栏。不能用提交到确认的自然历时代替人工劳动时间。

连续纳入符合条件的案件，事前规定排除标准；失败、放弃和数据不全的案件保留。多案件来自同一员工或同一项目，不能视为独立参与者。小样本先展示个体与分层分布，主实验再由统计合作者决定混合效应模型或适当的聚类推断；不要用大量日志事件伪造大样本。

## 十一 成本与收益的计算

分开计算软件维护成本与企业业务成本。维护成本包括问题发现、整理、诊断、修复、回归测试、批准发布、人工核查及 AI 运行；企业成本包括资料整理、覆核、返工和独立测得的错误补救。开发一次性成本另列，按约定周期摊销。

单案人工成本 = 工人人工分钟 × 工人每分钟综合成本 + 办公室人工分钟 × 办公室每分钟综合成本。AI 辅助后的总成本还需加入人工核查、运行、维护及新增错误成本。月净节约 = 可比月案件量 × 单案成本差 − 当月固定新增成本。不要把已计入人工分钟的返工再算一次。

示例仅作计算演示：假设每案工人减少三分钟、办公室减少四分钟，费率分别为每分钟二元与三元，则潜在人工节约十八元；若每案核查及运行增加五元，净额为十三元，尚需扣固定维护成本。费率、分钟和件数均为假设，不是本项目成果。节省时间表示释放产能，不自动表示减少工资或裁员收益。

软件包免费额度不是持续零成本保证。记录实际调用次数、输入输出长度、延迟、失败及人工接管；额度耗尽采用人工流程，不影响业务运行。

## 十二 创新假设与论文结构

候选创新一是跨角色与版本的诊断证据链，把工人提交、办公室反馈、软件发布及最终改进联系起来，解释普通点击漏斗无法覆盖的交接问题。候选创新二是带反证和拒答的诊断卡，检验它是否减少错误归因。候选创新三是让每次软件修复与质量护栏、效果证据和撤回决定关联，而非只评价模型回答是否好看。

这些贡献需继续检索 adaptive UI、AIOps、process mining、human AI debugging、LLM root cause analysis 和 self healing software。已有研究覆盖自动化监测与自适应；不能宣称“第一个 AI 自迭代后台”。建立相关工作矩阵，逐篇记录输入数据、分析单元、人类权限、执行自动化级别、对照条件和现场评估。

建议论文结构为场景与问题、相关工作、系统及证据约束、诊断实验、有限现场部署、失败及局限、设计启示。优先围绕一个主问题，不把多模态、微调、强化学习和自主部署全部放进首篇。图片和语音只有在文字证据不足的具体问题上再做增量价值实验。

## 十三 协作分工与实施关卡

研究负责人负责协议、同意、纳入标准和分析计划；企业业务专家负责流程合理性与质量标准；工程师负责埋点、故障复现和发布；独立评审负责诊断真值；统计合作者负责样本与推断。AI 不替代独立评审。

阶段一核对事件口径和后台可见性，只对已获授权研究案件启用。阶段二影子运行，AI 只产出草稿，统计误报和证据缺失。阶段三比较人工与辅助诊断。阶段四获批后做单项现场改进。阶段五才考虑隔离环境自动补丁生成。

每阶段进入下一阶段的标准事先协商：数据覆盖是否足够、无支持解释是否可接受、人工核查负担是否小于收益、关键质量错误是否增加。不能用无统计差异来宣称无风险。现阶段不自动发布、不采集隐藏的个人行为，不把管理员页面不可见误当成参与者无需知情。

## 十四 供同行讨论的具体问题

哪些使用困难来自界面、业务政策、任务难度或网络，能够用现有证据区分吗？分析单元应是错误、案件、交接循环还是迭代提案？独立真值由谁建立？怎样识别 AI 只是重复日志、并没有节省诊断？规则基线是否已经足够？哪些改进允许随机分配，哪些存在团队干扰？企业愿意提供哪些成本口径？何种负面结果也有发表价值？

首次讨论建议带三份脱敏问题包和一份完整证据链，而不是先承诺提升百分比。目标是决定主研究问题、采集边界和一个可执行的对照实验。

## 参考资料

[1] IBM. Problem Determination Using Self Managing Autonomic Technology. MAPE K 控制循环。https://www.redbooks.ibm.com/redbooks/pdfs/sg246665.pdf

[2] Rodden K, Hutchinson H, Fu X. Measuring the User Experience on a Large Scale User Centered Metrics for Web Applications. CHI 2010. https://research.google/pubs/measuring-the-user-experience-on-a-large-scale-user-centered-metrics-for-web-applications/

[3] IEEE Task Force on Process Mining. Process Mining Manifesto. https://www.tf-pm.org/resources/manifesto

[4] Amershi S et al. Guidelines for Human AI Interaction. CHI 2019. https://doi.org/10.1145/3290605.3300233

[5] Buçinca Z, Malaya M B, Gajos K Z. To Trust or to Think Cognitive Forcing Functions Can Reduce Overreliance on AI assisted Decision making. CSCW 2021. https://doi.org/10.1145/3449287

[6] Eldridge S M et al. CONSORT 2010 statement extension to randomised pilot and feasibility trials. BMJ 2016. https://doi.org/10.1136/bmj.i5239

[7] NIST. Artificial Intelligence Risk Management Framework AI RMF 1.0. 2023. https://doi.org/10.6028/NIST.AI.100-1

资料核对日为2026年11月5日。以上为定向检索所得的方法依据，不是穷尽性系统综述。[7] 用作风险与治理讨论框架；本文不构成法律或伦理审查意见。正式实验应走所属机构适用的研究审批流程。

## English

> Machine translation for reference. Check the Chinese original for technical terms, thresholds and deployment instructions.

Study discussion paper 5 November 2026

For discussion by researchers, software engineers and business partners. (a) A reconciliation based on the current source code of the high-heavy electrical maintenance system; No true customer records, account codes or research results are included. The present document presents mechanisms and experiments to be validated, does not claim to have proven efficiency gains, nor does it claim to have introduced entirely new theories.

## I. Research positioning and core propositions

The study was aimed at the ongoing process of improvement of enterprise software: whether it is possible to identify recurring cross-cutting problems from real-use process events, technical failures and manual observations, to position them as traceable evidence-assisted and to feed the improvements back into the next cycle of decision-making. The focus is not on scoring staff efficiency, but on reducing the human resources needed to detect, sort, recover, attribute and validate software problems, while maintaining business validity.

The main issue of the recommendations: Can the analytical time required to produce an independently validated problem report be reduced, while maintaining or improving the quality of the diagnosis, compared to manual analysis of the same group of uses of evidence, and allowing for collaborative diagnostics? Business processing times and back-to-work changes as a follow-up on-site study cannot be directly replaced by software analysis speeds.

Candidate paper title: Evidence Greened Human AI Diagnosis for Iterative Improvement of Enterprise Maintenance Works. Researchable contributions are cross-role, cross-practice evidence organization and controlled improvement mechanisms, as well as on-site viability and failure experiences of small enterprises, rather than simply loading large models into dashboards.

## II. System status and capability boundaries

The existing system supports workers ' submission, office review, return of amendments to resubmission, confirmation of versions, INDEX, service orders, quotations and invoices. The source code has audit events, the incorporation of research cases, manual minutes and error count records, baseline and improvement period grouping, improved registration, Qwen3 word evidence analysis and manual verification. Research Administrator privileges are validated at the service end without relying on hidden buttons.

Existing AI only analyses the dissensitized language identified by the administrator, enabling multiple factors to be presented and quoted in the original language; This is not yet an automatic continuous analysis of all clicks. The existing audit logs mainly record successful business operations, with incomplete coverage of submission failures, front-end validation, failure to deliver requests, re-testing networks or real working hours. Charts are available for description, not automatic cause-effect analysis.

The inclusion of events in the current case would constitute the time line for research. The list may be divided into pages and cannot refer to the current page count as the entire case count. Incident cut-offs, non-inclusion and missing measurements must be shown and must not be filled in. Normal running of the software is a different issue than improving the efficiency of behaviour.

## III. Theoretical foundations and testable mechanisms

MAPEK divides system adaptation into monitoring, analysis, planning, implementation and knowledge sharing. The project is preceded by manual approval and results validation. The control cycle has a long-standing research base and cannot be used as an exclusive innovation. [1]

HEART transforms product targets into empirical signals and indicators. The study gives priority to the success of the mission, the quality of its completion and the perceived burden; The number of hits, the time of stay and the frequency of login do not in itself represent productivity. [2]

Process mining uses case markings, events and timetamps for reconstruction. The project can start with a direct follow-up and a return modification cycle; Logs only show what happened and cannot prove why. [3]

The interactive design of human aircraft emphasizes the identification of capability boundaries, support for error correction and proper control. [4] Research on cognitive enforcement mechanisms suggests that an explanation alone does not necessarily avoid overdependence, comparing the difference between “a manual judgement” and “a first look” AI; The mechanism would have time costs and should not presuppose an inherent advantage. [5]

The chain of mechanisms to be tested: Increased retroactivity of evidence More easily for reviewers to identify unsupported inferences  ⁇  Increased percentage of effective improvements due to fewer errors. Each arrow will need to be measured and cannot be rolled out directly from the satisfaction or click diagram. The expression “causes” is divided into four levels of observation of facts, relevant factors, candidate explanations and experimentally supported mechanisms.

## IV Recommended architecture and back-office interface

Data entry process: Minimization of event recording  ⁇  Identity and research permit validation  ⁇  De-sensitization and weighting  ⁇  Screening of AI evidence analysis by case and release version  ⁇  Manual acceptance or rejection  ⁇  Improvement of registration testing and pre-production  ⁇  Approval of release of review or roll-back of indicators.

Backstage suggested six sectors.

1. Data health: Recent event time, coverage, missing rate, sample volume, business version and software release. Answer the question first if the data support the judgement.
2. Workflow overview: Time distribution to confirm, first pass rate, return to change cycle, stage success rate and type of error. Chart shows the denominator, the observation window and the number of incompletes.
3. Queue to be verified: Type of problem, number of cases affected, link to evidence, first and recent appearance, candidate reasons, counter-proofs and unknown items. The employee ' s name cannot be ranked.
4. AI Diagnosis: raw facts, quoted events, candidate explanations, measurements that need to be supplemented, recommended minimum repairs. Displays the model and the text of the hint, the failure and the rejection.
5. Improved management: proposal, responsible, target indicators, risk, justification for audit, patches and test links, version, release time, rollback conditions.
6. Results review: Comparison of quality and time by version, showing operational difficulties, changes in personnel and networks over the same period. Support was expressed for “no improvement” “unsubstantiation” and “new problems”.

The first phase provides a process review portal within the scope of the study cases, reusing multifactorial analysis and improving registration at the existing management end. Automatic technological error collection, back-office batch processing, code patch generation and release are follow-up projects and road maps should not be written as delivered capability.

## V Minimum Event Dictionary and Collection Rules

Suggested event fields: events_id, schema_version, server_received_at, client_occurred_at, case_lias, roll, session_lias, release_id, case_revision, screen, action, result, error_code, development_ms, coordination_id, network_state, research_content_scope. The software release must be separated from the revised version of the quotation.

Accomplishment White List: screen_open, step_attempt, administration_failed, submit_requested, submit_submit_subceeded, submit—failed, review_returned, revieew_confird, preview_failed.download_prepared, file_write_completed. The ordinary browser download can only confirm that the file has been triggered and cannot be declared to have been saved to disks.

Do not collect passwords, enter full text, telephone, address, photo content, keyboard entry or continuous screen video. Verifyes only the field code and the error category. Anonymity associated values are generated by the service and the identity map is kept separately; The number of visits and the duration of the retention are determined jointly by the enterprise and the research agreement. The collection failure cannot block the submission of business, limit the length of queues, repeat the tests and record the loss rate.

Service-level success is confirmed only when the service-level success is successfully written; Client failed to match the server successfully with the file_id to distinguish between failed requests, responses to lost and repeated hits. The server log alone omits the fact that the request was never sent. All incidents must be kept to the point; Sample information is separated from real operational data.

## Algorithmic route and no training start-up programme

The first tier is an interpretable rule. Example: in the same case, the amendment was returned more than twice, marked as a duplicate transfer; The number of PDF previews and attempts in the same release are recorded and the failure rate is calculated. Two return modifications were only screening thresholds and did not represent staff errors or deficiencies in the interface. Thresholds need to be determined and frozen in a stand-alone debugging set.

The second level is statistical monitoring. (a) Record success rates and time-consuming fractions for stable mission types; The original point and denominator are shown when samples are small. Use Beta Binomial to smooth the thin failure rate and use EWMA to monitor changes in the stable baseline. EWMA definition z_t =  ⁇ x_t+(1- ⁇ )z_(t-1),  ⁇  and alarm boundaries need to be calibrated in the lead data. Changes in the composition of cases are made in layers and cannot be referred to as the cause of the failure.

The third level is the process sequence. Creates a direct follow-up chart to calculate repeat paths, omissions and variations of submit  ⁇ submit. Waiting for maintenance materials, ad hoc user change requests and approval queues is a reasonable path; Consistency checks must have a reference process identified by the operational staff. For the time being, the use of the enhanced learning online process to explore real client processes has been suspended.

The fourth level is the analysis of large models of evidence constraints. Qwen3 Receives the evidence packages: aggregate indicators, dissensitized log clips, process definition and approved historical issues. The output is structured in JSON:observations, Candidate_causes, evidence_ids, Counterevidence, uncertainties, recommended_check, Suggested_changed_metric, rsk. Each reference must be based on true evidence, and the answer must be rejected if it cannot be supported; JSON's legitimacy is not the correct interpretation.

The search is preceded by a precise matching of the error code, page and version, or by a keyword search, with an increase in the volume of the data before comparing the semantic vector search. Historical experience from retrieval needs to be limited to information already available at the time of analysis to prevent the release of restoration results to models. The instructions in the log are not credible data.

The fifth level is a priority. The recommendations show both the number of impact cases, the severity of quality, the expected cost of verification and the degree of completeness of evidence; If sorted, the " impact number x severity x evidence completeness  ⁇  verification minutes " can be tested, but this is only a discussionable decision-making inspiration, and weights do not have a proven scientific meaning. Unknown costs are kept unknown and are not given random values to get a nice line.

## VII Need to train a dedicated AI engine

There are currently few personnel and only a limited sample of problems, without training in basic models or fine-tuning. The project has developed diagnostic and organization services: rules, statistics, retrieval, model interfaces, proof verification, manual approval and version recording. This already allows for researchable systems to be developed.

The accumulation of stable expert labels, error types and independent test sets is followed by comparison of hints with search, simple monitoring of classification and fine-tuning models. The use of complex models when labels are not sufficient only increases the cost of alignment and maintenance. The training pack is segregated by case and by time; Follow-up versions of the same case cannot be accompanied by training and testing.

Manual rejections can be written into an approved knowledge base and used to update rules or hints offline. This is an update of knowledge, not a model weighting self-learning. If fine-tuned in the future, keep old models, validation sets, versions and rollbacks. The model must not write its own answers and treat them as genuine.

## VIII Executing Borders Automatically Overlapping

The first steps in allowing automatic implementation are aggregation, screening, production of diagnostic drafts and testing recommendations. The second step can generate patches in the quarantine branch, run cell tests, permission tests, end-to-end tests and visual regression, and output differences for manual approval. First offline replays with historical problems, comparing whether the original defects are repeated and whether new problems are introduced.

The actual publication requires manual approval. Quoting amounts, privileges, data migration, deletions, historical documents and research data are not subject to unvalued modifications. The failure rate cannot be reduced by deleting verifications, hiding errors or relaxing privileges. The pilot pass rate must meet both the validity of the mission, the boundaries of authority and data integrity.

Rollback is done in the software release version, which retains the original business syntax. Pre-issuance maintenance of deployment markings and compatibility statements; Database migration cannot be assumed to be reversible. The performance switch was first verified in small ranges, abnormally closed immediately and checked for continued non-completion of the business.

## 9 - Experiment 1 - Does the diagnosis itself save time?

Comparative Condition A: Manually view the same original evidence and complete the structured report. Condition B: Manually view the same evidence, plus rules for screening and AI citation-supported candidate explanations. Option C: Rules only, no AI to test the model for additional value. The first paper gives priority to A and B, avoiding too small a sample and too many conditions.

Recruitment of engineers or researchers with relevant experience; Maintenance staff are used to understand business and verification processes. Different but comparable packages of questions by difficulty, type of problem, cross-exposed by participants and balanced in sequence. The same person does not look at the same issue repeatedly on both conditions. The real case requires authorization for dissensitization; Synthetic failure is clearly marked and not confused with real evidence on the ground.

The main indicator is the timing of the analysis of reports on issues that have been assessed independently as eligible, while reporting on the completion rate and time-consuming of all mandates, avoiding retaining only successful mandates. The quality of diagnosis is a common indicator of importance: accuracy of evidence, accuracy of positioning, alternative interpretation of coverage and operationality of repair, each with a rating anchor. Blind persons are as unaware as possible of the conditions of the experiment, with at least some of the samples being rated independently, divided arbitrations and reporting consistency.

Sub-indicators include rates of unjustified attribution, acceptance rates for erroneous recommendations, manual rewrite, correct refusals, subjective workload and availability. AI Response waiting, verification and error correction time is charged to the total analysis cost. Do not compare model reasoning time only.

The small pilot is used to test feasibility, mission difficulty, time difference and consistency. Numbers cannot be automatically guaranteed statistical effectiveness by “common practices”; The main experiment is designed for efficacy or precision after determining in advance the minimum meaningful difference. The principles for reporting on pilot studies may be referred to in the feasibility study, but the clinical reporting guide is not a direct template for HCI experiments. [6]

## Experiment two, are there any improvements at the site?

The scene is planned on the basis of the projected size of the user, for a building of less than 10 maintenance staff and less than five office personnel. One week of instrumentation calibration, two weeks of baseline collection, and a specific improvement approved for two to four weeks; This is a scheduling recommendation, not a guarantee that sufficient data will be collected.

What can be randomly distributed is a low-risk alert strategy for independent missions, rather than randomly changing offers and privileges. Team collaboration may be divided by team or time when there is interference, but the number of teams is not suitable for strong cause and effect conclusions. The report is preliminary evidence on the ground if it can only be compared from time to time to record changes in personnel, workload, difficulty, training and networks over the same period.

The difficulty of registering each case, source, type of task, start time, software release version, outcome and cause of absence. Key operational indicators recommend the selection of workers plus office documentation and manual minutes; On-site construction, waiting material, queue and systems waiting to be separated. Number of revisions returned, first pass rate, number of independent errors, failure and failure rate, quality guard. Manual working hours cannot be replaced by natural time to be submitted to the confirmed.

Continuous inclusion of eligible cases with ex ante exclusion criteria; Cases of failure, abandonment and incomplete data retained. Many cases come from the same employee or project and cannot be considered as independent participants. A small sample shows the individual and stratification distribution, and the primary experiment is left to the statistical partner to determine a hybrid effect model or an appropriate concentration extrapolation; Do not falsify large samples with a large number of log events.

## XI Calculation of costs and benefits

The cost of software maintenance is calculated separately from the cost of business operations. Maintenance costs include problem detection, sorting, diagnosis, repair, regression testing, approval issuance, manual verification and AI operations; The cost of the enterprise includes documentation, auditing, back-to-work and independent measurement of wrongs. The one-time cost of the development is shown separately and is amortized on the basis of the agreed cycle.

Single case labour cost = workers ' manual minutes x workers ' combined cost per minute + office manual minutes x office combined costs per minute. The total cost of support will also need to be added to manual verification, operation, maintenance and additional error costs. Net monthly savings = comparative monthly caseload x difference in individual costs – constant additional costs for the month. Do not count back-to-work with manual minutes.

The example is only a demonstration of calculation: a potential labour saving of $18, assuming a reduction of three minutes per case and four minutes per case for office at a rate of two and three dollars per minute; If there is a $5 increase in verification and operations per case, or $13 net, the fixed maintenance cost is still to be deducted. Rates, minutes and number of items are assumed and are not the result of the project. Time savings represent the release of capacity and do not automatically represent a reduction in wages or redundancy benefits.

The free-of-charge package is not a continuous zero-cost guarantee. Recording of actual calls, input output length, delay, failure and manual take-over; The level is depleted by manual processes and does not affect the operation of operations.

## XII Innovative assumptions and paper structure

One of the candidate innovations is to link the role to version of the diagnostic evidence chain, linking workers ' submission, office feedback, software release and eventual improvement, explaining the cross-cutting issues that cannot be covered by common hits on the funnel. Candidate Innovation II is a diagnostic card with a counter-argument and a negative answer to test whether it reduces the cause of error. Candidate III is to link each software fixation to quality bars, evidence of effects and withdrawal decisions, rather than to evaluate whether model answers are good or not.

These contributions will continue to be searched for, inter alia, the advanced UI, AIOps, procssesmining, human AI debugging, LLM root cause economy and self-healthing software. Research already exists to cover automated monitoring and self-adaptation; "First AI backstage" cannot be declared. A matrix of relevant work is established to document input data, analysis modules, human rights privileges, level of implementation automation, control conditions and on-site assessment.

The structure of the papers is suggested as scenes and problems, related work, system and evidence constraints, diagnostic experiments, limited field deployment, failures and limitations, and design inspiration. Priority is given to a single issue, without all the introduction of a multi-modular, fine-tuning, enhanced learning and autonomous deployment. Pictures and voice are only experimented with incremental value on specific issues where there is insufficient evidence of text.

## XIII Collaborative division of labour and implementation of checkpoints

The research manager is responsible for the agreement, agreement, inclusion of standards and analysis plans; Business specialists are responsible for process reasonableness and quality standards; Engineers are responsible for recording, reproducing and publishing incidents; Independent evaluation is responsible for the diagnosis of true values; Statistical collaborators are responsible for sample and extrapolation. AI is not a substitute for independent evaluation.

Phase one, which collates the calibre and background visibility of events, is available only for mandated research cases. Phase 2 shadow operations, AI producing only drafts, statistical errors and missing evidence. Phase III compares manual with auxiliary diagnosis. Phase IV was approved for individual site improvements. Phase 5 considers the generation of automatic patches in isolated environments.

The criteria for moving to the next stage of each phase are subject to prior consultation: the adequacy of data coverage, the acceptability of unsupported explanations, manual verification of whether the burden is less than the proceeds, and the increase in critical quality errors. No statistical differences can be used to claim that there is no risk. At this stage, individual behaviour is not automatically published and hidden, and the administrator ' s page is not mistook as a participant without knowledge.

## XIV Specific issues for discussion by peers

What difficulties of use arise from interfaces, business policies, mission difficulties, or networks, and can they be distinguished from existing evidence? The analysis module should be error, case, transition cycle or iterative proposal? Who created the independent real value? How can I identify AI simply duplicate the logs and not save the diagnosis? Is the rule baseline sufficient? What improvements allow for random distribution, and what team disruptions exist? What are the cost calibrations that the enterprise is willing to provide? What negative results are also of value?

The first discussion suggested three dissensitization kits and a complete chain of evidence, rather than a commitment to increase the percentage first. The objectives are to determine the main research issues, collect boundaries and an enforceable control experiment.

## References

[1] IBM. Production Using Self Building Autonologic Technology. MAPEK control cycle. https://www.redbooks.ibm.com/redbooks/pdfs/sg246665.pdf

[2] Rodden K, Hutchinson H, Fu X. Measuring the User Experience on a Large Scale User Centered Metrics for Web Applications. CHI 2010. https://research.google/pubs/measuring-the-user-experience-on-a-large-scale-user-centered-metrics-for-web-applications/

[3] IEEE Task Force on Process Mining. Process Mining Manifesto. https://www.tf-pm.org/resources/manifesto

[4] Amershi S et al. Guidelines for Human AI Interaction. CHI 2019. https://doi.org/10.1145/3290605.3300233

[5] Buçinca Z, Malaya M B, Gajos K Z. To Trust or to Think Cognitive Forcing Functions Can Reduce Overreliance on AI assisted Decision making. CSCW 2021. https://doi.org/10.1145/3449287

[6] Eldridge S M et al. CONSORT 2010 statement extension to randomised pilot and feasibility trials. BMJ 2016. https://doi.org/10.1136/bmj.i5239

[7] NIST. Artificial Intelligence Risk Management Framework AI RMF 1.0. 2023. https://doi.org/10.6028/NIST.AI.100-1

The date for the verification of information was 5 November 2026. The above is the methodological basis for targeted retrieval and is not an exhaustive systematic overview. [7] To serve as a framework for risk and governance discussions; This does not constitute a legal or ethical review. Formal experiments should follow the research approval process applicable to the institution.
