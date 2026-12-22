# 交付物 2：标准 API 契约（JSON Schema 规范） · API contract and JSON schemas

[中文](#中文) · [English](#english)

## 中文

## 0. 全局接口规范与公共字典

### 0.1 全站统一命名与类型准则
- **字段命名风格**：**全站强制统一使用 `camelCase`**（覆盖 URL Path 参数、URL Query 参数、Request JSON Body、Multipart 表单键名、Response JSON Body、Error 响应体全部键名）。数据库表物理列名在后端内部做双向映射，禁止将任何 `snake_case` 字段输出到 HTTP 层。
- **JSON Schema 版本**：统一采用 `https://json-schema.org/draft/2020-12/schema`，所有对象均声明 `"additionalProperties": false`，杜绝未定义幽灵字段。
- **标量格式校验基准**：
  - `UuidV4`：`string`，小写标准 UUID v4，正则 `^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`。
  - `IsoUtcDateTime`：`string`，UTC 时间戳，正则 `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$`。
  - `HkDate`：`string`，香港时区 `Asia/Hong_Kong` 自然日，正则 `^\d{4}-\d{2}-\d{2}$`。
  - `LocalMinuteDateTime`：`string`，现场开完工分钟时间，正则 `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$`（未填时为空字符串 `""`）。
  - `MoneyString`：`string`，非负港币金额字符串，整数最多 9 位、小数最多 2 位，正则 `^\d{1,9}(\.\d{1,2})?$`。
  - `Sha256Hex`：`string`，64 位小写十六进制摘要，正则 `^[0-9a-f]{64}$`。

### 0.1.1 已定稿全局运行与风控约束（正式生效）
以下六项架构与业务边界规范已最终确认并正式纳入契约正文，前后端须严格遵循：
1. **双底座同构部署**：所有 `/api/v1/*` 契约基于标准 PostgreSQL 16、S3 兼容私有对象存储与 Web Crypto API 构建。当前阶段零服务器成本运行于 `Cloudflare Workers Free（vinext）+ Hyperdrive + Supabase PostgreSQL Free`（依赖周一至周六香港时间 `09:00` Cron Trigger 兼作 Supabase Free 防 7 天闲置休眠保活，并严格复用单请求 `max: 1` 连接池）；同时仓库保留标准 `Dockerfile` 与 `docker-compose.yml`，未来切入自有 `Node.js 24 + Docker + PostgreSQL 16` 时前后端代码零改动直接运行。
2. **取消 SLA 超时与固定营业时段限制**：全站不设 SLA 超时红线与固定朝九晚六营业窗口裁剪，统一记录并客观输出真实自然经过时长（`waitingMinutes`、`submitToConfirmMinutes`、`medianMinutes`、`elapsedHours`、`reviewCycleMinutes`）。
3. **现场参考报价送审阈值与月保隐藏**：当单张案件 `fieldQuoteTotal > "5000.00"` HKD（阈值由环境变量 `FIELD_QUOTE_THRESHOLD_HKD` 配置，默认 `5000.00`）、或包含 `preset = 14`（其他自定义项）、或手工调整标准参考单价时，服务端自动置 `quoteApprovalRequired = true`、`quoteApprovalStatus = "pending"`；当 `coverage === "contract"` 时，服务端置 `displayAmountToCustomer = false`，师傅端隐藏金额仅签字确认工作明细。
4. **离线批量同步零静默覆盖**：`POST /api/v1/sync/batch` 在单连接内按 `SAVEPOINT` 逐条比对 `baseServerVersion`，冲突单绝不覆盖服务端新值，统一返回 `outcome = "conflict"` 及 `conflictingFields` 交由前端冲突核对抽屉人工裁决，同批其余无冲突操作正常落库。
5. **客户电子签名防篡改与香港 PDPO 私隐隔离**：签名保存时强制绑定当前 `items` 的 SHA-256 摘要 `itemsDigest`，后续一旦修改 `items` 即自动将签名置为 `signatureStatus = "voidedByEdit"` 要求重签；签名图片资产仅用于生成受权限保护的服务单 PDF，硬编码禁止进入研究数据集导出与任何外部 AI 模型输入。
6. **退回风险模型冷启动保护**：在历史已结案样本 `< 200` 单、或验证集 `Brier Score > 0.20`、或 `AUC < 0.70` 期间，硬编码锁定 `deploymentMode = "shadowOnly"`（仅后台记录预测概率与 SHAP 风险因子，不对师傅端展示）。

### 0.2 公共错误响应结构（Error Envelope Schema）
所有非 `200` / `304` 响应统一返回如下 `application/json` 结构：

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://maintenance.chittat.hk/schemas/v1/error-response.json",
  "type": "object",
  "additionalProperties": false,
  "required": ["errorCode", "message", "requestId", "details"],
  "properties": {
    "errorCode": { "type": "string", "minLength": 3, "maxLength": 64 },
    "message": { "type": "string", "minLength": 1, "maxLength": 500 },
    "requestId": { "type": "string", "minLength": 8, "maxLength": 64 },
    "details": {
      "type": "object",
      "additionalProperties": false,
      "required": ["caseId", "expectedServerVersion", "currentServerVersion", "invalidFields"],
      "properties": {
        "caseId": { "type": ["string", "null"] },
        "expectedServerVersion": { "type": ["integer", "null"], "minimum": 0 },
        "currentServerVersion": { "type": ["integer", "null"], "minimum": 0 },
        "invalidFields": {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": ["fieldKey", "itemId", "reason"],
            "properties": {
              "fieldKey": { "type": "string", "minLength": 1, "maxLength": 64 },
              "itemId": { "type": ["string", "null"], "maxLength": 100 },
              "reason": { "type": "string", "minLength": 1, "maxLength": 300 }
            }
          }
        }
      }
    }
  }
}
```

### 0.3 核心公共组件 JSON Schema（`$defs` 全字段穷举）
以下 `$defs` 定义了跨接口复用的子结构，每个属性均已完整穷举，各接口下方的 `Response 200` 示例均按此定义展开全部字段：

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://maintenance.chittat.hk/schemas/v1/common-defs.json",
  "$defs": {
    "CaseStatus": {
      "type": "string",
      "enum": ["editing", "submitted", "needsInfo", "draft", "revision", "approved", "issued"]
    },
    "StaffRole": {
      "type": "string",
      "enum": ["worker", "office", "manager"]
    },
    "CustomerType": {
      "type": "string",
      "enum": ["property", "owner"]
    },
    "CoverageMode": {
      "type": "string",
      "enum": ["unknown", "contract", "expired", "none"]
    },
    "FieldKey": {
      "type": "string",
      "enum": [
        "date", "address", "tower", "floor", "flat", "customerType", "customer", "contact",
        "occupant", "phone", "contractRef", "brand", "coverage", "coverageNotes", "material",
        "notes", "startedAt", "completedAt", "serviceRemark1", "serviceRemark2", "serviceRemark3",
        "projectId", "projectCode", "projectName", "remark", "remarkTemplate", "paymentTerms",
        "ledger", "invoiceDate", "invoiceRef", "discountAmount", "chargeAmount",
        "items", "preset", "description", "model", "qty", "unit", "reference", "price",
        "photos", "customerSignature"
      ]
    },
    "ReturnReasonCode": {
      "type": "string",
      "enum": [
        "missingPhoto", "blurryPhoto", "equipmentMismatch", "quantityDiscrepancy",
        "unclearDescription", "timeDiscrepancy", "locationMismatch", "customerRequestChanged", "other"
      ]
    },
    "CorrectionReasonCode": {
      "type": "string",
      "enum": [
        "typoCleanup", "inferredFromPhoto", "customerMasterAligned",
        "unitQuantityNormalized", "wordingRefined", "other"
      ]
    },
    "BallState": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "ballOwnerRole", "ballOwnerUserId", "ballOwnerName", "stageLabel",
        "stageEnteredAt", "waitingMinutes", "nextActionCode", "nextActionLabel"
      ],
      "properties": {
        "ballOwnerRole": { "type": "string", "enum": ["worker", "office", "none"] },
        "ballOwnerUserId": { "type": ["string", "null"] },
        "ballOwnerName": { "type": ["string", "null"], "maxLength": 200 },
        "stageLabel": { "type": "string", "minLength": 1, "maxLength": 100 },
        "stageEnteredAt": { "type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d{3})?Z$" },
        "waitingMinutes": { "type": "integer", "minimum": 0 },
        "nextActionCode": {
          "type": "string",
          "enum": ["completeAndSubmit", "reviewCase", "confirmOrReturn", "fixReturnedFields", "issueDocuments", "none"]
        },
        "nextActionLabel": { "type": "string", "minLength": 1, "maxLength": 120 }
      }
    },
    "WorkItem": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "id", "preset", "description", "model", "brand", "unit",
        "reference", "qty", "referenceUnitPrice", "referenceSubtotal", "price"
      ],
      "properties": {
        "id": { "type": "string", "minLength": 1, "maxLength": 100 },
        "preset": { "type": "integer", "minimum": 0, "maximum": 14 },
        "description": { "type": "string", "maxLength": 4000 },
        "model": { "type": "string", "maxLength": 400 },
        "brand": { "type": "string", "maxLength": 400 },
        "unit": { "type": "string", "maxLength": 64 },
        "reference": { "type": "string", "maxLength": 400 },
        "qty": { "type": "integer", "minimum": 0, "maximum": 10000 },
        "referenceUnitPrice": { "type": "string", "pattern": "^\\d{1,9}(\\.\\d{1,2})?$" },
        "referenceSubtotal": { "type": "string", "pattern": "^\\d{1,9}(\\.\\d{1,2})?$" },
        "price": {
          "oneOf": [
            { "type": "null" },
            { "type": "string", "pattern": "^$|^\\d{1,9}(\\.\\d{1,2})?$" }
          ]
        }
      }
    },
    "CasePhoto": {
      "type": "object",
      "additionalProperties": false,
      "required": ["id", "assetKey", "sha256", "name", "caption", "url", "capturedAt"],
      "properties": {
        "id": { "type": "string", "minLength": 1, "maxLength": 100 },
        "assetKey": { "type": "string", "minLength": 1, "maxLength": 255 },
        "sha256": { "type": ["string", "null"], "pattern": "^[0-9a-f]{64}$" },
        "name": { "type": "string", "minLength": 1, "maxLength": 255 },
        "caption": { "type": "string", "maxLength": 1000 },
        "url": { "type": "string", "minLength": 1, "maxLength": 512 },
        "capturedAt": { "type": ["string", "null"] }
      }
    },
    "FeedbackItem": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "id", "submissionRound", "fieldKey", "itemId", "photoId",
        "reasonCode", "instruction", "createdByName", "createdAt",
        "addressed", "workerReply", "resolved", "resolvedAt"
      ],
      "properties": {
        "id": { "type": "string", "pattern": "^[0-9a-f-]{36}$" },
        "submissionRound": { "type": "integer", "minimum": 1 },
        "fieldKey": { "$ref": "#/$defs/FieldKey" },
        "itemId": { "type": ["string", "null"], "maxLength": 100 },
        "photoId": { "type": ["string", "null"], "maxLength": 100 },
        "reasonCode": { "$ref": "#/$defs/ReturnReasonCode" },
        "instruction": { "type": "string", "minLength": 1, "maxLength": 500 },
        "createdByName": { "type": "string", "minLength": 1, "maxLength": 200 },
        "createdAt": { "type": "string" },
        "addressed": { "type": "boolean" },
        "workerReply": { "type": "string", "maxLength": 500 },
        "resolved": { "type": "boolean" },
        "resolvedAt": { "type": ["string", "null"] }
      }
    },
    "FieldQuoteInfo": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "displayAmountToCustomer", "fieldQuoteTotal", "quoteApprovalRequired",
        "quoteApprovalReasons", "quoteApprovalStatus", "approvedByName", "approvedAt",
        "signatureStatus", "signerName", "signerRole", "signedAt", "signatureAssetUrl"
      ],
      "properties": {
        "displayAmountToCustomer": { "type": "boolean" },
        "fieldQuoteTotal": { "type": "string", "pattern": "^\\d{1,9}(\\.\\d{1,2})?$" },
        "quoteApprovalRequired": { "type": "boolean" },
        "quoteApprovalReasons": {
          "type": "array",
          "items": {
            "type": "string",
            "enum": ["customItemIncluded", "unitPriceAdjusted", "exceedsAmountThreshold"]
          }
        },
        "quoteApprovalStatus": {
          "type": "string",
          "enum": ["notRequired", "pending", "approved", "adjusted"]
        },
        "approvedByName": { "type": ["string", "null"] },
        "approvedAt": { "type": ["string", "null"] },
        "signatureStatus": {
          "type": "string",
          "enum": ["unsigned", "signed", "voidedByEdit"]
        },
        "signerName": { "type": ["string", "null"], "maxLength": 200 },
        "signerRole": {
          "type": ["string", "null"],
          "enum": ["tenant", "owner", "propertyStaff", "representative", null]
        },
        "signedAt": { "type": ["string", "null"] },
        "signatureAssetUrl": { "type": ["string", "null"] }
      }
    }
  }
}
```

---

## 功能闭环 1：共享接续状态与工作台读写基座

### 接口 1.1：`GET /api/v1/workspace`（修改升级）
- **接口说明**：拉取当前员工可见的工作台摘要列表、各状态统计卡计数、项目字典及现场标准价目表。支持 `ETag` 条件请求返回 `304 Not Modified`。
- **允许角色**：`worker`、`office`、`manager`

#### Request Headers / Params / Body
- **Request Headers**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `Authorization` | `string` | 是 | 格式 `Bearer <sessionToken>`，长度 `20..512` |
  | `If-None-Match` | `string` | 否 | 上次响应返回的弱校验 `ETag` 值，命中时直接返回 HTTP `304` 空响应体 |
  | `X-Workspace-Role` | `string` | 否 | 枚举 `"worker" \| "office" \| "manager"`；仅当员工 `canWork = true` 切换为师傅模式时传 `"worker"` |
- **Path Params**：无
- **Query Params**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `statusFilter` | `string` | 否 | 枚举 `"all" \| "submitted" \| "needsInfo" \| "draft" \| "revision" \| "approved" \| "issued" \| "editing"`，默认 `"all"` |
- **Request Body**：无

#### Response 200（JSON Schema 与完整返回示例）
- **Response Headers**：`ETag: W/"ws-office-12-48-2026-11-27T01:15:00.000Z"`，`Cache-Control: private, no-cache`
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["schemaVersion", "serverTime", "staff", "summaryCounts", "cases", "projects", "priceCatalog"],
  "properties": {
    "schemaVersion": { "type": "integer", "const": 5 },
    "serverTime": { "type": "string" },
    "staff": {
      "type": "object",
      "additionalProperties": false,
      "required": ["userId", "staffCode", "name", "role", "canWork", "unreadNotificationCount"],
      "properties": {
        "userId": { "type": "string" },
        "staffCode": { "type": "string" },
        "name": { "type": "string" },
        "role": { "type": "string", "enum": ["worker", "office", "manager"] },
        "canWork": { "type": "boolean" },
        "unreadNotificationCount": { "type": "integer", "minimum": 0 }
      }
    },
    "summaryCounts": {
      "type": "object",
      "additionalProperties": false,
      "required": ["submitted", "revision", "draft", "needsInfo", "approvedPendingIssue"],
      "properties": {
        "submitted": { "type": "integer", "minimum": 0 },
        "revision": { "type": "integer", "minimum": 0 },
        "draft": { "type": "integer", "minimum": 0 },
        "needsInfo": { "type": "integer", "minimum": 0 },
        "approvedPendingIssue": { "type": "integer", "minimum": 0 }
      }
    },
    "cases": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "id", "entryNo", "serviceNo", "ref", "invoiceRef", "rev", "source", "status",
          "serverVersion", "date", "address", "tower", "floor", "flat", "customer",
          "technician", "itemSummary", "itemCount", "photoCount", "unresolvedFeedbackCount",
          "quoteApprovalRequired", "updatedAt", "ballState"
        ],
        "properties": {
          "id": { "type": "string" },
          "entryNo": { "type": "string" },
          "serviceNo": { "type": "string" },
          "ref": { "type": "string" },
          "invoiceRef": { "type": "string" },
          "rev": { "type": "integer", "minimum": 0 },
          "source": { "type": "string", "enum": ["worker", "office"] },
          "status": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CaseStatus" },
          "serverVersion": { "type": "integer", "minimum": 0 },
          "date": { "type": "string" },
          "address": { "type": "string" },
          "tower": { "type": "string" },
          "floor": { "type": "string" },
          "flat": { "type": "string" },
          "customer": { "type": "string" },
          "technician": { "type": "string" },
          "itemSummary": { "type": "string" },
          "itemCount": { "type": "integer", "minimum": 0 },
          "photoCount": { "type": "integer", "minimum": 0 },
          "unresolvedFeedbackCount": { "type": "integer", "minimum": 0 },
          "quoteApprovalRequired": { "type": "boolean" },
          "updatedAt": { "type": "string" },
          "ballState": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/BallState" }
        }
      }
    },
    "projects": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["id", "code", "name", "property", "contractRef", "coverage", "coverageNotes", "brand", "itemTerms", "previousCodes", "active"],
        "properties": {
          "id": { "type": "string" },
          "code": { "type": "string" },
          "name": { "type": "string" },
          "property": { "type": "string" },
          "contractRef": { "type": "string" },
          "coverage": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CoverageMode" },
          "coverageNotes": { "type": "string" },
          "brand": { "type": "string" },
          "itemTerms": { "type": "string" },
          "previousCodes": { "type": "array", "items": { "type": "string" } },
          "active": { "type": "boolean" }
        }
      }
    },
    "priceCatalog": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["preset", "category", "titleZh", "titleEn", "unit", "defaultUnitPrice", "allowWorkerCustomPrice", "autoApproveMaxQty", "active"],
        "properties": {
          "preset": { "type": "integer", "minimum": 0, "maximum": 14 },
          "category": { "type": "string", "enum": ["inspect", "replace", "purchase", "clean", "other"] },
          "titleZh": { "type": "string" },
          "titleEn": { "type": "string" },
          "unit": { "type": "string" },
          "defaultUnitPrice": { "type": "string", "pattern": "^\\d{1,9}(\\.\\d{1,2})?$" },
          "allowWorkerCustomPrice": { "type": "boolean" },
          "autoApproveMaxQty": { "type": "integer", "minimum": 1, "maximum": 10000 },
          "active": { "type": "boolean" }
        }
      }
    }
  }
}
```
- **Response 200 完整返回示例**：
```json
{
  "schemaVersion": 5,
  "serverTime": "2026-11-27T06:30:00.000Z",
  "staff": {
    "userId": "a1b2c3d4-1111-4222-8333-444455556666",
    "staffCode": "O001",
    "name": "陳美玲",
    "role": "office",
    "canWork": false,
    "unreadNotificationCount": 3
  },
  "summaryCounts": {
    "submitted": 4,
    "revision": 1,
    "draft": 2,
    "needsInfo": 3,
    "approvedPendingIssue": 2
  },
  "cases": [
    {
      "id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
      "entryNo": "CT-MNA-0128",
      "serviceNo": "CT-MNA-0128",
      "ref": "",
      "invoiceRef": "",
      "rev": 0,
      "source": "worker",
      "status": "submitted",
      "serverVersion": 2,
      "date": "2026-11-27",
      "address": "嘉享灣",
      "tower": "2座",
      "floor": "18",
      "flat": "B",
      "customer": "嘉享灣物業服務處",
      "technician": "楊師傅",
      "itemSummary": "清洗室內機去水泵及水盤 × 2",
      "itemCount": 1,
      "photoCount": 2,
      "unresolvedFeedbackCount": 0,
      "quoteApprovalRequired": false,
      "updatedAt": "2026-11-27T01:20:00.000Z",
      "ballState": {
        "ballOwnerRole": "office",
        "ballOwnerUserId": null,
        "ballOwnerName": "維修部",
        "stageLabel": "待維修部覆核",
        "stageEnteredAt": "2026-11-27T01:20:00.000Z",
        "waitingMinutes": 310,
        "nextActionCode": "reviewCase",
        "nextActionLabel": "請維修部開啟覆核並確認或退回"
      }
    }
  ],
  "projects": [
    {
      "id": "8e1c2f90-2222-4333-9444-555566667777",
      "code": "KHW-2026",
      "name": "嘉享灣年度冷氣保養",
      "property": "嘉享灣",
      "contractRef": "CT-MAINT-2026-09",
      "coverage": "contract",
      "coverageNotes": "包人工檢查，零件另議",
      "brand": "Daikin",
      "itemTerms": "30天月結",
      "previousCodes": ["KHW-2025"],
      "active": true
    }
  ],
  "priceCatalog": [
    {
      "preset": 8,
      "category": "clean",
      "titleZh": "清洗室內機去水泵及水盤",
      "titleEn": "Clean indoor pump and drain pan",
      "unit": "部",
      "defaultUnitPrice": "650.00",
      "allowWorkerCustomPrice": false,
      "autoApproveMaxQty": 10,
      "active": true
    }
  ]
}
```

#### Error Codes
| HTTP 状态码 | 业务错误码 `errorCode` | 前端提示语 `message` | 触发条件 |
|---|---|---|---|
| `401` | `UNAUTHORIZED` | `登入已過期，請重新登入。` | 缺失或无效的 `Authorization` 令牌，或员工已被停用 |
| `400` | `INVALID_QUERY_PARAMS` | `篩選條件格式不正確。` | `statusFilter` 不在枚举范围内 |
| `503` | `SERVICE_UNAVAILABLE` | `系統暫時繁忙，請稍後重試。` | 数据库连接超时 |

---

### 接口 1.2：`POST /api/v1/cases`（修改升级）
- **接口说明**：创建现场服务单草稿（`worker` 创建初始状态为 `editing`）或维修部自建草稿（`office` / `manager` 创建初始状态为 `draft`）。通过 `clientId` 支持离线与弱网重试幂等，创建即分配 `CT-MNA-XXXX` 编号，初始 `serverVersion = 0`。
- **允许角色**：`worker`、`office`、`manager`

#### Request Headers / Params / Body
- **Request Headers**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `Authorization` | `string` | 是 | `Bearer <sessionToken>` |
  | `Origin` | `string` | 是 | 必须精确匹配服务端 `BETTER_AUTH_URL` 同源域名 |
  | `Content-Type` | `string` | 是 | 固定 `application/json` |
  | `X-Workspace-Role` | `string` | 否 | 枚举 `"worker" \| "office" \| "manager"` |
- **Path Params**：无
- **Query Params**：无
- **Request Body 字段明细**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `clientId` | `string` | 是 | 小写 UUID v4，客户端预先生成用于重试幂等加锁 |
  | `date` | `string` | 是 | `YYYY-MM-DD` 有效日期 |
  | `customerType` | `string` | 是 | 枚举 `"property" \| "owner"` |
  | `address` | `string` | 否 | 字符串，长度 `0..500`，默认 `""` |
  | `tower` | `string` | 否 | 字符串，长度 `0..100`，默认 `""` |
  | `floor` | `string` | 否 | 字符串，长度 `0..100`，默认 `""` |
  | `flat` | `string` | 否 | 字符串，长度 `0..100`，默认 `""` |
  | `customer` | `string` | 否 | 字符串，长度 `0..300`，默认 `""` |
  | `contact` | `string` | 否 | 字符串，长度 `0..200`，默认 `""` |
  | `occupant` | `string` | 否 | 字符串，长度 `0..200`，默认 `""` |
  | `phone` | `string` | 否 | 字符串，长度 `0..64`，默认 `""` |
  | `projectId` | `string \| null` | 否 | 仅 `office`/`manager` 可传有效 UUID v4；`worker` 必须传 `null` |
  | `projectCode` | `string` | 否 | 仅 `office`/`manager` 可传有效项目编号，长度 `0..40`；`worker` 必须传 `""` |
- **Request Body JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["clientId", "date", "customerType"],
  "properties": {
    "clientId": { "type": "string", "pattern": "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$" },
    "date": { "type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$" },
    "customerType": { "type": "string", "enum": ["property", "owner"] },
    "address": { "type": "string", "maxLength": 500 },
    "tower": { "type": "string", "maxLength": 100 },
    "floor": { "type": "string", "maxLength": 100 },
    "flat": { "type": "string", "maxLength": 100 },
    "customer": { "type": "string", "maxLength": 300 },
    "contact": { "type": "string", "maxLength": 200 },
    "occupant": { "type": "string", "maxLength": 200 },
    "phone": { "type": "string", "maxLength": 64 },
    "projectId": { "type": ["string", "null"], "pattern": "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$" },
    "projectCode": { "type": "string", "maxLength": 40 }
  }
}
```

#### Response 200（完整返回示例与 接口 1.3 `CaseDetail` 同构）
- **Response JSON Schema**：与接口 `1.3 GET /api/v1/cases/{caseId}` 的 `CaseDetail` Schema 完全一致（见接口 `1.3`）。
- **Response 200 完整返回示例**：
```json
{
  "id": "9b2f7c10-3333-4444-8555-666677778888",
  "entryNo": "CT-MNA-0129",
  "serviceNo": "CT-MNA-0129",
  "ref": "",
  "invoiceRef": "",
  "rev": 0,
  "source": "worker",
  "status": "editing",
  "serverVersion": 0,
  "imported": false,
  "owner": "w001@staff.invalid",
  "ownerUserId": "f1e2d3c4-7777-4888-9999-000011112222",
  "technician": "楊師傅",
  "createdById": "f1e2d3c4-7777-4888-9999-000011112222",
  "createdByName": "楊師傅",
  "lastEditedById": null,
  "lastEditedByName": null,
  "lastConfirmedById": null,
  "lastConfirmedByName": null,
  "createdAt": "2026-11-27T06:35:00.000Z",
  "updatedAt": "2026-11-27T06:35:00.000Z",
  "submittedAt": null,
  "approvedAt": null,
  "issuedAt": null,
  "date": "2026-11-27",
  "customerType": "property",
  "address": "嘉享灣",
  "tower": "2座",
  "floor": "18",
  "flat": "B",
  "customer": "嘉享灣物業服務處",
  "contact": "張主任",
  "occupant": "",
  "phone": "+85223456789",
  "projectId": null,
  "projectCode": "",
  "projectName": "",
  "contractRef": "",
  "brand": "",
  "coverage": "unknown",
  "coverageNotes": "",
  "material": "",
  "notes": "",
  "startedAt": "",
  "completedAt": "",
  "timeConfirmed": {
    "startedAt": false,
    "completedAt": false
  },
  "serviceRemark1": "",
  "serviceRemark2": "",
  "serviceRemark3": "",
  "remark": "",
  "remarkTemplate": "",
  "paymentTerms": "",
  "invoiceDate": "",
  "discountAmount": null,
  "chargeAmount": null,
  "priceDrafts": null,
  "ledger": [],
  "items": [],
  "photos": [],
  "feedbackItems": [],
  "inPlaceCorrections": [],
  "fieldQuote": {
    "displayAmountToCustomer": true,
    "fieldQuoteTotal": "0.00",
    "quoteApprovalRequired": false,
    "quoteApprovalReasons": [],
    "quoteApprovalStatus": "notRequired",
    "approvedByName": null,
    "approvedAt": null,
    "signatureStatus": "unsigned",
    "signerName": null,
    "signerRole": null,
    "signedAt": null,
    "signatureAssetUrl": null
  },
  "ballState": {
    "ballOwnerRole": "worker",
    "ballOwnerUserId": "f1e2d3c4-7777-4888-9999-000011112222",
    "ballOwnerName": "楊師傅",
    "stageLabel": "現場草稿填寫中",
    "stageEnteredAt": "2026-11-27T06:35:00.000Z",
    "waitingMinutes": 0,
    "nextActionCode": "completeAndSubmit",
    "nextActionLabel": "請完成現場記錄並提交維修部"
  },
  "versionMeta": {
    "serviceRevisions": [],
    "confirmationRevisions": [],
    "issuedDocuments": []
  }
}
```

#### Error Codes
| HTTP 状态码 | 业务错误码 `errorCode` | 前端提示语 `message` | 触发条件 |
|---|---|---|---|
| `400` | `INVALID_CLIENT_ID` | `任務識別碼格式無效，請刷新重試。` | `clientId` 非合法 UUID v4 |
| `400` | `INVALID_PROJECT` | `所選 Project Code 無效或已停用。` | `projectId` 与 `projectCode` 不匹配或项目已停用 |
| `401` | `UNAUTHORIZED` | `登入已過期，請重新登入。` | 未登录或会话失效 |
| `403` | `FORBIDDEN_ORIGIN` | `請求來源未獲授權。` | `Origin` 头校验不通过，或 `worker` 传入了商务项目字段 |
| `404` | `CASE_NOT_FOUND` | `找不到該任務記錄。` | 传入的 `clientId` 已被其他员工账号占用 |

---

### 接口 1.3：`GET /api/v1/cases/{caseId}`（修改升级）
- **接口说明**：获取单张案件全量明细（按角色脱敏：当请求者为 `worker` 时，`items[].price`、`discountAmount`、`chargeAmount`、`priceDrafts` 固定返回 `null`）。当维修部携带 `?markReviewOpened=true` 访问 `submitted` 案件时，幂等记录本回合首次覆核打开审计事件且不递增 `serverVersion`。
- **允许角色**：`worker`（仅限本人创建的案件）、`office`、`manager`

#### Request Headers / Params / Body
- **Request Headers**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `Authorization` | `string` | 是 | `Bearer <sessionToken>` |
  | `X-Workspace-Role` | `string` | 否 | 枚举 `"worker" \| "office" \| "manager"` |
- **Path Params**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `caseId` | `string` | 是 | 小写 UUID v4 |
- **Query Params**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `markReviewOpened` | `string` | 否 | 枚举 `"true" \| "false"`，默认 `"false"` |
- **Request Body**：无

#### Response 200（`CaseDetail` 完整 JSON Schema 与返回示例）
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://maintenance.chittat.hk/schemas/v1/case-detail.json",
  "type": "object",
  "additionalProperties": false,
  "required": [
    "id", "entryNo", "serviceNo", "ref", "invoiceRef", "rev", "source", "status",
    "serverVersion", "imported", "owner", "ownerUserId", "technician",
    "createdById", "createdByName", "lastEditedById", "lastEditedByName",
    "lastConfirmedById", "lastConfirmedByName", "createdAt", "updatedAt",
    "submittedAt", "approvedAt", "issuedAt", "date", "customerType",
    "address", "tower", "floor", "flat", "customer", "contact", "occupant", "phone",
    "projectId", "projectCode", "projectName", "contractRef", "brand",
    "coverage", "coverageNotes", "material", "notes", "startedAt", "completedAt",
    "timeConfirmed", "serviceRemark1", "serviceRemark2", "serviceRemark3",
    "remark", "remarkTemplate", "paymentTerms", "invoiceDate",
    "discountAmount", "chargeAmount", "priceDrafts", "ledger",
    "items", "photos", "feedbackItems", "inPlaceCorrections",
    "fieldQuote", "ballState", "versionMeta"
  ],
  "properties": {
    "id": { "type": "string" },
    "entryNo": { "type": "string" },
    "serviceNo": { "type": "string" },
    "ref": { "type": "string" },
    "invoiceRef": { "type": "string" },
    "rev": { "type": "integer", "minimum": 0 },
    "source": { "type": "string", "enum": ["worker", "office"] },
    "status": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CaseStatus" },
    "serverVersion": { "type": "integer", "minimum": 0 },
    "imported": { "type": "boolean" },
    "owner": { "type": "string" },
    "ownerUserId": { "type": "string" },
    "technician": { "type": "string" },
    "createdById": { "type": "string" },
    "createdByName": { "type": "string" },
    "lastEditedById": { "type": ["string", "null"] },
    "lastEditedByName": { "type": ["string", "null"] },
    "lastConfirmedById": { "type": ["string", "null"] },
    "lastConfirmedByName": { "type": ["string", "null"] },
    "createdAt": { "type": "string" },
    "updatedAt": { "type": "string" },
    "submittedAt": { "type": ["string", "null"] },
    "approvedAt": { "type": ["string", "null"] },
    "issuedAt": { "type": ["string", "null"] },
    "date": { "type": "string" },
    "customerType": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CustomerType" },
    "address": { "type": "string" },
    "tower": { "type": "string" },
    "floor": { "type": "string" },
    "flat": { "type": "string" },
    "customer": { "type": "string" },
    "contact": { "type": "string" },
    "occupant": { "type": "string" },
    "phone": { "type": "string" },
    "projectId": { "type": ["string", "null"] },
    "projectCode": { "type": "string" },
    "projectName": { "type": "string" },
    "contractRef": { "type": "string" },
    "brand": { "type": "string" },
    "coverage": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CoverageMode" },
    "coverageNotes": { "type": "string" },
    "material": { "type": "string" },
    "notes": { "type": "string" },
    "startedAt": { "type": "string" },
    "completedAt": { "type": "string" },
    "timeConfirmed": {
      "type": "object",
      "additionalProperties": false,
      "required": ["startedAt", "completedAt"],
      "properties": {
        "startedAt": { "type": "boolean" },
        "completedAt": { "type": "boolean" }
      }
    },
    "serviceRemark1": { "type": "string" },
    "serviceRemark2": { "type": "string" },
    "serviceRemark3": { "type": "string" },
    "remark": { "type": "string" },
    "remarkTemplate": { "type": "string" },
    "paymentTerms": { "type": "string" },
    "invoiceDate": { "type": "string" },
    "discountAmount": { "type": ["string", "null"] },
    "chargeAmount": { "type": ["string", "null"] },
    "priceDrafts": {
      "oneOf": [
        { "type": "null" },
        {
          "type": "object",
          "additionalProperties": { "type": "string", "maxLength": 50 }
        }
      ]
    },
    "ledger": {
      "type": "array",
      "maxItems": 200,
      "items": {
        "type": "array",
        "minItems": 33,
        "maxItems": 33,
        "items": { "type": "string", "maxLength": 500 }
      }
    },
    "items": {
      "type": "array",
      "maxItems": 50,
      "items": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/WorkItem" }
    },
    "photos": {
      "type": "array",
      "maxItems": 20,
      "items": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CasePhoto" }
    },
    "feedbackItems": {
      "type": "array",
      "items": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/FeedbackItem" }
    },
    "inPlaceCorrections": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["id", "fieldKey", "itemId", "workerOriginalValue", "officeFinalValue", "reasonCode", "correctedByName", "correctedAt"],
        "properties": {
          "id": { "type": "string" },
          "fieldKey": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/FieldKey" },
          "itemId": { "type": ["string", "null"] },
          "workerOriginalValue": { "type": "string" },
          "officeFinalValue": { "type": "string" },
          "reasonCode": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CorrectionReasonCode" },
          "correctedByName": { "type": "string" },
          "correctedAt": { "type": "string" }
        }
      }
    },
    "fieldQuote": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/FieldQuoteInfo" },
    "ballState": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/BallState" },
    "versionMeta": {
      "type": "object",
      "additionalProperties": false,
      "required": ["serviceRevisions", "confirmationRevisions", "issuedDocuments"],
      "properties": {
        "serviceRevisions": {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": ["rev", "at", "assetUrl"],
            "properties": {
              "rev": { "type": "integer", "minimum": 0 },
              "at": { "type": "string" },
              "assetUrl": { "type": ["string", "null"] }
            }
          }
        },
        "confirmationRevisions": {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": ["rev", "at", "confirmedByName"],
            "properties": {
              "rev": { "type": "integer", "minimum": 0 },
              "at": { "type": "string" },
              "confirmedByName": { "type": "string" }
            }
          }
        },
        "issuedDocuments": {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": ["kind", "rev", "fileName", "assetUrl", "generatedAt"],
            "properties": {
              "kind": { "type": "string", "enum": ["service", "confirmation", "quotation", "invoice"] },
              "rev": { "type": "integer", "minimum": 0 },
              "fileName": { "type": "string" },
              "assetUrl": { "type": "string" },
              "generatedAt": { "type": "string" }
            }
          }
        }
      }
    }
  }
}
```
- **Response 200 完整返回示例（维修部视角）**：
```json
{
  "id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "entryNo": "CT-MNA-0128",
  "serviceNo": "CT-MNA-0128",
  "ref": "CT-MNA26-Q-S-042",
  "invoiceRef": "CT-MNA26-I-S-042",
  "rev": 0,
  "source": "worker",
  "status": "approved",
  "serverVersion": 5,
  "imported": false,
  "owner": "w001@staff.invalid",
  "ownerUserId": "f1e2d3c4-7777-4888-9999-000011112222",
  "technician": "楊師傅",
  "createdById": "f1e2d3c4-7777-4888-9999-000011112222",
  "createdByName": "楊師傅",
  "lastEditedById": "a1b2c3d4-1111-4222-8333-444455556666",
  "lastEditedByName": "陳美玲",
  "lastConfirmedById": "a1b2c3d4-1111-4222-8333-444455556666",
  "lastConfirmedByName": "陳美玲",
  "createdAt": "2026-11-27T01:00:00.000Z",
  "updatedAt": "2026-11-27T03:10:00.000Z",
  "submittedAt": "2026-11-27T01:20:00.000Z",
  "approvedAt": "2026-11-27T03:10:00.000Z",
  "issuedAt": null,
  "date": "2026-11-27",
  "customerType": "property",
  "address": "嘉享灣",
  "tower": "2座",
  "floor": "18",
  "flat": "B",
  "customer": "嘉享灣物業服務處",
  "contact": "張主任",
  "occupant": "陳先生",
  "phone": "+85223456789",
  "projectId": "8e1c2f90-2222-4333-9444-555566667777",
  "projectCode": "KHW-2026",
  "projectName": "嘉享灣年度冷氣保養",
  "contractRef": "CT-MAINT-2026-09",
  "brand": "Daikin",
  "coverage": "expired",
  "coverageNotes": "保養已屆滿，按單次工程收費",
  "material": "去水喉清潔劑 1 支",
  "notes": "室內機水盤淤塞，已拆洗水泵及試水正常。",
  "startedAt": "2026-11-27T09:05",
  "completedAt": "2026-11-27T09:50",
  "timeConfirmed": {
    "startedAt": true,
    "completedAt": true
  },
  "serviceRemark1": "現場測試去水暢順",
  "serviceRemark2": "",
  "serviceRemark3": "",
  "remark": "付款期：發票日起 30 天內",
  "remarkTemplate": "standard-30d",
  "paymentTerms": "30 Days",
  "invoiceDate": "2026-11-27",
  "discountAmount": "0.00",
  "chargeAmount": "1300.00",
  "priceDrafts": {},
  "ledger": [],
  "items": [
    {
      "id": "item-01",
      "preset": 8,
      "description": "清洗室內機去水泵及水盤",
      "model": "FXAQ25PVE",
      "brand": "Daikin",
      "unit": "部",
      "reference": "",
      "qty": 2,
      "referenceUnitPrice": "650.00",
      "referenceSubtotal": "1300.00",
      "price": "650.00"
    }
  ],
  "photos": [
    {
      "id": "photo-01",
      "assetKey": "cases/3fa85f64-5717-4562-b3fc-2c963f66afa6/a9f011.jpg",
      "sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      "name": "indoor_plate.jpg",
      "caption": "室內機銘牌及清洗後水盤",
      "url": "/api/assets/cases%2F3fa85f64-5717-4562-b3fc-2c963f66afa6%2Fa9f011.jpg",
      "capturedAt": "2026-11-27T01:12:00.000Z"
    }
  ],
  "feedbackItems": [],
  "inPlaceCorrections": [
    {
      "id": "c7a12345-8888-4999-a000-111122223333",
      "fieldKey": "model",
      "itemId": "item-01",
      "workerOriginalValue": "",
      "officeFinalValue": "FXAQ25PVE",
      "reasonCode": "inferredFromPhoto",
      "correctedByName": "陳美玲",
      "correctedAt": "2026-11-27T03:10:00.000Z"
    }
  ],
  "fieldQuote": {
    "displayAmountToCustomer": true,
    "fieldQuoteTotal": "1300.00",
    "quoteApprovalRequired": false,
    "quoteApprovalReasons": [],
    "quoteApprovalStatus": "notRequired",
    "approvedByName": null,
    "approvedAt": null,
    "signatureStatus": "signed",
    "signerName": "張國榮",
    "signerRole": "propertyStaff",
    "signedAt": "2026-11-27T01:18:00.000Z",
    "signatureAssetUrl": "/api/assets/cases%2F3fa85f64-5717-4562-b3fc-2c963f66afa6%2Fsig01.png"
  },
  "ballState": {
    "ballOwnerRole": "office",
    "ballOwnerUserId": "a1b2c3d4-1111-4222-8333-444455556666",
    "ballOwnerName": "陳美玲",
    "stageLabel": "已確認 · 待簽發單據",
    "stageEnteredAt": "2026-11-27T03:10:00.000Z",
    "waitingMinutes": 200,
    "nextActionCode": "issueDocuments",
    "nextActionLabel": "請生成正式報價單或發票 PDF"
  },
  "versionMeta": {
    "serviceRevisions": [
      {
        "rev": 0,
        "at": "2026-11-27T01:20:00.000Z",
        "assetUrl": null
      }
    ],
    "confirmationRevisions": [
      {
        "rev": 0,
        "at": "2026-11-27T03:10:00.000Z",
        "confirmedByName": "陳美玲"
      }
    ],
    "issuedDocuments": []
  }
}
```

#### Error Codes
| HTTP 状态码 | 业务错误码 `errorCode` | 前端提示语 `message` | 触发条件 |
|---|---|---|---|
| `400` | `INVALID_CASE_ID` | `任務編號格式不正確。` | `caseId` 非合法 UUID v4 |
| `401` | `UNAUTHORIZED` | `登入已過期，請重新登入。` | 未登录或令牌无效 |
| `404` | `CASE_NOT_FOUND` | `找不到該任務或您無權查看。` | 案件不存在、已被移入回收站，或 `worker` 访问他人案件 |

---

## 功能闭环 2：字段级结构化退回与师傅端直跳修复

### 接口 2.1：`POST /api/v1/cases/{caseId}/return`（新增拆分）
- **接口说明**：维修部在覆核阶段按具体字段（支持绑定工作明细行 `itemId` 或现场相片 `photoId`）提交 `1..20` 条结构化退回清单，原子将案件状态变更为 `needsInfo`，更新 `ballState` 归属至原师傅并触发推送。
- **允许角色**：`office`、`manager`

#### Request Headers / Params / Body
- **Request Headers**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `Authorization` | `string` | 是 | `Bearer <sessionToken>` |
  | `Origin` | `string` | 是 | 同源校验 |
  | `Content-Type` | `string` | 是 | `application/json` |
  | `X-Idempotency-Key` | `string` | 否 | 小写 UUID v4，防重复点击退回 |
- **Path Params**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `caseId` | `string` | 是 | 小写 UUID v4 |
- **Query Params**：无
- **Request Body 字段明细**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `serverVersion` | `integer` | 是 | 整数 `>= 0`，必须等于当前案件 `serverVersion` |
  | `items` | `array<object>` | 是 | 数组长度 `1..20` |
  | `items[].fieldKey` | `string` | 是 | 必须属于允许退回的现场字段枚举（见下方 Schema） |
  | `items[].itemId` | `string \| null` | 是 | 当 `fieldKey` 为 `preset \| description \| model \| brand \| qty \| unit \| reference` 时必填非空且存在于案件 `items`；非明细级字段固定传 `null` |
  | `items[].photoId` | `string \| null` | 是 | 当针对特定相片退回时传对应相片 `id`，否则传 `null` |
  | `items[].reasonCode` | `string` | 是 | 枚举 `ReturnReasonCode`（9 类） |
  | `items[].instruction` | `string` | 是 | 去首尾空白后长度 `1..500` 字符 |
- **Request Body JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["serverVersion", "items"],
  "properties": {
    "serverVersion": { "type": "integer", "minimum": 0 },
    "items": {
      "type": "array",
      "minItems": 1,
      "maxItems": 20,
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["fieldKey", "itemId", "photoId", "reasonCode", "instruction"],
        "properties": {
          "fieldKey": {
            "type": "string",
            "enum": [
              "date", "address", "tower", "floor", "flat", "customerType", "customer",
              "contact", "occupant", "phone", "brand", "material", "notes",
              "startedAt", "completedAt", "serviceRemark1", "serviceRemark2", "serviceRemark3",
              "items", "preset", "description", "model", "qty", "unit", "reference",
              "photos", "customerSignature"
            ]
          },
          "itemId": { "type": ["string", "null"], "maxLength": 100 },
          "photoId": { "type": ["string", "null"], "maxLength": 100 },
          "reasonCode": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/ReturnReasonCode" },
          "instruction": { "type": "string", "minLength": 1, "maxLength": 500 }
        }
      }
    }
  }
}
```

