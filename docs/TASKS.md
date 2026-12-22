# 交付物 1：前后端任务拆解清单（按功能闭环划分） · Implementation checklist

[中文](#中文) · [English](#english)

## 中文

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

## English

> Machine translation for reference. Check the Chinese original for technical terms, thresholds and deployment instructions.

> [!IMPORTANT]
> **Only technical baseline for the site and boarded architecture decision**
> 1. **Harmonized field name style**: Full-station HTTP interface layer (Path parameter, Query parameter, Request JSON Body, Response JSON Body, Error responder)**Forced uniform use of `camelCase`**. The PostgreSQL physical table is listed using `snake_case`, where a two-way visible conversion is made at the service-end data access level, and any `snake_case` key name leaks to the front.
> 2. **System deployment (current Cloudflare running free of charge  ⁇  Nonde + Docker + PostgreSQL)**: Claudflare free version only supports stateless Walkers (Docker packagings that do not support direct running fees) and therefore interfaces and backstage logic are **standard PostgreSqL 16 + S3 object storage + Web Standard API**design: **current stage zero server costs**run on `Cloudflare Workers Free（vinext）+ Hyperdrive + Supabase PostgreSQL Free + Cron Triggers`; **Synthesize and maintain the repository `Dockerfile` with `docker-compose.yml` (`Node.js 24 + Docker + PostgreSQL 16 + Python 3.12 分析容器`)**. The front end and `/api/v1/*` backend code can be activated by direct packaging without a line change once the following is equipped with a server or cloud host. **Web Cripto VAPID**; Statistical monitoring uses **“SQL/TypeScript light straight runs (support L1/L2 seconds) + independent Python analysis scripts written back to `analytics_snapshots` (support L3 high-level models, currently run free GitHub Actions on time, cut Docker and then run as sidecar container)”**.
> 3. **Level III local amendment of permission boundaries (architect optimization board)**:
> - **L0 On-site fact-locking area (no office modifications, no field level changes required)**: `startedAt`, `completedAt`, live `photos` additions, deletions, and on-site handwritten signature of `customerSignature`.
> - **L1 allows the office to amend and automatically generate “correction of tri-chamber” areas (replacement of direct confirmation, non-release of modifications, automatic release of operational notification to technicians)**: `date`, `address`, `tower`, `floor`, `flat`, `customerType`, `customer`, `contact`, `occupant`, `phone`, `brand`, `material`, `notes`, `serviceRemark1`, `serviceRemark2`, `serviceRemark3`, `preset`, `description`, `model`, `brand`, `qty`, `unit`, `reference` (for example, `model` for direct control of the office. `items[]`
> - **L2 pure office business approved area (directly filled out without creating correction of tri-channel group, without notifying technician)**: `projectId`, `projectCode`, `projectName`, `contractRef`, `coverage`, `coverageNotes`, official unit price `price`, `priceDrafts`, `discountAmount`, `chargeAmount`, `paymentTerms`, `remark`, `remarkTemplate`, `invoiceDate`, `invoiceRef`, `ledger`.
> 4. **Step-by-step decision-making at the Research Desk (architect optimisation board)**:**L1 (overview of this week) and L2 (flow map + SPC control + survival curve) are combined into one phase of simultaneous delivery**because L1 is responsible for the detection of indicator fluctuations, L2 is responsible for the location of card points, and both can be calculated in real time within the Cloudflare Worker through pure SQL + TypeScript in `30ms`; L3 (Beyeth stratification regression + LightGBM/SHAP Shadow Risk Model) folded into a secondary laboratory panel filled with offline Python batch processing walk.
> 5. **The SLA time limit for excess hours and fixed operating time periods (set as indicated)**: no fixed nine-to-six hours limit for on-site electrical and electrical repairs and field shifts, no fixed SLA red line, no red-word excess hours, no fixed operating hours cut-off times**; A unified record and objective display of the true natural waiting minutes after entering the current phase, `waitingMinutes`, is used only to present the "who has the ball . How long has it been . Next move" and list sorting.
> 6. **Harmonized data format and co-production control**: Time stamp UTC ISO 8601 (`YYYY-MM-DDTHH:mm:ss.sssZ`); The date of operation is Hong Kong Natural Day (`YYYY-MM-DD`); The site was completed at `YYYY-MM-DDTHH:mm`; (a) The amount of the Hong Kong currency is a decimal string (register `^\d{1,9}(\.\d{1,2})?$`); Keys and quilts are lowercase UUID v4; New initial `serverVersion = 0` case, increasing `1` each writing operation, returns HTTP `409` (`errorCode: "VERSION_CONFLICT"`) with optimistic lock failure.

---

## Closed-ring overview and parallel development pounce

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

## Function closed ring 1: Shared continuation status (“who has the ball” and stop-time) and working desk reading and writing base

**Closed-ring objective**: to eliminate three-end misperceptions of “who is now, how long has it been, what to do next” and to harmonize an objective `ballState` succession agreement that is generated by the service provider without overtime judgement.
**Contribution interface**: `GET /api/v1/workspace`, `POST /api/v1/cases`, `GET /api/v1/cases/{caseId}`

### Front-end UI and interactive change point
1. **3-end generic assembly `HandoverBallBadge` **:
   - Uniform `ballState` structures (`ballOwnerRole`, `ballOwnerUserId`, `ballOwnerName`, `stageLabel`, `stageEnteredAt`, `waitingMinutes`, `nextActionCode`, `nextActionLabel`).
   - Visual and statutory norms: no time-out warning in red; `ballOwnerRole = "worker"` displays clear blue-bottom capsule labels (indicating to technicians for long periods of operation and natural stay); `ballOwnerRole = "office"` displays neutral tags for thallium (indicating office processing and the duration of natural stay); `ballOwnerRole = "none"` displays the grey-coloured green "Certification of Completed Documents" label.
2. **Desktop-end task page adaptation of the office**:
   - Top 4 status cards (`submitted` pending review, `revision` modifications, draft `draft` draft, `needsInfo` pending maintenance) are connected to `summaryCounts` real-time count, and click on the card to screen in the corresponding state.
   - The task table " Follow-up " column is replaced with `HandoverBallBadge` and the default sorting is arranged by the state priority (`submitted > revision > draft > needsInfo`) and by the natural waiting order for `waitingMinutes`.
   - The office requested `GET /api/v1/cases/{caseId}?markReviewOpened=true` when it first clicked on the `status = "submitted"` case.
3. **technician's move-end task page modification**:
   - Split the first page into two columns above and below: the topbar tops the card "You have to resubmit (`needsInfo`) " and directs the number of fields to be modified with `HandoverBallBadge`; The following column displays the " Processing and Completed " card, and when `ballOwnerRole = "office"` is clearly presented, the " Office Audit Qualification Qualification is not required " .
4. **Project Blank and Cache Layer Upgrade**:
   - Introduction of TanStack Query to take over `GET /api/v1/workspace` (as `If-None-Match` Etag as `304` zero flow refresh) and `GET /api/v1/cases/{caseId}`.
   - Splits the original `src/Workspace.jsx` into four TypeScript modules: `features/case-list`, `features/case-form`, `features/pricing`, `features/handover-ball`.

### Backend Data and Logical Change Point
1. **Database change**:
   - `cases` table has been added to `stage_entered_at timestamptz NOT NULL DEFAULT now()` only to be updated in case of an `status` leap, and the same status draft is not reset; Create composite index `cases_active_status_stage_idx ON cases(status, stage_entered_at) WHERE deleted_at IS NULL`.
2. **Claudflare Hyperdrive sequence query binding and `ballState` calculation**:
   - Strictly observe the `cloudflare/db.ts` single request `max: 1` connection pool, and the desk search for single CTE SQL aggregation cases and project dictionaries prohibits multiple unserialized `db().query`s from being issued in the same request.
   - New case (`POST /api/v1/cases`) uses `pg_advisory_xact_lock(hashtext(clientId))` in the service, etc., to ensure that the weak web retries, etc., create or allocates the global `CT-MNA-XXXX` increment as `serviceNo` and `entryNo`, the initial `serverVersion = 0`.
   - The number of minutes to be stopped by nature `waitingMinutes = floor((now - stage_entered_at) / 60s)` (the 24-hour round-the-clock objective continuous count, no fixed interest window cut-off, no overtime threshold):
     - `editing`：`ballOwnerRole = "worker"`，`nextActionCode = "completeAndSubmit"`；
     - `submitted`：`ballOwnerRole = "office"`，`nextActionCode = "reviewCase"`；
     - `draft` / `revision`：`ballOwnerRole = "office"`，`nextActionCode = "confirmOrReturn"`；
     - `needsInfo`：`ballOwnerRole = "worker"`，`nextActionCode = "fixReturnedFields"`；
     - `approved`：`ballOwnerRole = "office"`，`nextActionCode = "issueDocuments"`；
     - `issued`：`ballOwnerRole = "none"`，`waitingMinutes = 0`，`nextActionCode = "none"`。

---

## Function closed ring 2: Field-level structured back-up modification and technician-to-man jump fix

**Closed-ring target**: return of modifications precisely bound to specific fields, line details or photographs, mandatory selection of the reasons for the structuralization of the fillout, technician opens the return for correction sheet directly to the problem field and resubmits it once it is repaired.
**Conjun interface**: `POST /api/v1/cases/{caseId}/return`, `POST /api/v1/cases/{caseId}/submit`

### Front-end UI and interactive change point
1. **Office end field level back to change marker**:
   - Add the Tag Back Changes button to the top right corner of each L0/L1 field title, the end of each line of work, and each field photo thumbnail.
   - Click on the popup structured back to change panel: `fieldKey` (with `itemId` automatically in the line field and with `photoId` automatically in the photograph), `reasonCode` (9 item count: `missingPhoto | blurryPhoto | equipmentMismatch | quantityDiscrepancy | unclearDescription | timeDiscrepancy | locationMismatch | customerRequestChanged | other`) and specific additional guidance `instruction` (`1..500` characters).
   - The bottom suspended bar summarizes the currently marked `1..20` returned changes, clicking on "Recognize Returning Change technician" for a one-time call for `POST /api/v1/cases/{caseId}/return`.
2. **technician back to modify the repair of the navigator and to jump the highlight**:
   - The top fixed display of the inventory capsule (with "to be processed X/ total Y") at `status = "needsInfo"` time.
   - Click on any capsule to automatically cut to the corresponding step page, scroll focus target input box or photo slot, enter a high-lighted orange red frame and display the `reasonCode` label and `instruction` office under the frame.
   - Click " Check processed" after the technician changes the contents of the column or fills in an explanation of `workerReply` of not less than 2 words; Only when all unsolved returned changes have been marked, the primary button at the bottom of the Resubmission Service Order is activated.

### Backend Data and Logical Change Point
1. **Database change**:
   - Add new tables `case_feedback_items` (column: `id uuid PRIMARY KEY`, `case_id uuid NOT NULL REFERENCES cases(id)`, `submission_round integer NOT NULL`, `field_key text NOT NULL`, `item_id text`, `photo_id text`, `reason_code text NOT NULL`, `instruction text NOT NULL`, `created_by uuid NOT NULL REFERENCES "user"(id)`, `created_at timestamptz NOT NULL DEFAULT now()`, `addressed boolean NOT NULL DEFAULT false`, `worker_reply text NOT NULL DEFAULT ''`, `resolved boolean NOT NULL DEFAULT false`, `resolved_at timestamptz`).
2. **Reverts the verification of modifications and resubmissions**:
   - `POST /api/v1/cases/{caseId}/return`: Verify that the caller is `office` / `manager`, the case is in `submitted` or `draft`, the optimist lock `serverVersion` is consistent; Validation `fieldKey` level `itemId` valid and photo level `photoId` valid; Update `status = 'needsInfo'`, `stage_entered_at = now()`, write `domain_events_outbox` and `staff_notifications` and trigger Web Push by workingr `ctx.waitUntil()` step.
   - `POST /api/v1/cases/{caseId}/submit`: Verify that the caller is the founder of the case `worker` and verify that all required entries at the site are marked at the time of completion; If `needsInfo`, check article by article whether all `resolved = false` `case_feedback_items`s are included in the `resolutions` array and have completed changes or not empty `workerReply`; Freezing a new version of the `case_versions (kind = 'service')` by passing the `status = 'submitted'` screenshot.

---

## Functional closed ring 3: Level 3 permissions to modify tracer, de-operational notification and confirmation form in situ (corrected tri-channel collection)

**Closed-ring objective**: Office revises and confirms the L1 field directly in situ (e.g. according to photo supplementation model, regularized address and description) and automatically removes the `technician's original office end value' within the service to correct the three-bit group for future AI learning and sends a no-action notification to the technician.
**Contribution interface**: `PATCH /api/v1/cases/{caseId}`, `POST /api/v1/cases/{caseId}/confirm`, `POST /api/v1/cases/{caseId}/documents`

### Front-end UI and interactive change point
1. **Office Audit Page Level 3 Visual Controls**:
   - **L0 Locked Area**(`startedAt`, `completedAt`, technician's live photo, customer's handwritten signature): Shows a lock icon and a read-only grey bottom, with a shortcut button " Is there a problem? Click here to return the changes by field. "
   - **L1 Local amendment area**: When the office input value is not consistent with the latest snapshot submitted by the technician, there is a blue difference vertical line on the left side of the field, the current value bubble “technician original: XXX” and the reason label selector `correctionReasonCode` (Elementary: `typoCleanup | inferredFromPhoto | customerMasterAligned | unitQuantityNormalized | wordingRefined | other`).
   - **L2 Business approved area**(Project Code, maintenance status, unit price `price`, concession `discountAmount`, construction fee `chargeAmount`, payment terms, invoice date, 33 INDEX account `ledger`): General business entry does not show local correction tips.
2. **Recognition solidification and official PDF issuance**:
   - Click INDEX to call `POST /api/v1/cases/{caseId}/confirm` and, after success, prompts the correction of the three-dimensional number of entries in this automatic archive.
   - Click to generate official document call `POST /api/v1/cases/{caseId}/documents` in the confirmed details area (support `service | confirmation | quotation | invoice`); Automatically jump to `issued` when `quotation` or `invoice` is first generated.
3. **technician's free-action correction control card**:
   - Adds a folding panel to the technician ' s detailed page, Office Documentation Recording (No Operation), with a list showing `workerOriginalValue → officeFinalValue` of the changed field and the reason for it, helping the technician to naturally align in the subsequent filling.

### Backend Data and Logical Change Point
1. **Database change**:
   - Add new tables `case_correction_triples` (column: `id uuid PRIMARY KEY`, `case_id uuid NOT NULL REFERENCES cases(id)`, `service_revision integer NOT NULL`, `confirmation_revision integer NOT NULL`, `field_key text NOT NULL`, `item_id text`, `worker_original_value jsonb NOT NULL`, `office_final_value jsonb NOT NULL`, `reason_code text NOT NULL`, `case_context jsonb NOT NULL`, `photo_asset_keys text[] NOT NULL DEFAULT '{}'`, `worker_user_id uuid NOT NULL`, `office_user_id uuid NOT NULL`, `corrected_at timestamptz NOT NULL DEFAULT now()`).
2. **Field permissions for mandatory validation and tri-channel extraction**:
   - `PATCH /api/v1/cases/{caseId}`: If `staff.role !== 'worker'` and case `source = 'worker'`, throw HTTP `403` (`errorCode: "FIELD_READONLY_FOR_ROLE"`) as soon as any L0 field is detected; If `staff.role === 'worker'`, the same HTTP `403` is dropped when any L2 business field is detected.
   - `POST /api/v1/cases/{caseId}/confirm`: Verify that an item must be filled in, Project Code validity and `quoteApprovalRequired === false`; Automatically extract changes to `case_correction_triples` compared to all L1 fields of the current case in the latest version of `service`; Allocation of `CT-MNA<YY>-Q-[S-]<NNN>` and `CT-MNA<YY>-I-[S-]<NNN>` numbers to keep `confirmation` snapshots; If the number `> 0` is generated, the `inPlaceCorrectionNotice` station that writes `actionRequired = false` informs and moves to the original technician.
   - `POST /api/v1/cases/{caseId}/documents`: Compatible with Cloudflare Workers PDF Generators (`cloudflare/pdf-assets.ts`), written to private object storage and `assets` tables; Synchronize `status = 'issued'`, `issued_at = now()`, `stage_entered_at = now()` if `kind` is `quotation` or `invoice` and is currently `status = 'approved'`.

---

## Closed loop 4: On-site reference quotations, threshold approvals and electronic signature of clients

**Closed-ring target**: Support for technicians in the immediate calculation of reference quotations from the standard price list and confirmation of the client ' s handwritten signature at the site, while separating the reference price from the physical internal formal settlement price, and automatic office clearance of the ultra-restricted order.
**Conjun interface**: `POST /api/v1/cases/{caseId}/signature`, `POST /api/v1/cases/{caseId}/quote-approval`

### Front-end UI and interactive change point
1. **technician ' s Field Reference Quote Panel**:
   - `referenceUnitPrice` based on `workspace.priceCatalog` automatically bringing out `preset 0..13` multiplied by `qty` to aggregate `fieldQuoteTotal` in real time.
   - If `coverage = "contract"` (within the maintenance contract), the interface hides the unit price and total, showing only the “maintenance contract covers project confirmation” and the number of details of the work; The rest of the maintenance status shows the total reference amount and the hint that the “field reference amount, which is based on the official office quotation”, is the final settlement.
   - When including custom items (`preset = 14`), manual adjustment of reference unit prices or `fieldQuoteTotal > 5000.00`, the orange hint “has triggered the limit and is submitted for approval by the office”.
2. **Client handwritten electronic signature interactive**:
   - Provides a tasting and shaking-proof Canvas signature panel, displays a detailed summary of the current work, and exports the PNG (`<= 512KB`) call `POST /api/v1/cases/{caseId}/signature` after recording `signerName`, `signerRole` (`tenant | owner | propertyStaff | representative`).
   - If `items` is added, deleted or modified after the signature is completed, the front-end bullet window warns that “reforming the work detail will invalidate the signed customer's signature and will require re-signing”.
3. **Office on-site quotation approval card**:
   - The case on the audit page for `fieldQuote.quoteApprovalRequired = true` is toplined to show the orange card and trigger list `quoteApprovalReasons` and the office or manager is authorized to call `POST /api/v1/cases/{caseId}/quote-approval` after approval of the official unit price and then unlock the confirmation form button.

### Backend Data and Logical Change Point
1. **Database change**:
   - Add table `price_catalog` (columns `preset integer PRIMARY KEY CHECK (preset BETWEEN 0 AND 14)`, `category text NOT NULL`, `title_zh text NOT NULL`, `title_en text NOT NULL`, `unit text NOT NULL`, `default_unit_price numeric(12,2) NOT NULL`, `allow_worker_custom_price boolean NOT NULL DEFAULT false`, `auto_approve_max_qty numeric(12,2) NOT NULL DEFAULT 10`, `active boolean NOT NULL DEFAULT true`).
   - Add new tables `case_signatures` (column: `id uuid PRIMARY KEY`, `case_id uuid NOT NULL REFERENCES cases(id)`, `asset_key text NOT NULL REFERENCES assets(key)`, `sha256 char(64) NOT NULL`, `signer_name text NOT NULL`, `signer_role text NOT NULL`, `coverage_mode text NOT NULL`, `agreed_reference_total numeric(12,2)`, `items_digest char(64) NOT NULL`, `signed_at timestamptz NOT NULL`, `voided_at timestamptz`, `created_by uuid NOT NULL`).
   - Add table `case_quote_approvals` (column: `id uuid PRIMARY KEY`, `case_id uuid NOT NULL REFERENCES cases(id)`, `case_version integer NOT NULL`, `decision text NOT NULL CHECK (decision IN ('approved', 'adjusted'))`, `approved_total numeric(12,2) NOT NULL`, `note text NOT NULL`, `approved_by uuid NOT NULL`, `approved_at timestamptz NOT NULL DEFAULT now()`).
2. **Double-track price segregation, automatic trial threshold and signature privacy protection**:
   - If the requesting person `role === "worker"` is responding to a serialized case, each `items[].price`, `discountAmount`, `chargeAmount`, `priceDrafts` is forced to dissensitize to `null` (the technician can only see `referenceUnitPrice`, `referenceSubtotal`, `fieldQuote`).
   - **Rules for thresholds for referral to trial have been finalized**: individual cases `fieldQuoteTotal > 5000.00` HKD (thresholds configured by environment variable `FIELD_QUOTE_THRESHOLD_HKD`, default `5000.00`), or containing `preset = 14` (other custom items), or manual changes to standard reference unit prices, automatically set `quoteApprovalRequired = true`, `quoteApprovalStatus = "pending"` at the end of the service; When `coverage = "contract"` (monthly package dry), the service end `displayAmountToCustomer = false` and the technician hides the amount only for the client to sign to confirm the details of the work.
   - **The signature protection against tampering with the Hong Kong PDPO privacy border**: SHA-256 summary `itemsDigest` calculated and bound at the time of uploading the signature; `items` Automatically update `voided_at = now()` and return `signatureStatus = "voidedByEdit"` for re-sign if any `items` changes and the summary is inconsistent. `PATCH /api/v1/cases/{caseId}` Signing image asset to mark `asset_kind = 'signature'`, which is used only to synthesize a protected service list PDF, and hard-coding prevents access to research export and any external AI model input.

---

## Function closed ring 5: PWA offline draft, client compressed photo uploads synchronized with batches of thaium

**Closed-ring target**: upgrade of the system to complete installed incremental Web App (PWA), support for offline billing, change orders, photo-entry, re-alignment of the network and precise processing of version conflicts.
**Conjun interface**: `POST /api/v1/cases/{caseId}/assets`, `POST /api/v1/sync/batch`

### Front-end UI and interactive change point
1. **PWA Manifest and Service Worker**:
   - Provides `public/manifest.webmanifest`, full size icons and iOS Standalone dollar labels; Service Worker pre-cuts static builder and offline page shell, and the `/api/assets/*` private attachment and `/api/v1/research/*` sensitive data are strictly disabled.
2. **Dexie Local Offline Storage and Photo Pre-compression**:
   - Use the IndexedDB to maintain offline drafts, orderly operation of outbox `offlineOutbox` and photo binary queue `photoUploadQueue`.
   - After taking photos, the client executes `browser-image-compression` (long edge `<= 2048px`, target `<= 1.5MB`), calculates the binary `sha256` and links the network to call `POST /api/v1/cases/{caseId}/assets` to get `assetKey` and then replay `POST /api/v1/sync/batch` drafts and submit actions.
3. **Default comparison drawer**:
   - For the `POST /api/v1/sync/batch` file for the `outcome = "conflict"` return file, insert the local conflict queue and display a field-by-field conflict comparison table (local offline value vs service-end latest value) and be resubmitted by the employee manually after ruling on the retention scheme based on the latest `serverVersion`.

### Backend Data and Logical Change Point
1. **Database change**:
   - Add new log sheets `idempotency_records` (column: `operation_id uuid PRIMARY KEY`, `actor_user_id uuid NOT NULL`, `endpoint text NOT NULL`, `request_hash char(64) NOT NULL`, `response_payload jsonb NOT NULL`, `created_at timestamptz NOT NULL DEFAULT now()`).
   - `assets` Tables add `sha256 char(64)`, `asset_kind text NOT NULL DEFAULT 'photo'`, `original_byte_size integer`, `captured_at timestamptz` and create a unique index on `(case_id, sha256, asset_kind)` to autorewrite.
2. **Sequence sub-service batch synchronous with silent cover wind (suitable single connection)**:
   - **Finalized conflict decision strategy (to write silent coverage after prohibition)**: `POST /api/v1/sync/batch` uses `SAVEPOINT op_i` sequence `1..25` offline operations in single database connections, strictly compared to `baseServerVersion`; `ROLLBACK TO SAVEPOINT op_i` returns `outcome = "conflict"` and `conflictingFields` field-by-field, and the remaining non-conflict normal documents continue to be stored in the same batch as usual.

---

## Function closed ring 6: Web Crypto Native Subscription & Inner Notification Centre

**Closed-ring target**: based on non-incorporated WebCrypto API achieving VAPID Web Push real-time notifications and a backlog of 0900 hours of Hong Kong time at the base of the support station to inform the centre.
**Contribution interface**: `POST /api/v1/notifications/subscriptions`, `GET /api/v1/notifications`, `POST /api/v1/notifications/read`

### Front-end UI and interactive change point
1. **Notify the central drawer and one key straight to:
   - (a) The shifu has placed a notice bell and unread digital badge in a uniform manner with the top column of the office; The notice list is displayed under the separate sign-up “Return to immediate resubmission of changes, new submissions, proposals with excessive limits to approval” and “Notification only (revision of records in situ, daily summary)” by clicking on the automatic jump to the corresponding case and field.
2. **Cross-platform forwarding mandate guide**:
   - iOS Safari displays the "Sharing Zoom Add to Main Screen to Enable Real Time Notifications" guide for non-main screens; PWA or desktop/Android directly calls `PushManager.subscribe` and reports to `POST /api/v1/notifications/subscriptions`.

### Backend Data and Logical Change Point
1. **Database change**:
   - Add new tables `push_subscriptions` (columns `id uuid PRIMARY KEY`, `user_id uuid NOT NULL REFERENCES "user"(id)`, `endpoint text NOT NULL UNIQUE`, `p256dh_key text NOT NULL`, `auth_key text NOT NULL`, `platform text NOT NULL`, `is_standalone_pwa boolean NOT NULL DEFAULT false`, `daily_digest_enabled boolean NOT NULL DEFAULT true`, `active boolean NOT NULL DEFAULT true`, `updated_at timestamptz NOT NULL DEFAULT now()`).
   - Add new tables `staff_notifications` (columns `id uuid PRIMARY KEY`, `recipient_user_id uuid NOT NULL REFERENCES "user"(id)`, `kind text NOT NULL`, `action_required boolean NOT NULL`, `case_id uuid REFERENCES cases(id)`, `service_no text`, `title text NOT NULL`, `body text NOT NULL`, `target_field_key text`, `read_at timestamptz`, `created_at timestamptz NOT NULL DEFAULT now()`).
2. **Claudflare Workers Original Web Push, Cron Trigger and Supabese**
   - Use standard `crypto.subtle` to encrypt VAPID ES256 signatures and RFC 8291 messages, and then pass the `ctx.waitUntil()` step delivery by HTTP Web Push; Automatically set `active = false` upon receipt of the delivery service `404`/ `410`.
   - **Finalized bail-and-connect pool protection**: `triggers.crons = ["0 1 * * 1-6"]` configuration in `wrangler.jsonc` (on Monday to Saturday for Hong Kong time `09:00`), `cloudflare/worker.ts` export `scheduled()` processor statistics on current units to be processed, send daily aggregates and be used as Supabase Free active enabler query (avoiding 7 days of idle autosuspension); All Worker databases access the mandatory `cloudflare/db.ts` request `max: 1` Hyperdrive connection pool.

---

## Function 7: Standardized Event Bottom (Transactional Outlook + OCEL 2.0) and AI Training Dataset Export

**Closed-ring objective**: to construct a zero-out OCEL 2.0 object-oriented event log through the Service Outbox, to support the fellows in the double-blind review of the reasons for returning the modifications/corrections, the Cohen's $\kappa$ and the export of standard AI training data with complete Datasheet.
**Contribution interface**: `POST /api/v1/research/telemetry`, `POST /api/v1/research/handover/codings`, `GET /api/v1/research/datasets/export`

### Front-end UI and interactive change point
1. **Client-end interactive and abnormal telemetryer**:
   - The local telemetry queue is written at the step-step shift of the form, the mandatory stop, the offline, the slow request (`>= 1500ms`), the interface error reporting, the exposure of the check card MRT and the sampling of subjective questionnaires (Face `1..9`, Tired `1..7`) at the node of the sheet, and the by-run batch is reported to `POST /api/v1/research/telemetry`.
2. **Research Platform, Two Blind Encoded and Exported Data Set view**:
   - Provides returned sample modification/correction console: Fellows independently mark `humanTheme` and `humanReasonCode`, file and then cross-reference the workers AI (`@cf/qwen/qwen3.8-27b`) classification and original references and tick `aiQuoteVerified`, with a real-time display of sample volumes and manual-AI consistency factors for Cohen's $ \\kappa.
   - Provides a key to export `ocel2`, `correctionTriples`, `episodes` JSON data pack and accompanying Markdown/ JSON `Datasheet`.

### Backend Data and Logical Change Point
1. **Database change**:
   - Add table `domain_events_outbox` (columns `id uuid PRIMARY KEY`, `schema_version integer NOT NULL DEFAULT 2`, `event_type text NOT NULL`, `case_id uuid`, `actor_user_id uuid`, `actor_role text`, `objects jsonb NOT NULL`, `attributes jsonb NOT NULL`, `occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()`).
   - Creates a standard view of the database `v_ocel2_events` to the `v_ocel2_objects` to map the five categories `case`, `quotation`, `invoice`, `photo`, and `staff`.
   - New/extended `research_double_codings` (columns: `target_id uuid PRIMARY KEY`, `target_kind text NOT NULL CHECK (target_kind IN ('returnItem', 'correctionTriple'))`, `human_theme text NOT NULL`, `human_reason_code text NOT NULL`, `ai_theme text`, `ai_reason_code text`, `ai_evidence_quote text`, `ai_quote_verified boolean`, `coded_by uuid NOT NULL`, `coded_at timestamptz NOT NULL DEFAULT now()`).
2. **Serious end-of-service privileges and pseudonyms**:
   - All research interfaces force dual validation of valid employee sessions and `staff.phone === env.RESEARCH_ADMIN_PHONE`.
   - `RESEARCH_PSEUDONYM_SECRET` is used to export data using the HMAC-SHA256 map to generate a fixed research code, completely removing the client ' s name, telephone, door sign, signed assets and unsensitized free notes.

---

## Closed Ring 8: Three-tier revision of Research Station (L1 Overview this week L2 Process Map and Control Chart L3 Research Laboratory and Shadow Risk Model)

**Closed-ring target**: restoration of background fault defects on the research page, one synchronous go-live L1 overview this week with L2 flow maps/control maps (real-time real-time straight runs in Worker), bringing complex regression and shadow risk models to L3 research laboratories (offline Python snapshot driver).
**Contribution interface**: `GET /api/v1/research/overview`, `GET /api/v1/research/process-map`, `GET /api/v1/research/laboratory`, `POST /api/v1/research/snapshots/refresh`

### Front-end UI and interactive change point
1. **Global background fixes and four columns clear navigation**:
   - Fixs the style defects of displaying the grey bottom after `app/research/studio.module.css` page height exceeding `900px`, the flat topbar navigation is `本周概览（L1 默认首页）`, `流程地图与监测（L2）`, `研究实验室（L3）`, `交接编码与导出`.
2. **L1 Overview of the week (default front page)**:
   - Top**Data health section**: effective coverage during display, inclusion of service units, response rate to subjective questionnaires and alarm for missing items.
   - **4 Arctic Star indicator card**(first pass rate, median time for submission of confirmation, median time for on-site invoice, return of correction unit over time): all measured by real natural passing time, with an ECharts 8 week sparkline fold and ring-to-clip badge.
   - **“Finder this week” white-language summary card**: Up to 3 structured natural language insights, each with a sample volume `n` and evidence strength tag.
3. **L2 Process maps and statistical monitoring (one issue synchronized on line)**:
   - Draw **DFG directly following flowcharts based on React Flow**: displays node stop odds, displays flow times and natural medians time; Auto-mark oranges with the slowest edges, red tag `维修部覆核 → 待师傅补充` back and reroute; Click on either side to slide out of the drawer to show Top 3 returning the change cause, the high frequency problem field and the de-sensitization case number.
   - ECHarts-based **Weekly Return Revision Rate SPC `p-chart` Control Chart**(containing `CL`, `UCL`, `LCL`, Red Point Alert and `n < 20` Accurate Two Control Fiction Line Marks) and **Handover Cycle Kaplan-Meier Survival Curve**(Face-based display of unrecognized right deleted samples).
4. **L3 Research Laboratory (default folding of advanced model parameters)**:
   - Replace the original H1-H4 “Support/not support” binary conclusion with **sample collection progress bar + word effect interval + post-probability of the Bayes stratification model **.
   - Display **LightGBM + SHAP Returning Change Risk Shadow Model Evaluation Card**: contains current delivery status (`shadowOnly` or `mrtArm`), AUC, Brier Score, calibration curve and global Top SHAP risk characteristics.

### Backend Data and Logical Change Point
1. **Database change**:
   - Add new snapshot form `analytics_snapshots` (column: `id uuid PRIMARY KEY`, `range_from date NOT NULL`, `range_to date NOT NULL`, `exclude_test boolean NOT NULL`, `algo_version text NOT NULL`, `laboratory_payload jsonb NOT NULL`, `computed_at timestamptz NOT NULL DEFAULT now()`, the only binding `(range_from, range_to, exclude_test)`).
   - Add a new shadow projection form for `shadow_risk_predictions` (column: `id uuid PRIMARY KEY`, `case_id uuid NOT NULL REFERENCES cases(id)`, `submission_round integer NOT NULL`, `model_version text NOT NULL`, `predicted_return_prob numeric(5,4) NOT NULL`, `top_risk_fields jsonb NOT NULL`, `actual_returned boolean`, `shown_to_worker boolean NOT NULL DEFAULT false`, `predicted_at timestamptz NOT NULL DEFAULT now()`).
2. **Double-layer computing engine and shadow model cold starter protection (adaptation of Cloudflare Workers CPU limits)**
   - **Tier-1 real-time light engine (run in Cloudflare Worker)**: `GET /api/v1/research/overview` and `GET /api/v1/research/process-map` calculates the Arctic Star KPI, DFG border time-consuming, precise two-modern `p-chart` control limits and experience in Kaplan-Meier curves, responding to time-consuming `< 50ms` in real time without the need for external resident service.
   - **Tier-2 Offline Depth Analysis Script (`scripts/compute-research-snapshot.py`): **: Run `PyMC` layer Bayes sample and `LightGBM + TreeSHAP` mass shadow reasoning and model assessment by direct connection to Supabasse PostgreSQL (`sslmode=verify-full`) via GitHub Actions time missions or local research commands, and write the results back to `analytics_snapshots` and `shadow_risk_predictions`; `POST /api/v1/research/snapshots/refresh` supports writing to refresh request queues or trigger Webhook.
   - **The cold-starter door ban has been finalized**: during the closed historical sample `< 200` single, or validation set `Brier Score > 0.20`, or `AUC < 0.70`, the system is locked into `deploymentMode = "shadowOnly"` by hard-coding (the only background recording predictive probability and SHAP factor, technician zero display, zero perception, preventing uncorrected models from disrupting on-site operations or polluting MRT experiments).
