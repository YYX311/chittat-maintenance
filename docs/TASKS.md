# 交付物 1：前后端任务拆解清单（按功能闭环划分）

> [!IMPORTANT]
> **全站唯一技术基线与已拍板架构决策**
> 1. **统一字段命名风格**：全站 HTTP 接口层（Path 参数、Query 参数、Request JSON Body、Response JSON Body、Error 响应体）**强制统一使用 `camelCase`**。PostgreSQL 物理表列名使用 `snake_case`，统一在服务端数据访问层做显式双向转换，严禁任何 `snake_case` 键名泄漏至前端。
> 2. **一套代码 · 双底座同构部署（当前 Cloudflare 免费运行 ↔ 随时零改动切 Node + Docker + PostgreSQL）**：Cloudflare 免费版仅支持无状态 Workers（不支持直接运行收费的 Docker 容器），因此接口与后台逻辑按**标准 PostgreSQL 16 + S3 对象存储 + Web 标准 API** 设计：**现阶段零服务器成本**运行于 `Cloudflare Workers Free（vinext）+ Hyperdrive + Supabase PostgreSQL Free + Cron Triggers`；**同时同步保留并维护仓库 `Dockerfile` 与 `docker-compose.yml`（`Node.js 24 + Docker + PostgreSQL 16 + Python 3.12 分析容器`）**。后续一旦配备自有服务器或云主机，前端与 `/api/v1/*` 后端代码无需改动一行即可直接容器化启动。推送统一采用无原生 C++ 依赖的 **Web Crypto VAPID**；统计监测采用 **“SQL/TypeScript 轻量直算（支撑 L1/L2 秒开）+ 独立 Python 分析脚本写回 `analytics_snapshots`（支撑 L3 高阶模型，当前可由免费 GitHub Actions 定时运行，切 Docker 后作为 sidecar 容器运行）”**。
> 3. **三级就地修正权限边界（架构师优化拍板）**：
>    - **L0 现场事实锁定区（禁止维修部修改，有问题必须走字段级退回）**：`startedAt`、`completedAt`、现场实拍 `photos` 增删、客户现场手写签名 `customerSignature`。
>    - **L1 允许维修部就地修正并自动生成“纠正三元组”区（改后直接确认、免退回、自动向师傅发免操作知会）**：`date`、`address`、`tower`、`floor`、`flat`、`customerType`、`customer`、`contact`、`occupant`、`phone`、`brand`、`material`、`notes`、`serviceRemark1`、`serviceRemark2`、`serviceRemark3`，以及工作明细 `items[]` 的 `preset`、`description`、`model`、`brand`、`qty`、`unit`、`reference`（例如维修部直接对照铭牌相片补全 `model`）。
>    - **L2 纯维修部商务核定区（直接填写，不产生纠正三元组、不通知师傅）**：`projectId`、`projectCode`、`projectName`、`contractRef`、`coverage`、`coverageNotes`、正式单价 `price`、`priceDrafts`、`discountAmount`、`chargeAmount`、`paymentTerms`、`remark`、`remarkTemplate`、`invoiceDate`、`invoiceRef`、`ledger`。
> 4. **研究工作台分期决策（架构师优化拍板）**：**L1（本周概览）与 L2（流程地图 + SPC 控制图 + 生存曲线）合并为一期同步交付**，原因在于 L1 负责发现指标波动、L2 负责定位卡点环节，且两者均可在 Cloudflare Worker 内通过纯 SQL + TypeScript 在 `30ms` 内实时算出；L3（贝叶斯分层回归 + LightGBM/SHAP 影子风险模型）折叠为二级实验室面板，由离线 Python 批处理异步填充。
> 5. **取消 SLA 超时阈值与固定营业时间段限制（已按指示拍板）**：机电现场抢修与外勤排班不受固定朝九晚六时段限制，全站**不设 SLA 超时红线、不设超时红字催办、不按固定营业时间裁剪时长**；统一记录并客观展示进入当前阶段后的真实自然等待分钟数 `waitingMinutes`，仅用于呈现“球在谁手上 · 已停留多久 · 下一步动作”及列表排序。
> 6. **统一数据格式与并发控制**：时间戳为 UTC ISO 8601（`YYYY-MM-DDTHH:mm:ss.sssZ`）；业务日期为香港自然日（`YYYY-MM-DD`）；现场开完工时间为 `YYYY-MM-DDTHH:mm`；港币金额为十进制字符串（正则 `^\d{1,9}(\.\d{1,2})?$`）；主键与幂等键为小写 UUID v4；案件新建初始 `serverVersion = 0`，每次写操作递增 `1`，乐观锁失配一律返回 HTTP `409`（`errorCode: "VERSION_CONFLICT"`）。