#### Response 200（JSON Schema 与完整返回示例）
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["caseId", "serviceNo", "status", "serverVersion", "updatedAt", "ballState", "feedbackItems", "notificationQueued"],
  "properties": {
    "caseId": { "type": "string" },
    "serviceNo": { "type": "string" },
    "status": { "type": "string", "const": "needsInfo" },
    "serverVersion": { "type": "integer", "minimum": 1 },
    "updatedAt": { "type": "string" },
    "ballState": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/BallState" },
    "feedbackItems": {
      "type": "array",
      "items": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/FeedbackItem" }
    },
    "notificationQueued": { "type": "boolean" }
  }
}
```
- **Response 200 完整返回示例**：
```json
{
  "caseId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "serviceNo": "CT-MNA-0128",
  "status": "needsInfo",
  "serverVersion": 3,
  "updatedAt": "2026-11-27T02:05:00.000Z",
  "ballState": {
    "ballOwnerRole": "worker",
    "ballOwnerUserId": "f1e2d3c4-7777-4888-9999-000011112222",
    "ballOwnerName": "楊師傅",
    "stageLabel": "待師傅補充資料（2 項）",
    "stageEnteredAt": "2026-11-27T02:05:00.000Z",
    "waitingMinutes": 0,
    "nextActionCode": "fixReturnedFields",
    "nextActionLabel": "請按標註修改 2 個欄位並重新提交"
  },
  "feedbackItems": [
    {
      "id": "d1111111-2222-4333-8444-555566667777",
      "submissionRound": 1,
      "fieldKey": "photos",
      "itemId": null,
      "photoId": "photo-01",
      "reasonCode": "blurryPhoto",
      "instruction": "室外機銘牌相片反光看不清型號，請補拍一張清晰近照。",
      "createdByName": "陳美玲",
      "createdAt": "2026-11-27T02:05:00.000Z",
      "addressed": false,
      "workerReply": "",
      "resolved": false,
      "resolvedAt": null
    },
    {
      "id": "d2222222-2222-4333-8444-555566667777",
      "submissionRound": 1,
      "fieldKey": "completedAt",
      "itemId": null,
      "photoId": null,
      "reasonCode": "timeDiscrepancy",
      "instruction": "完工時間早於開工時間，請核實現場實際完工時刻。",
      "createdByName": "陳美玲",
      "createdAt": "2026-11-27T02:05:00.000Z",
      "addressed": false,
      "workerReply": "",
      "resolved": false,
      "resolvedAt": null
    }
  ],
  "notificationQueued": true
}
```

#### Error Codes
| HTTP 状态码 | 业务错误码 `errorCode` | 前端提示语 `message` | 触发条件 |
|---|---|---|---|
| `400` | `INVALID_RETURN_ITEMS` | `請至少標註一項具體退回欄位及說明。` | `items` 为空、明细字段漏传有效 `itemId` 或 `instruction` 超长 |
| `403` | `FORBIDDEN_ROLE_OR_STATUS` | `目前任務狀態不允許執行退回操作。` | 调用者为 `worker`，或案件状态不属于 `submitted` / `draft` |
| `409` | `VERSION_CONFLICT` | `案件已被其他人員更新，請刷新後重試。` | `serverVersion` 与服务端不一致 |

---

### 接口 2.2：`POST /api/v1/cases/{caseId}/submit`（新增拆分）
- **接口说明**：师傅首次提交现场记录（`editing -> submitted`）或修复全部被退回字段后补交（`needsInfo -> submitted`）。冻结本轮 `service` 版本快照，重算 `ballState` 交由维修部覆核。
- **允许角色**：`worker`（仅限本人创建的案件，或启用 `X-Workspace-Role: worker` 的授权人员）

#### Request Headers / Params / Body
- **Request Headers**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `Authorization` | `string` | 是 | `Bearer <sessionToken>` |
  | `Origin` | `string` | 是 | 同源校验 |
  | `Content-Type` | `string` | 是 | `application/json` |
  | `X-Workspace-Role` | `string` | 否 | `"worker"` |
  | `X-Idempotency-Key` | `string` | 否 | 小写 UUID v4 |
- **Path Params**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `caseId` | `string` | 是 | 小写 UUID v4 |
- **Query Params**：无
- **Request Body 字段明细**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `serverVersion` | `integer` | 是 | 整数 `>= 0`，乐观锁校验 |
  | `resolutions` | `array<object>` | 是 | 首次提交传空数组 `[]`；`needsInfo` 补交时必须覆盖全部未解决的 `feedbackItem.id` |
  | `resolutions[].feedbackId` | `string` | 是 | 未解决退回项的 UUID v4 |
  | `resolutions[].workerReply` | `string` | 是 | 师傅补充说明，长度 `0..500`；若目标字段值未改动则长度必须 `>= 2` |
- **Request Body JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["serverVersion", "resolutions"],
  "properties": {
    "serverVersion": { "type": "integer", "minimum": 0 },
    "resolutions": {
      "type": "array",
      "maxItems": 50,
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["feedbackId", "workerReply"],
        "properties": {
          "feedbackId": { "type": "string", "pattern": "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$" },
          "workerReply": { "type": "string", "maxLength": 500 }
        }
      }
    }
  }
}
```

#### Response 200（JSON Schema 与完整返回示例）
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": [
    "caseId", "serviceNo", "status", "serverVersion", "submissionRound",
    "submittedAt", "ballState", "fieldQuote", "surveyPrompt"
  ],
  "properties": {
    "caseId": { "type": "string" },
    "serviceNo": { "type": "string" },
    "status": { "type": "string", "const": "submitted" },
    "serverVersion": { "type": "integer", "minimum": 1 },
    "submissionRound": { "type": "integer", "minimum": 1 },
    "submittedAt": { "type": "string" },
    "ballState": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/BallState" },
    "fieldQuote": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/FieldQuoteInfo" },
    "surveyPrompt": {
      "type": "object",
      "additionalProperties": false,
      "required": ["shouldPrompt", "caseVersion"],
      "properties": {
        "shouldPrompt": { "type": "boolean" },
        "caseVersion": { "type": "integer", "minimum": 1 }
      }
    }
  }
}
```
- **Response 200 完整返回示例**：
```json
{
  "caseId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "serviceNo": "CT-MNA-0128",
  "status": "submitted",
  "serverVersion": 4,
  "submissionRound": 2,
  "submittedAt": "2026-11-27T02:42:00.000Z",
  "ballState": {
    "ballOwnerRole": "office",
    "ballOwnerUserId": null,
    "ballOwnerName": "維修部",
    "stageLabel": "已補交 · 待維修部覆核",
    "stageEnteredAt": "2026-11-27T02:42:00.000Z",
    "waitingMinutes": 0,
    "nextActionCode": "reviewCase",
    "nextActionLabel": "請維修部核對師傅補交內容"
  },
  "fieldQuote": {
    "displayAmountToCustomer": true,
    "fieldQuoteTotal": "1300.00",
    "quoteApprovalRequired": false,
    "quoteApprovalReasons": [],
    "quoteApprovalStatus": "notRequired",
    "approvedByName": null,
    "approvedAt": null,
    "signatureStatus": "signed",
    "signerName": "張國榮",
    "signerRole": "propertyStaff",
    "signedAt": "2026-11-27T01:18:00.000Z",
    "signatureAssetUrl": "/api/assets/cases%2F3fa85f64-5717-4562-b3fc-2c963f66afa6%2Fsig01.png"
  },
  "surveyPrompt": {
    "shouldPrompt": true,
    "caseVersion": 4
  }
}
```

#### Error Codes
| HTTP 状态码 | 业务错误码 `errorCode` | 前端提示语 `message` | 触发条件 |
|---|---|---|---|
| `400` | `MISSING_REQUIRED_FIELDS` | `尚有必填欄位未完成，請檢查標紅項目。` | 缺少日期/地址/客户/电话/开完工时间确认/有效明细/相片与描述，`details.invalidFields` 返回具体缺失项 |
| `400` | `UNRESOLVED_FEEDBACK_ITEMS` | `尚有退回標註項目未處理或未填寫補充說明。` | `needsInfo` 状态下未全部响应未解决的 `feedbackItems` |
| `400` | `SIGNATURE_VOIDED_REQUIRES_RESIGN` | `工作明細已變更，請讓客戶重新簽署或清除舊簽名。` | 原签名已因明细修改变为 `voidedByEdit` 但尚未处理 |
| `403` | `FORBIDDEN_ROLE_OR_STATUS` | `只有負責該單的維修師傅可在草稿或退回狀態提交。` | 非本人或状态非 `editing` / `needsInfo` |
| `409` | `VERSION_CONFLICT` | `案件已被更新，請刷新後重試。` | `serverVersion` 不匹配 |


---

## 功能闭环 3：三级权限就地修正留痕、免操作知会与确认出单

### 接口 3.1：`PATCH /api/v1/cases/{caseId}`（修改升级）
- **接口说明**：按角色执行三级字段权限矩阵保存案件变更。`worker` 仅可编辑 L0（除签名二进制外）与 L1 字段；`office` / `manager` 对师傅创建的案件（`source = "worker"`）严禁修改 L0 现场事实字段（`startedAt`、`completedAt`、相片列表增删、客户签名），允许就地修正 L1 字段并填写 `correctionReasons`，同时自由编辑 L2 商务字段。响应实时返回相对师傅最新提交快照的就地修正预览 `pendingCorrections`。
- **允许角色**：`worker`（限本人 `editing` / `needsInfo` 案件）、`office`、`manager`（限 `submitted` / `draft` / `revision` 案件）

#### Request Headers / Params / Body
- **Request Headers**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `Authorization` | `string` | 是 | `Bearer <sessionToken>` |
  | `Origin` | `string` | 是 | 同源校验 |
  | `Content-Type` | `string` | 是 | `application/json` |
  | `X-Workspace-Role` | `string` | 否 | 枚举 `"worker" \| "office" \| "manager"` |
  | `X-Idempotency-Key` | `string` | 否 | 小写 UUID v4 |
- **Path Params**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `caseId` | `string` | 是 | 小写 UUID v4 |
- **Query Params**：无
- **Request Body 字段明细**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `serverVersion` | `integer` | 是 | 整数 `>= 0`，必须等于当前案件 `serverVersion` |
  | `fields` | `object` | 是 | 本次变更的字段键值子集（允许包含下方 Schema 穷举的任意合法字段；角色无权修改的字段若出现立即返回 `403`） |
  | `fields.date` | `string` | 否 | L1 字段，`YYYY-MM-DD` |
  | `fields.address` | `string` | 否 | L1 字段，长度 `0..500` |
  | `fields.tower` | `string` | 否 | L1 字段，长度 `0..100` |
  | `fields.floor` | `string` | 否 | L1 字段，长度 `0..100` |
  | `fields.flat` | `string` | 否 | L1 字段，长度 `0..100` |
  | `fields.customerType` | `string` | 否 | L1 字段，`"property" \| "owner"` |
  | `fields.customer` | `string` | 否 | L1 字段，长度 `0..300` |
  | `fields.contact` | `string` | 否 | L1 字段，长度 `0..200` |
  | `fields.occupant` | `string` | 否 | L1 字段，长度 `0..200` |
  | `fields.phone` | `string` | 否 | L1 字段，长度 `0..64` |
  | `fields.brand` | `string` | 否 | L1 字段，长度 `0..200` |
  | `fields.material` | `string` | 否 | L1 字段，长度 `0..2000` |
  | `fields.notes` | `string` | 否 | L1 字段，长度 `0..4000` |
  | `fields.serviceRemark1` | `string` | 否 | L1 字段，长度 `0..1000` |
  | `fields.serviceRemark2` | `string` | 否 | L1 字段，长度 `0..1000` |
  | `fields.serviceRemark3` | `string` | 否 | L1 字段，长度 `0..1000` |
  | `fields.startedAt` | `string` | 否 | L0 字段（仅 `worker` 或 `source = "office"` 可写），`""` 或 `YYYY-MM-DDTHH:mm` |
  | `fields.completedAt` | `string` | 否 | L0 字段（仅 `worker` 或 `source = "office"` 可写），`""` 或 `YYYY-MM-DDTHH:mm` |
  | `fields.timeConfirmed` | `object` | 否 | L0 字段（仅 `worker` 可写），含布尔值 `startedAt` 与 `completedAt` |
  | `fields.items` | `array<object>` | 否 | 长度 `0..50`；`worker` 提交时 `price` 必须为 `null`，`office`/`manager` 可同时填写 L1 明细属性与 L2 `price` |
  | `fields.photos` | `array<object>` | 否 | 长度 `0..20`；当 `source = "worker"` 且调用者为 `office`/`manager` 时禁止增删 `assetKey`（仅可修润 `caption`） |
  | `fields.projectId` | `string \| null` | 否 | L2 字段（仅 `office`/`manager` 可写），UUID v4 或 `null` |
  | `fields.projectCode` | `string` | 否 | L2 字段（仅 `office`/`manager` 可写），长度 `0..40` |
  | `fields.projectName` | `string` | 否 | L2 字段（仅 `office`/`manager` 可写），长度 `0..200` |
  | `fields.contractRef` | `string` | 否 | L2 字段（仅 `office`/`manager` 可写），长度 `0..200` |
  | `fields.coverage` | `string` | 否 | L2 字段（仅 `office`/`manager` 可写），枚举 `CoverageMode` |
  | `fields.coverageNotes` | `string` | 否 | L2 字段（仅 `office`/`manager` 可写），长度 `0..2000` |
  | `fields.remark` | `string` | 否 | L2 字段（仅 `office`/`manager` 可写），长度 `0..4000` |
  | `fields.remarkTemplate` | `string` | 否 | L2 字段（仅 `office`/`manager` 可写），长度 `0..100` |
  | `fields.paymentTerms` | `string` | 否 | L2 字段（仅 `office`/`manager` 可写），长度 `0..200` |
  | `fields.invoiceDate` | `string` | 否 | L2 字段（仅 `office`/`manager` 可写），`""` 或 `YYYY-MM-DD` |
  | `fields.invoiceRef` | `string` | 否 | L2 字段（仅 `office`/`manager` 可写），长度 `0..64` |
  | `fields.discountAmount` | `string` | 否 | L2 字段（仅 `office`/`manager` 可写），正则 `^\d{0,9}(\.\d{0,2})?$` |
  | `fields.chargeAmount` | `string` | 否 | L2 字段（仅 `office`/`manager` 可写），正则 `^\d{0,9}(\.\d{0,2})?$` |
  | `fields.priceDrafts` | `object` | 否 | L2 字段（仅 `office`/`manager` 可写），键为 `itemId`，值为长度 `0..50` 字符串 |
  | `fields.ledger` | `array<array<string>>` | 否 | L2 字段（仅 `office`/`manager` 可写），`0..200` 行，每行固定 `33` 列字符串 |
  | `correctionReasons` | `array<object>` | 否 | 维修部对就地修改的 L1 字段附加的原因标注列表，长度 `0..50` |
  | `correctionReasons[].fieldKey` | `string` | 是 | 被修改的 L1 `FieldKey` |
  | `correctionReasons[].itemId` | `string \| null` | 是 | 明细行 ID 或 `null` |
  | `correctionReasons[].reasonCode` | `string` | 是 | 枚举 `CorrectionReasonCode` |
- **Request Body JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://maintenance.chittat.hk/schemas/v1/case-patch-body.json",
  "type": "object",
  "additionalProperties": false,
  "required": ["serverVersion", "fields"],
  "properties": {
    "serverVersion": { "type": "integer", "minimum": 0 },
    "fields": {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "date": { "type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$" },
        "address": { "type": "string", "maxLength": 500 },
        "tower": { "type": "string", "maxLength": 100 },
        "floor": { "type": "string", "maxLength": 100 },
        "flat": { "type": "string", "maxLength": 100 },
        "customerType": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CustomerType" },
        "customer": { "type": "string", "maxLength": 300 },
        "contact": { "type": "string", "maxLength": 200 },
        "occupant": { "type": "string", "maxLength": 200 },
        "phone": { "type": "string", "maxLength": 64 },
        "brand": { "type": "string", "maxLength": 200 },
        "material": { "type": "string", "maxLength": 2000 },
        "notes": { "type": "string", "maxLength": 4000 },
        "serviceRemark1": { "type": "string", "maxLength": 1000 },
        "serviceRemark2": { "type": "string", "maxLength": 1000 },
        "serviceRemark3": { "type": "string", "maxLength": 1000 },
        "startedAt": { "type": "string", "pattern": "^$|^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}$" },
        "completedAt": { "type": "string", "pattern": "^$|^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}$" },
        "timeConfirmed": {
          "type": "object",
          "additionalProperties": false,
          "required": ["startedAt", "completedAt"],
          "properties": {
            "startedAt": { "type": "boolean" },
            "completedAt": { "type": "boolean" }
          }
        },
        "items": {
          "type": "array",
          "maxItems": 50,
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": ["id", "preset", "description", "model", "brand", "unit", "reference", "qty", "customReferenceUnitPrice", "price"],
            "properties": {
              "id": { "type": "string", "minLength": 1, "maxLength": 100 },
              "preset": { "type": "integer", "minimum": 0, "maximum": 14 },
              "description": { "type": "string", "maxLength": 4000 },
              "model": { "type": "string", "maxLength": 400 },
              "brand": { "type": "string", "maxLength": 400 },
              "unit": { "type": "string", "maxLength": 64 },
              "reference": { "type": "string", "maxLength": 400 },
              "qty": { "type": "integer", "minimum": 0, "maximum": 10000 },
              "customReferenceUnitPrice": {
                "oneOf": [
                  { "type": "null" },
                  { "type": "string", "pattern": "^\\d{1,9}(\\.\\d{1,2})?$" }
                ]
              },
              "price": {
                "oneOf": [
                  { "type": "null" },
                  { "type": "string", "pattern": "^$|^\\d{1,9}(\\.\\d{1,2})?$" }
                ]
              }
            }
          }
        },
        "photos": {
          "type": "array",
          "maxItems": 20,
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": ["id", "assetKey", "name", "caption"],
            "properties": {
              "id": { "type": "string", "minLength": 1, "maxLength": 100 },
              "assetKey": { "type": "string", "minLength": 1, "maxLength": 255 },
              "name": { "type": "string", "minLength": 1, "maxLength": 255 },
              "caption": { "type": "string", "maxLength": 1000 }
            }
          }
        },
        "projectId": { "type": ["string", "null"] },
        "projectCode": { "type": "string", "maxLength": 40 },
        "projectName": { "type": "string", "maxLength": 200 },
        "contractRef": { "type": "string", "maxLength": 200 },
        "coverage": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CoverageMode" },
        "coverageNotes": { "type": "string", "maxLength": 2000 },
        "remark": { "type": "string", "maxLength": 4000 },
        "remarkTemplate": { "type": "string", "maxLength": 100 },
        "paymentTerms": { "type": "string", "maxLength": 200 },
        "invoiceDate": { "type": "string", "pattern": "^$|^\\d{4}-\\d{2}-\\d{2}$" },
        "invoiceRef": { "type": "string", "maxLength": 64 },
        "discountAmount": { "type": "string", "pattern": "^\\d{0,9}(\\.\\d{0,2})?$" },
        "chargeAmount": { "type": "string", "pattern": "^\\d{0,9}(\\.\\d{0,2})?$" },
        "priceDrafts": {
          "type": "object",
          "additionalProperties": { "type": "string", "maxLength": 50 }
        },
        "ledger": {
          "type": "array",
          "maxItems": 200,
          "items": {
            "type": "array",
            "minItems": 33,
            "maxItems": 33,
            "items": { "type": "string", "maxLength": 500 }
          }
        }
      }
    },
    "correctionReasons": {
      "type": "array",
      "maxItems": 50,
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["fieldKey", "itemId", "reasonCode"],
        "properties": {
          "fieldKey": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/FieldKey" },
          "itemId": { "type": ["string", "null"], "maxLength": 100 },
          "reasonCode": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CorrectionReasonCode" }
        }
      }
    }
  }
}
```

#### Response 200（JSON Schema 与完整返回示例）
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": [
    "caseId", "serviceNo", "status", "serverVersion", "updatedAt",
    "lastEditedById", "lastEditedByName", "ballState", "fieldQuote", "pendingCorrections"
  ],
  "properties": {
    "caseId": { "type": "string" },
    "serviceNo": { "type": "string" },
    "status": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CaseStatus" },
    "serverVersion": { "type": "integer", "minimum": 0 },
    "updatedAt": { "type": "string" },
    "lastEditedById": { "type": ["string", "null"] },
    "lastEditedByName": { "type": ["string", "null"] },
    "ballState": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/BallState" },
    "fieldQuote": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/FieldQuoteInfo" },
    "pendingCorrections": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["fieldKey", "itemId", "workerOriginalValue", "currentDraftValue", "reasonCode"],
        "properties": {
          "fieldKey": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/FieldKey" },
          "itemId": { "type": ["string", "null"] },
          "workerOriginalValue": { "type": "string" },
          "currentDraftValue": { "type": "string" },
          "reasonCode": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CorrectionReasonCode" }
        }
      }
    }
  }
}
```
- **Response 200 完整返回示例**：
```json
{
  "caseId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "serviceNo": "CT-MNA-0128",
  "status": "draft",
  "serverVersion": 5,
  "updatedAt": "2026-11-27T03:02:00.000Z",
  "lastEditedById": "a1b2c3d4-1111-4222-8333-444455556666",
  "lastEditedByName": "陳美玲",
  "ballState": {
    "ballOwnerRole": "office",
    "ballOwnerUserId": "a1b2c3d4-1111-4222-8333-444455556666",
    "ballOwnerName": "陳美玲",
    "stageLabel": "維修部覆核整理中",
    "stageEnteredAt": "2026-11-27T02:55:00.000Z",
    "waitingMinutes": 7,
    "nextActionCode": "confirmOrReturn",
    "nextActionLabel": "請完成定價核對後確認或退回"
  },
  "fieldQuote": {
    "displayAmountToCustomer": true,
    "fieldQuoteTotal": "1300.00",
    "quoteApprovalRequired": false,
    "quoteApprovalReasons": [],
    "quoteApprovalStatus": "notRequired",
    "approvedByName": null,
    "approvedAt": null,
    "signatureStatus": "signed",
    "signerName": "張國榮",
    "signerRole": "propertyStaff",
    "signedAt": "2026-11-27T01:18:00.000Z",
    "signatureAssetUrl": "/api/assets/cases%2F3fa85f64-5717-4562-b3fc-2c963f66afa6%2Fsig01.png"
  },
  "pendingCorrections": [
    {
      "fieldKey": "model",
      "itemId": "item-01",
      "workerOriginalValue": "",
      "currentDraftValue": "FXAQ25PVE",
      "reasonCode": "inferredFromPhoto"
    }
  ]
}
```

#### Error Codes
| HTTP 状态码 | 业务错误码 `errorCode` | 前端提示语 `message` | 触发条件 |
|---|---|---|---|
| `400` | `INVALID_FIELD_VALUE` | `部分欄位格式不正確，請檢查金額或數量。` | 数量超出 `0..10000`、金额格式非法或关联的 `assetKey` 不属于本案件 |
| `403` | `FIELD_READONLY_FOR_ROLE` | `此欄位屬於現場憑證或商務專屬欄位，您目前角色不可直接修改。` | 维修部试图修改师傅单的 `startedAt`/`completedAt`/增删 `photos`，或师傅试图修改 L2 商务字段 |
| `403` | `CASE_NOT_EDITABLE` | `目前任務狀態不可編輯。` | 当前角色在当前 `status` 下无编辑权 |
| `409` | `VERSION_CONFLICT` | `案件已被其他人員更新，請刷新後重試。` | `serverVersion` 不一致 |

---

### 接口 3.2：`POST /api/v1/cases/{caseId}/confirm`（新增拆分）
- **接口说明**：维修部完成覆核与定价后确认案件（`submitted | draft | revision -> approved`）。事务内校验商务完整性与超限报价审批状态，分配/递增正式报价与发票版本号（`CT-MNA<YY>-Q-[S-]<NNN>` / `CT-MNA<YY>-I-[S-]<NNN>`），将所有 L1 就地修改固化写入 `case_correction_triples` 表，并向师傅发送免操作知会通知。
- **允许角色**：`office`、`manager`

#### Request Headers / Params / Body
- **Request Headers**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `Authorization` | `string` | 是 | `Bearer <sessionToken>` |
  | `Origin` | `string` | 是 | 同源校验 |
  | `Content-Type` | `string` | 是 | `application/json` |
  | `X-Idempotency-Key` | `string` | 否 | 小写 UUID v4 |
- **Path Params**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `caseId` | `string` | 是 | 小写 UUID v4 |
- **Query Params**：无
- **Request Body 字段明细**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `serverVersion` | `integer` | 是 | 整数 `>= 0`，必须等于当前案件 `serverVersion` |
- **Request Body JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["serverVersion"],
  "properties": {
    "serverVersion": { "type": "integer", "minimum": 0 }
  }
}
```

#### Response 200（JSON Schema 与完整返回示例）
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": [
    "caseId", "serviceNo", "ref", "invoiceRef", "rev", "status",
    "serverVersion", "approvedAt", "confirmedByName", "ballState",
    "recordedCorrectionCount", "workerNoticeQueued"
  ],
  "properties": {
    "caseId": { "type": "string" },
    "serviceNo": { "type": "string" },
    "ref": { "type": "string" },
    "invoiceRef": { "type": "string" },
    "rev": { "type": "integer", "minimum": 0 },
    "status": { "type": "string", "const": "approved" },
    "serverVersion": { "type": "integer", "minimum": 1 },
    "approvedAt": { "type": "string" },
    "confirmedByName": { "type": "string" },
    "ballState": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/BallState" },
    "recordedCorrectionCount": { "type": "integer", "minimum": 0 },
    "workerNoticeQueued": { "type": "boolean" }
  }
}
```
- **Response 200 完整返回示例**：
```json
{
  "caseId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "serviceNo": "CT-MNA-0128",
  "ref": "CT-MNA26-Q-S-042",
  "invoiceRef": "CT-MNA26-I-S-042",
  "rev": 0,
  "status": "approved",
  "serverVersion": 6,
  "approvedAt": "2026-11-27T03:10:00.000Z",
  "confirmedByName": "陳美玲",
  "ballState": {
    "ballOwnerRole": "office",
    "ballOwnerUserId": "a1b2c3d4-1111-4222-8333-444455556666",
    "ballOwnerName": "陳美玲",
    "stageLabel": "已確認 · 待簽發單據",
    "stageEnteredAt": "2026-11-27T03:10:00.000Z",
    "waitingMinutes": 0,
    "nextActionCode": "issueDocuments",
    "nextActionLabel": "請生成正式報價單或發票 PDF"
  },
  "recordedCorrectionCount": 1,
  "workerNoticeQueued": true
}
```

#### Error Codes
| HTTP 状态码 | 业务错误码 `errorCode` | 前端提示语 `message` | 触发条件 |
|---|---|---|---|
| `400` | `MISSING_CONFIRMATION_FIELDS` | `確認前請填妥有效 Project Code、定價及客戶資料。` | 缺少商务必填项或存在未落盘的 `priceDrafts` |
| `400` | `QUOTE_APPROVAL_REQUIRED` | `本單現場參考報價超限或含自訂項目，請先完成報價審批。` | `fieldQuote.quoteApprovalStatus === "pending"` |
| `403` | `FORBIDDEN_ROLE_OR_STATUS` | `只有維修部可確認待處理或修改中的任務。` | 调用者为 `worker` 或状态非 `submitted` / `draft` / `revision` |
| `409` | `VERSION_CONFLICT` | `案件已被其他人員更新，請刷新後重試。` | `serverVersion` 不一致 |

---

### 接口 3.3：`POST /api/v1/cases/{caseId}/documents`（修改升级）
- **接口说明**：基于已冻结快照生成或复用受权限保护的正式 PDF 单据（`service` 服务单、`confirmation` 确认书、`quotation` 报价单、`invoice` 发票）。当 `kind` 为 `quotation` 或 `invoice` 且案件处于 `approved` 时，自动将案件状态推进为 `issued`（闭环办结，`ballState.ballOwnerRole = "none"`）。
- **允许角色**：`worker`（仅限生成本人已提交案件的 `service` PDF）、`office`、`manager`（全部 4 类）

#### Request Headers / Params / Body
- **Request Headers**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `Authorization` | `string` | 是 | `Bearer <sessionToken>` |
  | `Origin` | `string` | 是 | 同源校验 |
  | `Content-Type` | `string` | 是 | `application/json` |
- **Path Params**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `caseId` | `string` | 是 | 小写 UUID v4 |
- **Query Params**：无
- **Request Body 字段明细**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `kind` | `string` | 是 | 枚举 `"service" \| "confirmation" \| "quotation" \| "invoice"` |
  | `revision` | `integer \| null` | 是 | 指定历史版本号 `>= 0`；传 `null` 时取最新确认版本 |
- **Request Body JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["kind", "revision"],
  "properties": {
    "kind": { "type": "string", "enum": ["service", "confirmation", "quotation", "invoice"] },
    "revision": { "type": ["integer", "null"], "minimum": 0 }
  }
}
```

#### Response 200（JSON Schema 与完整返回示例）
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": [
    "caseId", "kind", "revision", "fileName", "assetKey", "downloadUrl",
    "byteSize", "generatedAt", "caseStatus", "serverVersion", "ballState"
  ],
  "properties": {
    "caseId": { "type": "string" },
    "kind": { "type": "string", "enum": ["service", "confirmation", "quotation", "invoice"] },
    "revision": { "type": "integer", "minimum": 0 },
    "fileName": { "type": "string" },
    "assetKey": { "type": "string" },
    "downloadUrl": { "type": "string" },
    "byteSize": { "type": "integer", "minimum": 1 },
    "generatedAt": { "type": "string" },
    "caseStatus": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CaseStatus" },
    "serverVersion": { "type": "integer", "minimum": 0 },
    "ballState": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/BallState" }
  }
}
```
- **Response 200 完整返回示例**：
```json
{
  "caseId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "kind": "invoice",
  "revision": 0,
  "fileName": "CT-MNA26-I-S-042.pdf",
  "assetKey": "documents/3fa85f64-5717-4562-b3fc-2c963f66afa6/invoice-r0.pdf",
  "downloadUrl": "/api/assets/documents%2F3fa85f64-5717-4562-b3fc-2c963f66afa6%2Finvoice-r0.pdf",
  "byteSize": 84512,
  "generatedAt": "2026-11-27T03:25:00.000Z",
  "caseStatus": "issued",
  "serverVersion": 7,
  "ballState": {
    "ballOwnerRole": "none",
    "ballOwnerUserId": null,
    "ballOwnerName": null,
    "stageLabel": "已簽發單據 · 流程完成",
    "stageEnteredAt": "2026-11-27T03:25:00.000Z",
    "waitingMinutes": 0,
    "nextActionCode": "none",
    "nextActionLabel": "已完成單據簽發"
  }
}
```

#### Error Codes
| HTTP 状态码 | 业务错误码 `errorCode` | 前端提示语 `message` | 触发条件 |
|---|---|---|---|
| `400` | `REMARK_OVERFLOWS_SINGLE_PAGE` | `備註內容過長無法排入單頁 PDF，請精簡文字後重試。` | 报价备注缩至 7pt 仍超出单页版面约束 |
| `403` | `DOCUMENT_NOT_READY_OR_FORBIDDEN` | `任務尚未確認或您無權生成此類單據。` | 未确认案件请求生成报价/发票，或 `worker` 请求非 `service` 文件 |
| `404` | `REVISION_NOT_FOUND` | `找不到指定的歷史單據版本。` | 指定的 `revision` 不存在 |

---

## 功能闭环 4：现场参考报价、阈值审批与客户电子签名

### 接口 4.1：`POST /api/v1/cases/{caseId}/signature`（新增）
- **接口说明**：师傅端以 `multipart/form-data` 上传现场客户手写签名 PNG 图像及签署确认元数据。服务端计算当前工作明细 `items` 的 SHA-256 绑定至签名记录，防止签后篡改。
- **允许角色**：`worker`（限本人处于 `editing` 或 `needsInfo` 的案件）

#### Request Headers / Params / Body
- **Request Headers**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `Authorization` | `string` | 是 | `Bearer <sessionToken>` |
  | `Origin` | `string` | 是 | 同源校验 |
  | `Content-Type` | `string` | 是 | `multipart/form-data; boundary=<multipart-boundary>` |
  | `X-Idempotency-Key` | `string` | 否 | 小写 UUID v4 |
- **Path Params**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `caseId` | `string` | 是 | 小写 UUID v4 |
- **Query Params**：无
- **Multipart Form Fields 明细**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `file` | `binary (File)` | 是 | MIME 必须为 `image/png`，文件大小 `1024..524288` 字节（`<= 512KB`） |
  | `serverVersion` | `string` | 是 | 十进制非负整数字符串，与当前案件 `serverVersion` 一致 |
  | `signerName` | `string` | 是 | 签署人姓名，去首尾空白长度 `1..200` |
  | `signerRole` | `string` | 是 | 枚举 `"tenant" \| "owner" \| "propertyStaff" \| "representative"` |
  | `signedAt` | `string` | 是 | ISO 8601 UTC 时间戳，不得晚于服务器当前时间 `+60s` |
  | `sha256` | `string` | 是 | 客户端计算的 `file` 二进制 64 位小写十六进制 SHA-256 |

#### Response 200（JSON Schema 与完整返回示例）
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["caseId", "serverVersion", "fieldQuote"],
  "properties": {
    "caseId": { "type": "string" },
    "serverVersion": { "type": "integer", "minimum": 1 },
    "fieldQuote": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/FieldQuoteInfo" }
  }
}
```
- **Response 200 完整返回示例**：
```json
{
  "caseId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "serverVersion": 2,
  "fieldQuote": {
    "displayAmountToCustomer": true,
    "fieldQuoteTotal": "1300.00",
    "quoteApprovalRequired": false,
    "quoteApprovalReasons": [],
    "quoteApprovalStatus": "notRequired",
    "approvedByName": null,
    "approvedAt": null,
    "signatureStatus": "signed",
    "signerName": "張國榮",
    "signerRole": "propertyStaff",
    "signedAt": "2026-11-27T01:18:00.000Z",
    "signatureAssetUrl": "/api/assets/cases%2F3fa85f64-5717-4562-b3fc-2c963f66afa6%2Fsig01.png"
  }
}
```

#### Error Codes
| HTTP 状态码 | 业务错误码 `errorCode` | 前端提示语 `message` | 触发条件 |
|---|---|---|---|
| `400` | `EMPTY_WORK_ITEMS_FOR_SIGNATURE` | `請先填寫至少一項工作明細，再請客戶簽署確認。` | 案件 `items` 为空时请求签名 |
| `400` | `INVALID_SIGNATURE_IMAGE` | `簽名圖片格式無效或超過 512KB，請重新簽署。` | 非 PNG、超出大小限制或 `sha256` 摘要校验不匹配 |
| `409` | `VERSION_CONFLICT` | `案件版本已變更，請刷新後重試。` | `serverVersion` 不一致 |

---

### 接口 4.2：`POST /api/v1/cases/{caseId}/quote-approval`（新增）
- **接口说明**：维修部或经理针对触发超阈值（默认 `> 5000.00 HKD`）、包含自定义项目（`preset = 14`）或手工调整参考单价的案件完成报价核准，解除 `POST /api/v1/cases/{caseId}/confirm` 的审批阻塞。
- **允许角色**：`office`、`manager`

#### Request Headers / Params / Body
- **Request Headers**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `Authorization` | `string` | 是 | `Bearer <sessionToken>` |
  | `Origin` | `string` | 是 | 同源校验 |
  | `Content-Type` | `string` | 是 | `application/json` |
- **Path Params**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `caseId` | `string` | 是 | 小写 UUID v4 |
- **Query Params**：无
- **Request Body 字段明细**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `serverVersion` | `integer` | 是 | 整数 `>= 0`，乐观锁校验 |
  | `decision` | `string` | 是 | 枚举 `"approved"`（按现场参考价核准）或 `"adjusted"`（按维修部调整后的正式单价核准） |
  | `itemPrices` | `array<object>` | 是 | 逐条工作明细的核定正式单价，必须覆盖当前案件全部 `items` |
  | `itemPrices[].itemId` | `string` | 是 | 明细项 ID |
  | `itemPrices[].approvedPrice` | `string` | 是 | 港币金额字符串，正则 `^\d{1,9}(\.\d{1,2})?$` |
  | `approvalNote` | `string` | 是 | 审批备注；当 `decision === "adjusted"` 时长度必须为 `2..500`，当 `decision === "approved"` 时长度 `0..500` |
- **Request Body JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["serverVersion", "decision", "itemPrices", "approvalNote"],
  "properties": {
    "serverVersion": { "type": "integer", "minimum": 0 },
    "decision": { "type": "string", "enum": ["approved", "adjusted"] },
    "itemPrices": {
      "type": "array",
      "minItems": 1,
      "maxItems": 50,
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["itemId", "approvedPrice"],
        "properties": {
          "itemId": { "type": "string", "minLength": 1, "maxLength": 100 },
          "approvedPrice": { "type": "string", "pattern": "^\\d{1,9}(\\.\\d{1,2})?$" }
        }
      }
    },
    "approvalNote": { "type": "string", "maxLength": 500 }
  }
}
```

#### Response 200（JSON Schema 与完整返回示例）
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["caseId", "serverVersion", "approvedFormalTotal", "fieldQuote"],
  "properties": {
    "caseId": { "type": "string" },
    "serverVersion": { "type": "integer", "minimum": 1 },
    "approvedFormalTotal": { "type": "string", "pattern": "^\\d{1,9}(\\.\\d{1,2})?$" },
    "fieldQuote": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/FieldQuoteInfo" }
  }
}
```
- **Response 200 完整返回示例**：
```json
{
  "caseId": "7a91b200-4444-4555-8666-777788889999",
  "serverVersion": 4,
  "approvedFormalTotal": "5800.00",
  "fieldQuote": {
    "displayAmountToCustomer": true,
    "fieldQuoteTotal": "6200.00",
    "quoteApprovalRequired": false,
    "quoteApprovalReasons": ["customItemIncluded", "exceedsAmountThreshold"],
    "quoteApprovalStatus": "adjusted",
    "approvedByName": "陳美玲",
    "approvedAt": "2026-11-27T04:15:00.000Z",
    "signatureStatus": "signed",
    "signerName": "李太",
    "signerRole": "owner",
    "signedAt": "2026-11-27T02:30:00.000Z",
    "signatureAssetUrl": "/api/assets/cases%2F7a91b200-4444-4555-8666-777788889999%2Fsig02.png"
  }
}
```

#### Error Codes
| HTTP 状态码 | 业务错误码 `errorCode` | 前端提示语 `message` | 触发条件 |
|---|---|---|---|
| `400` | `INCOMPLETE_ITEM_PRICES` | `請為全部工作明細填寫核准單價，調整單價時必須填寫原因。` | `itemPrices` 未覆盖全部明细行，或 `adjusted` 缺少 `approvalNote` |
| `403` | `FORBIDDEN_ROLE` | `只有維修部或經理可審批報價。` | 调用者为 `worker` |
| `409` | `VERSION_CONFLICT` | `案件版本已變更，請刷新後重試。` | `serverVersion` 不一致 |

---

## 功能闭环 5：PWA 离线草稿、客户端压缩相片上传与幂等批量同步

### 接口 5.1：`POST /api/v1/cases/{caseId}/assets`（修改升级）
- **接口说明**：上传经客户端预压缩的现场维修相片（`multipart/form-data`）。通过 `(caseId, sha256)` 唯一约束与 `X-Idempotency-Key` 实现弱网与离线队列断线重传幂等去重。
- **允许角色**：`worker`（限本人可编辑案件）、`office`、`manager`（限维修部自建案件）

#### Request Headers / Params / Body
- **Request Headers**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `Authorization` | `string` | 是 | `Bearer <sessionToken>` |
  | `Origin` | `string` | 是 | 同源校验 |
  | `Content-Type` | `string` | 是 | `multipart/form-data; boundary=<multipart-boundary>` |
  | `X-Idempotency-Key` | `string` | 是 | 小写 UUID v4，离线相片队列每张图固定唯一键 |
- **Path Params**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `caseId` | `string` | 是 | 小写 UUID v4 |
- **Query Params**：无
- **Multipart Form Fields 明细**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `file` | `binary (File)` | 是 | MIME 仅限 `image/jpeg \| image/png \| image/webp`，大小 `1..20971520` 字节（`<= 20MB`） |
  | `sha256` | `string` | 是 | 上传二进制内容的 64 位小写十六进制 SHA-256 |
  | `originalByteSize` | `string` | 否 | 十进制正整数字符串，记录客户端压缩前原始字节数 |
  | `capturedAt` | `string` | 否 | ISO 8601 UTC 时间戳，记录相片拍摄时刻 |

#### Response 200（JSON Schema 与完整返回示例）
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["assetKey", "url", "sha256", "byteSize", "mimeType", "deduplicated"],
  "properties": {
    "assetKey": { "type": "string" },
    "url": { "type": "string" },
    "sha256": { "type": "string", "pattern": "^[0-9a-f]{64}$" },
    "byteSize": { "type": "integer", "minimum": 1 },
    "mimeType": { "type": "string", "enum": ["image/jpeg", "image/png", "image/webp"] },
    "deduplicated": { "type": "boolean" }
  }
}
```
- **Response 200 完整返回示例**：
```json
{
  "assetKey": "cases/3fa85f64-5717-4562-b3fc-2c963f66afa6/a9f011.jpg",
  "url": "/api/assets/cases%2F3fa85f64-5717-4562-b3fc-2c963f66afa6%2Fa9f011.jpg",
  "sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "byteSize": 412890,
  "mimeType": "image/jpeg",
  "deduplicated": false
}
```

#### Error Codes
| HTTP 状态码 | 业务错误码 `errorCode` | 前端提示语 `message` | 触发条件 |
|---|---|---|---|
| `400` | `INVALID_IMAGE_FORMAT_OR_HASH` | `相片格式不支援、超過 20MB 或雜湊校驗失敗。` | 非允许图片格式、超过 20MB 或 `sha256` 与实际字节不一致 |
| `403` | `PHOTO_UPLOAD_FORBIDDEN` | `目前角色或任務狀態不允許新增相片。` | 维修部试图往师傅创建的案件上传现场相片，或案件已锁定 |
| `404` | `CASE_NOT_FOUND` | `找不到對應任務，請先同步建立草稿。` | `caseId` 尚未在服务端创建 |

---

### 接口 5.2：`POST /api/v1/sync/batch`（新增）
- **接口说明**：PWA 客户端从离线恢复在线后，按时间顺序批量重放 IndexedDB 发件箱中的 `1..25` 条操作（`createCase`、`patchCase`、`submitCase`、`withdrawCase`）。服务端逐条在独立 `SAVEPOINT` 内执行，单条版本冲突不中断批次内其他无依赖案件，精确返回逐字段冲突对照。
- **允许角色**：`worker`、`office`、`manager`

#### Request Headers / Params / Body
- **Request Headers**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `Authorization` | `string` | 是 | `Bearer <sessionToken>` |
  | `Origin` | `string` | 是 | 同源校验 |
  | `Content-Type` | `string` | 是 | `application/json` |
  | `X-Workspace-Role` | `string` | 否 | 枚举 `"worker" \| "office" \| "manager"` |
- **Path Params**：无
- **Query Params**：无
- **Request Body 字段明细**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `batchId` | `string` | 是 | 小写 UUID v4 |
  | `offlineDurationMs` | `integer` | 是 | 本次离线持续毫秒数，`0..604800000`（最长 7 天） |
  | `operations` | `array<object>` | 是 | 按发生先后排序的操作数组，长度 `1..25` |
  | `operations[].operationId` | `string` | 是 | 小写 UUID v4，单条操作全局唯一幂等键 |
  | `operations[].kind` | `string` | 是 | 枚举 `"createCase" \| "patchCase" \| "submitCase" \| "withdrawCase"` |
  | `operations[].caseId` | `string` | 是 | 目标案件小写 UUID v4（`createCase` 时即为 `clientId`） |
  | `operations[].baseServerVersion` | `integer \| null` | 是 | `createCase` 固定传 `null`；其余 3 类操作必填整数 `>= 0` |
  | `operations[].queuedAt` | `string` | 是 | 客户端入队 ISO 8601 UTC 时间戳 |
  | `operations[].retryCount` | `integer` | 是 | 客户端已重试次数，`0..100` |
  | `operations[].createPayload` | `object \| null` | 是 | 当 `kind === "createCase"` 时必填（包含 `date`、`customerType`、`address`、`tower`、`floor`、`flat`、`customer`、`contact`、`occupant`、`phone` 共 10 个字段）；非 `createCase` 固定传 `null` |
  | `operations[].patchPayload` | `object \| null` | 是 | 当 `kind === "patchCase"` 时必填（包含 `fields` 与 `correctionReasons`，严格校验规则引用 `case-patch-body.json`）；非 `patchCase` 固定传 `null` |
  | `operations[].submitPayload` | `object \| null` | 是 | 当 `kind === "submitCase"` 时必填（包含 `resolutions` 数组）；非 `submitCase` 固定传 `null` |
- **Request Body JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["batchId", "offlineDurationMs", "operations"],
  "properties": {
    "batchId": { "type": "string", "pattern": "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$" },
    "offlineDurationMs": { "type": "integer", "minimum": 0, "maximum": 604800000 },
    "operations": {
      "type": "array",
      "minItems": 1,
      "maxItems": 25,
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "operationId", "kind", "caseId", "baseServerVersion",
          "queuedAt", "retryCount", "createPayload", "patchPayload", "submitPayload"
        ],
        "properties": {
          "operationId": { "type": "string", "pattern": "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$" },
          "kind": { "type": "string", "enum": ["createCase", "patchCase", "submitCase", "withdrawCase"] },
          "caseId": { "type": "string", "pattern": "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$" },
          "baseServerVersion": { "type": ["integer", "null"], "minimum": 0 },
          "queuedAt": { "type": "string" },
          "retryCount": { "type": "integer", "minimum": 0, "maximum": 100 },
          "createPayload": {
            "oneOf": [
              { "type": "null" },
              {
                "type": "object",
                "additionalProperties": false,
                "required": ["date", "customerType", "address", "tower", "floor", "flat", "customer", "contact", "occupant", "phone"],
                "properties": {
                  "date": { "type": "string" },
                  "customerType": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CustomerType" },
                  "address": { "type": "string", "maxLength": 500 },
                  "tower": { "type": "string", "maxLength": 100 },
                  "floor": { "type": "string", "maxLength": 100 },
                  "flat": { "type": "string", "maxLength": 100 },
                  "customer": { "type": "string", "maxLength": 300 },
                  "contact": { "type": "string", "maxLength": 200 },
                  "occupant": { "type": "string", "maxLength": 200 },
                  "phone": { "type": "string", "maxLength": 64 }
                }
              }
            ]
          },
          "patchPayload": {
            "oneOf": [
              { "type": "null" },
              {
                "type": "object",
                "additionalProperties": false,
                "required": ["fields", "correctionReasons"],
                "properties": {
                  "fields": { "$ref": "https://maintenance.chittat.hk/schemas/v1/case-patch-body.json#/properties/fields" },
                  "correctionReasons": { "$ref": "https://maintenance.chittat.hk/schemas/v1/case-patch-body.json#/properties/correctionReasons" }
                }
              }
            ]
          },
          "submitPayload": {
            "oneOf": [
              { "type": "null" },
              {
                "type": "object",
                "additionalProperties": false,
                "required": ["resolutions"],
                "properties": {
                  "resolutions": {
                    "type": "array",
                    "items": {
                      "type": "object",
                      "additionalProperties": false,
                      "required": ["feedbackId", "workerReply"],
                      "properties": {
                        "feedbackId": { "type": "string" },
                        "workerReply": { "type": "string", "maxLength": 500 }
                      }
                    }
                  }
                }
              }
            ]
          }
        }
      }
    }
  }
}
```

#### Response 200（JSON Schema 与完整返回示例）
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["batchId", "processedAt", "appliedCount", "conflictCount", "rejectedCount", "results"],
  "properties": {
    "batchId": { "type": "string" },
    "processedAt": { "type": "string" },
    "appliedCount": { "type": "integer", "minimum": 0 },
    "conflictCount": { "type": "integer", "minimum": 0 },
    "rejectedCount": { "type": "integer", "minimum": 0 },
    "results": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "operationId", "caseId", "serviceNo", "outcome", "newServerVersion",
          "newStatus", "errorCode", "errorMessage", "conflictDetail"
        ],
        "properties": {
          "operationId": { "type": "string" },
          "caseId": { "type": "string" },
          "serviceNo": { "type": ["string", "null"] },
          "outcome": { "type": "string", "enum": ["applied", "duplicate", "conflict", "rejected"] },
          "newServerVersion": { "type": ["integer", "null"], "minimum": 0 },
          "newStatus": {
            "oneOf": [
              { "type": "null" },
              { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CaseStatus" }
            ]
          },
          "errorCode": { "type": ["string", "null"] },
          "errorMessage": { "type": ["string", "null"] },
          "conflictDetail": {
            "oneOf": [
              { "type": "null" },
              {
                "type": "object",
                "additionalProperties": false,
                "required": ["currentServerVersion", "currentStatus", "lastEditedByName", "updatedAt", "conflictingFields"],
                "properties": {
                  "currentServerVersion": { "type": "integer", "minimum": 0 },
                  "currentStatus": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CaseStatus" },
                  "lastEditedByName": { "type": ["string", "null"] },
                  "updatedAt": { "type": "string" },
                  "conflictingFields": {
                    "type": "array",
                    "items": {
                      "type": "object",
                      "additionalProperties": false,
                      "required": ["fieldKey", "itemId", "clientValue", "serverValue"],
                      "properties": {
                        "fieldKey": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/FieldKey" },
                        "itemId": { "type": ["string", "null"] },
                        "clientValue": { "type": "string" },
                        "serverValue": { "type": "string" }
                      }
                    }
                  }
                }
              }
            ]
          }
        }
      }
    }
  }
}
```
- **Response 200 完整返回示例（含 1 条成功应用 + 1 条版本冲突）**：
```json
{
  "batchId": "11112222-3333-4444-8555-666677778888",
  "processedAt": "2026-11-27T05:00:00.000Z",
  "appliedCount": 1,
  "conflictCount": 1,
  "rejectedCount": 0,
  "results": [
    {
      "operationId": "aaaa1111-2222-4333-8444-555566667777",
      "caseId": "9b2f7c10-3333-4444-8555-666677778888",
      "serviceNo": "CT-MNA-0129",
      "outcome": "applied",
      "newServerVersion": 1,
      "newStatus": "editing",
      "errorCode": null,
      "errorMessage": null,
      "conflictDetail": null
    },
    {
      "operationId": "bbbb2222-3333-4444-8555-666677778888",
      "caseId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
      "serviceNo": "CT-MNA-0128",
      "outcome": "conflict",
      "newServerVersion": 6,
      "newStatus": "approved",
      "errorCode": "VERSION_CONFLICT",
      "errorMessage": "維修部已先一步確認此任務，請核對差異。",
      "conflictDetail": {
        "currentServerVersion": 6,
        "currentStatus": "approved",
        "lastEditedByName": "陳美玲",
        "updatedAt": "2026-11-27T03:10:00.000Z",
        "conflictingFields": [
          {
            "fieldKey": "notes",
            "itemId": null,
            "clientValue": "室內機水盤清洗完畢，補記：已加防塞片。",
            "serverValue": "室內機水盤淤塞，已拆洗水泵及試水正常。"
          }
        ]
      }
    }
  ]
}
```

#### Error Codes
| HTTP 状态码 | 业务错误码 `errorCode` | 前端提示语 `message` | 触发条件 |
|---|---|---|---|
| `400` | `INVALID_SYNC_BATCH` | `離線同步隊列格式不正確或單批超過 25 條。` | `operations` 长度越界或对应 `kind` 的专属 Payload 为 `null` |
| `401` | `UNAUTHORIZED` | `登入已過期，請重新登入後繼續同步（本機草稿已保留）。` | 会话令牌过期（前端保留 IndexedDB 队列不清空） |


---

## 功能闭环 6：Web Crypto 原生推送订阅与站内通知中心

### 接口 6.1：`POST /api/v1/notifications/subscriptions`（新增）
- **接口说明**：查询 VAPID 公钥，或注册、更新、停用当前浏览器设备的 Web Push 订阅及每日 09:00 汇总偏好。
- **允许角色**：`worker`、`office`、`manager`

#### Request Headers / Params / Body
- **Request Headers**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `Authorization` | `string` | 是 | `Bearer <sessionToken>` |
  | `Origin` | `string` | 是 | 同源校验 |
  | `Content-Type` | `string` | 是 | `application/json` |
- **Path Params**：无
- **Query Params**：无
- **Request Body 字段明细**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `action` | `string` | 是 | 枚举 `"getPublicKey" \| "upsert" \| "unsubscribe"` |
  | `endpoint` | `string \| null` | 是 | `upsert` 与 `unsubscribe` 时必填 HTTPS URL（长度 `16..2048`）；`getPublicKey` 时传 `null` |
  | `p256dhKey` | `string \| null` | 是 | `upsert` 时必填 Base64URL 字符串（长度 `40..256`）；其余传 `null` |
  | `authKey` | `string \| null` | 是 | `upsert` 时必填 Base64URL 字符串（长度 `16..128`）；其余传 `null` |
  | `platform` | `string` | 是 | 枚举 `"ios" \| "android" \| "desktop" \| "unknown"` |
  | `isStandalonePwa` | `boolean` | 是 | 当前是否运行于主屏幕独立窗口模式 |
  | `dailyDigestEnabled` | `boolean` | 是 | 是否接收周一至周六香港时间 09:00 积压汇总推送（`worker` 角色服务端忽略并固定存 `false`） |
- **Request Body JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["action", "endpoint", "p256dhKey", "authKey", "platform", "isStandalonePwa", "dailyDigestEnabled"],
  "properties": {
    "action": { "type": "string", "enum": ["getPublicKey", "upsert", "unsubscribe"] },
    "endpoint": { "type": ["string", "null"], "minLength": 16, "maxLength": 2048 },
    "p256dhKey": { "type": ["string", "null"], "minLength": 40, "maxLength": 256 },
    "authKey": { "type": ["string", "null"], "minLength": 16, "maxLength": 128 },
    "platform": { "type": "string", "enum": ["ios", "android", "desktop", "unknown"] },
    "isStandalonePwa": { "type": "boolean" },
    "dailyDigestEnabled": { "type": "boolean" }
  }
}
```

#### Response 200（JSON Schema 与完整返回示例）
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["vapidPublicKey", "subscribed", "subscriptionId", "dailyDigestEnabled", "iosAddToHomeScreenRequired"],
  "properties": {
    "vapidPublicKey": { "type": "string", "minLength": 40, "maxLength": 256 },
    "subscribed": { "type": "boolean" },
    "subscriptionId": { "type": ["string", "null"] },
    "dailyDigestEnabled": { "type": "boolean" },
    "iosAddToHomeScreenRequired": { "type": "boolean" }
  }
}
```
- **Response 200 完整返回示例**：
```json
{
  "vapidPublicKey": "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U",
  "subscribed": true,
  "subscriptionId": "e1002200-3300-4400-8500-660077008800",
  "dailyDigestEnabled": true,
  "iosAddToHomeScreenRequired": false
}
```

#### Error Codes
| HTTP 状态码 | 业务错误码 `errorCode` | 前端提示语 `message` | 触发条件 |
|---|---|---|---|
| `400` | `INVALID_PUSH_SUBSCRIPTION` | `瀏覽器推送訂閱參數不完整或並非 HTTPS 端點。` | `upsert` 缺少密钥或 `endpoint` 非 `https://` 开头 |
| `401` | `UNAUTHORIZED` | `登入已過期，請重新登入。` | 未登录 |

---

### 接口 6.2：`GET /api/v1/notifications`（新增）
- **接口说明**：分页拉取当前员工的站内通知列表与未读统计（覆盖退回补交、师傅提交、就地修正免操作知会、超限报价待批及每日 09:00 汇总）。
- **允许角色**：`worker`、`office`、`manager`

#### Request Headers / Params / Body
- **Request Headers**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `Authorization` | `string` | 是 | `Bearer <sessionToken>` |
- **Path Params**：无
- **Query Params**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `unreadOnly` | `string` | 否 | 枚举 `"0" \| "1"`，默认 `"0"` |
  | `limit` | `string` | 否 | 十进制整数字符串，范围 `1..50`，默认 `"20"` |
  | `cursor` | `string` | 否 | 上一页返回的 `nextCursor`（ISO 时间戳与 ID 游标） |
- **Request Body**：无

#### Response 200（JSON Schema 与完整返回示例）
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["unreadCount", "actionRequiredUnreadCount", "nextCursor", "items"],
  "properties": {
    "unreadCount": { "type": "integer", "minimum": 0 },
    "actionRequiredUnreadCount": { "type": "integer", "minimum": 0 },
    "nextCursor": { "type": ["string", "null"] },
    "items": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "id", "kind", "actionRequired", "caseId", "serviceNo",
          "title", "body", "targetFieldKey", "readAt", "createdAt"
        ],
        "properties": {
          "id": { "type": "string" },
          "kind": {
            "type": "string",
            "enum": [
              "caseReturned", "caseSubmitted", "inPlaceCorrectionNotice",
              "quoteApprovalNeeded", "dailyOfficeDigest"
            ]
          },
          "actionRequired": { "type": "boolean" },
          "caseId": { "type": ["string", "null"] },
          "serviceNo": { "type": ["string", "null"] },
          "title": { "type": "string" },
          "body": { "type": "string" },
          "targetFieldKey": {
            "oneOf": [
              { "type": "null" },
              { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/FieldKey" }
            ]
          },
          "readAt": { "type": ["string", "null"] },
          "createdAt": { "type": "string" }
        }
      }
    }
  }
}
```
- **Response 200 完整返回示例**：
```json
{
  "unreadCount": 2,
  "actionRequiredUnreadCount": 1,
  "nextCursor": null,
  "items": [
    {
      "id": "f0011223-4455-4667-8899-aabbccddeeff",
      "kind": "caseReturned",
      "actionRequired": true,
      "caseId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
      "serviceNo": "CT-MNA-0128",
      "title": "CT-MNA-0128 需補充 2 項現場資料",
      "body": "維修部標註了現場相片及完工時間，請點擊直接跳轉修改。",
      "targetFieldKey": "photos",
      "readAt": null,
      "createdAt": "2026-11-27T02:05:00.000Z"
    },
    {
      "id": "f0011224-4455-4667-8899-aabbccddeeff",
      "kind": "inPlaceCorrectionNotice",
      "actionRequired": false,
      "caseId": "5c102938-1122-4334-8556-77889900aabb",
      "serviceNo": "CT-MNA-0125",
      "title": "CT-MNA-0125 維修部已代為補全型號（免操作）",
      "body": "已根據銘牌相片補全型號 FXAQ25PVE 並確認完成，無需您重提。",
      "targetFieldKey": "model",
      "readAt": null,
      "createdAt": "2026-11-27T01:40:00.000Z"
    }
  ]
}
```

#### Error Codes
| HTTP 状态码 | 业务错误码 `errorCode` | 前端提示语 `message` | 触发条件 |
|---|---|---|---|
| `400` | `INVALID_PAGINATION_CURSOR` | `分頁游標格式不正確。` | `limit` 越界或 `cursor` 非法 |
| `401` | `UNAUTHORIZED` | `登入已過期，請重新登入。` | 未登录 |

---

### 接口 6.3：`POST /api/v1/notifications/read`（新增）
- **接口说明**：将当前员工指定的通知 ID 列表或全部未读通知标记为已读。
- **允许角色**：`worker`、`office`、`manager`

#### Request Headers / Params / Body
- **Request Headers**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `Authorization` | `string` | 是 | `Bearer <sessionToken>` |
  | `Origin` | `string` | 是 | 同源校验 |
  | `Content-Type` | `string` | 是 | `application/json` |
- **Path Params**：无
- **Query Params**：无
- **Request Body 字段明细**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `markAll` | `boolean` | 是 | 为 `true` 时标记本人全部未读通知已读 |
  | `notificationIds` | `array<string>` | 是 | `markAll = false` 时必填 `1..100` 个 UUID v4；`markAll = true` 时传空数组 `[]` |
- **Request Body JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["markAll", "notificationIds"],
  "properties": {
    "markAll": { "type": "boolean" },
    "notificationIds": {
      "type": "array",
      "maxItems": 100,
      "items": { "type": "string", "pattern": "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$" }
    }
  }
}
```

#### Response 200（JSON Schema 与完整返回示例）
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["markedCount", "remainingUnreadCount"],
  "properties": {
    "markedCount": { "type": "integer", "minimum": 0 },
    "remainingUnreadCount": { "type": "integer", "minimum": 0 }
  }
}
```
- **Response 200 完整返回示例**：
```json
{
  "markedCount": 2,
  "remainingUnreadCount": 0
}
```

#### Error Codes
| HTTP 状态码 | 业务错误码 `errorCode` | 前端提示语 `message` | 触发条件 |
|---|---|---|---|
| `400` | `EMPTY_NOTIFICATION_IDS` | `請指定要標記已讀的通知。` | `markAll = false` 且 `notificationIds` 为空 |
| `401` | `UNAUTHORIZED` | `登入已過期，請重新登入。` | 未登录 |

---

## 功能闭环 7：标准化事件底座（OCEL 2.0）与 AI 训练数据集导出

### 接口 7.1：`POST /api/v1/research/telemetry`（修改升级）
- **接口说明**：业务端（师傅/维修部）自动批量上报交互受阻、离线进出队列、慢请求、接口异常、MRT 核对卡曝光及抽样双题主观负荷问卷。按事件 `id` 幂等去重，每位员工每 24 小时上限 2000 条。
- **允许角色**：`worker`、`office`、`manager`

#### Request Headers / Params / Body
- **Request Headers**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `Authorization` | `string` | 是 | `Bearer <sessionToken>` |
  | `Origin` | `string` | 是 | 同源校验 |
  | `Content-Type` | `string` | 是 | `application/json` |
  | `X-Workspace-Role` | `string` | 否 | `"worker" \| "office" \| "manager"` |
- **Path Params**：无
- **Query Params**：无
- **Request Body 字段明细**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `studyId` | `string` | 是 | 固定常量 `"service-handover"` |
  | `events` | `array<object>` | 是 | 数组长度 `1..40` |
  | `events[].id` | `string` | 是 | 事件幂等标识，正则 `^[\w-]{8,100}$` |
  | `events[].schemaVersion` | `integer` | 是 | 固定常量 `2` |
  | `events[].caseId` | `string` | 是 | 关联案件 UUID v4 |
  | `events[].eventName` | `string` | 是 | 枚举（16 类）：`form.stepLeave \| form.validationBlock \| form.fieldRefill \| net.offline \| net.reconnect \| net.slowRequest \| net.apiError \| pwa.queuedOffline \| check.assigned \| check.shown \| check.goField \| check.confirmed \| survey.shown \| survey.effort \| survey.fatigue \| survey.skipped` |
  | `events[].occurredAtMs` | `integer` | 是 | 毫秒级 Unix 时间戳，范围在服务端当前时间 `[-7天, +60秒]` 内 |
  | `events[].stepKey` | `string \| null` | 是 | 交互事件传步骤枚举（`worker-basic \| worker-work \| worker-photo \| worker-review \| office-0 \| office-1 \| office-2 \| office-3 \| office-4`）；`check.assigned` 传 `"control" \| "check"`；其余传 `null` |
  | `events[].fieldKey` | `string \| null` | 是 | 关联字段 `FieldKey` 或 `null` |
  | `events[].activeDurationMs` | `integer \| null` | 是 | `form.stepLeave` 或 `net.slowRequest` 传 `1000..600000`；其余传 `null` |
  | `events[].ratingValue` | `integer \| null` | 是 | `survey.effort` 传 `1..9`，`survey.fatigue` 传 `1..7`，`check.assigned`/`check.shown` 传风险项数 `1..9`；其余传 `null` |
  | `events[].caseVersion` | `integer \| null` | 是 | 问卷事件必填关联的案件提交版本号 `>= 1`；其余传 `null` |
  | `events[].errorCode` | `string \| null` | 是 | `net.apiError` 时传错误码字符串（长度 `1..64`）；其余传 `null` |
- **Request Body JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["studyId", "events"],
  "properties": {
    "studyId": { "type": "string", "const": "service-handover" },
    "events": {
      "type": "array",
      "minItems": 1,
      "maxItems": 40,
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "id", "schemaVersion", "caseId", "eventName", "occurredAtMs",
          "stepKey", "fieldKey", "activeDurationMs", "ratingValue", "caseVersion", "errorCode"
        ],
        "properties": {
          "id": { "type": "string", "pattern": "^[\\w-]{8,100}$" },
          "schemaVersion": { "type": "integer", "const": 2 },
          "caseId": { "type": "string", "pattern": "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$" },
          "eventName": {
            "type": "string",
            "enum": [
              "form.stepLeave", "form.validationBlock", "form.fieldRefill",
              "net.offline", "net.reconnect", "net.slowRequest", "net.apiError",
              "pwa.queuedOffline", "check.assigned", "check.shown", "check.goField",
              "check.confirmed", "survey.shown", "survey.effort", "survey.fatigue", "survey.skipped"
            ]
          },
          "occurredAtMs": { "type": "integer", "minimum": 1700000000000 },
          "stepKey": { "type": ["string", "null"], "maxLength": 32 },
          "fieldKey": {
            "oneOf": [
              { "type": "null" },
              { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/FieldKey" }
            ]
          },
          "activeDurationMs": { "type": ["integer", "null"], "minimum": 1000, "maximum": 600000 },
          "ratingValue": { "type": ["integer", "null"], "minimum": 1, "maximum": 9 },
          "caseVersion": { "type": ["integer", "null"], "minimum": 1 },
          "errorCode": { "type": ["string", "null"], "maxLength": 64 }
        }
      }
    }
  }
}
```

#### Response 200（JSON Schema 与完整返回示例）
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["studyId", "collectionActive", "phase", "recordedCount", "deduplicatedCount"],
  "properties": {
    "studyId": { "type": "string", "const": "service-handover" },
    "collectionActive": { "type": "boolean" },
    "phase": { "type": "string", "enum": ["baseline", "mrt", "adaptive"] },
    "recordedCount": { "type": "integer", "minimum": 0 },
    "deduplicatedCount": { "type": "integer", "minimum": 0 }
  }
}
```
- **Response 200 完整返回示例**：
```json
{
  "studyId": "service-handover",
  "collectionActive": true,
  "phase": "mrt",
  "recordedCount": 3,
  "deduplicatedCount": 0
}
```

#### Error Codes
| HTTP 状态码 | 业务错误码 `errorCode` | 前端提示语 `message` | 触发条件 |
|---|---|---|---|
| `400` | `INVALID_TELEMETRY_EVENTS` | `遙測事件格式無效或超出時間窗口。` | 时间戳超出 `[-7d, +60s]`、量表越界或字段组合不合法 |
| `429` | `TELEMETRY_DAILY_BUDGET_EXCEEDED` | `今日遙測記錄已達上限，已略過新事件。` | 单账号 24 小时超过 2000 条 |

---

### 接口 7.2：`POST /api/v1/research/handover/codings`（新增）
- **接口说明**：研究管理员对结构化退回项或就地修正三元组提交人工金标准编码（`humanTheme` 与 `humanReasonCode`），并对 AI 引用做核验，实时返回最新人工-AI 一致性系数 Cohen's $\kappa$。
- **允许角色**：`researchAdmin`（员工手机号精确匹配服务端 `RESEARCH_ADMIN_PHONE`）

#### Request Headers / Params / Body
- **Request Headers**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `Authorization` | `string` | 是 | `Bearer <sessionToken>`（须属于 `RESEARCH_ADMIN_PHONE` 账号） |
  | `Origin` | `string` | 是 | 同源校验 |
  | `Content-Type` | `string` | 是 | `application/json` |
- **Path Params**：无
- **Query Params**：无
- **Request Body 字段明细**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `targetId` | `string` | 是 | 目标退回项 ID 或纠正三元组 ID（UUID v4） |
  | `targetKind` | `string` | 是 | 枚举 `"returnItem" \| "correctionTriple"` |
  | `humanTheme` | `string` | 是 | 枚举 `"missing" \| "interpretation" \| "coordination" \| "other" \| "unknown"` |
  | `humanReasonCode` | `string` | 是 | 当 `targetKind === "returnItem"` 取 `ReturnReasonCode`；当 `"correctionTriple"` 取 `CorrectionReasonCode` |
  | `aiQuoteVerified` | `boolean \| null` | 是 | 若该条已有 AI 分析，传 `true`（引用属实且支持结论）或 `false`；尚未运行 AI 时传 `null` |
- **Request Body JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["targetId", "targetKind", "humanTheme", "humanReasonCode", "aiQuoteVerified"],
  "properties": {
    "targetId": { "type": "string", "pattern": "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$" },
    "targetKind": { "type": "string", "enum": ["returnItem", "correctionTriple"] },
    "humanTheme": { "type": "string", "enum": ["missing", "interpretation", "coordination", "other", "unknown"] },
    "humanReasonCode": { "type": "string", "minLength": 1, "maxLength": 64 },
    "aiQuoteVerified": { "type": ["boolean", "null"] }
  }
}
```