---

## 闭环总览与并行开发拓扑

```mermaid
flowchart TB
    L1["功能闭环 1<br/>共享接续状态（球在谁手上 + 自然停留时长）"]
    L2["功能闭环 2<br/>字段级结构化退回与直跳修复"]
    L3["功能闭环 3<br/>三级权限就地修正与纠正三元组"]
    L4["功能闭环 4<br/>现场参考报价、阈值审批与客户签名"]
    L5["功能闭环 5<br/>PWA 离线草稿、压缩相片与批量同步"]
    L6["功能闭环 6<br/>Web Crypto 推送订阅与站内通知"]
    L7["功能闭环 7<br/>Outbox + OCEL 2.0 与 AI 数据集导出"]
    L8["功能闭环 8<br/>研究工作台 L1+L2 实时诊断与 L3 实验室"]

    L1 --> L2 & L3 & L4 & L5
    L2 & L3 --> L6
    L2 & L3 & L4 --> L7
    L7 --> L8
```

---

## 功能闭环 1：共享接续状态（“球在谁手上”与停留计时）及工作台读写基座

**闭环目标**：消除三端对“当前轮到谁、已停留多久、下一步做什么”的理解偏差，统一由服务端派生无超时评判压力的客观 `ballState` 接续状态协议。
**关联接口**：`GET /api/v1/workspace`、`POST /api/v1/cases`、`GET /api/v1/cases/{caseId}`

### 【前端UI与交互改动点】
1. **三端通用组件 `HandoverBallBadge`**：
   - 消费统一 `ballState` 结构（`ballOwnerRole`、`ballOwnerUserId`、`ballOwnerName`、`stageLabel`、`stageEnteredAt`、`waitingMinutes`、`nextActionCode`、`nextActionLabel`）。
   - 视觉与文案规范：不设超时红字警告；`ballOwnerRole = "worker"` 显示清晰蓝底胶囊标签（提示待师傅操作及自然停留时长）；`ballOwnerRole = "office"` 显示靛青中性标签（提示维修部处理中及自然停留时长）；`ballOwnerRole = "none"` 显示灰绿色静态“已完成单据签发”标签。
2. **维修部桌面端任务页改造**：
   - 顶部 4 张状态卡（`submitted` 待覆核、`revision` 修改中、`draft` 草稿、`needsInfo` 待维修人员回覆）接入 `summaryCounts` 实时计数，点击卡片按对应状态筛选。
   - 任务表格“跟进”列替换为 `HandoverBallBadge`，默认排序按状态优先级（`submitted > revision > draft > needsInfo`）及 `waitingMinutes` 自然等待时长降序排列。
   - 维修部首次点击打开 `status = "submitted"` 案件时，请求 `GET /api/v1/cases/{caseId}?markReviewOpened=true`。
3. **师傅移动端任务页改造**：
   - 首页拆分为上下两栏：顶栏置顶“需您补交（`needsInfo`）”卡片并直接展示待改字段数与 `HandoverBallBadge`；下栏展示“处理中与已完成”卡片，当 `ballOwnerRole = "office"` 时明确展示“维修部覆核中 · 暂无需操作”。
4. **工程拆分与缓存层升级**：
   - 引入 TanStack Query 接管 `GET /api/v1/workspace`（配合 `If-None-Match` ETag 实现 `304` 零流量刷新）与 `GET /api/v1/cases/{caseId}`。
   - 将原 `src/Workspace.jsx` 拆分为 `features/case-list`、`features/case-form`、`features/pricing`、`features/handover-ball` 四个 TypeScript 模块。

### 【后端数据与逻辑改动点】
1. **数据库变更**：
   - `cases` 表新增列 `stage_entered_at timestamptz NOT NULL DEFAULT now()`，仅在 `status` 发生跨状态跃迁时更新，同状态草稿保存不重置；建立复合索引 `cases_active_status_stage_idx ON cases(status, stage_entered_at) WHERE deleted_at IS NULL`。
2. **Cloudflare Hyperdrive 顺序查询约束与 `ballState` 计算**：
   - 严格遵守 `cloudflare/db.ts` 单请求 `max: 1` 连接池约束，工作台查询使用单条 CTE SQL 聚合案件与项目字典，禁止在同一请求内并发发起多条未串行化的 `db().query`。
   - 新建案件（`POST /api/v1/cases`）在事务内使用 `pg_advisory_xact_lock(hashtext(clientId))` 保证弱网重试幂等，创建即分配全局递增 `CT-MNA-XXXX` 作为 `serviceNo` 与 `entryNo`，初始 `serverVersion = 0`。
   - 自然停留分钟数 `waitingMinutes = floor((now - stage_entered_at) / 60s)`（全天候 24 小时客观连续计时，无固定作息窗口裁剪、无超时阈值表）：
     - `editing`：`ballOwnerRole = "worker"`，`nextActionCode = "completeAndSubmit"`；
     - `submitted`：`ballOwnerRole = "office"`，`nextActionCode = "reviewCase"`；
     - `draft` / `revision`：`ballOwnerRole = "office"`，`nextActionCode = "confirmOrReturn"`；
     - `needsInfo`：`ballOwnerRole = "worker"`，`nextActionCode = "fixReturnedFields"`；
     - `approved`：`ballOwnerRole = "office"`，`nextActionCode = "issueDocuments"`；
     - `issued`：`ballOwnerRole = "none"`，`waitingMinutes = 0`，`nextActionCode = "none"`。