#### Response 200（JSON Schema 与完整返回示例）
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["targetId", "codedAt", "agreementStats"],
  "properties": {
    "targetId": { "type": "string" },
    "codedAt": { "type": "string" },
    "agreementStats": {
      "type": "object",
      "additionalProperties": false,
      "required": ["doubleCodedCount", "exactMatchRate", "cohensKappa", "quoteVerificationRate"],
      "properties": {
        "doubleCodedCount": { "type": "integer", "minimum": 0 },
        "exactMatchRate": { "type": ["number", "null"], "minimum": 0, "maximum": 1 },
        "cohensKappa": { "type": ["number", "null"], "minimum": -1, "maximum": 1 },
        "quoteVerificationRate": { "type": ["number", "null"], "minimum": 0, "maximum": 1 }
      }
    }
  }
}
```
- **Response 200 完整返回示例**：
```json
{
  "targetId": "d1111111-2222-4333-8444-555566667777",
  "codedAt": "2026-11-27T06:50:00.000Z",
  "agreementStats": {
    "doubleCodedCount": 34,
    "exactMatchRate": 0.8529,
    "cohensKappa": 0.7912,
    "quoteVerificationRate": 0.9412
  }
}
```

#### Error Codes
| HTTP 状态码 | 业务错误码 `errorCode` | 前端提示语 `message` | 触发条件 |
|---|---|---|---|
| `403` | `RESEARCH_ADMIN_ONLY` | `此功能僅限授權研究管理員存取。` | 非 `RESEARCH_ADMIN_PHONE` 账号 |
| `404` | `CODING_TARGET_NOT_FOUND` | `找不到指定的交接記錄。` | `targetId` 不存在 |

---

### 接口 7.3：`GET /api/v1/research/datasets/export`（新增）
- **接口说明**：研究管理员导出已全量 HMAC 化名脱敏的标准研究与 AI 训练数据包（支持 `ocel2` 面向对象流程事件日志、`correctionTriples` 维修部纠正三元组训练集、`episodes` 提交回合宽表），内置自动生成的版本化 `datasheet` 元数据。
- **允许角色**：`researchAdmin`

#### Request Headers / Params / Body
- **Request Headers**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `Authorization` | `string` | 是 | `Bearer <sessionToken>`（`RESEARCH_ADMIN_PHONE`） |
- **Path Params**：无
- **Query Params**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `datasetKind` | `string` | 是 | 枚举 `"ocel2" \| "correctionTriples" \| "episodes"` |
  | `from` | `string` | 是 | `YYYY-MM-DD`，起止跨度 `1..366` 天 |
  | `to` | `string` | 是 | `YYYY-MM-DD`，`to >= from` |
  | `excludeTest` | `string` | 否 | 枚举 `"0" \| "1"`，默认 `"1"` |
- **Request Body**：无

#### Response 200（JSON Schema 与完整返回示例）
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["datasheet", "ocel2Payload", "correctionTriplesPayload", "episodesPayload"],
  "properties": {
    "datasheet": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "datasetKind", "schemaVersion", "generatedAt", "rangeFrom", "rangeTo",
        "excludeTest", "recordCount", "pseudonymizationMethod", "excludedPersonalFields",
        "doubleCodedCount", "cohensKappa", "knownLimitations"
      ],
      "properties": {
        "datasetKind": { "type": "string", "enum": ["ocel2", "correctionTriples", "episodes"] },
        "schemaVersion": { "type": "string" },
        "generatedAt": { "type": "string" },
        "rangeFrom": { "type": "string" },
        "rangeTo": { "type": "string" },
        "excludeTest": { "type": "boolean" },
        "recordCount": { "type": "integer", "minimum": 0 },
        "pseudonymizationMethod": { "type": "string" },
        "excludedPersonalFields": { "type": "array", "items": { "type": "string" } },
        "doubleCodedCount": { "type": "integer", "minimum": 0 },
        "cohensKappa": { "type": ["number", "null"] },
        "knownLimitations": { "type": "array", "items": { "type": "string" } }
      }
    },
    "ocel2Payload": {
      "oneOf": [
        { "type": "null" },
        {
          "type": "object",
          "additionalProperties": false,
          "required": ["objectTypes", "eventTypes", "objects", "events"],
          "properties": {
            "objectTypes": { "type": "array", "items": { "type": "string" } },
            "eventTypes": { "type": "array", "items": { "type": "string" } },
            "objects": {
              "type": "array",
              "items": {
                "type": "object",
                "additionalProperties": false,
                "required": ["id", "type", "attributes"],
                "properties": {
                  "id": { "type": "string" },
                  "type": { "type": "string", "enum": ["case", "quotation", "invoice", "photo", "staff"] },
                  "attributes": {
                    "type": "object",
                    "additionalProperties": false,
                    "required": ["role", "source", "customerType", "coverage"],
                    "properties": {
                      "role": { "type": ["string", "null"] },
                      "source": { "type": ["string", "null"] },
                      "customerType": { "type": ["string", "null"] },
                      "coverage": { "type": ["string", "null"] }
                    }
                  }
                }
              }
            },
            "events": {
              "type": "array",
              "items": {
                "type": "object",
                "additionalProperties": false,
                "required": ["id", "type", "time", "relationships", "attributes"],
                "properties": {
                  "id": { "type": "string" },
                  "type": { "type": "string" },
                  "time": { "type": "string" },
                  "relationships": {
                    "type": "array",
                    "items": {
                      "type": "object",
                      "additionalProperties": false,
                      "required": ["objectId", "qualifier"],
                      "properties": {
                        "objectId": { "type": "string" },
                        "qualifier": { "type": "string" }
                      }
                    }
                  },
                  "attributes": {
                    "type": "object",
                    "additionalProperties": false,
                    "required": ["fieldKey", "reasonCode"],
                    "properties": {
                      "fieldKey": { "type": ["string", "null"] },
                      "reasonCode": { "type": ["string", "null"] }
                    }
                  }
                }
              }
            }
          }
        }
      ]
    },
    "correctionTriplesPayload": {
      "oneOf": [
        { "type": "null" },
        {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "tripleId", "caseAlias", "workerAlias", "officeAlias", "fieldKey",
              "preset", "customerType", "coverage", "photoCount",
              "workerOriginalRedacted", "officeFinalRedacted", "reasonCode",
              "humanVerifiedTheme", "correctedAt"
            ],
            "properties": {
              "tripleId": { "type": "string" },
              "caseAlias": { "type": "string" },
              "workerAlias": { "type": "string" },
              "officeAlias": { "type": "string" },
              "fieldKey": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/FieldKey" },
              "preset": { "type": ["integer", "null"] },
              "customerType": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CustomerType" },
              "coverage": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CoverageMode" },
              "photoCount": { "type": "integer", "minimum": 0 },
              "workerOriginalRedacted": { "type": "string" },
              "officeFinalRedacted": { "type": "string" },
              "reasonCode": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CorrectionReasonCode" },
              "humanVerifiedTheme": { "type": ["string", "null"] },
              "correctedAt": { "type": "string" }
            }
          }
        }
      ]
    },
    "episodesPayload": {
      "oneOf": [
        { "type": "null" },
        {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "episodeId", "caseAlias", "workerAlias", "submissionRound", "submittedAt",
              "dailySequence", "isLateShift", "mrtArm", "checkShown", "frictionZScore",
              "fillActiveMinutes", "effortRating", "fatigueRating", "returned",
              "inPlaceCorrectionCount", "reviewCycleMinutes"
            ],
            "properties": {
              "episodeId": { "type": "string" },
              "caseAlias": { "type": "string" },
              "workerAlias": { "type": "string" },
              "submissionRound": { "type": "integer", "minimum": 1 },
              "submittedAt": { "type": "string" },
              "dailySequence": { "type": "integer", "minimum": 1 },
              "isLateShift": { "type": "boolean" },
              "mrtArm": { "type": ["string", "null"], "enum": ["control", "check", null] },
              "checkShown": { "type": "boolean" },
              "frictionZScore": { "type": "number" },
              "fillActiveMinutes": { "type": ["number", "null"] },
              "effortRating": { "type": ["integer", "null"] },
              "fatigueRating": { "type": ["integer", "null"] },
              "returned": { "type": "boolean" },
              "inPlaceCorrectionCount": { "type": "integer", "minimum": 0 },
              "reviewCycleMinutes": { "type": ["integer", "null"] }
            }
          }
        }
      ]
    }
  }
}
```
- **Response 200 完整返回示例（当 `datasetKind=correctionTriples` 时）**：
```json
{
  "datasheet": {
    "datasetKind": "correctionTriples",
    "schemaVersion": "2.0.0",
    "generatedAt": "2026-11-27T07:00:00.000Z",
    "rangeFrom": "2026-10-29",
    "rangeTo": "2026-11-27",
    "excludeTest": true,
    "recordCount": 1,
    "pseudonymizationMethod": "HMAC-SHA256 study-scoped alias",
    "excludedPersonalFields": [
      "customer", "contact", "occupant", "phone", "address",
      "tower", "floor", "flat", "customerSignature", "rawNotes"
    ],
    "doubleCodedCount": 34,
    "cohensKappa": 0.7912,
    "knownLimitations": [
      "僅涵蓋維修部就地修正後已確認之案件，未確認草稿不計入。",
      "化名代碼在單一研究鹽值內穩定，仍須按內部保密規範保管。"
    ]
  },
  "ocel2Payload": null,
  "correctionTriplesPayload": [
    {
      "tripleId": "c7a12345-8888-4999-a000-111122223333",
      "caseAlias": "CASE-0042",
      "workerAlias": "STAFF-W01",
      "officeAlias": "STAFF-O01",
      "fieldKey": "model",
      "preset": 8,
      "customerType": "property",
      "coverage": "expired",
      "photoCount": 2,
      "workerOriginalRedacted": "",
      "officeFinalRedacted": "FXAQ25PVE",
      "reasonCode": "inferredFromPhoto",
      "humanVerifiedTheme": "missing",
      "correctedAt": "2026-11-27T03:10:00.000Z"
    }
  ],
  "episodesPayload": null
}
```

#### Error Codes
| HTTP 状态码 | 业务错误码 `errorCode` | 前端提示语 `message` | 触发条件 |
|---|---|---|---|
| `400` | `INVALID_EXPORT_RANGE` | `請選擇 1 至 366 日的有效匯出期間。` | 日期格式非法或跨度超 366 天 |
| `403` | `RESEARCH_ADMIN_ONLY` | `此功能僅限授權研究管理員存取。` | 非研究管理员账号 |

---

## 功能闭环 8：研究工作台三层改版（L1 本周概览 · L2 流程地图与控制图 · L3 研究实验室）

### 接口 8.1：`GET /api/v1/research/overview`（新增 — L1 本周概览默认首页）
- **接口说明**：研究工作台 L1 首页数据源（由 Worker 内置 SQL + TypeScript 引擎实时直算，耗时 `< 50ms`）。返回顶部数据健康条、4 大带周环比和 8 周 Sparkline 的北极星指标卡，以及最多 3 条附样本量与证据强度的白话“本周发现”。
- **允许角色**：`researchAdmin`

#### Request Headers / Params / Body
- **Request Headers**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `Authorization` | `string` | 是 | `Bearer <sessionToken>`（`RESEARCH_ADMIN_PHONE`） |
- **Path Params**：无
- **Query Params**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `from` | `string` | 是 | `YYYY-MM-DD`，跨度 `1..93` 天 |
  | `to` | `string` | 是 | `YYYY-MM-DD`，`to >= from` |
  | `excludeTest` | `string` | 否 | 枚举 `"0" \| "1"`，默认 `"1"` |
- **Request Body**：无

#### Response 200（JSON Schema 与完整返回示例）
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["rangeFrom", "rangeTo", "computedAt", "dataHealth", "northStarKpis", "weeklyInsights"],
  "properties": {
    "rangeFrom": { "type": "string" },
    "rangeTo": { "type": "string" },
    "computedAt": { "type": "string" },
    "dataHealth": {
      "type": "object",
      "additionalProperties": false,
      "required": ["telemetryCoverageRate", "totalEpisodes", "activeWorkerCount", "surveyResponseRate", "missingTimingCount", "warnings"],
      "properties": {
        "telemetryCoverageRate": { "type": ["number", "null"], "minimum": 0, "maximum": 1 },
        "totalEpisodes": { "type": "integer", "minimum": 0 },
        "activeWorkerCount": { "type": "integer", "minimum": 0 },
        "surveyResponseRate": { "type": ["number", "null"], "minimum": 0, "maximum": 1 },
        "missingTimingCount": { "type": "integer", "minimum": 0 },
        "warnings": { "type": "array", "items": { "type": "string" } }
      }
    },
    "northStarKpis": {
      "type": "object",
      "additionalProperties": false,
      "required": ["firstPassYield", "submitToConfirmMinutes", "fieldToInvoiceHours", "returnedEpisodeCount"],
      "properties": {
        "firstPassYield": { "$ref": "#/$defs/KpiMetricCard" },
        "submitToConfirmMinutes": { "$ref": "#/$defs/KpiMetricCard" },
        "fieldToInvoiceHours": { "$ref": "#/$defs/KpiMetricCard" },
        "returnedEpisodeCount": { "$ref": "#/$defs/KpiMetricCard" }
      }
    },
    "weeklyInsights": {
      "type": "array",
      "maxItems": 3,
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["id", "headline", "plainDetail", "sampleSize", "evidenceLevel", "targetTab"],
        "properties": {
          "id": { "type": "string" },
          "headline": { "type": "string" },
          "plainDetail": { "type": "string" },
          "sampleSize": { "type": "integer", "minimum": 0 },
          "evidenceLevel": { "type": "string", "enum": ["strong", "moderate", "preliminary", "insufficient"] },
          "targetTab": { "type": "string", "enum": ["processMap", "laboratory", "codings"] }
        }
      }
    }
  },
  "$defs": {
    "KpiMetricCard": {
      "type": "object",
      "additionalProperties": false,
      "required": ["label", "unit", "currentValue", "previousPeriodValue", "deltaValue", "deltaDirection", "isImprovement", "sampleSize", "weeklySparkline"],
      "properties": {
        "label": { "type": "string" },
        "unit": { "type": "string", "enum": ["ratio", "minutes", "hours", "count"] },
        "currentValue": { "type": ["number", "null"] },
        "previousPeriodValue": { "type": ["number", "null"] },
        "deltaValue": { "type": ["number", "null"] },
        "deltaDirection": { "type": "string", "enum": ["up", "down", "flat", "unavailable"] },
        "isImprovement": { "type": ["boolean", "null"] },
        "sampleSize": { "type": "integer", "minimum": 0 },
        "weeklySparkline": {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": ["weekStart", "value", "n"],
            "properties": {
              "weekStart": { "type": "string" },
              "value": { "type": ["number", "null"] },
              "n": { "type": "integer", "minimum": 0 }
            }
          }
        }
      }
    }
  }
}
```
- **Response 200 完整返回示例**：
```json
{
  "rangeFrom": "2026-10-29",
  "rangeTo": "2026-11-27",
  "computedAt": "2026-11-27T07:02:00.000Z",
  "dataHealth": {
    "telemetryCoverageRate": 0.9375,
    "totalEpisodes": 48,
    "activeWorkerCount": 5,
    "surveyResponseRate": 0.75,
    "missingTimingCount": 3,
    "warnings": [
      "有 3 次提交因舊版頁面未升級而缺少步驟停留時間。"
    ]
  },
  "northStarKpis": {
    "firstPassYield": {
      "label": "首次通過率",
      "unit": "ratio",
      "currentValue": 0.7917,
      "previousPeriodValue": 0.7273,
      "deltaValue": 0.0644,
      "deltaDirection": "up",
      "isImprovement": true,
      "sampleSize": 48,
      "weeklySparkline": [
        { "weekStart": "2026-11-02", "value": 0.7273, "n": 11 },
        { "weekStart": "2026-11-09", "value": 0.75, "n": 12 },
        { "weekStart": "2026-11-16", "value": 0.8462, "n": 13 },
        { "weekStart": "2026-11-23", "value": 0.8333, "n": 12 }
      ]
    },
    "submitToConfirmMinutes": {
      "label": "提交→確認中位耗時",
      "unit": "minutes",
      "currentValue": 165,
      "previousPeriodValue": 210,
      "deltaValue": -45,
      "deltaDirection": "down",
      "isImprovement": true,
      "sampleSize": 44,
      "weeklySparkline": [
        { "weekStart": "2026-11-02", "value": 215, "n": 10 },
        { "weekStart": "2026-11-09", "value": 190, "n": 11 },
        { "weekStart": "2026-11-16", "value": 155, "n": 12 },
        { "weekStart": "2026-11-23", "value": 148, "n": 11 }
      ]
    },
    "fieldToInvoiceHours": {
      "label": "現場完工→簽發發票中位時數",
      "unit": "hours",
      "currentValue": 38.5,
      "previousPeriodValue": 46.0,
      "deltaValue": -7.5,
      "deltaDirection": "down",
      "isImprovement": true,
      "sampleSize": 39,
      "weeklySparkline": [
        { "weekStart": "2026-11-02", "value": 47.2, "n": 9 },
        { "weekStart": "2026-11-09", "value": 42.0, "n": 10 },
        { "weekStart": "2026-11-16", "value": 36.8, "n": 10 },
        { "weekStart": "2026-11-23", "value": 35.1, "n": 10 }
      ]
    },
    "returnedEpisodeCount": {
      "label": "期間退回補交次數",
      "unit": "count",
      "currentValue": 10,
      "previousPeriodValue": 14,
      "deltaValue": -4,
      "deltaDirection": "down",
      "isImprovement": true,
      "sampleSize": 48,
      "weeklySparkline": [
        { "weekStart": "2026-11-02", "value": 4, "n": 11 },
        { "weekStart": "2026-11-09", "value": 3, "n": 12 },
        { "weekStart": "2026-11-16", "value": 2, "n": 13 },
        { "weekStart": "2026-11-23", "value": 1, "n": 12 }
      ]
    }
  },
  "weeklyInsights": [
    {
      "id": "insight-bottleneck",
      "headline": "最大耗時環節集中在「已確認 → 簽發發票 PDF」",
      "plainDetail": "該環節中位耗時為 230 分鐘，佔整體內部流轉時間 58%，建議開啟每日 09:00 待出單匯總提醒。",
      "sampleSize": 39,
      "evidenceLevel": "moderate",
      "targetTab": "processMap"
    },
    {
      "id": "insight-in-place",
      "headline": "維修部就地補全設備型號減少了 7 次潛在退單",
      "plainDetail": "期間共有 7 張服務單由維修部對照銘牌相片直接補全 model 欄位並確認，免除了師傅重複補交。",
      "sampleSize": 44,
      "evidenceLevel": "moderate",
      "targetTab": "codings"
    }
  ]
}
```

#### Error Codes
| HTTP 状态码 | 业务错误码 `errorCode` | 前端提示语 `message` | 触发条件 |
|---|---|---|---|
| `400` | `INVALID_DATE_RANGE` | `請選擇 1 至 93 日的期間。` | 日期格式错误或超过 93 天 |
| `403` | `RESEARCH_ADMIN_ONLY` | `此功能僅限授權研究管理員存取。` | 非研究管理员 |

---

### 接口 8.2：`GET /api/v1/research/process-map`（新增 — L2 流程地图与控制图监测）
- **接口说明**：研究工作台 L2 数据源（一期同步上线，Worker 内实时直算）。返回直接跟随图（DFG）节点与有向边（标记瓶颈边与退回回路，附带钻取原因与化名案件列表）、主流流程变体、周度退回率 SPC `p-chart` 控制图及交接周期 Kaplan–Meier 生存曲线（显式处理未确认右删失案件）。
- **允许角色**：`researchAdmin`

#### Request Headers / Params / Body
- **Request Headers**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `Authorization` | `string` | 是 | `Bearer <sessionToken>`（`RESEARCH_ADMIN_PHONE`） |
- **Path Params**：无
- **Query Params**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `from` | `string` | 是 | `YYYY-MM-DD`，跨度 `1..93` 天 |
  | `to` | `string` | 是 | `YYYY-MM-DD`，`to >= from` |
  | `excludeTest` | `string` | 否 | 枚举 `"0" \| "1"`，默认 `"1"` |
- **Request Body**：无

#### Response 200（JSON Schema 与完整返回示例）
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["dfgNodes", "dfgEdges", "variants", "spcControlChart", "survivalCurve"],
  "properties": {
    "dfgNodes": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["nodeId", "label", "caseCount", "activeStayingCount"],
        "properties": {
          "nodeId": { "type": "string" },
          "label": { "type": "string" },
          "caseCount": { "type": "integer", "minimum": 0 },
          "activeStayingCount": { "type": "integer", "minimum": 0 }
        }
      }
    },
    "dfgEdges": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "edgeId", "sourceNodeId", "targetNodeId", "transitionCount",
          "medianMinutes", "p90Minutes", "isBottleneck",
          "isReturnLoop", "topReasons", "topFields", "sampleCaseAliases"
        ],
        "properties": {
          "edgeId": { "type": "string" },
          "sourceNodeId": { "type": "string" },
          "targetNodeId": { "type": "string" },
          "transitionCount": { "type": "integer", "minimum": 1 },
          "medianMinutes": { "type": "number", "minimum": 0 },
          "p90Minutes": { "type": "number", "minimum": 0 },
          "isBottleneck": { "type": "boolean" },
          "isReturnLoop": { "type": "boolean" },
          "topReasons": {
            "type": "array",
            "maxItems": 3,
            "items": {
              "type": "object",
              "additionalProperties": false,
              "required": ["reasonCode", "count"],
              "properties": {
                "reasonCode": { "type": "string" },
                "count": { "type": "integer", "minimum": 1 }
              }
            }
          },
          "topFields": {
            "type": "array",
            "maxItems": 3,
            "items": {
              "type": "object",
              "additionalProperties": false,
              "required": ["fieldKey", "count"],
              "properties": {
                "fieldKey": { "type": "string" },
                "count": { "type": "integer", "minimum": 1 }
              }
            }
          },
          "sampleCaseAliases": { "type": "array", "maxItems": 10, "items": { "type": "string" } }
        }
      }
    },
    "variants": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["pathLabels", "caseCount", "shareRatio", "isConformingIdealPath"],
        "properties": {
          "pathLabels": { "type": "array", "items": { "type": "string" } },
          "caseCount": { "type": "integer", "minimum": 1 },
          "shareRatio": { "type": "number", "minimum": 0, "maximum": 1 },
          "isConformingIdealPath": { "type": "boolean" }
        }
      }
    },
    "spcControlChart": {
      "type": "object",
      "additionalProperties": false,
      "required": ["metricName", "centerLine", "points"],
      "properties": {
        "metricName": { "type": "string" },
        "centerLine": { "type": ["number", "null"], "minimum": 0, "maximum": 1 },
        "points": {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "weekStart", "totalSubmissions", "returnedCount", "returnRate",
              "lowerControlLimit", "upperControlLimit", "limitMethod",
              "lowSampleWarning", "outOfControl"
            ],
            "properties": {
              "weekStart": { "type": "string" },
              "totalSubmissions": { "type": "integer", "minimum": 0 },
              "returnedCount": { "type": "integer", "minimum": 0 },
              "returnRate": { "type": ["number", "null"], "minimum": 0, "maximum": 1 },
              "lowerControlLimit": { "type": ["number", "null"], "minimum": 0, "maximum": 1 },
              "upperControlLimit": { "type": ["number", "null"], "minimum": 0, "maximum": 1 },
              "limitMethod": { "type": "string", "enum": ["exactBinomial", "normal3Sigma", "none"] },
              "lowSampleWarning": { "type": "boolean" },
              "outOfControl": { "type": "boolean" }
            }
          }
        }
      }
    },
    "survivalCurve": {
      "type": "object",
      "additionalProperties": false,
      "required": ["totalSubmittedCases", "confirmedEventCount", "rightCensoredCount", "medianSurvivalHours", "steps"],
      "properties": {
        "totalSubmittedCases": { "type": "integer", "minimum": 0 },
        "confirmedEventCount": { "type": "integer", "minimum": 0 },
        "rightCensoredCount": { "type": "integer", "minimum": 0 },
        "medianSurvivalHours": { "type": ["number", "null"], "minimum": 0 },
        "steps": {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": ["elapsedHours", "unconfirmedProbability", "atRiskCount", "censoredAtStepCount"],
            "properties": {
              "elapsedHours": { "type": "number", "minimum": 0 },
              "unconfirmedProbability": { "type": "number", "minimum": 0, "maximum": 1 },
              "atRiskCount": { "type": "integer", "minimum": 0 },
              "censoredAtStepCount": { "type": "integer", "minimum": 0 }
            }
          }
        }
      }
    }
  }
}
```
- **Response 200 完整返回示例**：
```json
{
  "dfgNodes": [
    { "nodeId": "fieldFill", "label": "現場填單", "caseCount": 48, "activeStayingCount": 2 },
    { "nodeId": "submitted", "label": "已提交待覆核", "caseCount": 46, "activeStayingCount": 4 },
    { "nodeId": "returned", "label": "退回師傅補充", "caseCount": 10, "activeStayingCount": 3 },
    { "nodeId": "confirmed", "label": "維修部已確認", "caseCount": 39, "activeStayingCount": 2 },
    { "nodeId": "issued", "label": "已簽發報價/發票", "caseCount": 37, "activeStayingCount": 0 }
  ],
  "dfgEdges": [
    {
      "edgeId": "submitted->returned",
      "sourceNodeId": "submitted",
      "targetNodeId": "returned",
      "transitionCount": 10,
      "medianMinutes": 75,
      "p90Minutes": 195,
      "isBottleneck": false,
      "isReturnLoop": true,
      "topReasons": [
        { "reasonCode": "blurryPhoto", "count": 5 },
        { "reasonCode": "timeDiscrepancy", "count": 3 }
      ],
      "topFields": [
        { "fieldKey": "photos", "count": 5 },
        { "fieldKey": "completedAt", "count": 3 }
      ],
      "sampleCaseAliases": ["CASE-0018", "CASE-0029", "CASE-0041"]
    },
    {
      "edgeId": "confirmed->issued",
      "sourceNodeId": "confirmed",
      "targetNodeId": "issued",
      "transitionCount": 37,
      "medianMinutes": 230,
      "p90Minutes": 510,
      "isBottleneck": true,
      "isReturnLoop": false,
      "topReasons": [],
      "topFields": [],
      "sampleCaseAliases": ["CASE-0012", "CASE-0035"]
    }
  ],
  "variants": [
    {
      "pathLabels": ["現場填單", "已提交待覆核", "維修部已確認", "已簽發報價/發票"],
      "caseCount": 30,
      "shareRatio": 0.6522,
      "isConformingIdealPath": true
    },
    {
      "pathLabels": ["現場填單", "已提交待覆核", "退回師傅補充", "已提交待覆核", "維修部已確認", "已簽發報價/發票"],
      "caseCount": 7,
      "shareRatio": 0.1522,
      "isConformingIdealPath": false
    }
  ],
  "spcControlChart": {
    "metricName": "週度服務單退回率 (p-chart)",
    "centerLine": 0.2083,
    "points": [
      {
        "weekStart": "2026-11-02",
        "totalSubmissions": 11,
        "returnedCount": 4,
        "returnRate": 0.3636,
        "lowerControlLimit": 0.0,
        "upperControlLimit": 0.5455,
        "limitMethod": "exactBinomial",
        "lowSampleWarning": true,
        "outOfControl": false
      },
      {
        "weekStart": "2026-11-23",
        "totalSubmissions": 12,
        "returnedCount": 1,
        "returnRate": 0.0833,
        "lowerControlLimit": 0.0,
        "upperControlLimit": 0.5,
        "limitMethod": "exactBinomial",
        "lowSampleWarning": true,
        "outOfControl": false
      }
    ]
  },
  "survivalCurve": {
    "totalSubmittedCases": 46,
    "confirmedEventCount": 39,
    "rightCensoredCount": 7,
    "medianSurvivalHours": 2.75,
    "steps": [
      { "elapsedHours": 0.0, "unconfirmedProbability": 1.0, "atRiskCount": 46, "censoredAtStepCount": 0 },
      { "elapsedHours": 2.0, "unconfirmedProbability": 0.6087, "atRiskCount": 28, "censoredAtStepCount": 3 },
      { "elapsedHours": 4.0, "unconfirmedProbability": 0.2435, "atRiskCount": 11, "censoredAtStepCount": 4 }
    ]
  }
}
```

#### Error Codes
| HTTP 状态码 | 业务错误码 `errorCode` | 前端提示语 `message` | 触发条件 |
|---|---|---|---|
| `400` | `INVALID_DATE_RANGE` | `請選擇 1 至 93 日的期間。` | 日期跨度非法 |
| `403` | `RESEARCH_ADMIN_ONLY` | `此功能僅限授權研究管理員存取。` | 非研究管理员 |

---

### 接口 8.3：`GET /api/v1/research/laboratory`（修改升级 — L3 研究实验室与影子风险模型）
- **接口说明**：读取 `analytics_snapshots` 中的高阶统计快照（若指定区间尚无 Python 批处理快照，则返回 `snapshotStatus = "pendingBatch"` 与样本收集进度条）。包含 H1–H4 假设的样本进度、白话效应总结、贝叶斯分层回归后验分布，以及 LightGBM+SHAP 退回风险影子模型的校准评估指标。
- **允许角色**：`researchAdmin`

#### Request Headers / Params / Body
- **Request Headers**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `Authorization` | `string` | 是 | `Bearer <sessionToken>`（`RESEARCH_ADMIN_PHONE`） |
- **Path Params**：无
- **Query Params**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `from` | `string` | 是 | `YYYY-MM-DD`，跨度 `1..366` 天 |
  | `to` | `string` | 是 | `YYYY-MM-DD` |
  | `excludeTest` | `string` | 否 | 枚举 `"0" \| "1"`，默认 `"1"` |
- **Request Body**：无

#### Response 200（JSON Schema 与完整返回示例）
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["snapshotStatus", "algoVersion", "computedAt", "hypotheses", "mrtSummary", "shadowRiskModel"],
  "properties": {
    "snapshotStatus": { "type": "string", "enum": ["ready", "pendingBatch"] },
    "algoVersion": { "type": "string" },
    "computedAt": { "type": ["string", "null"] },
    "hypotheses": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "hypothesisCode", "title", "currentSampleSize", "targetSampleSize",
          "evidenceLevel", "plainSummary", "posteriorMeanEffect",
          "hdi95Lower", "hdi95Upper", "posteriorDirectionProb"
        ],
        "properties": {
          "hypothesisCode": { "type": "string", "enum": ["H1", "H2", "H3", "H4"] },
          "title": { "type": "string" },
          "currentSampleSize": { "type": "integer", "minimum": 0 },
          "targetSampleSize": { "type": "integer", "minimum": 1 },
          "evidenceLevel": { "type": "string", "enum": ["strong", "moderate", "preliminary", "insufficient"] },
          "plainSummary": { "type": "string" },
          "posteriorMeanEffect": { "type": ["number", "null"] },
          "hdi95Lower": { "type": ["number", "null"] },
          "hdi95Upper": { "type": ["number", "null"] },
          "posteriorDirectionProb": { "type": ["number", "null"], "minimum": 0, "maximum": 1 }
        }
      }
    },
    "mrtSummary": {
      "type": "object",
      "additionalProperties": false,
      "required": ["controlCount", "controlReturnRate", "checkCardCount", "checkCardReturnRate"],
      "properties": {
        "controlCount": { "type": "integer", "minimum": 0 },
        "controlReturnRate": { "type": ["number", "null"], "minimum": 0, "maximum": 1 },
        "checkCardCount": { "type": "integer", "minimum": 0 },
        "checkCardReturnRate": { "type": ["number", "null"], "minimum": 0, "maximum": 1 }
      }
    },
    "shadowRiskModel": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "deploymentMode", "modelVersion", "evaluatedCaseCount",
        "promotionThresholdCases", "aucRoc", "brierScore",
        "readyForMrtPromotion", "calibrationBins", "topShapFeatures"
      ],
      "properties": {
        "deploymentMode": { "type": "string", "enum": ["shadowOnly", "mrtArm"] },
        "modelVersion": { "type": "string" },
        "evaluatedCaseCount": { "type": "integer", "minimum": 0 },
        "promotionThresholdCases": { "type": "integer", "minimum": 200 },
        "aucRoc": { "type": ["number", "null"], "minimum": 0, "maximum": 1 },
        "brierScore": { "type": ["number", "null"], "minimum": 0, "maximum": 1 },
        "readyForMrtPromotion": { "type": "boolean" },
        "calibrationBins": {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": ["binIndex", "meanPredictedProb", "observedReturnRate", "count"],
            "properties": {
              "binIndex": { "type": "integer", "minimum": 1, "maximum": 10 },
              "meanPredictedProb": { "type": "number", "minimum": 0, "maximum": 1 },
              "observedReturnRate": { "type": "number", "minimum": 0, "maximum": 1 },
              "count": { "type": "integer", "minimum": 1 }
            }
          }
        },
        "topShapFeatures": {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": ["featureName", "plainLabel", "meanAbsShap"],
            "properties": {
              "featureName": { "type": "string" },
              "plainLabel": { "type": "string" },
              "meanAbsShap": { "type": "number", "minimum": 0 }
            }
          }
        }
      }
    }
  }
}
```
- **Response 200 完整返回示例**：
```json
{
  "snapshotStatus": "ready",
  "algoVersion": "pymc-lgbm-2.0.0",
  "computedAt": "2026-11-27T02:00:00.000Z",
  "hypotheses": [
    {
      "hypothesisCode": "H4",
      "title": "提交前核對卡對退回率的影響",
      "currentSampleSize": 48,
      "targetSampleSize": 120,
      "evidenceLevel": "preliminary",
      "plainSummary": "已有 48/120 筆隨機分組樣本：顯示核對卡時退回率平均低約 4.8 個百分點（95% 可信區間 -13.2% 至 +3.5%，有效後驗概率 82.4%），仍需繼續累積樣本。",
      "posteriorMeanEffect": -0.048,
      "hdi95Lower": -0.132,
      "hdi95Upper": 0.035,
      "posteriorDirectionProb": 0.824
    }
  ],
  "mrtSummary": {
    "controlCount": 23,
    "controlReturnRate": 0.2609,
    "checkCardCount": 25,
    "checkCardReturnRate": 0.16
  },
  "shadowRiskModel": {
    "deploymentMode": "shadowOnly",
    "modelVersion": "lgbm-shadow-0.1.0",
    "evaluatedCaseCount": 48,
    "promotionThresholdCases": 200,
    "aucRoc": null,
    "brierScore": null,
    "readyForMrtPromotion": false,
    "calibrationBins": [],
    "topShapFeatures": [
      {
        "featureName": "missingModelWithReplacePreset",
        "plainLabel": "更換類項目未填寫設備型號",
        "meanAbsShap": 0.412
      }
    ]
  }
}
```

#### Error Codes
| HTTP 状态码 | 业务错误码 `errorCode` | 前端提示语 `message` | 触发条件 |
|---|---|---|---|
| `400` | `INVALID_DATE_RANGE` | `請選擇 1 至 366 日的有效期間。` | 日期跨度非法 |
| `403` | `RESEARCH_ADMIN_ONLY` | `此功能僅限授權研究管理員存取。` | 非研究管理员 |

---

### 接口 8.4：`POST /api/v1/research/snapshots/refresh`（新增）
- **接口说明**：研究管理员登记一条指定日期区间的深度统计重算任务（写入数据库队列表，若配置了 GitHub Actions Webhook 或 Docker Python 分析容器则立即唤醒执行），避免阻塞线上请求。
- **允许角色**：`researchAdmin`

#### Request Headers / Params / Body
- **Request Headers**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `Authorization` | `string` | 是 | `Bearer <sessionToken>`（`RESEARCH_ADMIN_PHONE`） |
  | `Origin` | `string` | 是 | 同源校验 |
  | `Content-Type` | `string` | 是 | `application/json` |
- **Path Params**：无
- **Query Params**：无
- **Request Body 字段明细**：
  | 字段名 | 数据类型 | 是否必填 | 校验规则 |
  |---|---|---|---|
  | `rangeFrom` | `string` | 是 | `YYYY-MM-DD` |
  | `rangeTo` | `string` | 是 | `YYYY-MM-DD`，跨度 `1..366` 天 |
  | `excludeTest` | `boolean` | 是 | 是否排除测试与灰度记录 |
- **Request Body JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["rangeFrom", "rangeTo", "excludeTest"],
  "properties": {
    "rangeFrom": { "type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$" },
    "rangeTo": { "type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$" },
    "excludeTest": { "type": "boolean" }
  }
}
```

#### Response 200（JSON Schema 与完整返回示例）
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["jobId", "status", "requestedAt", "dispatchMode"],
  "properties": {
    "jobId": { "type": "string" },
    "status": { "type": "string", "enum": ["queued", "running"] },
    "requestedAt": { "type": "string" },
    "dispatchMode": { "type": "string", "enum": ["webhookDispatched", "queuedForNextBatch", "dockerWorkerClaimed"] }
  }
}
```
- **Response 200 完整返回示例**：
```json
{
  "jobId": "8899aabb-ccdd-4eef-8001-223344556677",
  "status": "queued",
  "requestedAt": "2026-11-27T07:05:00.000Z",
  "dispatchMode": "webhookDispatched"
}
```

#### Error Codes
| HTTP 状态码 | 业务错误码 `errorCode` | 前端提示语 `message` | 触发条件 |
|---|---|---|---|
| `400` | `INVALID_DATE_RANGE` | `請選擇 1 至 366 日的有效期間。` | 日期格式非法或跨度超限 |
| `403` | `RESEARCH_ADMIN_ONLY` | `此功能僅限授權研究管理員存取。` | 非研究管理员 |
| `429` | `REFRESH_ALREADY_IN_PROGRESS` | `相同期間的分析任務正在計算中，請稍候刷新查看。` | 5 分钟内对同一区间重复发起重算 |

## English

> Machine translation for reference. Check the Chinese original for technical terms, thresholds and deployment instructions.

## 0. Global interface regulation and public dictionary

### 0.1 Standard for universal site names and types
- **Field name style**: **Forced universal use of `camelCase`**(overriding URL Path parameters, URL Query parameters, Request JSON Body, Multipart Table Keyname, Response JSON Body, Error Response All Keynames). The physical listing of the database table is a two-way map of the back end, and it is prohibited to export any `snake_case` field to the HTTP layer.
- **JSON Schema version**: Unifiedly `https://json-schema.org/draft/2020-12/schema` with all objects declaring `"additionalProperties": false` and eliminating undefined ghost fields.
- **Specific format for benchmarking**:
  - `UuidV4`: `string`, lowercase standard UUID v4, regular `^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`.
  - `IsoUtcDateTime`: `string`, UTC time stamp, regular `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$`.
  - `HkDate`: `string`, Natural Day `Asia/Hong_Kong` Hong Kong Time Zone, plus `^\d{4}-\d{2}-\d{2}$`.
  - `LocalMinuteDateTime`: `string`, the site is open for a minute, and `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$` (empty string `""` if not filled in).
  - `MoneyString`: `string`, non-negative Hong Kong currency value string, with a maximum of 9 bits and 2 bits integer and a positive `^\d{1,9}(\.\d{1,2})?$`.
  - `Sha256Hex`: `string`, 64-bit lowercase hexadecimal summary, plus `^[0-9a-f]{64}$`.