---

## 功能闭环 2：字段级结构化退回与师傅端直跳修复

**闭环目标**：退回精确绑定到具体字段、工作明细行或相片，强制选填结构化原因，师傅打开退回单直接定位到问题栏位修复后补交。
**关联接口**：`POST /api/v1/cases/{caseId}/return`、`POST /api/v1/cases/{caseId}/submit`

### 【前端UI与交互改动点】
1. **维修部端字段级退回标记器**：
   - 在每个 L0/L1 字段标题旁、每条工作明细行尾、每张现场相片缩略图右上角增加“标记退回”按钮。
   - 点击弹出结构化退回面板：必选 `fieldKey`（明细字段自动带入 `itemId`，相片自动带入 `photoId`）、必选 `reasonCode`（9 项枚举：`missingPhoto | blurryPhoto | equipmentMismatch | quantityDiscrepancy | unclearDescription | timeDiscrepancy | locationMismatch | customerRequestChanged | other`）、必填具体补充指引 `instruction`（`1..500` 字符）。
   - 底部悬浮栏汇总当前已标记的 `1..20` 个退回项，点击“确认退回师傅”一次性调用 `POST /api/v1/cases/{caseId}/return`。
2. **师傅端退回修复导航条与直跳高亮**：
   - `status = "needsInfo"` 时顶部固定展示待修复清单胶囊（显示“待处理 X / 共 Y 项”）。
   - 点击任一胶囊自动切到对应步骤页、滚动聚焦目标输入框或相片槽位，输入框外框高亮橙红色并在正下方展示维修部的 `reasonCode` 标签与 `instruction`。
   - 师傅修改该栏位内容或填写不少于 2 字的 `workerReply` 解释后，点击“已核对处理”；仅当所有未解决退回项均标记完成后，底部“重新提交服务单”主按钮才激活。

### 【后端数据与逻辑改动点】
1. **数据库变更**：
   - 新增表 `case_feedback_items`（列：`id uuid PRIMARY KEY`、`case_id uuid NOT NULL REFERENCES cases(id)`、`submission_round integer NOT NULL`、`field_key text NOT NULL`、`item_id text`、`photo_id text`、`reason_code text NOT NULL`、`instruction text NOT NULL`、`created_by uuid NOT NULL REFERENCES "user"(id)`、`created_at timestamptz NOT NULL DEFAULT now()`、`addressed boolean NOT NULL DEFAULT false`、`worker_reply text NOT NULL DEFAULT ''`、`resolved boolean NOT NULL DEFAULT false`、`resolved_at timestamptz`）。
2. **退回与补交事务校验**：
   - `POST /api/v1/cases/{caseId}/return`：校验调用者为 `office` / `manager`，案件状态为 `submitted` 或 `draft`，乐观锁 `serverVersion` 一致；校验明细级 `fieldKey` 必传有效 `itemId`、相片级必传有效 `photoId`；更新 `status = 'needsInfo'`、`stage_entered_at = now()`，写入 `domain_events_outbox` 与 `staff_notifications`，并通过 Worker `ctx.waitUntil()` 异步触发 Web Push。
   - `POST /api/v1/cases/{caseId}/submit`：校验调用者为案件创建者 `worker`，校验全部现场必填项与开完工时间确认标记；若原状态为 `needsInfo`，逐条核对所有 `resolved = false` 的 `case_feedback_items` 是否均包含在 `resolutions` 数组中且已完成内容修改或附非空 `workerReply`；通过后冻结新一版 `case_versions (kind = 'service')` 快照，置 `status = 'submitted'`。

---

## 功能闭环 3：三级权限就地修正留痕、免操作知会与确认出单（纠正三元组采集）

**闭环目标**：维修部对 L1 字段（如根据铭牌相片补全设备型号、规范化地址与描述）直接就地修改并确认出单，事务内自动提取“师傅原值 → 维修部终值”纠正三元组用于未来 AI 学习，并向师傅发送免操作知会。
**关联接口**：`PATCH /api/v1/cases/{caseId}`、`POST /api/v1/cases/{caseId}/confirm`、`POST /api/v1/cases/{caseId}/documents`