### 0.1.1 Global operation and wind control constraints finalized (formal entry into force)
The following six architectures and operational boundary norms have been finalized and formally incorporated into the body of the compact and are subject to strict follow-up:
1. **Double base homogeneity deployment**: all `/api/v1/*` compacts are based on standard PostgreSQL 16, S3 compatible private object storage and Web Crypto API construction. The current phase zero server costs run on `Cloudflare Workers Free（vinext）+ Hyperdrive + Supabase PostgreSQL Free` (dependent on the Hong Kong time from Monday to Saturday, `09:00` Cron Trigger also works as Supabise Free 7 days idle sleep-free life and strictly repeats the request for `max: 1` connection pool); At the same time, the repository keeps standard `Dockerfile` and `docker-compose.yml` and runs directly by zero changes in the back and back code when you access `Node.js 24 + Docker + PostgreSQL 16`.
2. **Remove SLA timeout and fixed operating time limits**: no SLA time-out red line and fixed six-day window cut at all stations, record and objectively export real natural passing times (`waitingMinutes`, `submitToConfirmMinutes`, `medianMinutes`, `elapsedHours`, `reviewCycleMinutes`).
3. **Field reference quotation threshold and monthly safe hide**: service end automatically set `quoteApprovalRequired = true`, `quoteApprovalStatus = "pending"` when a single case `fieldQuoteTotal > "5000.00"` HKD (threshold is configured by environmental variable `FIELD_QUOTE_THRESHOLD_HKD` and default `5000.00`), or contains `preset = 14` (other custom items), or manually adjusted standard reference unit prices; When `coverage === "contract"`, the service-end `displayAmountToCustomer = false` hides the amount only signing to confirm the details.
4. **System batch synchronised zero silent coverage**: `POST /api/v1/sync/batch` compares `SAVEPOINT` article by article in single connection to `baseServerVersion`, and conflict single does not overwhelm the new values of the service end, returns the `outcome = "conflict"` and `conflictingFields` to the front-end conflict check drawers for manual decision, and the rest of the non-conflict operation is properly stored.
5. **Client electronic signature protection from tampering with Hong Kong PDPO privacy**: SHA-256 summary `itemsDigest` mandatory attachment of current `items` while the signature is kept, and subsequent changes to `items` automatically re-sign the signature as `signatureStatus = "voidedByEdit"` requirement; Signs the photo asset only for the generation of a authorized service list PDF, which is hard-coding to exclude access to the research data set for export with any external AI model input.
6. **Reverts the revised risk model cold start protection**: during the historically closed sample `< 200` single, or validation set `Brier Score > 0.20`, or `AUC < 0.70`, hard-coded lock `deploymentMode = "shadowOnly"` (only backstage records predictive probabilities and SHAP risk factors are not shown to the technician).

### 0.2 Public error response structure (Error Envelope Schema)
All non-`200` / `304` responses returned the following `application/json` structure:

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://maintenance.chittat.hk/schemas/v1/error-response.json",
  "type": "object",
  "additionalProperties": false,
  "required": ["errorCode", "message", "requestId", "details"],
  "properties": {
    "errorCode": { "type": "string", "minLength": 3, "maxLength": 64 },
    "message": { "type": "string", "minLength": 1, "maxLength": 500 },
    "requestId": { "type": "string", "minLength": 8, "maxLength": 64 },
    "details": {
      "type": "object",
      "additionalProperties": false,
      "required": ["caseId", "expectedServerVersion", "currentServerVersion", "invalidFields"],
      "properties": {
        "caseId": { "type": ["string", "null"] },
        "expectedServerVersion": { "type": ["integer", "null"], "minimum": 0 },
        "currentServerVersion": { "type": ["integer", "null"], "minimum": 0 },
        "invalidFields": {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": ["fieldKey", "itemId", "reason"],
            "properties": {
              "fieldKey": { "type": "string", "minLength": 1, "maxLength": 64 },
              "itemId": { "type": ["string", "null"], "maxLength": 100 },
              "reason": { "type": "string", "minLength": 1, "maxLength": 300 }
            }
          }
        }
      }
    }
  }
}
```

### 0.3 Core public component JSON Schema (`$defs` full field count)
The following `$defs` defines the sub-structure used for cross-interface re-entry, each of which is completely exhaustive, and the `Response 200` example below each interface expands all fields according to this definition:

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://maintenance.chittat.hk/schemas/v1/common-defs.json",
  "$defs": {
    "CaseStatus": {
      "type": "string",
      "enum": ["editing", "submitted", "needsInfo", "draft", "revision", "approved", "issued"]
    },
    "StaffRole": {
      "type": "string",
      "enum": ["worker", "office", "manager"]
    },
    "CustomerType": {
      "type": "string",
      "enum": ["property", "owner"]
    },
    "CoverageMode": {
      "type": "string",
      "enum": ["unknown", "contract", "expired", "none"]
    },
    "FieldKey": {
      "type": "string",
      "enum": [
        "date", "address", "tower", "floor", "flat", "customerType", "customer", "contact",
        "occupant", "phone", "contractRef", "brand", "coverage", "coverageNotes", "material",
        "notes", "startedAt", "completedAt", "serviceRemark1", "serviceRemark2", "serviceRemark3",
        "projectId", "projectCode", "projectName", "remark", "remarkTemplate", "paymentTerms",
        "ledger", "invoiceDate", "invoiceRef", "discountAmount", "chargeAmount",
        "items", "preset", "description", "model", "qty", "unit", "reference", "price",
        "photos", "customerSignature"
      ]
    },
    "ReturnReasonCode": {
      "type": "string",
      "enum": [
        "missingPhoto", "blurryPhoto", "equipmentMismatch", "quantityDiscrepancy",
        "unclearDescription", "timeDiscrepancy", "locationMismatch", "customerRequestChanged", "other"
      ]
    },
    "CorrectionReasonCode": {
      "type": "string",
      "enum": [
        "typoCleanup", "inferredFromPhoto", "customerMasterAligned",
        "unitQuantityNormalized", "wordingRefined", "other"
      ]
    },
    "BallState": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "ballOwnerRole", "ballOwnerUserId", "ballOwnerName", "stageLabel",
        "stageEnteredAt", "waitingMinutes", "nextActionCode", "nextActionLabel"
      ],
      "properties": {
        "ballOwnerRole": { "type": "string", "enum": ["worker", "office", "none"] },
        "ballOwnerUserId": { "type": ["string", "null"] },
        "ballOwnerName": { "type": ["string", "null"], "maxLength": 200 },
        "stageLabel": { "type": "string", "minLength": 1, "maxLength": 100 },
        "stageEnteredAt": { "type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d{3})?Z$" },
        "waitingMinutes": { "type": "integer", "minimum": 0 },
        "nextActionCode": {
          "type": "string",
          "enum": ["completeAndSubmit", "reviewCase", "confirmOrReturn", "fixReturnedFields", "issueDocuments", "none"]
        },
        "nextActionLabel": { "type": "string", "minLength": 1, "maxLength": 120 }
      }
    },
    "WorkItem": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "id", "preset", "description", "model", "brand", "unit",
        "reference", "qty", "referenceUnitPrice", "referenceSubtotal", "price"
      ],
      "properties": {
        "id": { "type": "string", "minLength": 1, "maxLength": 100 },
        "preset": { "type": "integer", "minimum": 0, "maximum": 14 },
        "description": { "type": "string", "maxLength": 4000 },
        "model": { "type": "string", "maxLength": 400 },
        "brand": { "type": "string", "maxLength": 400 },
        "unit": { "type": "string", "maxLength": 64 },
        "reference": { "type": "string", "maxLength": 400 },
        "qty": { "type": "integer", "minimum": 0, "maximum": 10000 },
        "referenceUnitPrice": { "type": "string", "pattern": "^\\d{1,9}(\\.\\d{1,2})?$" },
        "referenceSubtotal": { "type": "string", "pattern": "^\\d{1,9}(\\.\\d{1,2})?$" },
        "price": {
          "oneOf": [
            { "type": "null" },
            { "type": "string", "pattern": "^$|^\\d{1,9}(\\.\\d{1,2})?$" }
          ]
        }
      }
    },
    "CasePhoto": {
      "type": "object",
      "additionalProperties": false,
      "required": ["id", "assetKey", "sha256", "name", "caption", "url", "capturedAt"],
      "properties": {
        "id": { "type": "string", "minLength": 1, "maxLength": 100 },
        "assetKey": { "type": "string", "minLength": 1, "maxLength": 255 },
        "sha256": { "type": ["string", "null"], "pattern": "^[0-9a-f]{64}$" },
        "name": { "type": "string", "minLength": 1, "maxLength": 255 },
        "caption": { "type": "string", "maxLength": 1000 },
        "url": { "type": "string", "minLength": 1, "maxLength": 512 },
        "capturedAt": { "type": ["string", "null"] }
      }
    },
    "FeedbackItem": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "id", "submissionRound", "fieldKey", "itemId", "photoId",
        "reasonCode", "instruction", "createdByName", "createdAt",
        "addressed", "workerReply", "resolved", "resolvedAt"
      ],
      "properties": {
        "id": { "type": "string", "pattern": "^[0-9a-f-]{36}$" },
        "submissionRound": { "type": "integer", "minimum": 1 },
        "fieldKey": { "$ref": "#/$defs/FieldKey" },
        "itemId": { "type": ["string", "null"], "maxLength": 100 },
        "photoId": { "type": ["string", "null"], "maxLength": 100 },
        "reasonCode": { "$ref": "#/$defs/ReturnReasonCode" },
        "instruction": { "type": "string", "minLength": 1, "maxLength": 500 },
        "createdByName": { "type": "string", "minLength": 1, "maxLength": 200 },
        "createdAt": { "type": "string" },
        "addressed": { "type": "boolean" },
        "workerReply": { "type": "string", "maxLength": 500 },
        "resolved": { "type": "boolean" },
        "resolvedAt": { "type": ["string", "null"] }
      }
    },
    "FieldQuoteInfo": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "displayAmountToCustomer", "fieldQuoteTotal", "quoteApprovalRequired",
        "quoteApprovalReasons", "quoteApprovalStatus", "approvedByName", "approvedAt",
        "signatureStatus", "signerName", "signerRole", "signedAt", "signatureAssetUrl"
      ],
      "properties": {
        "displayAmountToCustomer": { "type": "boolean" },
        "fieldQuoteTotal": { "type": "string", "pattern": "^\\d{1,9}(\\.\\d{1,2})?$" },
        "quoteApprovalRequired": { "type": "boolean" },
        "quoteApprovalReasons": {
          "type": "array",
          "items": {
            "type": "string",
            "enum": ["customItemIncluded", "unitPriceAdjusted", "exceedsAmountThreshold"]
          }
        },
        "quoteApprovalStatus": {
          "type": "string",
          "enum": ["notRequired", "pending", "approved", "adjusted"]
        },
        "approvedByName": { "type": ["string", "null"] },
        "approvedAt": { "type": ["string", "null"] },
        "signatureStatus": {
          "type": "string",
          "enum": ["unsigned", "signed", "voidedByEdit"]
        },
        "signerName": { "type": ["string", "null"], "maxLength": 200 },
        "signerRole": {
          "type": ["string", "null"],
          "enum": ["tenant", "owner", "propertyStaff", "representative", null]
        },
        "signedAt": { "type": ["string", "null"] },
        "signatureAssetUrl": { "type": ["string", "null"] }
      }
    }
  }
}
```

---

## Closed loop 1: Sharing a continuum with a desk reading and writing base

### Interface 1.1: `GET /api/v1/workspace` (modification upgrade)
- **Interface description**: extracts from the list of workstations visible to current staff, the number of statistics in each status card, the project dictionary and the standard price list on site. Support for `ETag` condition request to return `304 Not Modified`.
- **Permissible roles**: `worker`, `office`, `manager`

#### Request Headers / Params / Body
- **Request Headers**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `Authorization`  ⁇  `string`  ⁇  is `Bearer <sessionToken>` format, length `20..512`  ⁇
  `If-None-Match`  ⁇  `string`  ⁇  No  ⁇  Weak `ETag` value of last response returned, returned HTTP `304` empty response body  ⁇  when hit
  `X-Workspace-Role`  ⁇  `string`  ⁇  No `"worker" \| "office" \| "manager"` Pass `"worker"`  ⁇  only when employees switch to technician mode `canWork = true`
- **Path Params**: None
- **Query Params**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `statusFilter`  ⁇  `string`  ⁇  No `"all" \| "submitted" \| "needsInfo" \| "draft" \| "revision" \| "approved" \| "issued" \| "editing"` with the default `"all"`  ⁇
- **Request Body**: None

#### Response 200 (JSON Schema and full return example)
- **Response Headers**：`ETag: W/"ws-office-12-48-2026-11-27T01:15:00.000Z"`，`Cache-Control: private, no-cache`
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["schemaVersion", "serverTime", "staff", "summaryCounts", "cases", "projects", "priceCatalog"],
  "properties": {
    "schemaVersion": { "type": "integer", "const": 5 },
    "serverTime": { "type": "string" },
    "staff": {
      "type": "object",
      "additionalProperties": false,
      "required": ["userId", "staffCode", "name", "role", "canWork", "unreadNotificationCount"],
      "properties": {
        "userId": { "type": "string" },
        "staffCode": { "type": "string" },
        "name": { "type": "string" },
        "role": { "type": "string", "enum": ["worker", "office", "manager"] },
        "canWork": { "type": "boolean" },
        "unreadNotificationCount": { "type": "integer", "minimum": 0 }
      }
    },
    "summaryCounts": {
      "type": "object",
      "additionalProperties": false,
      "required": ["submitted", "revision", "draft", "needsInfo", "approvedPendingIssue"],
      "properties": {
        "submitted": { "type": "integer", "minimum": 0 },
        "revision": { "type": "integer", "minimum": 0 },
        "draft": { "type": "integer", "minimum": 0 },
        "needsInfo": { "type": "integer", "minimum": 0 },
        "approvedPendingIssue": { "type": "integer", "minimum": 0 }
      }
    },
    "cases": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "id", "entryNo", "serviceNo", "ref", "invoiceRef", "rev", "source", "status",
          "serverVersion", "date", "address", "tower", "floor", "flat", "customer",
          "technician", "itemSummary", "itemCount", "photoCount", "unresolvedFeedbackCount",
          "quoteApprovalRequired", "updatedAt", "ballState"
        ],
        "properties": {
          "id": { "type": "string" },
          "entryNo": { "type": "string" },
          "serviceNo": { "type": "string" },
          "ref": { "type": "string" },
          "invoiceRef": { "type": "string" },
          "rev": { "type": "integer", "minimum": 0 },
          "source": { "type": "string", "enum": ["worker", "office"] },
          "status": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CaseStatus" },
          "serverVersion": { "type": "integer", "minimum": 0 },
          "date": { "type": "string" },
          "address": { "type": "string" },
          "tower": { "type": "string" },
          "floor": { "type": "string" },
          "flat": { "type": "string" },
          "customer": { "type": "string" },
          "technician": { "type": "string" },
          "itemSummary": { "type": "string" },
          "itemCount": { "type": "integer", "minimum": 0 },
          "photoCount": { "type": "integer", "minimum": 0 },
          "unresolvedFeedbackCount": { "type": "integer", "minimum": 0 },
          "quoteApprovalRequired": { "type": "boolean" },
          "updatedAt": { "type": "string" },
          "ballState": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/BallState" }
        }
      }
    },
    "projects": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["id", "code", "name", "property", "contractRef", "coverage", "coverageNotes", "brand", "itemTerms", "previousCodes", "active"],
        "properties": {
          "id": { "type": "string" },
          "code": { "type": "string" },
          "name": { "type": "string" },
          "property": { "type": "string" },
          "contractRef": { "type": "string" },
          "coverage": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CoverageMode" },
          "coverageNotes": { "type": "string" },
          "brand": { "type": "string" },
          "itemTerms": { "type": "string" },
          "previousCodes": { "type": "array", "items": { "type": "string" } },
          "active": { "type": "boolean" }
        }
      }
    },
    "priceCatalog": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["preset", "category", "titleZh", "titleEn", "unit", "defaultUnitPrice", "allowWorkerCustomPrice", "autoApproveMaxQty", "active"],
        "properties": {
          "preset": { "type": "integer", "minimum": 0, "maximum": 14 },
          "category": { "type": "string", "enum": ["inspect", "replace", "purchase", "clean", "other"] },
          "titleZh": { "type": "string" },
          "titleEn": { "type": "string" },
          "unit": { "type": "string" },
          "defaultUnitPrice": { "type": "string", "pattern": "^\\d{1,9}(\\.\\d{1,2})?$" },
          "allowWorkerCustomPrice": { "type": "boolean" },
          "autoApproveMaxQty": { "type": "integer", "minimum": 1, "maximum": 10000 },
          "active": { "type": "boolean" }
        }
      }
    }
  }
}
```
- **Response 200 complete returns example**:
```json
{
  "schemaVersion": 5,
  "serverTime": "2026-11-27T06:30:00.000Z",
  "staff": {
    "userId": "a1b2c3d4-1111-4222-8333-444455556666",
    "staffCode": "O001",
    "name": "陳美玲",
    "role": "office",
    "canWork": false,
    "unreadNotificationCount": 3
  },
  "summaryCounts": {
    "submitted": 4,
    "revision": 1,
    "draft": 2,
    "needsInfo": 3,
    "approvedPendingIssue": 2
  },
  "cases": [
    {
      "id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
      "entryNo": "CT-MNA-0128",
      "serviceNo": "CT-MNA-0128",
      "ref": "",
      "invoiceRef": "",
      "rev": 0,
      "source": "worker",
      "status": "submitted",
      "serverVersion": 2,
      "date": "2026-11-27",
      "address": "嘉享灣",
      "tower": "2座",
      "floor": "18",
      "flat": "B",
      "customer": "嘉享灣物業服務處",
      "technician": "楊師傅",
      "itemSummary": "清洗室內機去水泵及水盤 × 2",
      "itemCount": 1,
      "photoCount": 2,
      "unresolvedFeedbackCount": 0,
      "quoteApprovalRequired": false,
      "updatedAt": "2026-11-27T01:20:00.000Z",
      "ballState": {
        "ballOwnerRole": "office",
        "ballOwnerUserId": null,
        "ballOwnerName": "維修部",
        "stageLabel": "待維修部覆核",
        "stageEnteredAt": "2026-11-27T01:20:00.000Z",
        "waitingMinutes": 310,
        "nextActionCode": "reviewCase",
        "nextActionLabel": "請維修部開啟覆核並確認或退回"
      }
    }
  ],
  "projects": [
    {
      "id": "8e1c2f90-2222-4333-9444-555566667777",
      "code": "KHW-2026",
      "name": "嘉享灣年度冷氣保養",
      "property": "嘉享灣",
      "contractRef": "CT-MAINT-2026-09",
      "coverage": "contract",
      "coverageNotes": "包人工檢查，零件另議",
      "brand": "Daikin",
      "itemTerms": "30天月結",
      "previousCodes": ["KHW-2025"],
      "active": true
    }
  ],
  "priceCatalog": [
    {
      "preset": 8,
      "category": "clean",
      "titleZh": "清洗室內機去水泵及水盤",
      "titleEn": "Clean indoor pump and drain pan",
      "unit": "部",
      "defaultUnitPrice": "650.00",
      "allowWorkerCustomPrice": false,
      "autoApproveMaxQty": 10,
      "active": true
    }
  ]
}
```

#### Error Codes
| HTTP status code| Business Error Code `errorCode`| Front-end tip `message`| Trigger Condition|
|---|---|---|---|
| `401` | `UNAUTHORIZED` | `Registration expired, please re-entry. `| Missing or invalid `Authorization` token, or employee disabled|
| `400` | `INVALID_QUERY_PARAMS` | `The filter condition format is incorrect. `| `statusFilter` is not within the enumerator range.|
| `503` | `SERVICE_UNAVAILABLE` | `The system is busy for the time being. Please try again later. `| Database connection timed out|

---

### Interface 1.2: `POST /api/v1/cases` (modification upgrade)
- **Interface description**: Creates a draft on-site service list (`worker` created with initial `editing`) or a self-build draft office (`office` / `manager` created with initial `draft`). Creates the distribution of `CT-MNA-XXXX` numbers, initial `serverVersion = 0`, through `clientId` to support retrying of offline and weak webs, etc.
- **Permissible roles**: `worker`, `office`, `manager`

#### Request Headers / Params / Body
- **Request Headers**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `Authorization` `string`  ⁇  `Bearer <sessionToken>`  ⁇
  ⁇ `Origin` ⁇ `string` ⁇  is  ⁇ The service `BETTER_AUTH_URL` co-domain name must be accurately matched
  `Content-Type`  ⁇  `string`  ⁇  is  ⁇  fixed `application/json`  ⁇
  `X-Workspace-Role`  ⁇  `string`  ⁇  `"worker" \| "office" \| "manager"`  ⁇
- **Path Params**: None
- **Query Params**: None
- **Request Body Field Details**:
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `clientId`  ⁇  `string`  ⁇  is  ⁇  lowercase UUID v4, pre-generated by the client for retesting locking, etc.
  `date`  ⁇  `string`  ⁇  is `YYYY-MM-DD` valid date
  `customerType`  ⁇  `string`  ⁇  is `"property" \| "owner"`
  `address`  ⁇  `string`  ⁇  No  ⁇  string, length `0..500`, default `""`  ⁇
  `tower`  ⁇  `string`  ⁇  No  ⁇  string, length `0..100`, default `""`  ⁇
  `floor`  ⁇  `string`  ⁇  No  ⁇  string, length `0..100`, default `""`  ⁇
  `flat`  ⁇  `string`  ⁇  No  ⁇  string, length `0..100`, default `""`  ⁇
  `customer`  ⁇  `string`  ⁇  No  ⁇  string, length `0..300`, default `""`  ⁇
  `contact`  ⁇  `string`  ⁇  No  ⁇  string, length `0..200`, default `""`  ⁇
  `occupant`  ⁇  `string`  ⁇  No  ⁇  string, length `0..200`, default `""`  ⁇
  `phone`  ⁇  `string`  ⁇  No  ⁇  string, length `0..64`, default `""`  ⁇
  `projectId`  ⁇  `string \| null`  ⁇  `office` / `manager` is valid UUID v4; `worker` must pass `null`
  `projectCode`  ⁇  `string`  ⁇  No `office` / `manager` valid project number only, length `0..40`; `worker` must pass `""`
- **Request Body JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["clientId", "date", "customerType"],
  "properties": {
    "clientId": { "type": "string", "pattern": "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$" },
    "date": { "type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$" },
    "customerType": { "type": "string", "enum": ["property", "owner"] },
    "address": { "type": "string", "maxLength": 500 },
    "tower": { "type": "string", "maxLength": 100 },
    "floor": { "type": "string", "maxLength": 100 },
    "flat": { "type": "string", "maxLength": 100 },
    "customer": { "type": "string", "maxLength": 300 },
    "contact": { "type": "string", "maxLength": 200 },
    "occupant": { "type": "string", "maxLength": 200 },
    "phone": { "type": "string", "maxLength": 64 },
    "projectId": { "type": ["string", "null"], "pattern": "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$" },
    "projectCode": { "type": "string", "maxLength": 40 }
  }
}
```

#### Response 200 (full return example with interface 1.3 `CaseDetail`)
- **Response JSON Schema**: fully consistent with `CaseDetail` Schema for interface `1.3 GET /api/v1/cases/{caseId}` (see interface `1.3`).
- **Response 200 complete returns example**:
```json
{
  "id": "9b2f7c10-3333-4444-8555-666677778888",
  "entryNo": "CT-MNA-0129",
  "serviceNo": "CT-MNA-0129",
  "ref": "",
  "invoiceRef": "",
  "rev": 0,
  "source": "worker",
  "status": "editing",
  "serverVersion": 0,
  "imported": false,
  "owner": "w001@staff.invalid",
  "ownerUserId": "f1e2d3c4-7777-4888-9999-000011112222",
  "technician": "楊師傅",
  "createdById": "f1e2d3c4-7777-4888-9999-000011112222",
  "createdByName": "楊師傅",
  "lastEditedById": null,
  "lastEditedByName": null,
  "lastConfirmedById": null,
  "lastConfirmedByName": null,
  "createdAt": "2026-11-27T06:35:00.000Z",
  "updatedAt": "2026-11-27T06:35:00.000Z",
  "submittedAt": null,
  "approvedAt": null,
  "issuedAt": null,
  "date": "2026-11-27",
  "customerType": "property",
  "address": "嘉享灣",
  "tower": "2座",
  "floor": "18",
  "flat": "B",
  "customer": "嘉享灣物業服務處",
  "contact": "張主任",
  "occupant": "",
  "phone": "+85223456789",
  "projectId": null,
  "projectCode": "",
  "projectName": "",
  "contractRef": "",
  "brand": "",
  "coverage": "unknown",
  "coverageNotes": "",
  "material": "",
  "notes": "",
  "startedAt": "",
  "completedAt": "",
  "timeConfirmed": {
    "startedAt": false,
    "completedAt": false
  },
  "serviceRemark1": "",
  "serviceRemark2": "",
  "serviceRemark3": "",
  "remark": "",
  "remarkTemplate": "",
  "paymentTerms": "",
  "invoiceDate": "",
  "discountAmount": null,
  "chargeAmount": null,
  "priceDrafts": null,
  "ledger": [],
  "items": [],
  "photos": [],
  "feedbackItems": [],
  "inPlaceCorrections": [],
  "fieldQuote": {
    "displayAmountToCustomer": true,
    "fieldQuoteTotal": "0.00",
    "quoteApprovalRequired": false,
    "quoteApprovalReasons": [],
    "quoteApprovalStatus": "notRequired",
    "approvedByName": null,
    "approvedAt": null,
    "signatureStatus": "unsigned",
    "signerName": null,
    "signerRole": null,
    "signedAt": null,
    "signatureAssetUrl": null
  },
  "ballState": {
    "ballOwnerRole": "worker",
    "ballOwnerUserId": "f1e2d3c4-7777-4888-9999-000011112222",
    "ballOwnerName": "楊師傅",
    "stageLabel": "現場草稿填寫中",
    "stageEnteredAt": "2026-11-27T06:35:00.000Z",
    "waitingMinutes": 0,
    "nextActionCode": "completeAndSubmit",
    "nextActionLabel": "請完成現場記錄並提交維修部"
  },
  "versionMeta": {
    "serviceRevisions": [],
    "confirmationRevisions": [],
    "issuedDocuments": []
  }
}
```

#### Error Codes
| HTTP status code| Business Error Code `errorCode`| Front-end tip `message`| Trigger Condition|
|---|---|---|---|
| `400` | `INVALID_CLIENT_ID` | `Target ID format is not valid. Please refresh and retry. `| `clientId` Unlawful UUID v4|
| `400` | `INVALID_PROJECT` | `Selected Project Code is invalid or disabled. `| `projectId` does not match `projectCode` or the project is disabled|
| `401` | `UNAUTHORIZED` | `Registration expired, please re-entry. `| Not login or session invalid|
| `403` | `FORBIDDEN_ORIGIN` | `The source of the request was not authorized. `| `Origin` header verification failed or `worker` entered business project fields|
| `404` | `CASE_NOT_FOUND` | `The mission record was not found. `| The incoming `clientId` has been occupied by other employees' accounts|

---

### Interface 1.3: `GET /api/v1/cases/{caseId}` (modification upgrade)
- **Interface description**: Get a single case full breakdown (`items[].price`, `discountAmount`, `chargeAmount`, `priceDrafts` returns `null` when the requester is `worker`). When the office carries `?markReviewOpened=true` access to the `submitted` case, the first audit opening of the audit was recorded without any incremental `serverVersion` for this round.
- **Permissible roles**: `worker` (cases created by oneself only), `office`, `manager`

#### Request Headers / Params / Body
- **Request Headers**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `Authorization` `string`  ⁇  `Bearer <sessionToken>`  ⁇
  `X-Workspace-Role`  ⁇  `string`  ⁇  `"worker" \| "office" \| "manager"`  ⁇
- **Path Params**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `caseId`  ⁇  `string`  ⁇  is  ⁇  lowercase UUID v4  ⁇
- **Query Params**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `markReviewOpened`  ⁇  `string`  ⁇  No `"true" \| "false"` with the default `"false"`  ⁇
- **Request Body**: None

#### Response 200 (`CaseDetail` complete JSON Schema and return example)
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://maintenance.chittat.hk/schemas/v1/case-detail.json",
  "type": "object",
  "additionalProperties": false,
  "required": [
    "id", "entryNo", "serviceNo", "ref", "invoiceRef", "rev", "source", "status",
    "serverVersion", "imported", "owner", "ownerUserId", "technician",
    "createdById", "createdByName", "lastEditedById", "lastEditedByName",
    "lastConfirmedById", "lastConfirmedByName", "createdAt", "updatedAt",
    "submittedAt", "approvedAt", "issuedAt", "date", "customerType",
    "address", "tower", "floor", "flat", "customer", "contact", "occupant", "phone",
    "projectId", "projectCode", "projectName", "contractRef", "brand",
    "coverage", "coverageNotes", "material", "notes", "startedAt", "completedAt",
    "timeConfirmed", "serviceRemark1", "serviceRemark2", "serviceRemark3",
    "remark", "remarkTemplate", "paymentTerms", "invoiceDate",
    "discountAmount", "chargeAmount", "priceDrafts", "ledger",
    "items", "photos", "feedbackItems", "inPlaceCorrections",
    "fieldQuote", "ballState", "versionMeta"
  ],
  "properties": {
    "id": { "type": "string" },
    "entryNo": { "type": "string" },
    "serviceNo": { "type": "string" },
    "ref": { "type": "string" },
    "invoiceRef": { "type": "string" },
    "rev": { "type": "integer", "minimum": 0 },
    "source": { "type": "string", "enum": ["worker", "office"] },
    "status": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CaseStatus" },
    "serverVersion": { "type": "integer", "minimum": 0 },
    "imported": { "type": "boolean" },
    "owner": { "type": "string" },
    "ownerUserId": { "type": "string" },
    "technician": { "type": "string" },
    "createdById": { "type": "string" },
    "createdByName": { "type": "string" },
    "lastEditedById": { "type": ["string", "null"] },
    "lastEditedByName": { "type": ["string", "null"] },
    "lastConfirmedById": { "type": ["string", "null"] },
    "lastConfirmedByName": { "type": ["string", "null"] },
    "createdAt": { "type": "string" },
    "updatedAt": { "type": "string" },
    "submittedAt": { "type": ["string", "null"] },
    "approvedAt": { "type": ["string", "null"] },
    "issuedAt": { "type": ["string", "null"] },
    "date": { "type": "string" },
    "customerType": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CustomerType" },
    "address": { "type": "string" },
    "tower": { "type": "string" },
    "floor": { "type": "string" },
    "flat": { "type": "string" },
    "customer": { "type": "string" },
    "contact": { "type": "string" },
    "occupant": { "type": "string" },
    "phone": { "type": "string" },
    "projectId": { "type": ["string", "null"] },
    "projectCode": { "type": "string" },
    "projectName": { "type": "string" },
    "contractRef": { "type": "string" },
    "brand": { "type": "string" },
    "coverage": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CoverageMode" },
    "coverageNotes": { "type": "string" },
    "material": { "type": "string" },
    "notes": { "type": "string" },
    "startedAt": { "type": "string" },
    "completedAt": { "type": "string" },
    "timeConfirmed": {
      "type": "object",
      "additionalProperties": false,
      "required": ["startedAt", "completedAt"],
      "properties": {
        "startedAt": { "type": "boolean" },
        "completedAt": { "type": "boolean" }
      }
    },
    "serviceRemark1": { "type": "string" },
    "serviceRemark2": { "type": "string" },
    "serviceRemark3": { "type": "string" },
    "remark": { "type": "string" },
    "remarkTemplate": { "type": "string" },
    "paymentTerms": { "type": "string" },
    "invoiceDate": { "type": "string" },
    "discountAmount": { "type": ["string", "null"] },
    "chargeAmount": { "type": ["string", "null"] },
    "priceDrafts": {
      "oneOf": [
        { "type": "null" },
        {
          "type": "object",
          "additionalProperties": { "type": "string", "maxLength": 50 }
        }
      ]
    },
    "ledger": {
      "type": "array",
      "maxItems": 200,
      "items": {
        "type": "array",
        "minItems": 33,
        "maxItems": 33,
        "items": { "type": "string", "maxLength": 500 }
      }
    },
    "items": {
      "type": "array",
      "maxItems": 50,
      "items": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/WorkItem" }
    },
    "photos": {
      "type": "array",
      "maxItems": 20,
      "items": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CasePhoto" }
    },
    "feedbackItems": {
      "type": "array",
      "items": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/FeedbackItem" }
    },
    "inPlaceCorrections": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["id", "fieldKey", "itemId", "workerOriginalValue", "officeFinalValue", "reasonCode", "correctedByName", "correctedAt"],
        "properties": {
          "id": { "type": "string" },
          "fieldKey": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/FieldKey" },
          "itemId": { "type": ["string", "null"] },
          "workerOriginalValue": { "type": "string" },
          "officeFinalValue": { "type": "string" },
          "reasonCode": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CorrectionReasonCode" },
          "correctedByName": { "type": "string" },
          "correctedAt": { "type": "string" }
        }
      }
    },
    "fieldQuote": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/FieldQuoteInfo" },
    "ballState": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/BallState" },
    "versionMeta": {
      "type": "object",
      "additionalProperties": false,
      "required": ["serviceRevisions", "confirmationRevisions", "issuedDocuments"],
      "properties": {
        "serviceRevisions": {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": ["rev", "at", "assetUrl"],
            "properties": {
              "rev": { "type": "integer", "minimum": 0 },
              "at": { "type": "string" },
              "assetUrl": { "type": ["string", "null"] }
            }
          }
        },
        "confirmationRevisions": {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": ["rev", "at", "confirmedByName"],
            "properties": {
              "rev": { "type": "integer", "minimum": 0 },
              "at": { "type": "string" },
              "confirmedByName": { "type": "string" }
            }
          }
        },
        "issuedDocuments": {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": ["kind", "rev", "fileName", "assetUrl", "generatedAt"],
            "properties": {
              "kind": { "type": "string", "enum": ["service", "confirmation", "quotation", "invoice"] },
              "rev": { "type": "integer", "minimum": 0 },
              "fileName": { "type": "string" },
              "assetUrl": { "type": "string" },
              "generatedAt": { "type": "string" }
            }
          }
        }
      }
    }
  }
}
```
- **Response 200 Full return example (office perspective)**:
```json
{
  "id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "entryNo": "CT-MNA-0128",
  "serviceNo": "CT-MNA-0128",
  "ref": "CT-MNA26-Q-S-042",
  "invoiceRef": "CT-MNA26-I-S-042",
  "rev": 0,
  "source": "worker",
  "status": "approved",
  "serverVersion": 5,
  "imported": false,
  "owner": "w001@staff.invalid",
  "ownerUserId": "f1e2d3c4-7777-4888-9999-000011112222",
  "technician": "楊師傅",
  "createdById": "f1e2d3c4-7777-4888-9999-000011112222",
  "createdByName": "楊師傅",
  "lastEditedById": "a1b2c3d4-1111-4222-8333-444455556666",
  "lastEditedByName": "陳美玲",
  "lastConfirmedById": "a1b2c3d4-1111-4222-8333-444455556666",
  "lastConfirmedByName": "陳美玲",
  "createdAt": "2026-11-27T01:00:00.000Z",
  "updatedAt": "2026-11-27T03:10:00.000Z",
  "submittedAt": "2026-11-27T01:20:00.000Z",
  "approvedAt": "2026-11-27T03:10:00.000Z",
  "issuedAt": null,
  "date": "2026-11-27",
  "customerType": "property",
  "address": "嘉享灣",
  "tower": "2座",
  "floor": "18",
  "flat": "B",
  "customer": "嘉享灣物業服務處",
  "contact": "張主任",
  "occupant": "陳先生",
  "phone": "+85223456789",
  "projectId": "8e1c2f90-2222-4333-9444-555566667777",
  "projectCode": "KHW-2026",
  "projectName": "嘉享灣年度冷氣保養",
  "contractRef": "CT-MAINT-2026-09",
  "brand": "Daikin",
  "coverage": "expired",
  "coverageNotes": "保養已屆滿，按單次工程收費",
  "material": "去水喉清潔劑 1 支",
  "notes": "室內機水盤淤塞，已拆洗水泵及試水正常。",
  "startedAt": "2026-11-27T09:05",
  "completedAt": "2026-11-27T09:50",
  "timeConfirmed": {
    "startedAt": true,
    "completedAt": true
  },
  "serviceRemark1": "現場測試去水暢順",
  "serviceRemark2": "",
  "serviceRemark3": "",
  "remark": "付款期：發票日起 30 天內",
  "remarkTemplate": "standard-30d",
  "paymentTerms": "30 Days",
  "invoiceDate": "2026-11-27",
  "discountAmount": "0.00",
  "chargeAmount": "1300.00",
  "priceDrafts": {},
  "ledger": [],
  "items": [
    {
      "id": "item-01",
      "preset": 8,
      "description": "清洗室內機去水泵及水盤",
      "model": "FXAQ25PVE",
      "brand": "Daikin",
      "unit": "部",
      "reference": "",
      "qty": 2,
      "referenceUnitPrice": "650.00",
      "referenceSubtotal": "1300.00",
      "price": "650.00"
    }
  ],
  "photos": [
    {
      "id": "photo-01",
      "assetKey": "cases/3fa85f64-5717-4562-b3fc-2c963f66afa6/a9f011.jpg",
      "sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      "name": "indoor_plate.jpg",
      "caption": "室內機銘牌及清洗後水盤",
      "url": "/api/assets/cases%2F3fa85f64-5717-4562-b3fc-2c963f66afa6%2Fa9f011.jpg",
      "capturedAt": "2026-11-27T01:12:00.000Z"
    }
  ],
  "feedbackItems": [],
  "inPlaceCorrections": [
    {
      "id": "c7a12345-8888-4999-a000-111122223333",
      "fieldKey": "model",
      "itemId": "item-01",
      "workerOriginalValue": "",
      "officeFinalValue": "FXAQ25PVE",
      "reasonCode": "inferredFromPhoto",
      "correctedByName": "陳美玲",
      "correctedAt": "2026-11-27T03:10:00.000Z"
    }
  ],
  "fieldQuote": {
    "displayAmountToCustomer": true,
    "fieldQuoteTotal": "1300.00",
    "quoteApprovalRequired": false,
    "quoteApprovalReasons": [],
    "quoteApprovalStatus": "notRequired",
    "approvedByName": null,
    "approvedAt": null,
    "signatureStatus": "signed",
    "signerName": "張國榮",
    "signerRole": "propertyStaff",
    "signedAt": "2026-11-27T01:18:00.000Z",
    "signatureAssetUrl": "/api/assets/cases%2F3fa85f64-5717-4562-b3fc-2c963f66afa6%2Fsig01.png"
  },
  "ballState": {
    "ballOwnerRole": "office",
    "ballOwnerUserId": "a1b2c3d4-1111-4222-8333-444455556666",
    "ballOwnerName": "陳美玲",
    "stageLabel": "已確認 · 待簽發單據",
    "stageEnteredAt": "2026-11-27T03:10:00.000Z",
    "waitingMinutes": 200,
    "nextActionCode": "issueDocuments",
    "nextActionLabel": "請生成正式報價單或發票 PDF"
  },
  "versionMeta": {
    "serviceRevisions": [
      {
        "rev": 0,
        "at": "2026-11-27T01:20:00.000Z",
        "assetUrl": null
      }
    ],
    "confirmationRevisions": [
      {
        "rev": 0,
        "at": "2026-11-27T03:10:00.000Z",
        "confirmedByName": "陳美玲"
      }
    ],
    "issuedDocuments": []
  }
}
```

#### Error Codes
| HTTP status code| Business Error Code `errorCode`| Front-end tip `message`| Trigger Condition|
|---|---|---|---|
| `400` | `INVALID_CASE_ID` | `The task number format is incorrect. `| `caseId` Unlawful UUID v4|
| `401` | `UNAUTHORIZED` | `Registration expired, please re-entry. `| Unlogged in or invalid token|
| `404` | `CASE_NOT_FOUND` | `No such task can be found or you do not have the right to look. ' `| Case does not exist, has been moved to a wastebin, or `worker` visits|

---

## Function closed ring 2: Field-level structured back-up modification and technician-to-man jump fix

### Interface 2.1: `POST /api/v1/cases/{caseId}/return` (Additional split)
- **Interface description**: the Office submits a structured return list of `1..20` entries at the audit stage by specific fields (support for the attachment of `itemId` or live `photoId`), at the atomic level changing the status of the case to `needsInfo` and updating the `ballState` to the original technician and triggering the transfer.
- **Permissible roles**: `office`, `manager`

#### Request Headers / Params / Body
- **Request Headers**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `Authorization` `string`  ⁇  `Bearer <sessionToken>`  ⁇
  `Origin`  ⁇  `string`  ⁇  is co-proved
  `Content-Type` `string`  ⁇  `application/json`  ⁇
  `X-Idempotency-Key`  ⁇  `string`  ⁇  No  ⁇  lowercase UUID v4, avoid re-clicking back to modify  ⁇
- **Path Params**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `caseId`  ⁇  `string`  ⁇  is  ⁇  lowercase UUID v4  ⁇
- **Query Params**: None
- **Request Body Field Details**:
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `serverVersion`  ⁇  `integer`  ⁇  is  ⁇  integer `>= 0` and must be equal to the current case `serverVersion`  ⁇
  `items`  ⁇  `array<object>`  ⁇  is  ⁇  array length `1..20`  ⁇
  `items[].fieldKey`  ⁇  `string`  ⁇   ⁇   ⁇  must belong to the field count (see below Schema) which allows the return of the modified field
  `items[].itemId`  ⁇  `string \| null`  ⁇  is  ⁇  when `fieldKey` is `preset \| description \| model \| brand \| qty \| unit \| reference` must be empty and present in the `items` case; Non-detailed field fixed pass `null`  ⁇
  `items[].photoId`  ⁇  `string \| null`  ⁇  is `id` when retrofitting specific photo, otherwise `null`  ⁇
  `items[].reasonCode`  ⁇  `string`  ⁇  is `ReturnReasonCode` (9 Class)  ⁇
  `items[].instruction`  ⁇  `string`  ⁇  is  ⁇  go to the end blank after `1..500` char
- **Request Body JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["serverVersion", "items"],
  "properties": {
    "serverVersion": { "type": "integer", "minimum": 0 },
    "items": {
      "type": "array",
      "minItems": 1,
      "maxItems": 20,
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["fieldKey", "itemId", "photoId", "reasonCode", "instruction"],
        "properties": {
          "fieldKey": {
            "type": "string",
            "enum": [
              "date", "address", "tower", "floor", "flat", "customerType", "customer",
              "contact", "occupant", "phone", "brand", "material", "notes",
              "startedAt", "completedAt", "serviceRemark1", "serviceRemark2", "serviceRemark3",
              "items", "preset", "description", "model", "qty", "unit", "reference",
              "photos", "customerSignature"
            ]
          },
          "itemId": { "type": ["string", "null"], "maxLength": 100 },
          "photoId": { "type": ["string", "null"], "maxLength": 100 },
          "reasonCode": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/ReturnReasonCode" },
          "instruction": { "type": "string", "minLength": 1, "maxLength": 500 }
        }
      }
    }
  }
}
```

#### Response 200 (JSON Schema and full return example)
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["caseId", "serviceNo", "status", "serverVersion", "updatedAt", "ballState", "feedbackItems", "notificationQueued"],
  "properties": {
    "caseId": { "type": "string" },
    "serviceNo": { "type": "string" },
    "status": { "type": "string", "const": "needsInfo" },
    "serverVersion": { "type": "integer", "minimum": 1 },
    "updatedAt": { "type": "string" },
    "ballState": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/BallState" },
    "feedbackItems": {
      "type": "array",
      "items": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/FeedbackItem" }
    },
    "notificationQueued": { "type": "boolean" }
  }
}
```
- **Response 200 complete returns example**:
```json
{
  "caseId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "serviceNo": "CT-MNA-0128",
  "status": "needsInfo",
  "serverVersion": 3,
  "updatedAt": "2026-11-27T02:05:00.000Z",
  "ballState": {
    "ballOwnerRole": "worker",
    "ballOwnerUserId": "f1e2d3c4-7777-4888-9999-000011112222",
    "ballOwnerName": "楊師傅",
    "stageLabel": "待師傅補充資料（2 項）",
    "stageEnteredAt": "2026-11-27T02:05:00.000Z",
    "waitingMinutes": 0,
    "nextActionCode": "fixReturnedFields",
    "nextActionLabel": "請按標註修改 2 個欄位並重新提交"
  },
  "feedbackItems": [
    {
      "id": "d1111111-2222-4333-8444-555566667777",
      "submissionRound": 1,
      "fieldKey": "photos",
      "itemId": null,
      "photoId": "photo-01",
      "reasonCode": "blurryPhoto",
      "instruction": "室外機銘牌相片反光看不清型號，請補拍一張清晰近照。",
      "createdByName": "陳美玲",
      "createdAt": "2026-11-27T02:05:00.000Z",
      "addressed": false,
      "workerReply": "",
      "resolved": false,
      "resolvedAt": null
    },
    {
      "id": "d2222222-2222-4333-8444-555566667777",
      "submissionRound": 1,
      "fieldKey": "completedAt",
      "itemId": null,
      "photoId": null,
      "reasonCode": "timeDiscrepancy",
      "instruction": "完工時間早於開工時間，請核實現場實際完工時刻。",
      "createdByName": "陳美玲",
      "createdAt": "2026-11-27T02:05:00.000Z",
      "addressed": false,
      "workerReply": "",
      "resolved": false,
      "resolvedAt": null
    }
  ],
  "notificationQueued": true
}
```

#### Error Codes
| HTTP status code| Business Error Code `errorCode`| Front-end tip `message`| Trigger Condition|
|---|---|---|---|
| `400` | `INVALID_RETURN_ITEMS` | `Please indicate at least one specific return column and description. ' `| `items` is empty, fine field leak valid `itemId` or `instruction`|
| `403` | `FORBIDDEN_ROLE_OR_STATUS` | `The current status of the mission does not allow for a return modification operation. `| Callee `worker` or case state does not belong to `submitted` / `draft`|
| `409` | `VERSION_CONFLICT` | `The case has been updated by others, please try again. `| `serverVersion` does not match the service|

---

### Interface 2.2: `POST /api/v1/cases/{caseId}/submit` (New Split)
- **Interface description**: The technician submits the first on-site records (`editing -> submitted`) or restores all modified fields and resubmitted them (`needsInfo -> submitted`). Freezing `service` version of the current round, recalculating `ballState` for approval by the office.
- **Permissive role**: `worker` (cases created by oneself only or authorized person to enable `X-Workspace-Role: worker`)

#### Request Headers / Params / Body
- **Request Headers**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `Authorization` `string`  ⁇  `Bearer <sessionToken>`  ⁇
  `Origin`  ⁇  `string`  ⁇  is co-proved
  `Content-Type` `string`  ⁇  `application/json`  ⁇
  `X-Workspace-Role` `string` No `"worker"`
  `X-Idempotency-Key`  ⁇  `string`  ⁇  No UUID v4  ⁇
- **Path Params**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `caseId`  ⁇  `string`  ⁇  is  ⁇  lowercase UUID v4  ⁇
- **Query Params**: None
- **Request Body Field Details**:
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `serverVersion`  ⁇  `integer`  ⁇  is  ⁇  integer `>= 0`, optimistic lock check
  `resolutions`  ⁇  `array<object>`  ⁇  is the first submission of an empty array `[]`; `needsInfo` must overwrite all unresolved `feedbackItem.id`  ⁇  when resubmitted
  `resolutions[].feedbackId`  ⁇  `string`  ⁇  UUID v4  ⁇  for Unsolved Return of Modified Items
  `resolutions[].workerReply`  ⁇  `string`  ⁇  is a supplementary description of the technician, length `0..500`; If target field values remain unchanged, the length must be `>= 2`  ⁇
- **Request Body JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["serverVersion", "resolutions"],
  "properties": {
    "serverVersion": { "type": "integer", "minimum": 0 },
    "resolutions": {
      "type": "array",
      "maxItems": 50,
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["feedbackId", "workerReply"],
        "properties": {
          "feedbackId": { "type": "string", "pattern": "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$" },
          "workerReply": { "type": "string", "maxLength": 500 }
        }
      }
    }
  }
}
```

#### Response 200 (JSON Schema and full return example)
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": [
    "caseId", "serviceNo", "status", "serverVersion", "submissionRound",
    "submittedAt", "ballState", "fieldQuote", "surveyPrompt"
  ],
  "properties": {
    "caseId": { "type": "string" },
    "serviceNo": { "type": "string" },
    "status": { "type": "string", "const": "submitted" },
    "serverVersion": { "type": "integer", "minimum": 1 },
    "submissionRound": { "type": "integer", "minimum": 1 },
    "submittedAt": { "type": "string" },
    "ballState": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/BallState" },
    "fieldQuote": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/FieldQuoteInfo" },
    "surveyPrompt": {
      "type": "object",
      "additionalProperties": false,
      "required": ["shouldPrompt", "caseVersion"],
      "properties": {
        "shouldPrompt": { "type": "boolean" },
        "caseVersion": { "type": "integer", "minimum": 1 }
      }
    }
  }
}
```
- **Response 200 complete returns example**:
```json
{
  "caseId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "serviceNo": "CT-MNA-0128",
  "status": "submitted",
  "serverVersion": 4,
  "submissionRound": 2,
  "submittedAt": "2026-11-27T02:42:00.000Z",
  "ballState": {
    "ballOwnerRole": "office",
    "ballOwnerUserId": null,
    "ballOwnerName": "維修部",
    "stageLabel": "已補交 · 待維修部覆核",
    "stageEnteredAt": "2026-11-27T02:42:00.000Z",
    "waitingMinutes": 0,
    "nextActionCode": "reviewCase",
    "nextActionLabel": "請維修部核對師傅補交內容"
  },
  "fieldQuote": {
    "displayAmountToCustomer": true,
    "fieldQuoteTotal": "1300.00",
    "quoteApprovalRequired": false,
    "quoteApprovalReasons": [],
    "quoteApprovalStatus": "notRequired",
    "approvedByName": null,
    "approvedAt": null,
    "signatureStatus": "signed",
    "signerName": "張國榮",
    "signerRole": "propertyStaff",
    "signedAt": "2026-11-27T01:18:00.000Z",
    "signatureAssetUrl": "/api/assets/cases%2F3fa85f64-5717-4562-b3fc-2c963f66afa6%2Fsig01.png"
  },
  "surveyPrompt": {
    "shouldPrompt": true,
    "caseVersion": 4
  }
}
```

#### Error Codes
| HTTP status code| Business Error Code `errorCode`| Front-end tip `message`| Trigger Condition|
|---|---|---|---|
| `400` | `MISSING_REQUIRED_FIELDS` | `Please check the red mark items if the required field is not completed. `| Missing date/ address/client/telephone/worktime confirmation/valid detail/photography/ description, `details.invalidFields` returns specific missing items|
| `400` | `UNRESOLVED_FEEDBACK_ITEMS` | `There has been a return of the modified entries that were not processed or additional statements have not been completed. `| Not all responses to unresolved `feedbackItems` in `needsInfo` state|
| `400` | `SIGNATURE_VOIDED_REQUIRES_RESIGN` | `Work details have been changed, please ask the client to re-sign or clear old signatures. ' `| Original signature changed to `voidedByEdit` due to detail but not yet processed|
| `403` | `FORBIDDEN_ROLE_OR_STATUS` | `Only the maintenance staff responsible for the order may submit the draft or return the modification. `| Not in person or in state `editing` / `needsInfo`|
| `409` | `VERSION_CONFLICT` | `The case has been updated, please try again. `| `serverVersion` does not match|


---

## Function closed ring 3: Level 3 permissions to modify tracer in situ, exemption from notification and confirmation

### Interface 3.1: `PATCH /api/v1/cases/{caseId}` (modification upgrade)
- **Interface description**: Save case changes by role-implementing three-tier field power matrix. `worker` only edits L0 (other than signature binary) and L1 fields; `office` / `manager` in the case created by the technician (`source = "worker"`) strictly forbids the modification of L0 field (`startedAt`, `completedAt`, photo list additions and deletions, customer signature) to allow for the local amendment of L1 field and the completion of `correctionReasons` and the free editing of L2 business field. Responds to the latest local correction of the `pendingCorrections` from the late submission of a snapshot by the technician in real time.
- **Permissive role**: `worker` (limited to my `editing`/`needsInfo`), `office`, `manager` (limited to `submitted`/`draft`/`revision`)

#### Request Headers / Params / Body
- **Request Headers**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `Authorization` `string`  ⁇  `Bearer <sessionToken>`  ⁇
  `Origin`  ⁇  `string`  ⁇  is co-proved
  `Content-Type` `string`  ⁇  `application/json`  ⁇
  `X-Workspace-Role`  ⁇  `string`  ⁇  `"worker" \| "office" \| "manager"`  ⁇
  `X-Idempotency-Key`  ⁇  `string`  ⁇  No UUID v4  ⁇
- **Path Params**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `caseId`  ⁇  `string`  ⁇  is  ⁇  lowercase UUID v4  ⁇
- **Query Params**: None
- **Request Body Field Details**:
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `serverVersion`  ⁇  `integer`  ⁇  is  ⁇  integer `>= 0` and must be equal to the current case `serverVersion`  ⁇
  ⁇ `fields` ⁇ `object` ⁇  is the subset of values of the changed field (allowing any valid field containing the sum of Schema below; Roles not entitled to change return `403` immediately if they appear
  `fields.date`  ⁇  `string`  ⁇  No  ⁇  L1 field, `YYYY-MM-DD`  ⁇
  `fields.address`  ⁇  `string`  ⁇  No  ⁇  L1 field, length `0..500`  ⁇
  `fields.tower`  ⁇  `string`  ⁇  No  ⁇  L1 field, length `0..100`  ⁇
  `fields.floor`  ⁇  `string`  ⁇  No  ⁇  L1 field, length `0..100`  ⁇
  `fields.flat`  ⁇  `string`  ⁇  No  ⁇  L1 field, length `0..100`  ⁇
  `fields.customerType`  ⁇  `string`  ⁇  No  ⁇  L1 field, `"property" \| "owner"`  ⁇
  `fields.customer`  ⁇  `string`  ⁇  No  ⁇  L1 field, length `0..300`  ⁇
  `fields.contact`  ⁇  `string`  ⁇  No  ⁇  L1 field, length `0..200`  ⁇
  `fields.occupant`  ⁇  `string`  ⁇  No  ⁇  L1 field, length `0..200`  ⁇
  `fields.phone`  ⁇  `string`  ⁇  No  ⁇  L1 field, length `0..64`  ⁇
  `fields.brand`  ⁇  `string`  ⁇  No  ⁇  L1 field, length `0..200`  ⁇
  `fields.material`  ⁇  `string`  ⁇  No  ⁇  L1 field, length `0..2000`  ⁇
  `fields.notes`  ⁇  `string`  ⁇  No  ⁇  L1 field, length `0..4000`  ⁇
  `fields.serviceRemark1`  ⁇  `string`  ⁇  No  ⁇  L1 field, length `0..1000`  ⁇
  `fields.serviceRemark2`  ⁇  `string`  ⁇  No  ⁇  L1 field, length `0..1000`  ⁇
  `fields.serviceRemark3`  ⁇  `string`  ⁇  No  ⁇  L1 field, length `0..1000`  ⁇
  `fields.startedAt`  ⁇  `string`  ⁇  No  ⁇  L0 field (`worker` or `source = "office"` only), `""` or `YYYY-MM-DDTHH:mm`  ⁇
  `fields.completedAt`  ⁇  `string`  ⁇  No  ⁇  L0 field (`worker` or `source = "office"` only), `""` or `YYYY-MM-DDTHH:mm`  ⁇
  `fields.timeConfirmed`  ⁇  `object`  ⁇  No  ⁇  L0 field (`worker` written only), with boolean values `startedAt` and `completedAt`  ⁇
  `fields.items`  ⁇  `array<object>`  ⁇  No `0..50` length; `worker` when `worker` is submitted `price` must be `null`, `office` / `manager` to fill in L1 detail properties with L2 `price`  ⁇
  `fields.photos`  ⁇  `array<object>`  ⁇  No `0..20` length; Prohibits the addition or deletion of `assetKey` (reparable `caption` only)  ⁇  when `source = "worker"` is called by `office` / `manager`
  ⁇ `fields.projectId` ⁇ `string \| null` ⁇ No  ⁇ L2 field (`office` / `manager` only written), UUID v4 or `null` ⁇
  `fields.projectCode`  ⁇  `string`  ⁇  No  ⁇  L2 field (`office` / `manager` only written), length `0..40`  ⁇
  `fields.projectName`  ⁇  `string`  ⁇  No  ⁇  L2 field (`office` / `manager` only written), length `0..200`  ⁇
  `fields.contractRef`  ⁇  `string`  ⁇  No  ⁇  L2 field (`office` / `manager` only written), length `0..200`  ⁇
  `fields.coverage`  ⁇  `string`  ⁇  No  ⁇  L2 field (`office` / `manager` only written) with a list of `CoverageMode`  ⁇
  `fields.coverageNotes`  ⁇  `string`  ⁇  No  ⁇  L2 field (`office` / `manager` only written), length `0..2000`  ⁇
  `fields.remark`  ⁇  `string`  ⁇  No  ⁇  L2 field (`office` / `manager` only written), length `0..4000`  ⁇
  `fields.remarkTemplate`  ⁇  `string`  ⁇  No  ⁇  L2 field (`office` / `manager` only written), length `0..100`  ⁇
  `fields.paymentTerms`  ⁇  `string`  ⁇  No  ⁇  L2 field (`office` / `manager` only written), length `0..200`  ⁇
  `fields.invoiceDate`  ⁇  `string`  ⁇  No  ⁇  L2 field (`office` / `manager` only written), `""` or `YYYY-MM-DD`  ⁇
  `fields.invoiceRef`  ⁇  `string`  ⁇  No  ⁇  L2 field (`office` / `manager` only written), length `0..64`  ⁇
  `fields.discountAmount`  ⁇  `string`  ⁇  No  ⁇  L2 fields (`office` / `manager` only written) and regular `^\d{0,9}(\.\d{0,2})?$`  ⁇
  `fields.chargeAmount`  ⁇  `string`  ⁇  No  ⁇  L2 fields (`office` / `manager` only written) and regular `^\d{0,9}(\.\d{0,2})?$`  ⁇
  `fields.priceDrafts`  ⁇  `object`  ⁇  No  ⁇  L2 field (`office` / `manager` only written), key `itemId` with value `0..50` string length
  `fields.ledger`  ⁇  `array<array<string>>`  ⁇  No  ⁇  L2 field (`office` / `manager` written only), `0..200` row, fixed `33` column string per row
  `correctionReasons`  ⁇  `array<object>`  ⁇  No  ⁇  List of reasons attached by the office to the L1 field modified locally, length `0..50`  ⁇
  ⁇ `correctionReasons[].fieldKey` ⁇ `string` ⁇  is a modified L1`FieldKey` ⁇
  `correctionReasons[].itemId`  ⁇  `string \| null`  ⁇  is  ⁇  line ID or `null`  ⁇
  `correctionReasons[].reasonCode`  ⁇  `string`  ⁇  is `CorrectionReasonCode`
- **Request Body JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://maintenance.chittat.hk/schemas/v1/case-patch-body.json",
  "type": "object",
  "additionalProperties": false,
  "required": ["serverVersion", "fields"],
  "properties": {
    "serverVersion": { "type": "integer", "minimum": 0 },
    "fields": {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "date": { "type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$" },
        "address": { "type": "string", "maxLength": 500 },
        "tower": { "type": "string", "maxLength": 100 },
        "floor": { "type": "string", "maxLength": 100 },
        "flat": { "type": "string", "maxLength": 100 },
        "customerType": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CustomerType" },
        "customer": { "type": "string", "maxLength": 300 },
        "contact": { "type": "string", "maxLength": 200 },
        "occupant": { "type": "string", "maxLength": 200 },
        "phone": { "type": "string", "maxLength": 64 },
        "brand": { "type": "string", "maxLength": 200 },
        "material": { "type": "string", "maxLength": 2000 },
        "notes": { "type": "string", "maxLength": 4000 },
        "serviceRemark1": { "type": "string", "maxLength": 1000 },
        "serviceRemark2": { "type": "string", "maxLength": 1000 },
        "serviceRemark3": { "type": "string", "maxLength": 1000 },
        "startedAt": { "type": "string", "pattern": "^$|^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}$" },
        "completedAt": { "type": "string", "pattern": "^$|^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}$" },
        "timeConfirmed": {
          "type": "object",
          "additionalProperties": false,
          "required": ["startedAt", "completedAt"],
          "properties": {
            "startedAt": { "type": "boolean" },
            "completedAt": { "type": "boolean" }
          }
        },
        "items": {
          "type": "array",
          "maxItems": 50,
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": ["id", "preset", "description", "model", "brand", "unit", "reference", "qty", "customReferenceUnitPrice", "price"],
            "properties": {
              "id": { "type": "string", "minLength": 1, "maxLength": 100 },
              "preset": { "type": "integer", "minimum": 0, "maximum": 14 },
              "description": { "type": "string", "maxLength": 4000 },
              "model": { "type": "string", "maxLength": 400 },
              "brand": { "type": "string", "maxLength": 400 },
              "unit": { "type": "string", "maxLength": 64 },
              "reference": { "type": "string", "maxLength": 400 },
              "qty": { "type": "integer", "minimum": 0, "maximum": 10000 },
              "customReferenceUnitPrice": {
                "oneOf": [
                  { "type": "null" },
                  { "type": "string", "pattern": "^\\d{1,9}(\\.\\d{1,2})?$" }
                ]
              },
              "price": {
                "oneOf": [
                  { "type": "null" },
                  { "type": "string", "pattern": "^$|^\\d{1,9}(\\.\\d{1,2})?$" }
                ]
              }
            }
          }
        },
        "photos": {
          "type": "array",
          "maxItems": 20,
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": ["id", "assetKey", "name", "caption"],
            "properties": {
              "id": { "type": "string", "minLength": 1, "maxLength": 100 },
              "assetKey": { "type": "string", "minLength": 1, "maxLength": 255 },
              "name": { "type": "string", "minLength": 1, "maxLength": 255 },
              "caption": { "type": "string", "maxLength": 1000 }
            }
          }
        },
        "projectId": { "type": ["string", "null"] },
        "projectCode": { "type": "string", "maxLength": 40 },
        "projectName": { "type": "string", "maxLength": 200 },
        "contractRef": { "type": "string", "maxLength": 200 },
        "coverage": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CoverageMode" },
        "coverageNotes": { "type": "string", "maxLength": 2000 },
        "remark": { "type": "string", "maxLength": 4000 },
        "remarkTemplate": { "type": "string", "maxLength": 100 },
        "paymentTerms": { "type": "string", "maxLength": 200 },
        "invoiceDate": { "type": "string", "pattern": "^$|^\\d{4}-\\d{2}-\\d{2}$" },
        "invoiceRef": { "type": "string", "maxLength": 64 },
        "discountAmount": { "type": "string", "pattern": "^\\d{0,9}(\\.\\d{0,2})?$" },
        "chargeAmount": { "type": "string", "pattern": "^\\d{0,9}(\\.\\d{0,2})?$" },
        "priceDrafts": {
          "type": "object",
          "additionalProperties": { "type": "string", "maxLength": 50 }
        },
        "ledger": {
          "type": "array",
          "maxItems": 200,
          "items": {
            "type": "array",
            "minItems": 33,
            "maxItems": 33,
            "items": { "type": "string", "maxLength": 500 }
          }
        }
      }
    },
    "correctionReasons": {
      "type": "array",
      "maxItems": 50,
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["fieldKey", "itemId", "reasonCode"],
        "properties": {
          "fieldKey": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/FieldKey" },
          "itemId": { "type": ["string", "null"], "maxLength": 100 },
          "reasonCode": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CorrectionReasonCode" }
        }
      }
    }
  }
}
```

#### Response 200 (JSON Schema and full return example)
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": [
    "caseId", "serviceNo", "status", "serverVersion", "updatedAt",
    "lastEditedById", "lastEditedByName", "ballState", "fieldQuote", "pendingCorrections"
  ],
  "properties": {
    "caseId": { "type": "string" },
    "serviceNo": { "type": "string" },
    "status": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CaseStatus" },
    "serverVersion": { "type": "integer", "minimum": 0 },
    "updatedAt": { "type": "string" },
    "lastEditedById": { "type": ["string", "null"] },
    "lastEditedByName": { "type": ["string", "null"] },
    "ballState": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/BallState" },
    "fieldQuote": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/FieldQuoteInfo" },
    "pendingCorrections": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["fieldKey", "itemId", "workerOriginalValue", "currentDraftValue", "reasonCode"],
        "properties": {
          "fieldKey": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/FieldKey" },
          "itemId": { "type": ["string", "null"] },
          "workerOriginalValue": { "type": "string" },
          "currentDraftValue": { "type": "string" },
          "reasonCode": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CorrectionReasonCode" }
        }
      }
    }
  }
}
```
- **Response 200 complete returns example**:
```json
{
  "caseId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "serviceNo": "CT-MNA-0128",
  "status": "draft",
  "serverVersion": 5,
  "updatedAt": "2026-11-27T03:02:00.000Z",
  "lastEditedById": "a1b2c3d4-1111-4222-8333-444455556666",
  "lastEditedByName": "陳美玲",
  "ballState": {
    "ballOwnerRole": "office",
    "ballOwnerUserId": "a1b2c3d4-1111-4222-8333-444455556666",
    "ballOwnerName": "陳美玲",
    "stageLabel": "維修部覆核整理中",
    "stageEnteredAt": "2026-11-27T02:55:00.000Z",
    "waitingMinutes": 7,
    "nextActionCode": "confirmOrReturn",
    "nextActionLabel": "請完成定價核對後確認或退回"
  },
  "fieldQuote": {
    "displayAmountToCustomer": true,
    "fieldQuoteTotal": "1300.00",
    "quoteApprovalRequired": false,
    "quoteApprovalReasons": [],
    "quoteApprovalStatus": "notRequired",
    "approvedByName": null,
    "approvedAt": null,
    "signatureStatus": "signed",
    "signerName": "張國榮",
    "signerRole": "propertyStaff",
    "signedAt": "2026-11-27T01:18:00.000Z",
    "signatureAssetUrl": "/api/assets/cases%2F3fa85f64-5717-4562-b3fc-2c963f66afa6%2Fsig01.png"
  },
  "pendingCorrections": [
    {
      "fieldKey": "model",
      "itemId": "item-01",
      "workerOriginalValue": "",
      "currentDraftValue": "FXAQ25PVE",
      "reasonCode": "inferredFromPhoto"
    }
  ]
}
```

#### Error Codes
| HTTP status code| Business Error Code `errorCode`| Front-end tip `message`| Trigger Condition|
|---|---|---|---|
| `400` | `INVALID_FIELD_VALUE` | `Some columns are formatted incorrectly, check the amount or quantity. `| `assetKey` in quantities exceeding `0..10000`, in illicit or related formats is not the case|
| `403` | `FIELD_READONLY_FOR_ROLE` | `This field belongs to a live voucher or a business exclusive field, and your current role cannot be changed directly. `| The office tried to modify `startedAt` / `completedAt` / add or delete `photos`, or the technician tried to modify the L2 business field|
| `403` | `CASE_NOT_EDITABLE` | `The current status of the mission is not editable. `| Current character has no editing rights under current `status`|
| `409` | `VERSION_CONFLICT` | `The case has been updated by others, please try again. `| `serverVersion` inconsistent|

---

### Interface 3.2: `POST /api/v1/cases/{caseId}/confirm` (New Split)
- **Interface description**: confirmation of cases (`submitted | draft | revision -> approved`) by the office upon completion of audit and pricing. In-service verification of business integrity and the approval status of ultra-restrictive quotations, allocation/intension of official quotations and invoice version numbers (`CT-MNA<YY>-Q-[S-]<NNN>` / `CT-MNA<YY>-I-[S-]<NNN>`), solidification of all L1s in the `case_correction_triples` form, and issuance of waiver notice to technicians.
- **Permissible roles**: `office`, `manager`

#### Request Headers / Params / Body
- **Request Headers**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `Authorization` `string`  ⁇  `Bearer <sessionToken>`  ⁇
  `Origin`  ⁇  `string`  ⁇  is co-proved
  `Content-Type` `string`  ⁇  `application/json`  ⁇
  `X-Idempotency-Key`  ⁇  `string`  ⁇  No UUID v4  ⁇
- **Path Params**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `caseId`  ⁇  `string`  ⁇  is  ⁇  lowercase UUID v4  ⁇
- **Query Params**: None
- **Request Body Field Details**:
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `serverVersion`  ⁇  `integer`  ⁇  is  ⁇  integer `>= 0` and must be equal to the current case `serverVersion`  ⁇
- **Request Body JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["serverVersion"],
  "properties": {
    "serverVersion": { "type": "integer", "minimum": 0 }
  }
}
```

#### Response 200 (JSON Schema and full return example)
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": [
    "caseId", "serviceNo", "ref", "invoiceRef", "rev", "status",
    "serverVersion", "approvedAt", "confirmedByName", "ballState",
    "recordedCorrectionCount", "workerNoticeQueued"
  ],
  "properties": {
    "caseId": { "type": "string" },
    "serviceNo": { "type": "string" },
    "ref": { "type": "string" },
    "invoiceRef": { "type": "string" },
    "rev": { "type": "integer", "minimum": 0 },
    "status": { "type": "string", "const": "approved" },
    "serverVersion": { "type": "integer", "minimum": 1 },
    "approvedAt": { "type": "string" },
    "confirmedByName": { "type": "string" },
    "ballState": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/BallState" },
    "recordedCorrectionCount": { "type": "integer", "minimum": 0 },
    "workerNoticeQueued": { "type": "boolean" }
  }
}
```
- **Response 200 complete returns example**:
```json
{
  "caseId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "serviceNo": "CT-MNA-0128",
  "ref": "CT-MNA26-Q-S-042",
  "invoiceRef": "CT-MNA26-I-S-042",
  "rev": 0,
  "status": "approved",
  "serverVersion": 6,
  "approvedAt": "2026-11-27T03:10:00.000Z",
  "confirmedByName": "陳美玲",
  "ballState": {
    "ballOwnerRole": "office",
    "ballOwnerUserId": "a1b2c3d4-1111-4222-8333-444455556666",
    "ballOwnerName": "陳美玲",
    "stageLabel": "已確認 · 待簽發單據",
    "stageEnteredAt": "2026-11-27T03:10:00.000Z",
    "waitingMinutes": 0,
    "nextActionCode": "issueDocuments",
    "nextActionLabel": "請生成正式報價單或發票 PDF"
  },
  "recordedCorrectionCount": 1,
  "workerNoticeQueued": true
}
```

#### Error Codes
| HTTP status code| Business Error Code `errorCode`| Front-end tip `message`| Trigger Condition|
|---|---|---|---|
| `400` | `MISSING_CONFIRMATION_FIELDS` | `Purpose valid Project Code, pricing and customer information before confirmation. `| Missing business must fill in or there is an unset `priceDrafts`|
| `400` | `QUOTE_APPROVAL_REQUIRED` | `This list of on-site reference quotations is either excessive or contains a self-determined item, for which approval is requested. `| `fieldQuote.quoteApprovalStatus === "pending"` |
| `403` | `FORBIDDEN_ROLE_OR_STATUS` | `Only the office can confirm pending or changing tasks. `| Callee `worker` or state not `submitted` / `draft` / `revision`|
| `409` | `VERSION_CONFLICT` | `The case has been updated by others, please try again. `| `serverVersion` inconsistent|

---

### Interface 3.3: `POST /api/v1/cases/{caseId}/documents` (modification upgrade)
- **Interface description**: Official PDF documents (`service` service order, `confirmation` confirmation, `quotation` quotation, `invoice` invoice) based on frozen snapshots generated or reuse protected by rights. When `kind` is `quotation` or `invoice` and the case is in `approved` the case is automatically moved to `issued` (Closed Console, `ballState.ballOwnerRole = "none"`).
- **Permissive role**: `worker` (generation of only the `service` PDF, `office`, `manager` (all 4 categories)

#### Request Headers / Params / Body
- **Request Headers**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `Authorization` `string`  ⁇  `Bearer <sessionToken>`  ⁇
  `Origin`  ⁇  `string`  ⁇  is co-proved
  `Content-Type` `string`  ⁇  `application/json`  ⁇
- **Path Params**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `caseId`  ⁇  `string`  ⁇  is  ⁇  lowercase UUID v4  ⁇
- **Query Params**: None
- **Request Body Field Details**:
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `kind`  ⁇  `string`  ⁇  is `"service" \| "confirmation" \| "quotation" \| "invoice"`
  `revision`  ⁇  `integer \| null`  ⁇  is the historical version number `>= 0` specified for  ⁇ ; Get the latest confirmed version when passing `null`
- **Request Body JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["kind", "revision"],
  "properties": {
    "kind": { "type": "string", "enum": ["service", "confirmation", "quotation", "invoice"] },
    "revision": { "type": ["integer", "null"], "minimum": 0 }
  }
}
```

#### Response 200 (JSON Schema and full return example)
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": [
    "caseId", "kind", "revision", "fileName", "assetKey", "downloadUrl",
    "byteSize", "generatedAt", "caseStatus", "serverVersion", "ballState"
  ],
  "properties": {
    "caseId": { "type": "string" },
    "kind": { "type": "string", "enum": ["service", "confirmation", "quotation", "invoice"] },
    "revision": { "type": "integer", "minimum": 0 },
    "fileName": { "type": "string" },
    "assetKey": { "type": "string" },
    "downloadUrl": { "type": "string" },
    "byteSize": { "type": "integer", "minimum": 1 },
    "generatedAt": { "type": "string" },
    "caseStatus": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CaseStatus" },
    "serverVersion": { "type": "integer", "minimum": 0 },
    "ballState": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/BallState" }
  }
}
```
- **Response 200 complete returns example**:
```json
{
  "caseId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "kind": "invoice",
  "revision": 0,
  "fileName": "CT-MNA26-I-S-042.pdf",
  "assetKey": "documents/3fa85f64-5717-4562-b3fc-2c963f66afa6/invoice-r0.pdf",
  "downloadUrl": "/api/assets/documents%2F3fa85f64-5717-4562-b3fc-2c963f66afa6%2Finvoice-r0.pdf",
  "byteSize": 84512,
  "generatedAt": "2026-11-27T03:25:00.000Z",
  "caseStatus": "issued",
  "serverVersion": 7,
  "ballState": {
    "ballOwnerRole": "none",
    "ballOwnerUserId": null,
    "ballOwnerName": null,
    "stageLabel": "已簽發單據 · 流程完成",
    "stageEnteredAt": "2026-11-27T03:25:00.000Z",
    "waitingMinutes": 0,
    "nextActionCode": "none",
    "nextActionLabel": "已完成單據簽發"
  }
}
```

#### Error Codes
| HTTP status code| Business Error Code `errorCode`| Front-end tip `message`| Trigger Condition|
|---|---|---|---|
| `400` | `REMARK_OVERFLOWS_SINGLE_PAGE` | `Remarks are too long to fit into a single page of PDF, please try again after streamlining the text. `| Quote note shrinks to 7pt and still exceeds the page layout limit|
| `403` | `DOCUMENT_NOT_READY_OR_FORBIDDEN` | `The task has not yet been confirmed or you do not have the right to produce such documents. `| Failure to confirm case request to generate quotations/invoices, or `worker` request not `service` file|
| `404` | `REVISION_NOT_FOUND` | `A specified version of the historical document could not be found. `| The specified `revision` does not exist|

---

## Closed loop 4: On-site reference quotations, threshold approvals and electronic signature of clients

### Interface 4.1: `POST /api/v1/cases/{caseId}/signature` (new)
- **Interface description**: technician uploads handwritten PNG images of live clients with `multipart/form-data` and signs confirmation metadata. The service side calculates that SHA-256 of the current working detail `items` is bound to the signature record to prevent signature and tampering.
- **Permissive role**: `worker` (case limited to myself in `editing` or `needsInfo`)