### 【前端UI与交互改动点】
1. **维修部覆核页三级权限视觉控件**：
   - **L0 锁定区**（`startedAt`、`completedAt`、师傅现场相片、客户手写签名）：展示锁形图标与只读灰底，附快捷按钮“有问题？点此按字段退回”。
   - **L1 就地修正区**：当维修部输入值与师傅最新提交快照不一致时，字段左侧出现蓝色差异竖线，浮现原值气泡“师傅原填：XXX”及原因标签选择器 `correctionReasonCode`（枚举：`typoCleanup | inferredFromPhoto | customerMasterAligned | unitQuantityNormalized | wordingRefined | other`）。
   - **L2 商务核定区**（Project Code、保养状态、单价 `price`、优惠 `discountAmount`、工程收费 `chargeAmount`、付款条款、发票日期、33 列 INDEX 台账 `ledger`）：常规商务录入，不显示就地修正提示。
2. **确认固化与正式 PDF 签发**：
   - 点击“确认并更新 INDEX”调用 `POST /api/v1/cases/{caseId}/confirm`，成功后提示本次自动归档的纠正三元组条数。
   - 在已确认详情区点击生成正式文件调用 `POST /api/v1/cases/{caseId}/documents`（支持 `service | confirmation | quotation | invoice`）；首次生成 `quotation` 或 `invoice` 时案件状态自动跃迁至 `issued`。
3. **师傅端免操作修正对照卡**：
   - 师傅端详情页新增折叠面板“维修部资料整理记录（免操作）”，列表展示被代改字段的 `workerOriginalValue → officeFinalValue` 与原因说明，帮助师傅在后续填单中自然对齐规范。

### 【后端数据与逻辑改动点】
1. **数据库变更**：
   - 新增表 `case_correction_triples`（列：`id uuid PRIMARY KEY`、`case_id uuid NOT NULL REFERENCES cases(id)`、`service_revision integer NOT NULL`、`confirmation_revision integer NOT NULL`、`field_key text NOT NULL`、`item_id text`、`worker_original_value jsonb NOT NULL`、`office_final_value jsonb NOT NULL`、`reason_code text NOT NULL`、`case_context jsonb NOT NULL`、`photo_asset_keys text[] NOT NULL DEFAULT '{}'`、`worker_user_id uuid NOT NULL`、`office_user_id uuid NOT NULL`、`corrected_at timestamptz NOT NULL DEFAULT now()`）。
2. **字段权限强制校验与三元组提取**：
   - `PATCH /api/v1/cases/{caseId}`：若 `staff.role !== 'worker'` 且案件 `source = 'worker'`，检测到请求体变更任何 L0 字段时立即抛出 HTTP `403`（`errorCode: "FIELD_READONLY_FOR_ROLE"`）；若 `staff.role === 'worker'`，检测到请求体包含任何 L2 商务字段时同样抛出 HTTP `403`。
   - `POST /api/v1/cases/{caseId}/confirm`：校验商务必填项、Project Code 有效性及 `quoteApprovalRequired === false`；对比最新一版 `service` 快照与当前案件的所有 L1 字段，自动提取变更项写入 `case_correction_triples`；分配 `CT-MNA<YY>-Q-[S-]<NNN>` 与 `CT-MNA<YY>-I-[S-]<NNN>` 编号，保存 `confirmation` 快照；若生成三元组数量 `> 0`，写入一条 `actionRequired = false` 的 `inPlaceCorrectionNotice` 站内通知并异步推送给原师傅。
   - `POST /api/v1/cases/{caseId}/documents`：兼容 Cloudflare Workers PDF 生成器（`cloudflare/pdf-assets.ts`），写入私有对象存储与 `assets` 表；若 `kind` 为 `quotation` 或 `invoice` 且当前 `status = 'approved'`，同步更新 `status = 'issued'`、`issued_at = now()`、`stage_entered_at = now()`。

---

## 功能闭环 4：现场参考报价、阈值审批与客户电子签名

**闭环目标**：支持师傅在现场从标准价目表勾选项目即时算出参考报价并请客户手写签名确认，同时将现场参考价与内部正式结算价物理隔离，超限单自动走维修部审批。
**关联接口**：`POST /api/v1/cases/{caseId}/signature`、`POST /api/v1/cases/{caseId}/quote-approval`

### 【前端UI与交互改动点】
1. **师傅端现场参考报价面板**：
   - 基于 `workspace.priceCatalog` 自动带出 `preset 0..13` 的 `referenceUnitPrice`，乘以 `qty` 实时汇总 `fieldQuoteTotal`。
   - 若 `coverage = "contract"`（保养合约内），界面隐藏单价与总额，仅展示“保养合约涵盖项目确认”与工作明细数量；其余保养状态展示参考总额及提示语“现场参考金额，最终结算以维修部正式报价单为准”。
   - 当包含自定义项目（`preset = 14`）、手工调整参考单价或 `fieldQuoteTotal > 5000.00` 时，显示橙色提示条“已触发超限规则，提交后由维修部核准报价”。
2. **客户手写电子签名交互**：
   - 提供触控防抖 Canvas 签名板，展示当前工作明细摘要，录入 `signerName`、`signerRole`（`tenant | owner | propertyStaff | representative`）后导出 PNG（`<= 512KB`）调用 `POST /api/v1/cases/{caseId}/signature`。
   - 签名完成后若师傅再增删修改 `items`，前端弹窗警告“修改工作明细将使已签客户签名失效，需重新签署”。
3. **维修部现场报价审批卡**：
   - 覆核页针对 `fieldQuote.quoteApprovalRequired = true` 的案件置顶显示橙色审批卡与触发原因枚举 `quoteApprovalReasons`，维修部或经理核定正式单价后调用 `POST /api/v1/cases/{caseId}/quote-approval` 完成核准，随后解锁“确认出单”按钮。

### 【后端数据与逻辑改动点】
1. **数据库变更**：
   - 新增表 `price_catalog`（列：`preset integer PRIMARY KEY CHECK (preset BETWEEN 0 AND 14)`、`category text NOT NULL`、`title_zh text NOT NULL`、`title_en text NOT NULL`、`unit text NOT NULL`、`default_unit_price numeric(12,2) NOT NULL`、`allow_worker_custom_price boolean NOT NULL DEFAULT false`、`auto_approve_max_qty numeric(12,2) NOT NULL DEFAULT 10`、`active boolean NOT NULL DEFAULT true`）。
   - 新增表 `case_signatures`（列：`id uuid PRIMARY KEY`、`case_id uuid NOT NULL REFERENCES cases(id)`、`asset_key text NOT NULL REFERENCES assets(key)`、`sha256 char(64) NOT NULL`、`signer_name text NOT NULL`、`signer_role text NOT NULL`、`coverage_mode text NOT NULL`、`agreed_reference_total numeric(12,2)`、`items_digest char(64) NOT NULL`、`signed_at timestamptz NOT NULL`、`voided_at timestamptz`、`created_by uuid NOT NULL`）。
   - 新增表 `case_quote_approvals`（列：`id uuid PRIMARY KEY`、`case_id uuid NOT NULL REFERENCES cases(id)`、`case_version integer NOT NULL`、`decision text NOT NULL CHECK (decision IN ('approved', 'adjusted'))`、`approved_total numeric(12,2) NOT NULL`、`note text NOT NULL`、`approved_by uuid NOT NULL`、`approved_at timestamptz NOT NULL DEFAULT now()`）。
2. **双轨价格隔离、自动送审阈值与签名私隐保护**：
   - 序列化案件响应时，若请求者 `role === "worker"`，强制将每条 `items[].price`、`discountAmount`、`chargeAmount`、`priceDrafts` 脱敏置为 `null`（师傅仅可见 `referenceUnitPrice`、`referenceSubtotal`、`fieldQuote`）。
   - **已定稿送审阈值规则**：单张案件 `fieldQuoteTotal > 5000.00` HKD（阈值由环境变量 `FIELD_QUOTE_THRESHOLD_HKD` 配置，默认 `5000.00`）、或包含 `preset = 14`（其他自定义项）、或手工改动标准参考单价时，服务端自动置 `quoteApprovalRequired = true`、`quoteApprovalStatus = "pending"`；当 `coverage = "contract"`（月保包干）时，服务端置 `displayAmountToCustomer = false`，师傅端隐藏金额仅请客户签字确认工作明细。
   - **已定稿签名防篡改与香港 PDPO 私隐边界**：上传签名时计算并绑定当前 `items` 的 SHA-256 摘要 `itemsDigest`；在 `PATCH /api/v1/cases/{caseId}` 中若 `items` 发生任何变更且摘要不一致，自动更新 `voided_at = now()` 并返回 `signatureStatus = "voidedByEdit"` 要求重签。签名图像资产打标 `asset_kind = 'signature'`，仅用于合成受保护的服务单 PDF，硬编码禁止进入研究导出与任何外部 AI 模型输入。

---

## 功能闭环 5：PWA 离线草稿、客户端压缩相片上传与幂等批量同步

**闭环目标**：将系统升级为完整可安装渐进式 Web App（PWA），支持无信号机房离线建单、改单、拍照入队，恢复网络后幂等批量重放并精确处理版本冲突。
**关联接口**：`POST /api/v1/cases/{caseId}/assets`、`POST /api/v1/sync/batch`