#### Request Headers / Params / Body
- **Request Headers**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `Authorization` `string`  ⁇  `Bearer <sessionToken>`  ⁇
  `Origin`  ⁇  `string`  ⁇  is co-proved
  `Content-Type` `string`  ⁇  `multipart/form-data; boundary=<multipart-boundary>`  ⁇
  `X-Idempotency-Key`  ⁇  `string`  ⁇  No UUID v4  ⁇
- **Path Params**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `caseId`  ⁇  `string`  ⁇  is  ⁇  lowercase UUID v4  ⁇
- **Query Params**: None
- **Multipart Form Fields **:
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  ⁇ `file` ⁇ `binary (File)` ⁇  is  ⁇ Mime having to be `image/png` file size `1024..524288` byte (`<= 512KB`) ⁇
  ⁇ `serverVersion` ⁇ `string` ⁇  is a  ⁇ decimal non-negative integer string that corresponds to the current `serverVersion` case
  `signerName`  ⁇  `string`  ⁇  Name of signatory, go to the end blank length `1..200`  ⁇
  `signerRole`  ⁇  `string`  ⁇  is `"tenant" \| "owner" \| "propertyStaff" \| "representative"`
  `signedAt`  ⁇  `string`  ⁇  is a  ⁇ ISO 8601 UTC time stamp not later than the current time of the server `+60s`  ⁇
  `sha256`  ⁇  `string`  ⁇  is `file` binary calculated by  ⁇  client 64-bit lowercase hexadecimal SHA-256  ⁇

#### Response 200 (JSON Schema and full return example)
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["caseId", "serverVersion", "fieldQuote"],
  "properties": {
    "caseId": { "type": "string" },
    "serverVersion": { "type": "integer", "minimum": 1 },
    "fieldQuote": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/FieldQuoteInfo" }
  }
}
```
- **Response 200 complete returns example**:
```json
{
  "caseId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "serverVersion": 2,
  "fieldQuote": {
    "displayAmountToCustomer": true,
    "fieldQuoteTotal": "1300.00",
    "quoteApprovalRequired": false,
    "quoteApprovalReasons": [],
    "quoteApprovalStatus": "notRequired",
    "approvedByName": null,
    "approvedAt": null,
    "signatureStatus": "signed",
    "signerName": "張國榮",
    "signerRole": "propertyStaff",
    "signedAt": "2026-11-27T01:18:00.000Z",
    "signatureAssetUrl": "/api/assets/cases%2F3fa85f64-5717-4562-b3fc-2c963f66afa6%2Fsig01.png"
  }
}
```

#### Error Codes
| HTTP status code| Business Error Code `errorCode`| Front-end tip `message`| Trigger Condition|
|---|---|---|---|
| `400` | `EMPTY_WORK_ITEMS_FOR_SIGNATURE` | `Please fill in at least one detail before requesting confirmation from the client. `| Case `items` Request for signature when available|
| `400` | `INVALID_SIGNATURE_IMAGE` | `Signature photo format is invalid or more than 512KB, please re-sign. `| Non-PNG, Exceed Size Limit or `sha256` Summary Validation|
| `409` | `VERSION_CONFLICT` | `The version of the case has been changed, please try again after updating. `| `serverVersion` inconsistent|

---

### Interface 4.2: `POST /api/v1/cases/{caseId}/quote-approval` (new)
- **Interface description**: Office or manager completes bid approval in cases involving trigger-exceeding (default `> 5000.00 HKD`), inclusion of customised items (`preset = 14`) or manual adjustment of reference unit prices and removes `POST /api/v1/cases/{caseId}/confirm` approval blockage.
- **Permissible roles**: `office`, `manager`

#### Request Headers / Params / Body
- **Request Headers**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `Authorization` `string`  ⁇  `Bearer <sessionToken>`  ⁇
  `Origin`  ⁇  `string`  ⁇  is co-proved
  `Content-Type` `string`  ⁇  `application/json`  ⁇
- **Path Params**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `caseId`  ⁇  `string`  ⁇  is  ⁇  lowercase UUID v4  ⁇
- **Query Params**: None
- **Request Body Field Details**:
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `serverVersion`  ⁇  `integer`  ⁇  is  ⁇  integer `>= 0`, optimistic lock check
  `decision`  ⁇  `string`  ⁇  is either `"approved"` (approved on-site reference price) or `"adjusted"` (approved on an office adjusted official unit price)  ⁇
  `itemPrices`  ⁇  `array<object>`  ⁇  is the approved official unit price for each item, which must cover all current cases `items`  ⁇
  `itemPrices[].itemId`  ⁇  `string`  ⁇  is a fine item ID  ⁇
  `itemPrices[].approvedPrice`  ⁇  `string`  ⁇  is a Hong Kong dollar value string with a regular `^\d{1,9}(\.\d{1,2})?$`  ⁇
  `approvalNote`  ⁇  `string`  ⁇  is an approval note; `decision === "adjusted"` length must be `2..500` and `0..500`  ⁇  when `decision === "approved"` length
- **Request Body JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["serverVersion", "decision", "itemPrices", "approvalNote"],
  "properties": {
    "serverVersion": { "type": "integer", "minimum": 0 },
    "decision": { "type": "string", "enum": ["approved", "adjusted"] },
    "itemPrices": {
      "type": "array",
      "minItems": 1,
      "maxItems": 50,
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["itemId", "approvedPrice"],
        "properties": {
          "itemId": { "type": "string", "minLength": 1, "maxLength": 100 },
          "approvedPrice": { "type": "string", "pattern": "^\\d{1,9}(\\.\\d{1,2})?$" }
        }
      }
    },
    "approvalNote": { "type": "string", "maxLength": 500 }
  }
}
```

#### Response 200 (JSON Schema and full return example)
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["caseId", "serverVersion", "approvedFormalTotal", "fieldQuote"],
  "properties": {
    "caseId": { "type": "string" },
    "serverVersion": { "type": "integer", "minimum": 1 },
    "approvedFormalTotal": { "type": "string", "pattern": "^\\d{1,9}(\\.\\d{1,2})?$" },
    "fieldQuote": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/FieldQuoteInfo" }
  }
}
```
- **Response 200 complete returns example**:
```json
{
  "caseId": "7a91b200-4444-4555-8666-777788889999",
  "serverVersion": 4,
  "approvedFormalTotal": "5800.00",
  "fieldQuote": {
    "displayAmountToCustomer": true,
    "fieldQuoteTotal": "6200.00",
    "quoteApprovalRequired": false,
    "quoteApprovalReasons": ["customItemIncluded", "exceedsAmountThreshold"],
    "quoteApprovalStatus": "adjusted",
    "approvedByName": "陳美玲",
    "approvedAt": "2026-11-27T04:15:00.000Z",
    "signatureStatus": "signed",
    "signerName": "李太",
    "signerRole": "owner",
    "signedAt": "2026-11-27T02:30:00.000Z",
    "signatureAssetUrl": "/api/assets/cases%2F7a91b200-4444-4555-8666-777788889999%2Fsig02.png"
  }
}
```

#### Error Codes
| HTTP status code| Business Error Code `errorCode`| Front-end tip `message`| Trigger Condition|
|---|---|---|---|
| `400` | `INCOMPLETE_ITEM_PRICES` | `Please complete the approved unit price for all work, and the reasons must be given for the adjustment. `| `itemPrices` does not cover all line details, or `adjusted` is missing `approvalNote`|
| `403` | `FORBIDDEN_ROLE` | `Only offices or managers may approve quotations. `| Caller to `worker`|
| `409` | `VERSION_CONFLICT` | `The version of the case has been changed, please try again after updating. `| `serverVersion` inconsistent|

---

## Function closed ring 5: PWA offline draft, client compressed photo uploads synchronized with batches of thaium

### Interface 5.1: `POST /api/v1/cases/{caseId}/assets` (modification upgrade)
- **Interface description**: upload photos of on-site maintenance (`multipart/form-data`) pre-compressed by the client. Re-heavy the weak net and offline line by the only constraints of `(caseId, sha256)` and `X-Idempotency-Key`.
- **Permissible roles**: `worker` (limited to personal editing), `office` and `manager` (limited to self-build cases)

#### Request Headers / Params / Body
- **Request Headers**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `Authorization` `string`  ⁇  `Bearer <sessionToken>`  ⁇
  `Origin`  ⁇  `string`  ⁇  is co-proved
  `Content-Type` `string`  ⁇  `multipart/form-data; boundary=<multipart-boundary>`  ⁇
  ⁇ `X-Idempotency-Key` ⁇ `string` ⁇  is  ⁇  lowercase UUID v4, single key fixed for each line of offline photos
- **Path Params**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `caseId`  ⁇  `string`  ⁇  is  ⁇  lowercase UUID v4  ⁇
- **Query Params**: None
- **Multipart Form Fields **:
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `file`  ⁇  `binary (File)`  ⁇  is `image/jpeg \| image/png \| image/webp` for mime only, size `1..20971520` byte (`<= 20MB`)  ⁇
  `sha256`  ⁇  `string`  ⁇  is 64-bit lowercase SHA-256  ⁇
  `originalByteSize`  ⁇  `string`  ⁇  No  ⁇  Decimal positive integer string to record the original bytes before the client compression
  `capturedAt`  ⁇  `string`  ⁇  No ISO 8601 UTC time stamp, documentary photo shoot time

#### Response 200 (JSON Schema and full return example)
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["assetKey", "url", "sha256", "byteSize", "mimeType", "deduplicated"],
  "properties": {
    "assetKey": { "type": "string" },
    "url": { "type": "string" },
    "sha256": { "type": "string", "pattern": "^[0-9a-f]{64}$" },
    "byteSize": { "type": "integer", "minimum": 1 },
    "mimeType": { "type": "string", "enum": ["image/jpeg", "image/png", "image/webp"] },
    "deduplicated": { "type": "boolean" }
  }
}
```
- **Response 200 complete returns example**:
```json
{
  "assetKey": "cases/3fa85f64-5717-4562-b3fc-2c963f66afa6/a9f011.jpg",
  "url": "/api/assets/cases%2F3fa85f64-5717-4562-b3fc-2c963f66afa6%2Fa9f011.jpg",
  "sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "byteSize": 412890,
  "mimeType": "image/jpeg",
  "deduplicated": false
}
```

#### Error Codes
| HTTP status code| Business Error Code `errorCode`| Front-end tip `message`| Trigger Condition|
|---|---|---|---|
| `400` | `INVALID_IMAGE_FORMAT_OR_HASH` | `Positive format does not support, exceeds 20MB or impurity verification failed. `| Unpermitted photo format, over 20MB or `sha256` does not match the actual bytes|
| `403` | `PHOTO_UPLOAD_FORBIDDEN` | `The current role or task state does not allow new photographs. `| The office tried to upload live photos to the case created by the technician, or the case was locked|
| `404` | `CASE_NOT_FOUND` | `No corresponding task found, please create the draft simultaneously. ' `| `caseId` has not yet been created at the service level|

---

### Interface 5.2: `POST /api/v1/sync/batch` (new)
- **Interface description**: PWA client replays `1..25` entries (`createCase`, `patchCase`, `submitCase`, `withdrawCase`) in chronological order of the IndexedDB sender box after recovery from offline online. Service-level implementation is done on an article-by-article basis in an independent `SAVEPOINT` and individual versions of conflicts do not interrupt other non-dependent cases in the batch, and accurately returns field-by-field conflict comparisons.
- **Permissible roles**: `worker`, `office`, `manager`

#### Request Headers / Params / Body
- **Request Headers**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `Authorization` `string`  ⁇  `Bearer <sessionToken>`  ⁇
  `Origin`  ⁇  `string`  ⁇  is co-proved
  `Content-Type` `string`  ⁇  `application/json`  ⁇
  `X-Workspace-Role`  ⁇  `string`  ⁇  `"worker" \| "office" \| "manager"`  ⁇
- **Path Params**: None
- **Query Params**: None
- **Request Body Field Details**:
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `batchId`  ⁇  `string`  ⁇  is  ⁇  lowercase UUID v4  ⁇
  `offlineDurationMs`  ⁇  `integer`  ⁇  is  ⁇  This offline number of milliseconds, `0..604800000` (maximum 7 days)  ⁇
  `operations`  ⁇  `array<object>`  ⁇  is a sequenced operation array of  ⁇  by occurrence, length `1..25`  ⁇
  `operations[].operationId`  ⁇  `string`  ⁇  is a lowercase UUID v4, single operating global only key
  `operations[].kind`  ⁇  `string`  ⁇  is `"createCase" \| "patchCase" \| "submitCase" \| "withdrawCase"`
  `operations[].caseId`  ⁇  `string`  ⁇  is the lowercase of the target UUID v4 (`createCase` at `clientId`)  ⁇
  `operations[].baseServerVersion`  ⁇  `integer \| null`  ⁇  is `createCase` fixed transmission `null`; The remaining Class 3 operation must fill in the integer `>= 0`  ⁇
  `operations[].queuedAt`  ⁇  `string`  ⁇  is ISO 8601 UTC time stamp  ⁇
  `operations[].retryCount`  ⁇  `integer`  ⁇  is  ⁇  client retrying, `0..100`  ⁇
  `operations[].createPayload`  ⁇  `object \| null`  ⁇  is required to be filled when `kind === "createCase"` (includes 10 fields of `date`, `customerType`, `address`, `tower`, `floor`, `flat`, `customer`, `contact`, `occupant`, `phone`); Non-`createCase` fixed transmission `null`  ⁇
  ⁇ `operations[].patchPayload` ⁇ `object \| null` ⁇  is required to be filled when `kind === "patchCase"` (including `fields` and `correctionReasons`, strictly authenticating rule references `case-patch-body.json`); Non-`patchCase` fixed transmission `null`  ⁇
  `operations[].submitPayload`  ⁇  `object \| null`  ⁇  is required to be filled when `kind === "submitCase"` (including `resolutions` arrays); Non-`submitCase` fixed transmission `null`  ⁇
- **Request Body JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["batchId", "offlineDurationMs", "operations"],
  "properties": {
    "batchId": { "type": "string", "pattern": "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$" },
    "offlineDurationMs": { "type": "integer", "minimum": 0, "maximum": 604800000 },
    "operations": {
      "type": "array",
      "minItems": 1,
      "maxItems": 25,
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "operationId", "kind", "caseId", "baseServerVersion",
          "queuedAt", "retryCount", "createPayload", "patchPayload", "submitPayload"
        ],
        "properties": {
          "operationId": { "type": "string", "pattern": "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$" },
          "kind": { "type": "string", "enum": ["createCase", "patchCase", "submitCase", "withdrawCase"] },
          "caseId": { "type": "string", "pattern": "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$" },
          "baseServerVersion": { "type": ["integer", "null"], "minimum": 0 },
          "queuedAt": { "type": "string" },
          "retryCount": { "type": "integer", "minimum": 0, "maximum": 100 },
          "createPayload": {
            "oneOf": [
              { "type": "null" },
              {
                "type": "object",
                "additionalProperties": false,
                "required": ["date", "customerType", "address", "tower", "floor", "flat", "customer", "contact", "occupant", "phone"],
                "properties": {
                  "date": { "type": "string" },
                  "customerType": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CustomerType" },
                  "address": { "type": "string", "maxLength": 500 },
                  "tower": { "type": "string", "maxLength": 100 },
                  "floor": { "type": "string", "maxLength": 100 },
                  "flat": { "type": "string", "maxLength": 100 },
                  "customer": { "type": "string", "maxLength": 300 },
                  "contact": { "type": "string", "maxLength": 200 },
                  "occupant": { "type": "string", "maxLength": 200 },
                  "phone": { "type": "string", "maxLength": 64 }
                }
              }
            ]
          },
          "patchPayload": {
            "oneOf": [
              { "type": "null" },
              {
                "type": "object",
                "additionalProperties": false,
                "required": ["fields", "correctionReasons"],
                "properties": {
                  "fields": { "$ref": "https://maintenance.chittat.hk/schemas/v1/case-patch-body.json#/properties/fields" },
                  "correctionReasons": { "$ref": "https://maintenance.chittat.hk/schemas/v1/case-patch-body.json#/properties/correctionReasons" }
                }
              }
            ]
          },
          "submitPayload": {
            "oneOf": [
              { "type": "null" },
              {
                "type": "object",
                "additionalProperties": false,
                "required": ["resolutions"],
                "properties": {
                  "resolutions": {
                    "type": "array",
                    "items": {
                      "type": "object",
                      "additionalProperties": false,
                      "required": ["feedbackId", "workerReply"],
                      "properties": {
                        "feedbackId": { "type": "string" },
                        "workerReply": { "type": "string", "maxLength": 500 }
                      }
                    }
                  }
                }
              }
            ]
          }
        }
      }
    }
  }
}
```

#### Response 200 (JSON Schema and full return example)
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["batchId", "processedAt", "appliedCount", "conflictCount", "rejectedCount", "results"],
  "properties": {
    "batchId": { "type": "string" },
    "processedAt": { "type": "string" },
    "appliedCount": { "type": "integer", "minimum": 0 },
    "conflictCount": { "type": "integer", "minimum": 0 },
    "rejectedCount": { "type": "integer", "minimum": 0 },
    "results": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "operationId", "caseId", "serviceNo", "outcome", "newServerVersion",
          "newStatus", "errorCode", "errorMessage", "conflictDetail"
        ],
        "properties": {
          "operationId": { "type": "string" },
          "caseId": { "type": "string" },
          "serviceNo": { "type": ["string", "null"] },
          "outcome": { "type": "string", "enum": ["applied", "duplicate", "conflict", "rejected"] },
          "newServerVersion": { "type": ["integer", "null"], "minimum": 0 },
          "newStatus": {
            "oneOf": [
              { "type": "null" },
              { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CaseStatus" }
            ]
          },
          "errorCode": { "type": ["string", "null"] },
          "errorMessage": { "type": ["string", "null"] },
          "conflictDetail": {
            "oneOf": [
              { "type": "null" },
              {
                "type": "object",
                "additionalProperties": false,
                "required": ["currentServerVersion", "currentStatus", "lastEditedByName", "updatedAt", "conflictingFields"],
                "properties": {
                  "currentServerVersion": { "type": "integer", "minimum": 0 },
                  "currentStatus": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CaseStatus" },
                  "lastEditedByName": { "type": ["string", "null"] },
                  "updatedAt": { "type": "string" },
                  "conflictingFields": {
                    "type": "array",
                    "items": {
                      "type": "object",
                      "additionalProperties": false,
                      "required": ["fieldKey", "itemId", "clientValue", "serverValue"],
                      "properties": {
                        "fieldKey": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/FieldKey" },
                        "itemId": { "type": ["string", "null"] },
                        "clientValue": { "type": "string" },
                        "serverValue": { "type": "string" }
                      }
                    }
                  }
                }
              }
            ]
          }
        }
      }
    }
  }
}
```
- **Response 200 Full Return Example (with 1 successful application + 1 version conflict)**:
```json
{
  "batchId": "11112222-3333-4444-8555-666677778888",
  "processedAt": "2026-11-27T05:00:00.000Z",
  "appliedCount": 1,
  "conflictCount": 1,
  "rejectedCount": 0,
  "results": [
    {
      "operationId": "aaaa1111-2222-4333-8444-555566667777",
      "caseId": "9b2f7c10-3333-4444-8555-666677778888",
      "serviceNo": "CT-MNA-0129",
      "outcome": "applied",
      "newServerVersion": 1,
      "newStatus": "editing",
      "errorCode": null,
      "errorMessage": null,
      "conflictDetail": null
    },
    {
      "operationId": "bbbb2222-3333-4444-8555-666677778888",
      "caseId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
      "serviceNo": "CT-MNA-0128",
      "outcome": "conflict",
      "newServerVersion": 6,
      "newStatus": "approved",
      "errorCode": "VERSION_CONFLICT",
      "errorMessage": "維修部已先一步確認此任務，請核對差異。",
      "conflictDetail": {
        "currentServerVersion": 6,
        "currentStatus": "approved",
        "lastEditedByName": "陳美玲",
        "updatedAt": "2026-11-27T03:10:00.000Z",
        "conflictingFields": [
          {
            "fieldKey": "notes",
            "itemId": null,
            "clientValue": "室內機水盤清洗完畢，補記：已加防塞片。",
            "serverValue": "室內機水盤淤塞，已拆洗水泵及試水正常。"
          }
        ]
      }
    }
  ]
}
```

#### Error Codes
| HTTP status code| Business Error Code `errorCode`| Front-end tip `message`| Trigger Condition|
|---|---|---|---|
| `400` | `INVALID_SYNC_BATCH` | `Outline sync queue format incorrect or single batch exceeding 25. `| `operations` Length Crossing Border or Exclusively for `kind` Payload is `null`|
| `401` | `UNAUTHORIZED` | `Re-entry expired, please re-entry and continue synchronization (this draft is retained). `| Session token expired (front-end incoherent queuedDB)|


---

## Function closed ring 6: Web Crypto Native Subscription & Inner Notification Centre

### Interface 6.1: `POST /api/v1/notifications/subscriptions` (new)
- **Interface description**: query VAPID public key, or register, update, disable the current browser device Web Push subscription and a daily 0900 summary preference.
- **Permissible roles**: `worker`, `office`, `manager`

#### Request Headers / Params / Body
- **Request Headers**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `Authorization` `string`  ⁇  `Bearer <sessionToken>`  ⁇
  `Origin`  ⁇  `string`  ⁇  is co-proved
  `Content-Type` `string`  ⁇  `application/json`  ⁇
- **Path Params**: None
- **Query Params**: None
- **Request Body Field Details**:
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `action`  ⁇  `string`  ⁇  is `"getPublicKey" \| "upsert" \| "unsubscribe"`
  `endpoint`  ⁇  `string \| null`  ⁇  shall be filled with HTTPS URL (long `16..2048`); `upsert` `unsubscribe` `getPublicKey` time transfer `null`  ⁇
  ⁇ `p256dhKey` ⁇ `string \| null` ⁇  is the Base64URL string (long `40..256`); `upsert` The rest of the passbook `null`
  ⁇ `authKey` ⁇ `string \| null` ⁇  is the Base64URL string (long `16..128`); `upsert` The rest of the passbook `null`
  `platform`  ⁇  `string`  ⁇  is `"ios" \| "android" \| "desktop" \| "unknown"`
  `isStandalonePwa`  ⁇  `boolean`  ⁇  is  ⁇  Whether or not currently running on the main screen standalone window mode
  `dailyDigestEnabled`  ⁇  `boolean`  ⁇  Whether or not to accept HK time from Monday to Saturday at 0900 (`worker` Role Service Ignored and Fixed `false`)  ⁇
- **Request Body JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["action", "endpoint", "p256dhKey", "authKey", "platform", "isStandalonePwa", "dailyDigestEnabled"],
  "properties": {
    "action": { "type": "string", "enum": ["getPublicKey", "upsert", "unsubscribe"] },
    "endpoint": { "type": ["string", "null"], "minLength": 16, "maxLength": 2048 },
    "p256dhKey": { "type": ["string", "null"], "minLength": 40, "maxLength": 256 },
    "authKey": { "type": ["string", "null"], "minLength": 16, "maxLength": 128 },
    "platform": { "type": "string", "enum": ["ios", "android", "desktop", "unknown"] },
    "isStandalonePwa": { "type": "boolean" },
    "dailyDigestEnabled": { "type": "boolean" }
  }
}
```

#### Response 200 (JSON Schema and full return example)
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["vapidPublicKey", "subscribed", "subscriptionId", "dailyDigestEnabled", "iosAddToHomeScreenRequired"],
  "properties": {
    "vapidPublicKey": { "type": "string", "minLength": 40, "maxLength": 256 },
    "subscribed": { "type": "boolean" },
    "subscriptionId": { "type": ["string", "null"] },
    "dailyDigestEnabled": { "type": "boolean" },
    "iosAddToHomeScreenRequired": { "type": "boolean" }
  }
}
```
- **Response 200 complete returns example**:
```json
{
  "vapidPublicKey": "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U",
  "subscribed": true,
  "subscriptionId": "e1002200-3300-4400-8500-660077008800",
  "dailyDigestEnabled": true,
  "iosAddToHomeScreenRequired": false
}
```

#### Error Codes
| HTTP status code| Business Error Code `errorCode`| Front-end tip `message`| Trigger Condition|
|---|---|---|---|
| `400` | `INVALID_PUSH_SUBSCRIPTION` | `The browser pushes subscription parameters that are incomplete or not HTTPS endpoints. `| `upsert` missing key or `endpoint` not starting `https://`|
| `401` | `UNAUTHORIZED` | `Registration expired, please re-entry. `| Not Login|

---

### Interface 6.2: `GET /api/v1/notifications` (new)
- **Interface description**: page break to extract the list of notifications from current employees and unread statistics (overriding return of modifications for submission, submission by technician, local amendment of waiver notifications, proposal for excess limits to be approved, and 09:00 per day summary).
- **Permissible roles**: `worker`, `office`, `manager`

#### Request Headers / Params / Body
- **Request Headers**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `Authorization` `string`  ⁇  `Bearer <sessionToken>`  ⁇
- **Path Params**: None
- **Query Params**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `unreadOnly`  ⁇  `string`  ⁇  No `"0" \| "1"` with the default `"0"`  ⁇
  `limit`  ⁇ `string`  ⁇  No  ⁇ decimal integer string, range `1..50`, default `"20"`  ⁇
  `cursor`  ⁇  `string`  ⁇  No  ⁇  `nextCursor` (ISO Timetamp and ID Cursor) returned on the previous page
- **Request Body**: None

#### Response 200 (JSON Schema and full return example)
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["unreadCount", "actionRequiredUnreadCount", "nextCursor", "items"],
  "properties": {
    "unreadCount": { "type": "integer", "minimum": 0 },
    "actionRequiredUnreadCount": { "type": "integer", "minimum": 0 },
    "nextCursor": { "type": ["string", "null"] },
    "items": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "id", "kind", "actionRequired", "caseId", "serviceNo",
          "title", "body", "targetFieldKey", "readAt", "createdAt"
        ],
        "properties": {
          "id": { "type": "string" },
          "kind": {
            "type": "string",
            "enum": [
              "caseReturned", "caseSubmitted", "inPlaceCorrectionNotice",
              "quoteApprovalNeeded", "dailyOfficeDigest"
            ]
          },
          "actionRequired": { "type": "boolean" },
          "caseId": { "type": ["string", "null"] },
          "serviceNo": { "type": ["string", "null"] },
          "title": { "type": "string" },
          "body": { "type": "string" },
          "targetFieldKey": {
            "oneOf": [
              { "type": "null" },
              { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/FieldKey" }
            ]
          },
          "readAt": { "type": ["string", "null"] },
          "createdAt": { "type": "string" }
        }
      }
    }
  }
}
```
- **Response 200 complete returns example**:
```json
{
  "unreadCount": 2,
  "actionRequiredUnreadCount": 1,
  "nextCursor": null,
  "items": [
    {
      "id": "f0011223-4455-4667-8899-aabbccddeeff",
      "kind": "caseReturned",
      "actionRequired": true,
      "caseId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
      "serviceNo": "CT-MNA-0128",
      "title": "CT-MNA-0128 需補充 2 項現場資料",
      "body": "維修部標註了現場相片及完工時間，請點擊直接跳轉修改。",
      "targetFieldKey": "photos",
      "readAt": null,
      "createdAt": "2026-11-27T02:05:00.000Z"
    },
    {
      "id": "f0011224-4455-4667-8899-aabbccddeeff",
      "kind": "inPlaceCorrectionNotice",
      "actionRequired": false,
      "caseId": "5c102938-1122-4334-8556-77889900aabb",
      "serviceNo": "CT-MNA-0125",
      "title": "CT-MNA-0125 維修部已代為補全型號（免操作）",
      "body": "已根據銘牌相片補全型號 FXAQ25PVE 並確認完成，無需您重提。",
      "targetFieldKey": "model",
      "readAt": null,
      "createdAt": "2026-11-27T01:40:00.000Z"
    }
  ]
}
```

#### Error Codes
| HTTP status code| Business Error Code `errorCode`| Front-end tip `message`| Trigger Condition|
|---|---|---|---|
| `400` | `INVALID_PAGINATION_CURSOR` | `The page breaker format is incorrect. `| `limit` Crossing Border or `cursor` Illegal|
| `401` | `UNAUTHORIZED` | `Registration expired, please re-entry. `| Not Login|

---

### Interface 6.3: `POST /api/v1/notifications/read` (new)
- **Interface description**: Mark the list of notifications ID specified by the current employee or all unread notifications as read.
- **Permissible roles**: `worker`, `office`, `manager`

#### Request Headers / Params / Body
- **Request Headers**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `Authorization` `string`  ⁇  `Bearer <sessionToken>`  ⁇
  `Origin`  ⁇  `string`  ⁇  is co-proved
  `Content-Type` `string`  ⁇  `application/json`  ⁇
- **Path Params**: None
- **Query Params**: None
- **Request Body Field Details**:
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `markAll`  ⁇  `boolean`  ⁇  Is  ⁇  when `true` marks all self-reading notifications read
  `notificationIds`  ⁇  `array<string>`  ⁇  is `markAll = false` for `1..100` UID v4; `markAll = true` empty array `[]`  ⁇
- **Request Body JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["markAll", "notificationIds"],
  "properties": {
    "markAll": { "type": "boolean" },
    "notificationIds": {
      "type": "array",
      "maxItems": 100,
      "items": { "type": "string", "pattern": "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$" }
    }
  }
}
```

#### Response 200 (JSON Schema and full return example)
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["markedCount", "remainingUnreadCount"],
  "properties": {
    "markedCount": { "type": "integer", "minimum": 0 },
    "remainingUnreadCount": { "type": "integer", "minimum": 0 }
  }
}
```
- **Response 200 complete returns example**:
```json
{
  "markedCount": 2,
  "remainingUnreadCount": 0
}
```

#### Error Codes
| HTTP status code| Business Error Code `errorCode`| Front-end tip `message`| Trigger Condition|
|---|---|---|---|
| `400` | `EMPTY_NOTIFICATION_IDS` | `Please specify the notice to mark the read. `| `markAll = false` and `notificationIds` is empty|
| `401` | `UNAUTHORIZED` | `Registration expired, please re-entry. `| Not Login|

---

## Functional closed ring 7: Export of standardized event base (OCEL 2.0) and AI training data sets

### Interface 7.1: `POST /api/v1/research/telemetry` (modification upgrade)
- **Interface description**: Auto-volume reporting of cross-barrier (technician/office), off-line entry and exit queues, slow requests, interface anomalies, exposure of MRT check cards and sample of double subject matter load questionnaires. Heavy by events `id` gill, maximum of 2,000 hours per employee.
- **Permissible roles**: `worker`, `office`, `manager`

#### Request Headers / Params / Body
- **Request Headers**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `Authorization` `string`  ⁇  `Bearer <sessionToken>`  ⁇
  `Origin`  ⁇  `string`  ⁇  is co-proved
  `Content-Type` `string`  ⁇  `application/json`  ⁇
  `X-Workspace-Role` `string` No `"worker" \| "office" \| "manager"`
- **Path Params**: None
- **Query Params**: None
- **Request Body Field Details**:
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `studyId`  ⁇  `string`  ⁇  is  ⁇  fixed constant `"service-handover"`  ⁇
  `events`  ⁇  `array<object>`  ⁇  is  ⁇  array length `1..40`  ⁇
  `events[].id`  ⁇  `string`  ⁇  is the  ⁇  event identification, etc., and `^[\w-]{8,100}$`  ⁇
  `events[].schemaVersion`  ⁇  `integer`  ⁇  is  ⁇  fixed constant `2`  ⁇
  `events[].caseId`  ⁇  `string`  ⁇  is a related UUID v4  ⁇
  `events[].eventName`  ⁇  `string`  ⁇  is a  ⁇  (16th class): `form.stepLeave \| form.validationBlock \| form.fieldRefill \| net.offline \| net.reconnect \| net.slowRequest \| net.apiError \| pwa.queuedOffline \| check.assigned \| check.shown \| check.goField \| check.confirmed \| survey.shown \| survey.effort \| survey.fatigue \| survey.skipped`  ⁇
  `events[].occurredAtMs`  ⁇  `integer`  ⁇  is a millisecond-grade Unix time stamp with range within `[-7天, +60秒]` service time
  `events[].stepKey`  ⁇  `string \| null`  ⁇  is the `worker-basic \| worker-work \| worker-photo \| worker-review \| office-0 \| office-1 \| office-2 \| office-3 \| office-4` cross-event transfer step count; `check.assigned` to `"control" \| "check"`; The rest of the passbook `null`
  `events[].fieldKey`  ⁇  `string \| null`  ⁇  is  ⁇  Associated Field `FieldKey` or `null`  ⁇
  `events[].activeDurationMs`  ⁇  `integer \| null`  ⁇  is `form.stepLeave` or `net.slowRequest` to `1000..600000`; The rest of the passbook `null`
  `events[].ratingValue`  ⁇  `integer \| null`  ⁇  is the `survey.effort` `1..9`, `survey.fatigue` `1..7`, `check.assigned` / `check.shown` number of risk items `1..9`; The rest of the passbook `null`
  `events[].caseVersion`  ⁇  `integer \| null`  ⁇  is `>= 1` as the required file number for the Questionnaire event; The rest of the passbook `null`
  `events[].errorCode`  ⁇  `string \| null`  ⁇  is a string (extension `1..64`) with the error code at the time of `net.apiError`; The rest of the passbook `null`
- **Request Body JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["studyId", "events"],
  "properties": {
    "studyId": { "type": "string", "const": "service-handover" },
    "events": {
      "type": "array",
      "minItems": 1,
      "maxItems": 40,
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "id", "schemaVersion", "caseId", "eventName", "occurredAtMs",
          "stepKey", "fieldKey", "activeDurationMs", "ratingValue", "caseVersion", "errorCode"
        ],
        "properties": {
          "id": { "type": "string", "pattern": "^[\\w-]{8,100}$" },
          "schemaVersion": { "type": "integer", "const": 2 },
          "caseId": { "type": "string", "pattern": "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$" },
          "eventName": {
            "type": "string",
            "enum": [
              "form.stepLeave", "form.validationBlock", "form.fieldRefill",
              "net.offline", "net.reconnect", "net.slowRequest", "net.apiError",
              "pwa.queuedOffline", "check.assigned", "check.shown", "check.goField",
              "check.confirmed", "survey.shown", "survey.effort", "survey.fatigue", "survey.skipped"
            ]
          },
          "occurredAtMs": { "type": "integer", "minimum": 1700000000000 },
          "stepKey": { "type": ["string", "null"], "maxLength": 32 },
          "fieldKey": {
            "oneOf": [
              { "type": "null" },
              { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/FieldKey" }
            ]
          },
          "activeDurationMs": { "type": ["integer", "null"], "minimum": 1000, "maximum": 600000 },
          "ratingValue": { "type": ["integer", "null"], "minimum": 1, "maximum": 9 },
          "caseVersion": { "type": ["integer", "null"], "minimum": 1 },
          "errorCode": { "type": ["string", "null"], "maxLength": 64 }
        }
      }
    }
  }
}
```

#### Response 200 (JSON Schema and full return example)
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["studyId", "collectionActive", "phase", "recordedCount", "deduplicatedCount"],
  "properties": {
    "studyId": { "type": "string", "const": "service-handover" },
    "collectionActive": { "type": "boolean" },
    "phase": { "type": "string", "enum": ["baseline", "mrt", "adaptive"] },
    "recordedCount": { "type": "integer", "minimum": 0 },
    "deduplicatedCount": { "type": "integer", "minimum": 0 }
  }
}
```
- **Response 200 complete returns example**:
```json
{
  "studyId": "service-handover",
  "collectionActive": true,
  "phase": "mrt",
  "recordedCount": 3,
  "deduplicatedCount": 0
}
```

#### Error Codes
| HTTP status code| Business Error Code `errorCode`| Front-end tip `message`| Trigger Condition|
|---|---|---|---|
| `400` | `INVALID_TELEMETRY_EVENTS` | `Telemetry event format is invalid or beyond time window. `| Time stamp exceeding `[-7d, +60s]`, score sheet crossing or field grouping is not valid|
| `429` | `TELEMETRY_DAILY_BUDGET_EXCEEDED` | `Telemetry records have reached their ceiling today and new events have been omitted. `| Single account number 24 hours in excess of 2000|

---

### Interface 7.2: `POST /api/v1/research/handover/codings` (new)
- **Interface description**: Research Administrators modify the structured return entries or locally amend the standard code of the tri-channel authors' payroll (`humanTheme` and `humanReasonCode`) and verify AI references to return the latest artificial-AI consistency factor in real time to Cohen's $\kappa.
- **Allowed Role**: `researchAdmin` (Accurate Matching Service for Employee Cell Phones `RESEARCH_ADMIN_PHONE`)

#### Request Headers / Params / Body
- **Request Headers**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `Authorization`  ⁇  `string`  ⁇  is `Bearer <sessionToken>` (must belong to `RESEARCH_ADMIN_PHONE`)  ⁇
  `Origin`  ⁇  `string`  ⁇  is co-proved
  `Content-Type` `string`  ⁇  `application/json`  ⁇
- **Path Params**: None
- **Query Params**: None
- **Request Body Field Details**:
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `targetId`  ⁇  `string`  ⁇  is  ⁇  target returns modified ID or corrects tri-hum ID (UUID v4)  ⁇
  `targetKind`  ⁇  `string`  ⁇  is `"returnItem" \| "correctionTriple"`
  `humanTheme`  ⁇  `string`  ⁇  is `"missing" \| "interpretation" \| "coordination" \| "other" \| "unknown"`
  `humanReasonCode`  ⁇  `string`  ⁇  is `ReturnReasonCode` when `targetKind === "returnItem"` takes When `"correctionTriple"` takes `CorrectionReasonCode` zirconium
  `aiQuoteVerified`  ⁇  `boolean \| null`  ⁇  is `false` if the article has an AI analysis; `true` `null`  ⁇  has not been run for AI time
- **Request Body JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["targetId", "targetKind", "humanTheme", "humanReasonCode", "aiQuoteVerified"],
  "properties": {
    "targetId": { "type": "string", "pattern": "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$" },
    "targetKind": { "type": "string", "enum": ["returnItem", "correctionTriple"] },
    "humanTheme": { "type": "string", "enum": ["missing", "interpretation", "coordination", "other", "unknown"] },
    "humanReasonCode": { "type": "string", "minLength": 1, "maxLength": 64 },
    "aiQuoteVerified": { "type": ["boolean", "null"] }
  }
}
```