### 【前端UI与交互改动点】
1. **PWA Manifest 与 Serwist Service Worker**：
   - 提供 `public/manifest.webmanifest`、全尺寸图标及 iOS Standalone 元标签；Service Worker 预缓存静态构建产物与离线页面壳，严禁缓存 `/api/assets/*` 私有附件与 `/api/v1/research/*` 敏感数据。
2. **Dexie 本地离线存储与相片预压缩**：
   - 使用 IndexedDB 维护离线草稿、有序操作发件箱 `offlineOutbox` 及相片二进制队列 `photoUploadQueue`。
   - 拍照后客户端执行 `browser-image-compression`（长边 `<= 2048px`，目标 `<= 1.5MB`），计算二进制 `sha256`，联网后先串行调用 `POST /api/v1/cases/{caseId}/assets` 获取 `assetKey`，再调用 `POST /api/v1/sync/batch` 重放草稿与提交动作。
3. **版本冲突对比抽屉**：
   - 对 `POST /api/v1/sync/batch` 返回 `outcome = "conflict"` 的单据，存入本地冲突队列并展示逐字段冲突对照表（本地离线值 vs 服务端最新值），由员工人工裁决保留方案后基于最新 `serverVersion` 重新提交。

### 【后端数据与逻辑改动点】
1. **数据库变更**：
   - 新增幂等记录表 `idempotency_records`（列：`operation_id uuid PRIMARY KEY`、`actor_user_id uuid NOT NULL`、`endpoint text NOT NULL`、`request_hash char(64) NOT NULL`、`response_payload jsonb NOT NULL`、`created_at timestamptz NOT NULL DEFAULT now()`）。
   - `assets` 表新增列 `sha256 char(64)`、`asset_kind text NOT NULL DEFAULT 'photo'`、`original_byte_size integer`、`captured_at timestamptz`，并在 `(case_id, sha256, asset_kind)` 上建立唯一索引实现重传自动去重。
2. **顺序子事务批量同步器与无静默覆盖风控（适配 Hyperdrive 单连接）**：
   - **已定稿并发冲突裁决策略（严禁后写入静默覆盖）**：`POST /api/v1/sync/batch` 在单条数据库连接内使用 `SAVEPOINT op_i` 顺序遍历 `1..25` 条离线操作，逐条严格比对 `baseServerVersion`；一旦失配立即 `ROLLBACK TO SAVEPOINT op_i`，返回 `outcome = "conflict"` 与逐字段差异 `conflictingFields`，同批次其余无冲突的正常单据继续照常落库。

---

## 功能闭环 6：Web Crypto 原生推送订阅与站内通知中心

**闭环目标**：基于无原生依赖的 Web Crypto API 在 Cloudflare Workers 内原生实现 VAPID Web Push 实时通知与香港时间每日 09:00 维修部积压汇总，配套站内通知中心兜底。
**关联接口**：`POST /api/v1/notifications/subscriptions`、`GET /api/v1/notifications`、`POST /api/v1/notifications/read`

### 【前端UI与交互改动点】
1. **通知中心抽屉与一键直达**：
   - 师傅端与维修部端顶栏统一放置通知铃铛与未读数字徽章；通知列表按“需立即处理（退回补交、新提交覆核、超限报价待批）”与“仅知会（就地修正记录、每日汇总）”分签展示，点击自动跳转对应案件及字段。
2. **跨平台推送授权引导**：
   - 针对未加入主屏幕的 iOS Safari 显示“分享 → 添加到主屏幕以开启实时通知”指引条；已安装 PWA 或桌面/Android 端直接调用 `PushManager.subscribe` 并上报至 `POST /api/v1/notifications/subscriptions`。

### 【后端数据与逻辑改动点】
1. **数据库变更**：
   - 新增表 `push_subscriptions`（列：`id uuid PRIMARY KEY`、`user_id uuid NOT NULL REFERENCES "user"(id)`、`endpoint text NOT NULL UNIQUE`、`p256dh_key text NOT NULL`、`auth_key text NOT NULL`、`platform text NOT NULL`、`is_standalone_pwa boolean NOT NULL DEFAULT false`、`daily_digest_enabled boolean NOT NULL DEFAULT true`、`active boolean NOT NULL DEFAULT true`、`updated_at timestamptz NOT NULL DEFAULT now()`）。
   - 新增表 `staff_notifications`（列：`id uuid PRIMARY KEY`、`recipient_user_id uuid NOT NULL REFERENCES "user"(id)`、`kind text NOT NULL`、`action_required boolean NOT NULL`、`case_id uuid REFERENCES cases(id)`、`service_no text`、`title text NOT NULL`、`body text NOT NULL`、`target_field_key text`、`read_at timestamptz`、`created_at timestamptz NOT NULL DEFAULT now()`）。
2. **Cloudflare Workers 原生 Web Push、Cron Trigger 与 Supabase 保活**：
   - 使用标准 `crypto.subtle` 实现 VAPID ES256 签名与 RFC 8291 消息加密，在业务接口响应后通过 `ctx.waitUntil()` 异步投递 HTTP Web Push；收到推送服务端 `404` / `410` 时自动置 `active = false`。
   - **已定稿保活与连接池保护**：在 `wrangler.jsonc` 配置 `triggers.crons = ["0 1 * * 1-6"]`（对应香港时间周一至周六 `09:00`），在 `cloudflare/worker.ts` 导出 `scheduled()` 处理器统计当前待处理单数、发送每日汇总并兼作 Supabase Free 活跃保活查询（避免 7 天闲置自动暂停）；全部 Worker 数据库访问强制复用 `cloudflare/db.ts` 的单请求 `max: 1` Hyperdrive 连接池。

---

## 功能闭环 7：标准化事件底座（Transactional Outbox + OCEL 2.0）与 AI 训练数据集导出

**闭环目标**：通过事务发件箱构建零漏采的 OCEL 2.0 面向对象事件日志，支持研究员对退回/修正原因进行双盲复核计算 Cohen's $\kappa$，并输出附带完整 Datasheet 的标准 AI 训练数据。
**关联接口**：`POST /api/v1/research/telemetry`、`POST /api/v1/research/handover/codings`、`GET /api/v1/research/datasets/export`

### 【前端UI与交互改动点】
1. **客户端交互与异常遥测器**：
   - 在表单分步切换、必填拦截、断网离线、慢请求（`>= 1500ms`）、接口报错、核对卡 MRT 曝光及抽样主观问卷（费神度 `1..9`、疲倦度 `1..7`）节点写入本地遥测队列，节流批量上报至 `POST /api/v1/research/telemetry`。
2. **研究工作台“双盲编码与数据集导出”视图**：
   - 提供退回/修正样本编码台：研究员先独立标注 `humanTheme` 与 `humanReasonCode`，提交后对照查看 Workers AI（`@cf/qwen/qwen3.8-27b`）分类与原文引用并勾选 `aiQuoteVerified`，顶部实时展示样本量与人工-AI 一致性系数 Cohen's $\kappa$。
   - 提供一键导出 `ocel2`、`correctionTriples`、`episodes` JSON 数据包及配套 Markdown/JSON `Datasheet`。

### 【后端数据与逻辑改动点】
1. **数据库变更**：
   - 新增表 `domain_events_outbox`（列：`id uuid PRIMARY KEY`、`schema_version integer NOT NULL DEFAULT 2`、`event_type text NOT NULL`、`case_id uuid`、`actor_user_id uuid`、`actor_role text`、`objects jsonb NOT NULL`、`attributes jsonb NOT NULL`、`occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()`）。
   - 建立数据库标准视图 `v_ocel2_events` 与 `v_ocel2_objects`，统一映射 `case`、`quotation`、`invoice`、`photo`、`staff` 五类对象关系。
   - 新增/扩展表 `research_double_codings`（列：`target_id uuid PRIMARY KEY`、`target_kind text NOT NULL CHECK (target_kind IN ('returnItem', 'correctionTriple'))`、`human_theme text NOT NULL`、`human_reason_code text NOT NULL`、`ai_theme text`、`ai_reason_code text`、`ai_evidence_quote text`、`ai_quote_verified boolean`、`coded_by uuid NOT NULL`、`coded_at timestamptz NOT NULL DEFAULT now()`）。
2. **服务端严格权限与化名脱敏**：
   - 所有研究接口强制双重校验有效员工会话及 `staff.phone === env.RESEARCH_ADMIN_PHONE`。
   - 导出数据时使用 `RESEARCH_PSEUDONYM_SECRET` 对人员与案件 ID 做 HMAC-SHA256 映射生成固定研究代号，彻底剔除客户姓名、电话、门牌、签名资产及未脱敏自由备注。

---

## 功能闭环 8：研究工作台三层改版（L1 本周概览 · L2 流程地图与控制图 · L3 研究实验室与影子风险模型）

**闭环目标**：修复研究页背景断层缺陷，一期同步上线 L1 本周概览与 L2 流程地图/控制图（Worker 内实时直算），将复杂的回归与影子风险模型收拢至 L3 研究实验室（离线 Python 快照驱动）。
**关联接口**：`GET /api/v1/research/overview`、`GET /api/v1/research/process-map`、`GET /api/v1/research/laboratory`、`POST /api/v1/research/snapshots/refresh`