#### Response 200 (JSON Schema and full return example)
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["targetId", "codedAt", "agreementStats"],
  "properties": {
    "targetId": { "type": "string" },
    "codedAt": { "type": "string" },
    "agreementStats": {
      "type": "object",
      "additionalProperties": false,
      "required": ["doubleCodedCount", "exactMatchRate", "cohensKappa", "quoteVerificationRate"],
      "properties": {
        "doubleCodedCount": { "type": "integer", "minimum": 0 },
        "exactMatchRate": { "type": ["number", "null"], "minimum": 0, "maximum": 1 },
        "cohensKappa": { "type": ["number", "null"], "minimum": -1, "maximum": 1 },
        "quoteVerificationRate": { "type": ["number", "null"], "minimum": 0, "maximum": 1 }
      }
    }
  }
}
```
- **Response 200 complete returns example**:
```json
{
  "targetId": "d1111111-2222-4333-8444-555566667777",
  "codedAt": "2026-11-27T06:50:00.000Z",
  "agreementStats": {
    "doubleCodedCount": 34,
    "exactMatchRate": 0.8529,
    "cohensKappa": 0.7912,
    "quoteVerificationRate": 0.9412
  }
}
```

#### Error Codes
| HTTP status code| Business Error Code `errorCode`| Front-end tip `message`| Trigger Condition|
|---|---|---|---|
| `403` | `RESEARCH_ADMIN_ONLY` | `This function is restricted to authorized access by research administrators. `| Non-`RESEARCH_ADMIN_PHONE` account|
| `404` | `CODING_TARGET_NOT_FOUND` | `No specified handover records were found. `| `targetId` does not exist|

---

### Interface 7.3: `GET /api/v1/research/datasets/export` (new)
- **Interface description**: Research Administrator export standard HMAC sensitisation and AI training packages (support `ocel2` object-oriented process event logs, `correctionTriples` office correct tri-team training sets, `episodes` submission turnsheets) with automatic version of `datasheet` metadata.
- **allowed role**: `researchAdmin`

#### Request Headers / Params / Body
- **Request Headers**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `Authorization`  ⁇  `string`  ⁇  `Bearer <sessionToken>` (`RESEARCH_ADMIN_PHONE`)  ⁇
- **Path Params**: None
- **Query Params**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `datasetKind`  ⁇  `string`  ⁇  is `"ocel2" \| "correctionTriples" \| "episodes"`
  `from`  ⁇  `string`  ⁇  is `YYYY-MM-DD`  ⁇  XYXZ3 Days `1..366`
  `to` `string`  ⁇  `YYYY-MM-DD`  ⁇  `to >= from`
  `excludeTest`  ⁇  `string`  ⁇  No `"0" \| "1"` with the default `"1"`  ⁇
- **Request Body**: None

#### Response 200 (JSON Schema and full return example)
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["datasheet", "ocel2Payload", "correctionTriplesPayload", "episodesPayload"],
  "properties": {
    "datasheet": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "datasetKind", "schemaVersion", "generatedAt", "rangeFrom", "rangeTo",
        "excludeTest", "recordCount", "pseudonymizationMethod", "excludedPersonalFields",
        "doubleCodedCount", "cohensKappa", "knownLimitations"
      ],
      "properties": {
        "datasetKind": { "type": "string", "enum": ["ocel2", "correctionTriples", "episodes"] },
        "schemaVersion": { "type": "string" },
        "generatedAt": { "type": "string" },
        "rangeFrom": { "type": "string" },
        "rangeTo": { "type": "string" },
        "excludeTest": { "type": "boolean" },
        "recordCount": { "type": "integer", "minimum": 0 },
        "pseudonymizationMethod": { "type": "string" },
        "excludedPersonalFields": { "type": "array", "items": { "type": "string" } },
        "doubleCodedCount": { "type": "integer", "minimum": 0 },
        "cohensKappa": { "type": ["number", "null"] },
        "knownLimitations": { "type": "array", "items": { "type": "string" } }
      }
    },
    "ocel2Payload": {
      "oneOf": [
        { "type": "null" },
        {
          "type": "object",
          "additionalProperties": false,
          "required": ["objectTypes", "eventTypes", "objects", "events"],
          "properties": {
            "objectTypes": { "type": "array", "items": { "type": "string" } },
            "eventTypes": { "type": "array", "items": { "type": "string" } },
            "objects": {
              "type": "array",
              "items": {
                "type": "object",
                "additionalProperties": false,
                "required": ["id", "type", "attributes"],
                "properties": {
                  "id": { "type": "string" },
                  "type": { "type": "string", "enum": ["case", "quotation", "invoice", "photo", "staff"] },
                  "attributes": {
                    "type": "object",
                    "additionalProperties": false,
                    "required": ["role", "source", "customerType", "coverage"],
                    "properties": {
                      "role": { "type": ["string", "null"] },
                      "source": { "type": ["string", "null"] },
                      "customerType": { "type": ["string", "null"] },
                      "coverage": { "type": ["string", "null"] }
                    }
                  }
                }
              }
            },
            "events": {
              "type": "array",
              "items": {
                "type": "object",
                "additionalProperties": false,
                "required": ["id", "type", "time", "relationships", "attributes"],
                "properties": {
                  "id": { "type": "string" },
                  "type": { "type": "string" },
                  "time": { "type": "string" },
                  "relationships": {
                    "type": "array",
                    "items": {
                      "type": "object",
                      "additionalProperties": false,
                      "required": ["objectId", "qualifier"],
                      "properties": {
                        "objectId": { "type": "string" },
                        "qualifier": { "type": "string" }
                      }
                    }
                  },
                  "attributes": {
                    "type": "object",
                    "additionalProperties": false,
                    "required": ["fieldKey", "reasonCode"],
                    "properties": {
                      "fieldKey": { "type": ["string", "null"] },
                      "reasonCode": { "type": ["string", "null"] }
                    }
                  }
                }
              }
            }
          }
        }
      ]
    },
    "correctionTriplesPayload": {
      "oneOf": [
        { "type": "null" },
        {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "tripleId", "caseAlias", "workerAlias", "officeAlias", "fieldKey",
              "preset", "customerType", "coverage", "photoCount",
              "workerOriginalRedacted", "officeFinalRedacted", "reasonCode",
              "humanVerifiedTheme", "correctedAt"
            ],
            "properties": {
              "tripleId": { "type": "string" },
              "caseAlias": { "type": "string" },
              "workerAlias": { "type": "string" },
              "officeAlias": { "type": "string" },
              "fieldKey": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/FieldKey" },
              "preset": { "type": ["integer", "null"] },
              "customerType": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CustomerType" },
              "coverage": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CoverageMode" },
              "photoCount": { "type": "integer", "minimum": 0 },
              "workerOriginalRedacted": { "type": "string" },
              "officeFinalRedacted": { "type": "string" },
              "reasonCode": { "$ref": "https://maintenance.chittat.hk/schemas/v1/common-defs.json#/$defs/CorrectionReasonCode" },
              "humanVerifiedTheme": { "type": ["string", "null"] },
              "correctedAt": { "type": "string" }
            }
          }
        }
      ]
    },
    "episodesPayload": {
      "oneOf": [
        { "type": "null" },
        {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "episodeId", "caseAlias", "workerAlias", "submissionRound", "submittedAt",
              "dailySequence", "isLateShift", "mrtArm", "checkShown", "frictionZScore",
              "fillActiveMinutes", "effortRating", "fatigueRating", "returned",
              "inPlaceCorrectionCount", "reviewCycleMinutes"
            ],
            "properties": {
              "episodeId": { "type": "string" },
              "caseAlias": { "type": "string" },
              "workerAlias": { "type": "string" },
              "submissionRound": { "type": "integer", "minimum": 1 },
              "submittedAt": { "type": "string" },
              "dailySequence": { "type": "integer", "minimum": 1 },
              "isLateShift": { "type": "boolean" },
              "mrtArm": { "type": ["string", "null"], "enum": ["control", "check", null] },
              "checkShown": { "type": "boolean" },
              "frictionZScore": { "type": "number" },
              "fillActiveMinutes": { "type": ["number", "null"] },
              "effortRating": { "type": ["integer", "null"] },
              "fatigueRating": { "type": ["integer", "null"] },
              "returned": { "type": "boolean" },
              "inPlaceCorrectionCount": { "type": "integer", "minimum": 0 },
              "reviewCycleMinutes": { "type": ["integer", "null"] }
            }
          }
        }
      ]
    }
  }
}
```
- **Response 200 returns full example (when `datasetKind=correctionTriples` is in **:
```json
{
  "datasheet": {
    "datasetKind": "correctionTriples",
    "schemaVersion": "2.0.0",
    "generatedAt": "2026-11-27T07:00:00.000Z",
    "rangeFrom": "2026-10-29",
    "rangeTo": "2026-11-27",
    "excludeTest": true,
    "recordCount": 1,
    "pseudonymizationMethod": "HMAC-SHA256 study-scoped alias",
    "excludedPersonalFields": [
      "customer", "contact", "occupant", "phone", "address",
      "tower", "floor", "flat", "customerSignature", "rawNotes"
    ],
    "doubleCodedCount": 34,
    "cohensKappa": 0.7912,
    "knownLimitations": [
      "僅涵蓋維修部就地修正後已確認之案件，未確認草稿不計入。",
      "化名代碼在單一研究鹽值內穩定，仍須按內部保密規範保管。"
    ]
  },
  "ocel2Payload": null,
  "correctionTriplesPayload": [
    {
      "tripleId": "c7a12345-8888-4999-a000-111122223333",
      "caseAlias": "CASE-0042",
      "workerAlias": "STAFF-W01",
      "officeAlias": "STAFF-O01",
      "fieldKey": "model",
      "preset": 8,
      "customerType": "property",
      "coverage": "expired",
      "photoCount": 2,
      "workerOriginalRedacted": "",
      "officeFinalRedacted": "FXAQ25PVE",
      "reasonCode": "inferredFromPhoto",
      "humanVerifiedTheme": "missing",
      "correctedAt": "2026-11-27T03:10:00.000Z"
    }
  ],
  "episodesPayload": null
}
```

#### Error Codes
| HTTP status code| Business Error Code `errorCode`| Front-end tip `message`| Trigger Condition|
|---|---|---|---|
| `400` | `INVALID_EXPORT_RANGE` | `Please select a valid transfer period of between 1 and 366 days. `| Date format is illegal or over range 366 days|
| `403` | `RESEARCH_ADMIN_ONLY` | `This function is restricted to authorized access by research administrators. `| Non-Research Administrator Account|

---

## Closed loop 8: Three-storey revision of Research Station (L1 Overview this week L2 Process Map and Control Chart L3 Research Laboratory)

### Interface 8.1: `GET /api/v1/research/overview` (New — L1 Overview Default First Page for the Week)
- **Interface description**: Research Platform L1 homepage data source (real time straight from the SQL + TypeScript engine, time-consuming `< 50ms`). Returns the top of the data health strip, the 4-band roundabout and 8 weeks of Sparkline's Arctic star indicator card, and a maximum of 3 words with sample size and evidence strength “discovered this week”.
- **allowed role**: `researchAdmin`

#### Request Headers / Params / Body
- **Request Headers**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `Authorization`  ⁇  `string`  ⁇  `Bearer <sessionToken>` (`RESEARCH_ADMIN_PHONE`)  ⁇
- **Path Params**: None
- **Query Params**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `from`  ⁇  `string`  ⁇  is `YYYY-MM-DD` with a width of `1..93` days
  `to` `string`  ⁇  `YYYY-MM-DD`  ⁇  `to >= from`
  `excludeTest`  ⁇  `string`  ⁇  No `"0" \| "1"` with the default `"1"`  ⁇
- **Request Body**: None

#### Response 200 (JSON Schema and full return example)
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["rangeFrom", "rangeTo", "computedAt", "dataHealth", "northStarKpis", "weeklyInsights"],
  "properties": {
    "rangeFrom": { "type": "string" },
    "rangeTo": { "type": "string" },
    "computedAt": { "type": "string" },
    "dataHealth": {
      "type": "object",
      "additionalProperties": false,
      "required": ["telemetryCoverageRate", "totalEpisodes", "activeWorkerCount", "surveyResponseRate", "missingTimingCount", "warnings"],
      "properties": {
        "telemetryCoverageRate": { "type": ["number", "null"], "minimum": 0, "maximum": 1 },
        "totalEpisodes": { "type": "integer", "minimum": 0 },
        "activeWorkerCount": { "type": "integer", "minimum": 0 },
        "surveyResponseRate": { "type": ["number", "null"], "minimum": 0, "maximum": 1 },
        "missingTimingCount": { "type": "integer", "minimum": 0 },
        "warnings": { "type": "array", "items": { "type": "string" } }
      }
    },
    "northStarKpis": {
      "type": "object",
      "additionalProperties": false,
      "required": ["firstPassYield", "submitToConfirmMinutes", "fieldToInvoiceHours", "returnedEpisodeCount"],
      "properties": {
        "firstPassYield": { "$ref": "#/$defs/KpiMetricCard" },
        "submitToConfirmMinutes": { "$ref": "#/$defs/KpiMetricCard" },
        "fieldToInvoiceHours": { "$ref": "#/$defs/KpiMetricCard" },
        "returnedEpisodeCount": { "$ref": "#/$defs/KpiMetricCard" }
      }
    },
    "weeklyInsights": {
      "type": "array",
      "maxItems": 3,
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["id", "headline", "plainDetail", "sampleSize", "evidenceLevel", "targetTab"],
        "properties": {
          "id": { "type": "string" },
          "headline": { "type": "string" },
          "plainDetail": { "type": "string" },
          "sampleSize": { "type": "integer", "minimum": 0 },
          "evidenceLevel": { "type": "string", "enum": ["strong", "moderate", "preliminary", "insufficient"] },
          "targetTab": { "type": "string", "enum": ["processMap", "laboratory", "codings"] }
        }
      }
    }
  },
  "$defs": {
    "KpiMetricCard": {
      "type": "object",
      "additionalProperties": false,
      "required": ["label", "unit", "currentValue", "previousPeriodValue", "deltaValue", "deltaDirection", "isImprovement", "sampleSize", "weeklySparkline"],
      "properties": {
        "label": { "type": "string" },
        "unit": { "type": "string", "enum": ["ratio", "minutes", "hours", "count"] },
        "currentValue": { "type": ["number", "null"] },
        "previousPeriodValue": { "type": ["number", "null"] },
        "deltaValue": { "type": ["number", "null"] },
        "deltaDirection": { "type": "string", "enum": ["up", "down", "flat", "unavailable"] },
        "isImprovement": { "type": ["boolean", "null"] },
        "sampleSize": { "type": "integer", "minimum": 0 },
        "weeklySparkline": {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": ["weekStart", "value", "n"],
            "properties": {
              "weekStart": { "type": "string" },
              "value": { "type": ["number", "null"] },
              "n": { "type": "integer", "minimum": 0 }
            }
          }
        }
      }
    }
  }
}
```
- **Response 200 complete returns example**:
```json
{
  "rangeFrom": "2026-10-29",
  "rangeTo": "2026-11-27",
  "computedAt": "2026-11-27T07:02:00.000Z",
  "dataHealth": {
    "telemetryCoverageRate": 0.9375,
    "totalEpisodes": 48,
    "activeWorkerCount": 5,
    "surveyResponseRate": 0.75,
    "missingTimingCount": 3,
    "warnings": [
      "有 3 次提交因舊版頁面未升級而缺少步驟停留時間。"
    ]
  },
  "northStarKpis": {
    "firstPassYield": {
      "label": "首次通過率",
      "unit": "ratio",
      "currentValue": 0.7917,
      "previousPeriodValue": 0.7273,
      "deltaValue": 0.0644,
      "deltaDirection": "up",
      "isImprovement": true,
      "sampleSize": 48,
      "weeklySparkline": [
        { "weekStart": "2026-11-02", "value": 0.7273, "n": 11 },
        { "weekStart": "2026-11-09", "value": 0.75, "n": 12 },
        { "weekStart": "2026-11-16", "value": 0.8462, "n": 13 },
        { "weekStart": "2026-11-23", "value": 0.8333, "n": 12 }
      ]
    },
    "submitToConfirmMinutes": {
      "label": "提交→確認中位耗時",
      "unit": "minutes",
      "currentValue": 165,
      "previousPeriodValue": 210,
      "deltaValue": -45,
      "deltaDirection": "down",
      "isImprovement": true,
      "sampleSize": 44,
      "weeklySparkline": [
        { "weekStart": "2026-11-02", "value": 215, "n": 10 },
        { "weekStart": "2026-11-09", "value": 190, "n": 11 },
        { "weekStart": "2026-11-16", "value": 155, "n": 12 },
        { "weekStart": "2026-11-23", "value": 148, "n": 11 }
      ]
    },
    "fieldToInvoiceHours": {
      "label": "現場完工→簽發發票中位時數",
      "unit": "hours",
      "currentValue": 38.5,
      "previousPeriodValue": 46.0,
      "deltaValue": -7.5,
      "deltaDirection": "down",
      "isImprovement": true,
      "sampleSize": 39,
      "weeklySparkline": [
        { "weekStart": "2026-11-02", "value": 47.2, "n": 9 },
        { "weekStart": "2026-11-09", "value": 42.0, "n": 10 },
        { "weekStart": "2026-11-16", "value": 36.8, "n": 10 },
        { "weekStart": "2026-11-23", "value": 35.1, "n": 10 }
      ]
    },
    "returnedEpisodeCount": {
      "label": "期間退回補交次數",
      "unit": "count",
      "currentValue": 10,
      "previousPeriodValue": 14,
      "deltaValue": -4,
      "deltaDirection": "down",
      "isImprovement": true,
      "sampleSize": 48,
      "weeklySparkline": [
        { "weekStart": "2026-11-02", "value": 4, "n": 11 },
        { "weekStart": "2026-11-09", "value": 3, "n": 12 },
        { "weekStart": "2026-11-16", "value": 2, "n": 13 },
        { "weekStart": "2026-11-23", "value": 1, "n": 12 }
      ]
    }
  },
  "weeklyInsights": [
    {
      "id": "insight-bottleneck",
      "headline": "最大耗時環節集中在「已確認 → 簽發發票 PDF」",
      "plainDetail": "該環節中位耗時為 230 分鐘，佔整體內部流轉時間 58%，建議開啟每日 09:00 待出單匯總提醒。",
      "sampleSize": 39,
      "evidenceLevel": "moderate",
      "targetTab": "processMap"
    },
    {
      "id": "insight-in-place",
      "headline": "維修部就地補全設備型號減少了 7 次潛在退單",
      "plainDetail": "期間共有 7 張服務單由維修部對照銘牌相片直接補全 model 欄位並確認，免除了師傅重複補交。",
      "sampleSize": 44,
      "evidenceLevel": "moderate",
      "targetTab": "codings"
    }
  ]
}
```

#### Error Codes
| HTTP status code| Business Error Code `errorCode`| Front-end tip `message`| Trigger Condition|
|---|---|---|---|
| `400` | `INVALID_DATE_RANGE` | `Please select a period of between 1 and 93. `| Date format error or more than 93 days|
| `403` | `RESEARCH_ADMIN_ONLY` | `This function is restricted to authorized access by research administrators. `| Non-Research Administrator|

---

### Interface 8.2: `GET /api/v1/research/process-map` (New — L2 flow map and control map monitoring)
- **Interface description**: research platform L2 data source (synthetic go-live, real-time real-time straight calculation in Worker). Returns directly following the DFG node and the curve with directional side (marking bottlenecks and returning modification circuits, with list of reasons for drilling and pseudonym cases), mainstream process variants, weekly return revision rate of the SAP `p-chart` control map and handover cycle Kaplan-Meier survival curve (not confirming right-hand deletion cases in visible processing).
- **allowed role**: `researchAdmin`

#### Request Headers / Params / Body
- **Request Headers**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `Authorization`  ⁇  `string`  ⁇  `Bearer <sessionToken>` (`RESEARCH_ADMIN_PHONE`)  ⁇
- **Path Params**: None
- **Query Params**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `from`  ⁇  `string`  ⁇  is `YYYY-MM-DD` with a width of `1..93` days
  `to` `string`  ⁇  `YYYY-MM-DD`  ⁇  `to >= from`
  `excludeTest`  ⁇  `string`  ⁇  No `"0" \| "1"` with the default `"1"`  ⁇
- **Request Body**: None

#### Response 200 (JSON Schema and full return example)
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["dfgNodes", "dfgEdges", "variants", "spcControlChart", "survivalCurve"],
  "properties": {
    "dfgNodes": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["nodeId", "label", "caseCount", "activeStayingCount"],
        "properties": {
          "nodeId": { "type": "string" },
          "label": { "type": "string" },
          "caseCount": { "type": "integer", "minimum": 0 },
          "activeStayingCount": { "type": "integer", "minimum": 0 }
        }
      }
    },
    "dfgEdges": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "edgeId", "sourceNodeId", "targetNodeId", "transitionCount",
          "medianMinutes", "p90Minutes", "isBottleneck",
          "isReturnLoop", "topReasons", "topFields", "sampleCaseAliases"
        ],
        "properties": {
          "edgeId": { "type": "string" },
          "sourceNodeId": { "type": "string" },
          "targetNodeId": { "type": "string" },
          "transitionCount": { "type": "integer", "minimum": 1 },
          "medianMinutes": { "type": "number", "minimum": 0 },
          "p90Minutes": { "type": "number", "minimum": 0 },
          "isBottleneck": { "type": "boolean" },
          "isReturnLoop": { "type": "boolean" },
          "topReasons": {
            "type": "array",
            "maxItems": 3,
            "items": {
              "type": "object",
              "additionalProperties": false,
              "required": ["reasonCode", "count"],
              "properties": {
                "reasonCode": { "type": "string" },
                "count": { "type": "integer", "minimum": 1 }
              }
            }
          },
          "topFields": {
            "type": "array",
            "maxItems": 3,
            "items": {
              "type": "object",
              "additionalProperties": false,
              "required": ["fieldKey", "count"],
              "properties": {
                "fieldKey": { "type": "string" },
                "count": { "type": "integer", "minimum": 1 }
              }
            }
          },
          "sampleCaseAliases": { "type": "array", "maxItems": 10, "items": { "type": "string" } }
        }
      }
    },
    "variants": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["pathLabels", "caseCount", "shareRatio", "isConformingIdealPath"],
        "properties": {
          "pathLabels": { "type": "array", "items": { "type": "string" } },
          "caseCount": { "type": "integer", "minimum": 1 },
          "shareRatio": { "type": "number", "minimum": 0, "maximum": 1 },
          "isConformingIdealPath": { "type": "boolean" }
        }
      }
    },
    "spcControlChart": {
      "type": "object",
      "additionalProperties": false,
      "required": ["metricName", "centerLine", "points"],
      "properties": {
        "metricName": { "type": "string" },
        "centerLine": { "type": ["number", "null"], "minimum": 0, "maximum": 1 },
        "points": {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "weekStart", "totalSubmissions", "returnedCount", "returnRate",
              "lowerControlLimit", "upperControlLimit", "limitMethod",
              "lowSampleWarning", "outOfControl"
            ],
            "properties": {
              "weekStart": { "type": "string" },
              "totalSubmissions": { "type": "integer", "minimum": 0 },
              "returnedCount": { "type": "integer", "minimum": 0 },
              "returnRate": { "type": ["number", "null"], "minimum": 0, "maximum": 1 },
              "lowerControlLimit": { "type": ["number", "null"], "minimum": 0, "maximum": 1 },
              "upperControlLimit": { "type": ["number", "null"], "minimum": 0, "maximum": 1 },
              "limitMethod": { "type": "string", "enum": ["exactBinomial", "normal3Sigma", "none"] },
              "lowSampleWarning": { "type": "boolean" },
              "outOfControl": { "type": "boolean" }
            }
          }
        }
      }
    },
    "survivalCurve": {
      "type": "object",
      "additionalProperties": false,
      "required": ["totalSubmittedCases", "confirmedEventCount", "rightCensoredCount", "medianSurvivalHours", "steps"],
      "properties": {
        "totalSubmittedCases": { "type": "integer", "minimum": 0 },
        "confirmedEventCount": { "type": "integer", "minimum": 0 },
        "rightCensoredCount": { "type": "integer", "minimum": 0 },
        "medianSurvivalHours": { "type": ["number", "null"], "minimum": 0 },
        "steps": {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": ["elapsedHours", "unconfirmedProbability", "atRiskCount", "censoredAtStepCount"],
            "properties": {
              "elapsedHours": { "type": "number", "minimum": 0 },
              "unconfirmedProbability": { "type": "number", "minimum": 0, "maximum": 1 },
              "atRiskCount": { "type": "integer", "minimum": 0 },
              "censoredAtStepCount": { "type": "integer", "minimum": 0 }
            }
          }
        }
      }
    }
  }
}
```
- **Response 200 complete returns example**:
```json
{
  "dfgNodes": [
    { "nodeId": "fieldFill", "label": "現場填單", "caseCount": 48, "activeStayingCount": 2 },
    { "nodeId": "submitted", "label": "已提交待覆核", "caseCount": 46, "activeStayingCount": 4 },
    { "nodeId": "returned", "label": "退回師傅補充", "caseCount": 10, "activeStayingCount": 3 },
    { "nodeId": "confirmed", "label": "維修部已確認", "caseCount": 39, "activeStayingCount": 2 },
    { "nodeId": "issued", "label": "已簽發報價/發票", "caseCount": 37, "activeStayingCount": 0 }
  ],
  "dfgEdges": [
    {
      "edgeId": "submitted->returned",
      "sourceNodeId": "submitted",
      "targetNodeId": "returned",
      "transitionCount": 10,
      "medianMinutes": 75,
      "p90Minutes": 195,
      "isBottleneck": false,
      "isReturnLoop": true,
      "topReasons": [
        { "reasonCode": "blurryPhoto", "count": 5 },
        { "reasonCode": "timeDiscrepancy", "count": 3 }
      ],
      "topFields": [
        { "fieldKey": "photos", "count": 5 },
        { "fieldKey": "completedAt", "count": 3 }
      ],
      "sampleCaseAliases": ["CASE-0018", "CASE-0029", "CASE-0041"]
    },
    {
      "edgeId": "confirmed->issued",
      "sourceNodeId": "confirmed",
      "targetNodeId": "issued",
      "transitionCount": 37,
      "medianMinutes": 230,
      "p90Minutes": 510,
      "isBottleneck": true,
      "isReturnLoop": false,
      "topReasons": [],
      "topFields": [],
      "sampleCaseAliases": ["CASE-0012", "CASE-0035"]
    }
  ],
  "variants": [
    {
      "pathLabels": ["現場填單", "已提交待覆核", "維修部已確認", "已簽發報價/發票"],
      "caseCount": 30,
      "shareRatio": 0.6522,
      "isConformingIdealPath": true
    },
    {
      "pathLabels": ["現場填單", "已提交待覆核", "退回師傅補充", "已提交待覆核", "維修部已確認", "已簽發報價/發票"],
      "caseCount": 7,
      "shareRatio": 0.1522,
      "isConformingIdealPath": false
    }
  ],
  "spcControlChart": {
    "metricName": "週度服務單退回率 (p-chart)",
    "centerLine": 0.2083,
    "points": [
      {
        "weekStart": "2026-11-02",
        "totalSubmissions": 11,
        "returnedCount": 4,
        "returnRate": 0.3636,
        "lowerControlLimit": 0.0,
        "upperControlLimit": 0.5455,
        "limitMethod": "exactBinomial",
        "lowSampleWarning": true,
        "outOfControl": false
      },
      {
        "weekStart": "2026-11-23",
        "totalSubmissions": 12,
        "returnedCount": 1,
        "returnRate": 0.0833,
        "lowerControlLimit": 0.0,
        "upperControlLimit": 0.5,
        "limitMethod": "exactBinomial",
        "lowSampleWarning": true,
        "outOfControl": false
      }
    ]
  },
  "survivalCurve": {
    "totalSubmittedCases": 46,
    "confirmedEventCount": 39,
    "rightCensoredCount": 7,
    "medianSurvivalHours": 2.75,
    "steps": [
      { "elapsedHours": 0.0, "unconfirmedProbability": 1.0, "atRiskCount": 46, "censoredAtStepCount": 0 },
      { "elapsedHours": 2.0, "unconfirmedProbability": 0.6087, "atRiskCount": 28, "censoredAtStepCount": 3 },
      { "elapsedHours": 4.0, "unconfirmedProbability": 0.2435, "atRiskCount": 11, "censoredAtStepCount": 4 }
    ]
  }
}
```

#### Error Codes
| HTTP status code| Business Error Code `errorCode`| Front-end tip `message`| Trigger Condition|
|---|---|---|---|
| `400` | `INVALID_DATE_RANGE` | `Please select a period of between 1 and 93. `| Date span is illegal|
| `403` | `RESEARCH_ADMIN_ONLY` | `This function is restricted to authorized access by research administrators. `| Non-Research Administrator|

---

### Interface 8.3: `GET /api/v1/research/laboratory` (revision upgrade - L3 research laboratory and shadow risk model)
- **Interface description**: Read high-level statistical snapshots in `analytics_snapshots` (returns to `snapshotStatus = "pendingBatch"` and sample collection progress bars if Python batch snapshots are not available in the specified area). A calibration assessment indicator containing the H1-H4 scenario, a summary of the white-tongue effect, a lateral distribution of the Bayes stratification, and the LightGBM+SHAP return to modify the risk shadow model.
- **allowed role**: `researchAdmin`

#### Request Headers / Params / Body
- **Request Headers**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `Authorization`  ⁇  `string`  ⁇  `Bearer <sessionToken>` (`RESEARCH_ADMIN_PHONE`)  ⁇
- **Path Params**: None
- **Query Params**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `from`  ⁇  `string`  ⁇  is `YYYY-MM-DD` with a width of `1..366` days
  `to` `string`  ⁇  `YYYY-MM-DD`  ⁇
  `excludeTest`  ⁇  `string`  ⁇  No `"0" \| "1"` with the default `"1"`  ⁇
- **Request Body**: None

#### Response 200 (JSON Schema and full return example)
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["snapshotStatus", "algoVersion", "computedAt", "hypotheses", "mrtSummary", "shadowRiskModel"],
  "properties": {
    "snapshotStatus": { "type": "string", "enum": ["ready", "pendingBatch"] },
    "algoVersion": { "type": "string" },
    "computedAt": { "type": ["string", "null"] },
    "hypotheses": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "hypothesisCode", "title", "currentSampleSize", "targetSampleSize",
          "evidenceLevel", "plainSummary", "posteriorMeanEffect",
          "hdi95Lower", "hdi95Upper", "posteriorDirectionProb"
        ],
        "properties": {
          "hypothesisCode": { "type": "string", "enum": ["H1", "H2", "H3", "H4"] },
          "title": { "type": "string" },
          "currentSampleSize": { "type": "integer", "minimum": 0 },
          "targetSampleSize": { "type": "integer", "minimum": 1 },
          "evidenceLevel": { "type": "string", "enum": ["strong", "moderate", "preliminary", "insufficient"] },
          "plainSummary": { "type": "string" },
          "posteriorMeanEffect": { "type": ["number", "null"] },
          "hdi95Lower": { "type": ["number", "null"] },
          "hdi95Upper": { "type": ["number", "null"] },
          "posteriorDirectionProb": { "type": ["number", "null"], "minimum": 0, "maximum": 1 }
        }
      }
    },
    "mrtSummary": {
      "type": "object",
      "additionalProperties": false,
      "required": ["controlCount", "controlReturnRate", "checkCardCount", "checkCardReturnRate"],
      "properties": {
        "controlCount": { "type": "integer", "minimum": 0 },
        "controlReturnRate": { "type": ["number", "null"], "minimum": 0, "maximum": 1 },
        "checkCardCount": { "type": "integer", "minimum": 0 },
        "checkCardReturnRate": { "type": ["number", "null"], "minimum": 0, "maximum": 1 }
      }
    },
    "shadowRiskModel": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "deploymentMode", "modelVersion", "evaluatedCaseCount",
        "promotionThresholdCases", "aucRoc", "brierScore",
        "readyForMrtPromotion", "calibrationBins", "topShapFeatures"
      ],
      "properties": {
        "deploymentMode": { "type": "string", "enum": ["shadowOnly", "mrtArm"] },
        "modelVersion": { "type": "string" },
        "evaluatedCaseCount": { "type": "integer", "minimum": 0 },
        "promotionThresholdCases": { "type": "integer", "minimum": 200 },
        "aucRoc": { "type": ["number", "null"], "minimum": 0, "maximum": 1 },
        "brierScore": { "type": ["number", "null"], "minimum": 0, "maximum": 1 },
        "readyForMrtPromotion": { "type": "boolean" },
        "calibrationBins": {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": ["binIndex", "meanPredictedProb", "observedReturnRate", "count"],
            "properties": {
              "binIndex": { "type": "integer", "minimum": 1, "maximum": 10 },
              "meanPredictedProb": { "type": "number", "minimum": 0, "maximum": 1 },
              "observedReturnRate": { "type": "number", "minimum": 0, "maximum": 1 },
              "count": { "type": "integer", "minimum": 1 }
            }
          }
        },
        "topShapFeatures": {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": ["featureName", "plainLabel", "meanAbsShap"],
            "properties": {
              "featureName": { "type": "string" },
              "plainLabel": { "type": "string" },
              "meanAbsShap": { "type": "number", "minimum": 0 }
            }
          }
        }
      }
    }
  }
}
```
- **Response 200 complete returns example**:
```json
{
  "snapshotStatus": "ready",
  "algoVersion": "pymc-lgbm-2.0.0",
  "computedAt": "2026-11-27T02:00:00.000Z",
  "hypotheses": [
    {
      "hypothesisCode": "H4",
      "title": "提交前核對卡對退回率的影響",
      "currentSampleSize": 48,
      "targetSampleSize": 120,
      "evidenceLevel": "preliminary",
      "plainSummary": "已有 48/120 筆隨機分組樣本：顯示核對卡時退回率平均低約 4.8 個百分點（95% 可信區間 -13.2% 至 +3.5%，有效後驗概率 82.4%），仍需繼續累積樣本。",
      "posteriorMeanEffect": -0.048,
      "hdi95Lower": -0.132,
      "hdi95Upper": 0.035,
      "posteriorDirectionProb": 0.824
    }
  ],
  "mrtSummary": {
    "controlCount": 23,
    "controlReturnRate": 0.2609,
    "checkCardCount": 25,
    "checkCardReturnRate": 0.16
  },
  "shadowRiskModel": {
    "deploymentMode": "shadowOnly",
    "modelVersion": "lgbm-shadow-0.1.0",
    "evaluatedCaseCount": 48,
    "promotionThresholdCases": 200,
    "aucRoc": null,
    "brierScore": null,
    "readyForMrtPromotion": false,
    "calibrationBins": [],
    "topShapFeatures": [
      {
        "featureName": "missingModelWithReplacePreset",
        "plainLabel": "更換類項目未填寫設備型號",
        "meanAbsShap": 0.412
      }
    ]
  }
}
```

#### Error Codes
| HTTP status code| Business Error Code `errorCode`| Front-end tip `message`| Trigger Condition|
|---|---|---|---|
| `400` | `INVALID_DATE_RANGE` | `Please select the period between 1 and 366 days. `| Date span is illegal|
| `403` | `RESEARCH_ADMIN_ONLY` | `This function is restricted to authorized access by research administrators. `| Non-Research Administrator|

---

### Interface 8.4: `POST /api/v1/research/snapshots/refresh` (new)
- **Interface description**: Research Administrators register a deep statistical recalculation task between specified dates (to write to the database team list and to wake up immediately if GitHub Actions Webhook or Docker Python analyser is configured) to avoid blocking online requests.
- **allowed role**: `researchAdmin`

#### Request Headers / Params / Body
- **Request Headers**：
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `Authorization`  ⁇  `string`  ⁇  `Bearer <sessionToken>` (`RESEARCH_ADMIN_PHONE`)  ⁇
  `Origin`  ⁇  `string`  ⁇  is co-proved
  `Content-Type` `string`  ⁇  `application/json`  ⁇
- **Path Params**: None
- **Query Params**: None
- **Request Body Field Details**:
  ⁇  Field name  ⁇  Data type  ⁇  Whether or not to fill  ⁇  Verification rules  ⁇
  |---|---|---|---|
  `rangeFrom` `string`  ⁇  `YYYY-MM-DD`  ⁇
  `rangeTo`  ⁇  `string`  ⁇  is `YYYY-MM-DD` with a width of `1..366` days
  `excludeTest`  ⁇  `boolean`  ⁇  is  ⁇  Whether or not to exclude tests and greyscale records
- **Request Body JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["rangeFrom", "rangeTo", "excludeTest"],
  "properties": {
    "rangeFrom": { "type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$" },
    "rangeTo": { "type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$" },
    "excludeTest": { "type": "boolean" }
  }
}
```

#### Response 200 (JSON Schema and full return example)
- **Response JSON Schema**：
```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["jobId", "status", "requestedAt", "dispatchMode"],
  "properties": {
    "jobId": { "type": "string" },
    "status": { "type": "string", "enum": ["queued", "running"] },
    "requestedAt": { "type": "string" },
    "dispatchMode": { "type": "string", "enum": ["webhookDispatched", "queuedForNextBatch", "dockerWorkerClaimed"] }
  }
}
```
- **Response 200 complete returns example**:
```json
{
  "jobId": "8899aabb-ccdd-4eef-8001-223344556677",
  "status": "queued",
  "requestedAt": "2026-11-27T07:05:00.000Z",
  "dispatchMode": "webhookDispatched"
}
```

#### Error Codes
| HTTP status code| Business Error Code `errorCode`| Front-end tip `message`| Trigger Condition|
|---|---|---|---|
| `400` | `INVALID_DATE_RANGE` | `Please select the period between 1 and 366 days. `| Date format invalid or range exceeding|
| `403` | `RESEARCH_ADMIN_ONLY` | `This function is restricted to authorized access by research administrators. `| Non-Research Administrator|
| `429` | `REFRESH_ALREADY_IN_PROGRESS` | `The analytical tasks for the same period are being calculated and should be updated later. `| Re-activate the same area in 5 minutes.|