### 【前端UI与交互改动点】
1. **全局背景修复与四栏清晰导航**：
   - 修复 `app/research/studio.module.css` 页面高度超过 `900px` 后露出灰底的样式缺陷，统一顶栏导航为：`本周概览（L1 默认首页）`、`流程地图与监测（L2）`、`研究实验室（L3）`、`交接编码与导出`。
2. **L1 本周概览（默认首页）**：
   - 顶部**数据健康条**：展示期间有效覆盖率、纳入服务单数、主观问卷回应率及缺漏项告警。
   - **4 张北极星指标卡**（首次通过率、提交→确认中位时长、现场→发票中位时长、期间退回单数）：均按真实自然经过时长统计，内置 ECharts 8 周 Sparkline 折线及环比涨跌徽章。
   - **“本周发现”白话摘要卡**：最多 3 条结构化自然语言洞察，每条附样本量 `n` 与证据强度标签。
3. **L2 流程地图与统计监测（一期同步上线）**：
   - 基于 React Flow 绘制 **DFG 直接跟随流程图**：节点展示停留单数，边展示流转次数与自然中位耗时；自动标橙最慢瓶颈边、标红 `维修部覆核 → 待师傅补充` 退回回路；点击任一边滑出抽屉展示 Top 3 退回原因、高频问题字段与脱敏案件编号。
   - 基于 ECharts 绘制**周度退回率 SPC `p-chart` 控制图**（含 `CL`、`UCL`、`LCL`、越限红点告警与 `n < 20` 精确二项控制限虚线标记）及**交接周期 Kaplan–Meier 生存曲线**（显式标出尚未确认的右删失样本）。
4. **L3 研究实验室（默认折叠高级模型参数）**：
   - 将原 H1–H4“支持/不支持”二元结论全面替换为**样本收集进度条 + 白话效应区间 + 贝叶斯分层模型后验概率**。
   - 展示 **LightGBM + SHAP 退回风险影子模型评估卡**：包含当前投放状态（`shadowOnly` 或 `mrtArm`）、AUC、Brier Score、校准曲线及全局 Top SHAP 风险特征。

### 【后端数据与逻辑改动点】
1. **数据库变更**：
   - 新增快照表 `analytics_snapshots`（列：`id uuid PRIMARY KEY`、`range_from date NOT NULL`、`range_to date NOT NULL`、`exclude_test boolean NOT NULL`、`algo_version text NOT NULL`、`laboratory_payload jsonb NOT NULL`、`computed_at timestamptz NOT NULL DEFAULT now()`，唯一约束 `(range_from, range_to, exclude_test)`）。
   - 新增影子预测表 `shadow_risk_predictions`（列：`id uuid PRIMARY KEY`、`case_id uuid NOT NULL REFERENCES cases(id)`、`submission_round integer NOT NULL`、`model_version text NOT NULL`、`predicted_return_prob numeric(5,4) NOT NULL`、`top_risk_fields jsonb NOT NULL`、`actual_returned boolean`、`shown_to_worker boolean NOT NULL DEFAULT false`、`predicted_at timestamptz NOT NULL DEFAULT now()`）。
2. **双层计算引擎与影子模型冷启动保护（适配 Cloudflare Workers CPU 限制）**：
   - **Tier-1 实时轻量引擎（运行于 Cloudflare Worker 内）**：`GET /api/v1/research/overview` 与 `GET /api/v1/research/process-map` 通过优化的 PostgreSQL 单次聚合查询 + 纯 TypeScript 统计函数直接计算北极星 KPI、DFG 边耗时、精确二项/正态 `p-chart` 控制限与经验 Kaplan–Meier 曲线，响应耗时 `< 50ms`，无需外部常驻服务即可实时可用。
   - **Tier-2 离线深度分析脚本（`scripts/compute-research-snapshot.py`）**：通过 GitHub Actions 定时任务或本地研究命令直连 Supabase PostgreSQL（`sslmode=verify-full`），运行 `PyMC` 分层贝叶斯采样与 `LightGBM + TreeSHAP` 批量影子推理及模型评估，将结果写回 `analytics_snapshots` 与 `shadow_risk_predictions`；`POST /api/v1/research/snapshots/refresh` 支持写入刷新请求队列或触发 Webhook。
   - **已定稿冷启动门禁**：在已结案历史样本 `< 200` 单、或验证集 `Brier Score > 0.20`、或 `AUC < 0.70` 期间，系统硬编码锁定 `deploymentMode = "shadowOnly"`（仅后台记录预测概率与 SHAP 因子，师傅端零展示、零感知，防止未校准模型干扰现场操作或污染 MRT 实验）。
