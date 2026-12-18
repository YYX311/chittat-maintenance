import { z } from "zod";
import { ApiV1HttpError, zodIssuesToInvalidFields, type InvalidFieldDetail } from "./http";

export const UUID_V4_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export const HK_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const MONEY_STRING_REGEX = /^\d{1,9}(\.\d{1,2})?$/;

export const CASE_STATUS_VALUES = [
  "editing",
  "submitted",
  "needsInfo",
  "draft",
  "revision",
  "approved",
  "issued",
] as const;

export type CaseStatusV1 = (typeof CASE_STATUS_VALUES)[number];

export const WORKSPACE_STATUS_FILTER_VALUES = [
  "all",
  "submitted",
  "needsInfo",
  "draft",
  "revision",
  "approved",
  "issued",
  "editing",
] as const;

export type WorkspaceStatusFilterV1 = (typeof WORKSPACE_STATUS_FILTER_VALUES)[number];

export const RETURNABLE_FIELD_KEYS = [
  "date",
  "address",
  "tower",
  "floor",
  "flat",
  "customerType",
  "customer",
  "contact",
  "occupant",
  "phone",
  "brand",
  "material",
  "notes",
  "startedAt",
  "completedAt",
  "serviceRemark1",
  "serviceRemark2",
  "serviceRemark3",
  "items",
  "preset",
  "description",
  "model",
  "qty",
  "unit",
  "reference",
  "photos",
] as const;

export type ReturnableFieldKeyV1 = (typeof RETURNABLE_FIELD_KEYS)[number];

export const ITEM_LEVEL_RETURN_FIELD_KEYS = [
  "preset",
  "description",
  "model",
  "brand",
  "qty",
  "unit",
  "reference",
] as const;

export type ItemLevelReturnFieldKeyV1 = (typeof ITEM_LEVEL_RETURN_FIELD_KEYS)[number];

export const ITEM_LEVEL_RETURN_FIELD_KEY_SET: ReadonlySet<string> = new Set(
  ITEM_LEVEL_RETURN_FIELD_KEYS,
);

export const RETURN_REASON_CODES = [
  "missingPhoto",
  "blurryPhoto",
  "equipmentMismatch",
  "quantityDiscrepancy",
  "unclearDescription",
  "timeDiscrepancy",
  "locationMismatch",
  "customerRequestChanged",
  "other",
] as const;

export type ReturnReasonCodeV1 = (typeof RETURN_REASON_CODES)[number];

export function isValidCalendarDate(value: string): boolean {
  if (!HK_DATE_REGEX.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export const UuidV4Schema = z
  .string()
  .regex(UUID_V4_REGEX, "Must be a lowercase UUID v4");

export const HkDateSchema = z
  .string()
  .regex(HK_DATE_REGEX, "Must be YYYY-MM-DD")
  .refine(isValidCalendarDate, "Must be a valid calendar date");

export const WorkspaceQuerySchema = z.strictObject({
  statusFilter: z.enum(WORKSPACE_STATUS_FILTER_VALUES).default("all"),
});

export type WorkspaceQueryV1 = z.infer<typeof WorkspaceQuerySchema>;

export const CreateCaseV1BodySchema = z.strictObject({
  clientId: UuidV4Schema,
  date: HkDateSchema,
  customerType: z.enum(["property", "owner"]),
  address: z.string().max(500).optional(),
  tower: z.string().max(100).optional(),
  floor: z.string().max(100).optional(),
  flat: z.string().max(100).optional(),
  customer: z.string().max(300).optional(),
  contact: z.string().max(200).optional(),
  occupant: z.string().max(200).optional(),
  phone: z.string().max(64).optional(),
  projectId: UuidV4Schema.nullable().optional(),
  projectCode: z.string().max(40).optional(),
});

export type CreateCaseV1Body = z.infer<typeof CreateCaseV1BodySchema>;

export const CaseDetailQuerySchema = z.strictObject({
  markReviewOpened: z.enum(["true", "false"]).default("false"),
});

export type CaseDetailQueryV1 = z.infer<typeof CaseDetailQuerySchema>;

export const ReturnCaseItemV1Schema = z.strictObject({
  fieldKey: z.enum(RETURNABLE_FIELD_KEYS),
  itemId: z.string().max(100).nullable(),
  photoId: z.string().max(100).nullable(),
  reasonCode: z.enum(RETURN_REASON_CODES),
  instruction: z.string().max(500),
});

export type ReturnCaseItemV1 = z.infer<typeof ReturnCaseItemV1Schema>;

export const ReturnCaseV1BodySchema = z.strictObject({
  serverVersion: z.number().int().min(0),
  items: z.array(ReturnCaseItemV1Schema).min(1).max(20),
});

export type ReturnCaseV1Body = z.infer<typeof ReturnCaseV1BodySchema>;

export const SubmitResolutionItemV1Schema = z.strictObject({
  feedbackId: UuidV4Schema,
  workerReply: z.string().max(500),
});

export type SubmitResolutionItemV1 = z.infer<typeof SubmitResolutionItemV1Schema>;

export const SubmitCaseV1BodySchema = z.strictObject({
  serverVersion: z.number().int().min(0),
  resolutions: z.array(SubmitResolutionItemV1Schema).max(50),
});

export type SubmitCaseV1Body = z.infer<typeof SubmitCaseV1BodySchema>;

function searchParamsToStrictRecord(searchParams: URLSearchParams): Record<string, string | string[]> {
  const obj: Record<string, string | string[]> = {};
  for (const [key, value] of searchParams.entries()) {
    if (Object.hasOwn(obj, key)) {
      const prev = obj[key];
      obj[key] = Array.isArray(prev) ? [...prev, value] : [prev, value];
    } else {
      obj[key] = value;
    }
  }
  return obj;
}

export function parseWorkspaceQueryV1(searchParams: URLSearchParams): WorkspaceQueryV1 {
  const result = WorkspaceQuerySchema.safeParse(searchParamsToStrictRecord(searchParams));
  if (!result.success) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_QUERY_PARAMS",
      message: "篩選條件格式不正確。",
      invalidFields: zodIssuesToInvalidFields(result.error.issues),
    });
  }
  return result.data;
}

export function parseCaseDetailQueryV1(searchParams: URLSearchParams): { markReviewOpened: boolean } {
  const result = CaseDetailQuerySchema.safeParse(searchParamsToStrictRecord(searchParams));
  if (!result.success) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_QUERY_PARAMS",
      message: "篩選條件格式不正確。",
      invalidFields: zodIssuesToInvalidFields(result.error.issues),
    });
  }
  return { markReviewOpened: result.data.markReviewOpened === "true" };
}

export function parseCaseIdV1(caseId: string): string {
  const result = UuidV4Schema.safeParse(caseId);
  if (!result.success) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_CASE_ID",
      message: "任務編號格式不正確。",
      caseId: null,
      invalidFields: [{ fieldKey: "caseId", itemId: null, reason: "Must be a lowercase UUID v4" }],
    });
  }
  return result.data;
}

export function parseCreateCaseBodyV1(raw: Record<string, unknown>): CreateCaseV1Body {
  const result = CreateCaseV1BodySchema.safeParse(raw);
  if (!result.success) {
    const invalidFields = zodIssuesToInvalidFields(result.error.issues);
    const hasClientIdError = invalidFields.some((item) => item.fieldKey === "clientId");
    if (hasClientIdError) {
      throw new ApiV1HttpError({
        status: 400,
        errorCode: "INVALID_CLIENT_ID",
        message: "任務識別碼格式無效，請刷新重試。",
        invalidFields,
      });
    }
    const hasProjectError = invalidFields.some(
      (item) => item.fieldKey === "projectId" || item.fieldKey === "projectCode",
    );
    if (hasProjectError) {
      throw new ApiV1HttpError({
        status: 400,
        errorCode: "INVALID_PROJECT",
        message: "所選 Project Code 無效或已停用。",
        invalidFields,
      });
    }
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_REQUEST_BODY",
      message: "請求內容格式不正確。",
      invalidFields,
    });
  }
  return result.data;
}

export function parseOptionalIdempotencyKey(
  headerValue: string | null,
  caseId: string | null = null,
): string | null {
  if (headerValue === null) return null;
  const result = UuidV4Schema.safeParse(headerValue);
  if (!result.success) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_REQUEST_BODY",
      message: "請求內容格式不正確。",
      caseId,
      invalidFields: [
        {
          fieldKey: "idempotencyKey",
          itemId: null,
          reason: "X-Idempotency-Key must be a lowercase UUID v4",
        },
      ],
    });
  }
  return result.data;
}

export function parseReturnCaseBodyV1(
  raw: Record<string, unknown>,
  caseId: string | null = null,
): ReturnCaseV1Body {
  const result = ReturnCaseV1BodySchema.safeParse(raw);
  if (!result.success) {
    const rawItems = Array.isArray(raw.items) ? raw.items : null;
    const itemIssues: InvalidFieldDetail[] = [];
    let hasTopLevelNonItemIssue = false;

    for (const issue of result.error.issues) {
      if (issue.path[0] === "items") {
        const idx = typeof issue.path[1] === "number" ? issue.path[1] : null;
        const rawEntry =
          idx !== null && rawItems && rawItems[idx] && typeof rawItems[idx] === "object"
            ? (rawItems[idx] as Record<string, unknown>)
            : null;
        const entryItemId =
          rawEntry && typeof rawEntry.itemId === "string" && rawEntry.itemId.length > 0
            ? rawEntry.itemId.slice(0, 100)
            : null;

        if (issue.code === "unrecognized_keys" && Array.isArray(issue.keys) && issue.keys.length > 0) {
          for (const key of issue.keys) {
            itemIssues.push({
              fieldKey: String(key).slice(0, 64),
              itemId: entryItemId,
              reason: `Unrecognized field on return item: ${key}`,
            });
          }
        } else {
          const propName = issue.path.length >= 3 ? String(issue.path[2]) : "items";
          const fieldKey =
            propName === "fieldKey" && rawEntry && typeof rawEntry.fieldKey === "string" && rawEntry.fieldKey.trim()
              ? rawEntry.fieldKey.trim().slice(0, 64)
              : propName.slice(0, 64);
          itemIssues.push({
            fieldKey,
            itemId: entryItemId,
            reason: issue.message.slice(0, 300),
          });
        }
      } else {
        hasTopLevelNonItemIssue = true;
      }
    }

    if (itemIssues.length > 0 && !hasTopLevelNonItemIssue) {
      throw new ApiV1HttpError({
        status: 400,
        errorCode: "INVALID_RETURN_ITEMS",
        message: "請至少標註一項具體退回欄位及說明。",
        caseId,
        invalidFields: itemIssues,
      });
    }

    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_REQUEST_BODY",
      message: "請求內容格式不正確。",
      caseId,
      invalidFields: zodIssuesToInvalidFields(result.error.issues),
    });
  }

  const invalidFields: InvalidFieldDetail[] = [];
  const normalizedItems: ReturnCaseItemV1[] = [];

  for (const item of result.data.items) {
    const isItemLevel = ITEM_LEVEL_RETURN_FIELD_KEY_SET.has(item.fieldKey);
    const trimmedItemId = item.itemId === null ? null : item.itemId.trim();
    const trimmedPhotoId = item.photoId === null ? null : item.photoId.trim();
    const trimmedInstruction = item.instruction.trim();

    if (isItemLevel) {
      if (!trimmedItemId) {
        invalidFields.push({
          fieldKey: item.fieldKey,
          itemId: item.itemId,
          reason: `Item-level field "${item.fieldKey}" requires a non-empty itemId`,
        });
      }
    } else if (item.itemId !== null) {
      invalidFields.push({
        fieldKey: item.fieldKey,
        itemId: item.itemId,
        reason: `Non-item field "${item.fieldKey}" must have itemId set to null`,
      });
    }

    if (item.photoId !== null && !trimmedPhotoId) {
      invalidFields.push({
        fieldKey: item.fieldKey,
        itemId: trimmedItemId,
        reason: "photoId must be null or a non-empty photo identifier",
      });
    }

    if (trimmedInstruction.length < 1 || trimmedInstruction.length > 500) {
      invalidFields.push({
        fieldKey: item.fieldKey,
        itemId: trimmedItemId,
        reason: "instruction must contain 1 to 500 non-whitespace characters",
      });
    }

    normalizedItems.push({
      fieldKey: item.fieldKey,
      itemId: trimmedItemId,
      photoId: trimmedPhotoId,
      reasonCode: item.reasonCode,
      instruction: trimmedInstruction,
    });
  }

  if (invalidFields.length > 0) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_RETURN_ITEMS",
      message: "請至少標註一項具體退回欄位及說明。",
      caseId,
      invalidFields,
    });
  }

  return {
    serverVersion: result.data.serverVersion,
    items: normalizedItems,
  };
}

export function parseSubmitCaseBodyV1(
  raw: Record<string, unknown>,
  caseId: string | null = null,
): SubmitCaseV1Body {
  const result = SubmitCaseV1BodySchema.safeParse(raw);
  if (!result.success) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_REQUEST_BODY",
      message: "請求內容格式不正確。",
      caseId,
      invalidFields: zodIssuesToInvalidFields(result.error.issues),
    });
  }
  return result.data;
}

export const FIELD_KEYS = [
  "date",
  "address",
  "tower",
  "floor",
  "flat",
  "customerType",
  "customer",
  "contact",
  "occupant",
  "phone",
  "contractRef",
  "brand",
  "coverage",
  "coverageNotes",
  "material",
  "notes",
  "startedAt",
  "completedAt",
  "serviceRemark1",
  "serviceRemark2",
  "serviceRemark3",
  "projectId",
  "projectCode",
  "projectName",
  "remark",
  "remarkTemplate",
  "paymentTerms",
  "ledger",
  "invoiceDate",
  "invoiceRef",
  "discountAmount",
  "chargeAmount",
  "items",
  "preset",
  "description",
  "model",
  "qty",
  "unit",
  "reference",
  "price",
  "photos",
] as const;

export type FieldKeyV1 = (typeof FIELD_KEYS)[number];

export const CORRECTION_REASON_CODES = [
  "typoCleanup",
  "inferredFromPhoto",
  "customerMasterAligned",
  "unitQuantityNormalized",
  "wordingRefined",
  "other",
] as const;

export type CorrectionReasonCodeV1 = (typeof CORRECTION_REASON_CODES)[number];

export const CorrectionReasonCodeSchema = z.enum(CORRECTION_REASON_CODES);

export const COVERAGE_MODE_VALUES = ["unknown", "contract", "expired", "none"] as const;

export const DOCUMENT_KIND_VALUES = ["service", "confirmation", "quotation", "invoice"] as const;
export type DocumentKindV1 = (typeof DOCUMENT_KIND_VALUES)[number];

export const LOCAL_MINUTE_DATETIME_REGEX = /^$|^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
export const OPTIONAL_HK_DATE_REGEX = /^$|^\d{4}-\d{2}-\d{2}$/;
export const DRAFT_MONEY_REGEX = /^\d{0,9}(\.\d{0,2})?$/;
export const OPTIONAL_PRICE_REGEX = /^$|^\d{1,9}(\.\d{1,2})?$/;

function isValidOptionalCalendarDate(value: string): boolean {
  if (value === "") return true;
  return isValidCalendarDate(value);
}

function isValidOptionalLocalMinuteDateTime(value: string): boolean {
  if (value === "") return true;
  if (!LOCAL_MINUTE_DATETIME_REGEX.test(value)) return false;
  const datePart = value.slice(0, 10);
  if (!isValidCalendarDate(datePart)) return false;
  const hh = Number(value.slice(11, 13));
  const mm = Number(value.slice(14, 16));
  return hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59;
}

export const PatchCaseItemV1Schema = z.strictObject({
  id: z.string().min(1).max(100),
  preset: z.number().int().min(0).max(14),
  description: z.string().max(4000),
  model: z.string().max(400),
  brand: z.string().max(400),
  unit: z.string().max(64),
  reference: z.string().max(400),
  qty: z.number().int().min(0).max(10000),
  customReferenceUnitPrice: z
    .string()
    .regex(MONEY_STRING_REGEX, "Must be a valid non-negative HKD amount")
    .nullish(),
  price: z
    .string()
    .regex(OPTIONAL_PRICE_REGEX, "Must be empty string or a valid non-negative HKD amount")
    .nullable(),
});

export type PatchCaseItemV1 = z.infer<typeof PatchCaseItemV1Schema>;

export const PatchCasePhotoV1Schema = z.strictObject({
  id: z.string().min(1).max(100),
  assetKey: z.string().min(1).max(255),
  name: z.string().min(1).max(255),
  caption: z.string().max(1000),
});

export type PatchCasePhotoV1 = z.infer<typeof PatchCasePhotoV1Schema>;

export const PatchCaseFieldsV1Schema = z.strictObject({
  date: HkDateSchema.optional(),
  address: z.string().max(500).optional(),
  tower: z.string().max(100).optional(),
  floor: z.string().max(100).optional(),
  flat: z.string().max(100).optional(),
  customerType: z.enum(["property", "owner"]).optional(),
  customer: z.string().max(300).optional(),
  contact: z.string().max(200).optional(),
  occupant: z.string().max(200).optional(),
  phone: z.string().max(64).optional(),
  brand: z.string().max(200).optional(),
  material: z.string().max(2000).optional(),
  notes: z.string().max(4000).optional(),
  serviceRemark1: z.string().max(1000).optional(),
  serviceRemark2: z.string().max(1000).optional(),
  serviceRemark3: z.string().max(1000).optional(),
  startedAt: z
    .string()
    .regex(LOCAL_MINUTE_DATETIME_REGEX, "Must be empty or YYYY-MM-DDTHH:mm")
    .refine(isValidOptionalLocalMinuteDateTime, "Must be a valid date and time")
    .optional(),
  completedAt: z
    .string()
    .regex(LOCAL_MINUTE_DATETIME_REGEX, "Must be empty or YYYY-MM-DDTHH:mm")
    .refine(isValidOptionalLocalMinuteDateTime, "Must be a valid date and time")
    .optional(),
  timeConfirmed: z
    .strictObject({
      startedAt: z.boolean(),
      completedAt: z.boolean(),
    })
    .optional(),
  items: z.array(PatchCaseItemV1Schema).max(50).optional(),
  photos: z.array(PatchCasePhotoV1Schema).max(20).optional(),
  projectId: UuidV4Schema.nullable().optional(),
  projectCode: z.string().max(40).optional(),
  projectName: z.string().max(200).optional(),
  contractRef: z.string().max(200).optional(),
  coverage: z.enum(COVERAGE_MODE_VALUES).optional(),
  coverageNotes: z.string().max(2000).optional(),
  remark: z.string().max(4000).optional(),
  remarkTemplate: z.string().max(100).optional(),
  paymentTerms: z.string().max(200).optional(),
  invoiceDate: z
    .string()
    .regex(OPTIONAL_HK_DATE_REGEX, "Must be empty or YYYY-MM-DD")
    .refine(isValidOptionalCalendarDate, "Must be a valid calendar date")
    .optional(),
  invoiceRef: z.string().max(64).optional(),
  discountAmount: z
    .string()
    .regex(DRAFT_MONEY_REGEX, "Must be a valid non-negative discount amount")
    .optional(),
  chargeAmount: z
    .string()
    .regex(DRAFT_MONEY_REGEX, "Must be a valid non-negative charge amount")
    .optional(),
  priceDrafts: z
    .record(z.string().min(1).max(100), z.string().max(50))
    .refine((obj) => Object.keys(obj).length <= 50, "At most 50 priceDrafts entries allowed")
    .optional(),
  ledger: z
    .array(z.array(z.string().max(500)).length(33))
    .max(200)
    .optional(),
});

export type PatchCaseFieldsV1 = z.infer<typeof PatchCaseFieldsV1Schema>;

export const CorrectionReasonInputV1Schema = z.strictObject({
  fieldKey: z.enum(FIELD_KEYS),
  itemId: z.string().max(100).nullable(),
  reasonCode: CorrectionReasonCodeSchema,
});

export type CorrectionReasonInputV1 = z.infer<typeof CorrectionReasonInputV1Schema>;

export const PatchCaseV1BodySchema = z.strictObject({
  serverVersion: z.number().int().min(0),
  fields: PatchCaseFieldsV1Schema,
  correctionReasons: z.array(CorrectionReasonInputV1Schema).max(50).optional(),
});

export type PatchCaseV1Body = z.infer<typeof PatchCaseV1BodySchema>;

export const ConfirmCaseV1BodySchema = z.strictObject({
  serverVersion: z.number().int().min(0),
});

export type ConfirmCaseV1Body = z.infer<typeof ConfirmCaseV1BodySchema>;

export const GenerateDocumentV1BodySchema = z.strictObject({
  kind: z.enum(DOCUMENT_KIND_VALUES),
  revision: z.number().int().min(0).nullable(),
});

export type GenerateDocumentV1Body = z.infer<typeof GenerateDocumentV1BodySchema>;

export function parsePatchCaseBodyV1(
  raw: Record<string, unknown>,
  caseId: string | null = null,
): PatchCaseV1Body {
  const result = PatchCaseV1BodySchema.safeParse(raw);
  if (!result.success) {
    const rawFields =
      raw.fields && typeof raw.fields === "object" && !Array.isArray(raw.fields)
        ? (raw.fields as Record<string, unknown>)
        : null;
    const rawItems = rawFields && Array.isArray(rawFields.items) ? rawFields.items : null;

    let allInsideKnownFieldValues = result.error.issues.length > 0;
    const fieldValueIssues: InvalidFieldDetail[] = [];

    for (const issue of result.error.issues) {
      if (
        issue.code === "unrecognized_keys" ||
        issue.path[0] !== "fields" ||
        issue.path.length < 2
      ) {
        allInsideKnownFieldValues = false;
        break;
      }
      const fieldName = String(issue.path[1]);
      if (fieldName === "items" && typeof issue.path[2] === "number") {
        const idx = issue.path[2];
        const rawItem =
          rawItems && rawItems[idx] && typeof rawItems[idx] === "object"
            ? (rawItems[idx] as Record<string, unknown>)
            : null;
        const itemId =
          rawItem && typeof rawItem.id === "string" && rawItem.id.length > 0
            ? rawItem.id.slice(0, 100)
            : null;
        const propName = issue.path.length >= 4 ? String(issue.path[3]) : "items";
        fieldValueIssues.push({
          fieldKey: propName.slice(0, 64),
          itemId,
          reason: issue.message.slice(0, 300),
        });
      } else {
        fieldValueIssues.push({
          fieldKey: fieldName.slice(0, 64),
          itemId: null,
          reason: issue.message.slice(0, 300),
        });
      }
    }

    if (allInsideKnownFieldValues && fieldValueIssues.length > 0) {
      throw new ApiV1HttpError({
        status: 400,
        errorCode: "INVALID_FIELD_VALUE",
        message: "部分欄位格式不正確，請檢查金額或數量。",
        caseId,
        invalidFields: fieldValueIssues,
      });
    }

    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_REQUEST_BODY",
      message: "請求內容格式不正確。",
      caseId,
      invalidFields: zodIssuesToInvalidFields(result.error.issues),
    });
  }
  return result.data;
}

export function parseConfirmCaseBodyV1(
  raw: Record<string, unknown>,
  caseId: string | null = null,
): ConfirmCaseV1Body {
  const result = ConfirmCaseV1BodySchema.safeParse(raw);
  if (!result.success) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_REQUEST_BODY",
      message: "請求內容格式不正確。",
      caseId,
      invalidFields: zodIssuesToInvalidFields(result.error.issues),
    });
  }
  return result.data;
}

export function parseGenerateDocumentBodyV1(
  raw: Record<string, unknown>,
  caseId: string | null = null,
): GenerateDocumentV1Body {
  const result = GenerateDocumentV1BodySchema.safeParse(raw);
  if (!result.success) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_REQUEST_BODY",
      message: "請求內容格式不正確。",
      caseId,
      invalidFields: zodIssuesToInvalidFields(result.error.issues),
    });
  }
  return result.data;
}

export const SHA256_HEX_REGEX = /^[0-9a-f]{64}$/;
const ISO_UTC_DATETIME_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

export function parseRequiredIdempotencyKey(
  headerValue: string | null,
  caseId: string | null = null,
): string {
  const result = UuidV4Schema.safeParse(headerValue);
  if (!result.success) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_REQUEST_BODY",
      message: "請求內容格式不正確。",
      caseId,
      invalidFields: [
        {
          fieldKey: "idempotencyKey",
          itemId: null,
          reason: "X-Idempotency-Key header is required and must be a lowercase UUID v4",
        },
      ],
    });
  }
  return result.data;
}

export interface CaseAssetUploadFormInputV1 {
  bytes: Uint8Array;
  mimeType: string;
  sha256: string;
  originalByteSize: number | null;
  capturedAt: string | null;
}

const ALLOWED_CASE_ASSET_FORM_KEYS = new Set([
  "file",
  "sha256",
  "originalByteSize",
  "capturedAt",
]);

const POSITIVE_INT_STRING_REGEX = /^[1-9]\d*$/;
const MAX_PG_INT4 = 2_147_483_647;

export async function parseCaseAssetUploadFormV1(
  formData: FormData,
  caseId: string | null = null,
): Promise<CaseAssetUploadFormInputV1> {
  const unrecognizedKeys: InvalidFieldDetail[] = [];
  for (const key of formData.keys()) {
    if (!ALLOWED_CASE_ASSET_FORM_KEYS.has(key)) {
      unrecognizedKeys.push({
        fieldKey: key.slice(0, 64),
        itemId: null,
        reason: `Unrecognized multipart field: ${key}`,
      });
    }
  }
  if (unrecognizedKeys.length > 0) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_REQUEST_BODY",
      message: "請求內容格式不正確。",
      caseId,
      invalidFields: unrecognizedKeys,
    });
  }

  const rawFile = formData.get("file");
  if (
    !rawFile ||
    typeof rawFile !== "object" ||
    typeof (rawFile as Blob).arrayBuffer !== "function"
  ) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_IMAGE_FORMAT_OR_HASH",
      message: "相片格式不支援、超過 20MB 或雜湊校驗失敗。",
      caseId,
      invalidFields: [
        {
          fieldKey: "file",
          itemId: null,
          reason: "Image file is required",
        },
      ],
    });
  }

  const rawSha256 = formData.get("sha256");
  const sha256 = typeof rawSha256 === "string" ? rawSha256.trim() : "";
  if (!SHA256_HEX_REGEX.test(sha256)) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_IMAGE_FORMAT_OR_HASH",
      message: "相片格式不支援、超過 20MB 或雜湊校驗失敗。",
      caseId,
      invalidFields: [
        {
          fieldKey: "sha256",
          itemId: null,
          reason: "sha256 must be a 64-character lowercase hexadecimal digest",
        },
      ],
    });
  }

  const invalidFields: InvalidFieldDetail[] = [];

  let originalByteSize: number | null = null;
  const rawOriginalByteSize = formData.get("originalByteSize");
  if (rawOriginalByteSize !== null && rawOriginalByteSize !== "") {
    if (
      typeof rawOriginalByteSize === "string" &&
      POSITIVE_INT_STRING_REGEX.test(rawOriginalByteSize.trim())
    ) {
      const parsed = Number(rawOriginalByteSize.trim());
      if (Number.isSafeInteger(parsed) && parsed > 0 && parsed <= MAX_PG_INT4) {
        originalByteSize = parsed;
      }
    }
    if (originalByteSize === null) {
      invalidFields.push({
        fieldKey: "originalByteSize",
        itemId: null,
        reason: "originalByteSize must be a positive decimal integer string",
      });
    }
  }

  let capturedAt: string | null = null;
  const rawCapturedAt = formData.get("capturedAt");
  if (rawCapturedAt !== null && rawCapturedAt !== "") {
    if (
      typeof rawCapturedAt === "string" &&
      ISO_UTC_DATETIME_REGEX.test(rawCapturedAt.trim())
    ) {
      const parsedDate = new Date(rawCapturedAt.trim());
      if (!Number.isNaN(parsedDate.getTime())) {
        capturedAt = parsedDate.toISOString();
      }
    }
    if (capturedAt === null) {
      invalidFields.push({
        fieldKey: "capturedAt",
        itemId: null,
        reason: "capturedAt must be a valid ISO 8601 UTC timestamp",
      });
    }
  }

  if (invalidFields.length > 0) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_REQUEST_BODY",
      message: "請求內容格式不正確。",
      caseId,
      invalidFields,
    });
  }

  const fileBlob = rawFile as Blob;
  const mimeType = typeof fileBlob.type === "string" ? fileBlob.type : "";
  const bytes = new Uint8Array(await fileBlob.arrayBuffer());

  return {
    bytes,
    mimeType,
    sha256,
    originalByteSize,
    capturedAt,
  };
}

export const SYNC_OPERATION_KINDS = [
  "createCase",
  "patchCase",
  "submitCase",
  "withdrawCase",
] as const;

export type SyncOperationKindV1 = (typeof SYNC_OPERATION_KINDS)[number];

export const SyncCreatePayloadV1Schema = z.strictObject({
  date: HkDateSchema,
  customerType: z.enum(["property", "owner"]),
  address: z.string().max(500),
  tower: z.string().max(100),
  floor: z.string().max(100),
  flat: z.string().max(100),
  customer: z.string().max(300),
  contact: z.string().max(200),
  occupant: z.string().max(200),
  phone: z.string().max(64),
});

export type SyncCreatePayloadV1 = z.infer<typeof SyncCreatePayloadV1Schema>;

export const SyncPatchPayloadV1Schema = z.strictObject({
  fields: PatchCaseFieldsV1Schema,
  correctionReasons: z.array(CorrectionReasonInputV1Schema).max(50),
});

export type SyncPatchPayloadV1 = z.infer<typeof SyncPatchPayloadV1Schema>;

export const SyncSubmitPayloadV1Schema = z.strictObject({
  resolutions: z.array(SubmitResolutionItemV1Schema).max(50),
});

export type SyncSubmitPayloadV1 = z.infer<typeof SyncSubmitPayloadV1Schema>;

export const SyncBatchOperationV1Schema = z
  .strictObject({
    operationId: UuidV4Schema,
    kind: z.enum(SYNC_OPERATION_KINDS),
    caseId: UuidV4Schema,
    baseServerVersion: z.number().int().min(0).nullable(),
    queuedAt: z
      .string()
      .refine(
        (value) =>
          ISO_UTC_DATETIME_REGEX.test(value.trim()) &&
          !Number.isNaN(new Date(value.trim()).getTime()),
        "queuedAt must be a valid ISO 8601 UTC timestamp",
      ),
    retryCount: z.number().int().min(0).max(100),
    createPayload: SyncCreatePayloadV1Schema.nullable(),
    patchPayload: SyncPatchPayloadV1Schema.nullable(),
    submitPayload: SyncSubmitPayloadV1Schema.nullable(),
  })
  .superRefine((op, ctx) => {
    if (op.kind === "createCase") {
      if (op.baseServerVersion !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["baseServerVersion"],
          message: "baseServerVersion must be null for createCase",
        });
      }
      if (op.createPayload === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["createPayload"],
          message: "createPayload is required for createCase",
        });
      }
      if (op.patchPayload !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["patchPayload"],
          message: "patchPayload must be null for createCase",
        });
      }
      if (op.submitPayload !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["submitPayload"],
          message: "submitPayload must be null for createCase",
        });
      }
    } else if (op.kind === "patchCase") {
      if (op.baseServerVersion === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["baseServerVersion"],
          message: "baseServerVersion must be an integer >= 0 for patchCase",
        });
      }
      if (op.createPayload !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["createPayload"],
          message: "createPayload must be null for patchCase",
        });
      }
      if (op.patchPayload === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["patchPayload"],
          message: "patchPayload is required for patchCase",
        });
      }
      if (op.submitPayload !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["submitPayload"],
          message: "submitPayload must be null for patchCase",
        });
      }
    } else if (op.kind === "submitCase") {
      if (op.baseServerVersion === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["baseServerVersion"],
          message: "baseServerVersion must be an integer >= 0 for submitCase",
        });
      }
      if (op.createPayload !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["createPayload"],
          message: "createPayload must be null for submitCase",
        });
      }
      if (op.patchPayload !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["patchPayload"],
          message: "patchPayload must be null for submitCase",
        });
      }
      if (op.submitPayload === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["submitPayload"],
          message: "submitPayload is required for submitCase",
        });
      }
    } else if (op.kind === "withdrawCase") {
      if (op.baseServerVersion === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["baseServerVersion"],
          message: "baseServerVersion must be an integer >= 0 for withdrawCase",
        });
      }
      if (op.createPayload !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["createPayload"],
          message: "createPayload must be null for withdrawCase",
        });
      }
      if (op.patchPayload !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["patchPayload"],
          message: "patchPayload must be null for withdrawCase",
        });
      }
      if (op.submitPayload !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["submitPayload"],
          message: "submitPayload must be null for withdrawCase",
        });
      }
    }
  });

export type SyncBatchOperationV1 = z.infer<typeof SyncBatchOperationV1Schema>;

export const SyncBatchV1BodySchema = z.strictObject({
  batchId: UuidV4Schema,
  offlineDurationMs: z.number().int().min(0).max(604_800_000),
  operations: z.array(SyncBatchOperationV1Schema).min(1).max(25),
});

export type SyncBatchV1Body = z.infer<typeof SyncBatchV1BodySchema>;

export function parseSyncBatchBodyV1(raw: Record<string, unknown>): SyncBatchV1Body {
  const result = SyncBatchV1BodySchema.safeParse(raw);
  if (!result.success) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_SYNC_BATCH",
      message: "離線同步隊列格式不正確或單批超過 25 條。",
      invalidFields: zodIssuesToInvalidFields(result.error.issues),
    });
  }
  return result.data;
}

// --- Loop 6: Push Subscriptions & Staff Notifications ---

export const PUSH_SUBSCRIPTION_ACTION_VALUES = [
  "getPublicKey",
  "upsert",
  "unsubscribe",
] as const;

export type PushSubscriptionActionV1 = (typeof PUSH_SUBSCRIPTION_ACTION_VALUES)[number];

export const PUSH_PLATFORM_VALUES = [
  "ios",
  "android",
  "desktop",
  "unknown",
] as const;

export type PushPlatformV1 = (typeof PUSH_PLATFORM_VALUES)[number];

export const NOTIFICATION_KIND_VALUES = [
  "caseReturned",
  "caseSubmitted",
  "inPlaceCorrectionNotice",
  "quoteApprovalNeeded",
  "dailyOfficeDigest",
] as const;

export type NotificationKindV1 = (typeof NOTIFICATION_KIND_VALUES)[number];

const BASE64URL_REGEX = /^[A-Za-z0-9_-]+$/;
const ISO_UTC_CURSOR_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/;
const CURSOR_ID_REGEX = /^[A-Za-z0-9-]{1,100}$/;

function isValidHttpsEndpoint(value: string): boolean {
  if (!value.startsWith("https://")) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

export const PushSubscriptionV1BodySchema = z
  .strictObject({
    action: z.enum(PUSH_SUBSCRIPTION_ACTION_VALUES),
    endpoint: z.string().min(16).max(2048).nullable(),
    p256dhKey: z.string().min(40).max(256).nullable(),
    authKey: z.string().min(16).max(128).nullable(),
    platform: z.enum(PUSH_PLATFORM_VALUES),
    isStandalonePwa: z.boolean(),
    dailyDigestEnabled: z.boolean(),
  })
  .superRefine((data, ctx) => {
    if (data.action === "getPublicKey") {
      if (data.endpoint !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["endpoint"],
          message: "endpoint must be null when action is getPublicKey",
        });
      }
      if (data.p256dhKey !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["p256dhKey"],
          message: "p256dhKey must be null when action is getPublicKey",
        });
      }
      if (data.authKey !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["authKey"],
          message: "authKey must be null when action is getPublicKey",
        });
      }
      return;
    }

    if (data.endpoint === null || !isValidHttpsEndpoint(data.endpoint)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endpoint"],
        message: "endpoint must be a valid https:// URL",
      });
    }

    if (data.action === "upsert") {
      if (data.p256dhKey === null || !BASE64URL_REGEX.test(data.p256dhKey)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["p256dhKey"],
          message: "p256dhKey must be a Base64URL string (40..256 chars) for upsert",
        });
      }
      if (data.authKey === null || !BASE64URL_REGEX.test(data.authKey)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["authKey"],
          message: "authKey must be a Base64URL string (16..128 chars) for upsert",
        });
      }
    } else if (data.action === "unsubscribe") {
      if (data.p256dhKey !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["p256dhKey"],
          message: "p256dhKey must be null when action is unsubscribe",
        });
      }
      if (data.authKey !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["authKey"],
          message: "authKey must be null when action is unsubscribe",
        });
      }
    }
  });

export type PushSubscriptionV1Body = z.infer<typeof PushSubscriptionV1BodySchema>;

export function parsePushSubscriptionBodyV1(raw: Record<string, unknown>): PushSubscriptionV1Body {
  const result = PushSubscriptionV1BodySchema.safeParse(raw);
  if (!result.success) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_PUSH_SUBSCRIPTION",
      message: "瀏覽器推送訂閱參數不完整或並非 HTTPS 端點。",
      invalidFields: zodIssuesToInvalidFields(result.error.issues),
    });
  }
  return result.data;
}

export const NotificationsQuerySchema = z.strictObject({
  unreadOnly: z.enum(["0", "1"]).default("0"),
  limit: z.string().regex(/^\d+$/, "limit must be an integer between 1 and 50").default("20"),
  cursor: z.string().min(1).max(200).optional(),
});

export interface ParsedNotificationCursorV1 {
  createdAt: string;
  id: string;
}

export interface NotificationsQueryV1 {
  unreadOnly: boolean;
  limit: number;
  cursor: ParsedNotificationCursorV1 | null;
}

export function parseNotificationsQueryV1(searchParams: URLSearchParams): NotificationsQueryV1 {
  const result = NotificationsQuerySchema.safeParse(searchParamsToStrictRecord(searchParams));
  if (!result.success) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_PAGINATION_CURSOR",
      message: "分頁游標格式不正確。",
      invalidFields: zodIssuesToInvalidFields(result.error.issues),
    });
  }

  const limit = Number(result.data.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_PAGINATION_CURSOR",
      message: "分頁游標格式不正確。",
      invalidFields: [
        {
          fieldKey: "limit",
          itemId: null,
          reason: "limit must be an integer between 1 and 50",
        },
      ],
    });
  }

  let parsedCursor: ParsedNotificationCursorV1 | null = null;
  if (result.data.cursor !== undefined) {
    const parts = result.data.cursor.split("|");
    if (parts.length !== 2) {
      throw new ApiV1HttpError({
        status: 400,
        errorCode: "INVALID_PAGINATION_CURSOR",
        message: "分頁游標格式不正確。",
        invalidFields: [
          {
            fieldKey: "cursor",
            itemId: null,
            reason: "cursor must follow <isoUtc>|<id> format",
          },
        ],
      });
    }
    const [isoPart, idPart] = parts;
    const parsedTime = Date.parse(isoPart);
    if (!ISO_UTC_CURSOR_REGEX.test(isoPart) || Number.isNaN(parsedTime) || !CURSOR_ID_REGEX.test(idPart)) {
      throw new ApiV1HttpError({
        status: 400,
        errorCode: "INVALID_PAGINATION_CURSOR",
        message: "分頁游標格式不正確。",
        invalidFields: [
          {
            fieldKey: "cursor",
            itemId: null,
            reason: "cursor contains invalid timestamp or notification id",
          },
        ],
      });
    }
    parsedCursor = {
      createdAt: new Date(parsedTime).toISOString(),
      id: idPart,
    };
  }

  return {
    unreadOnly: result.data.unreadOnly === "1",
    limit,
    cursor: parsedCursor,
  };
}

export const MarkNotificationsReadV1BodySchema = z.strictObject({
  markAll: z.boolean(),
  notificationIds: z.array(UuidV4Schema).max(100),
});

export type MarkNotificationsReadV1Body = z.infer<typeof MarkNotificationsReadV1BodySchema>;

export function parseMarkNotificationsReadBodyV1(
  raw: Record<string, unknown>,
): MarkNotificationsReadV1Body {
  const result = MarkNotificationsReadV1BodySchema.safeParse(raw);
  if (!result.success) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_REQUEST_BODY",
      message: "請求內容格式不正確。",
      invalidFields: zodIssuesToInvalidFields(result.error.issues),
    });
  }

  if (!result.data.markAll && result.data.notificationIds.length === 0) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "EMPTY_NOTIFICATION_IDS",
      message: "請指定要標記已讀的通知。",
      invalidFields: [
        {
          fieldKey: "notificationIds",
          itemId: null,
          reason: "notificationIds must contain 1 to 100 UUID v4 entries when markAll is false",
        },
      ],
    });
  }

  if (result.data.markAll && result.data.notificationIds.length > 0) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_REQUEST_BODY",
      message: "請求內容格式不正確。",
      invalidFields: [
        {
          fieldKey: "notificationIds",
          itemId: null,
          reason: "notificationIds must be empty when markAll is true",
        },
      ],
    });
  }

  return result.data;
}

export const TELEMETRY_EVENT_NAMES = [
  "form.stepLeave",
  "form.validationBlock",
  "form.fieldRefill",
  "net.offline",
  "net.reconnect",
  "net.slowRequest",
  "net.apiError",
  "pwa.queuedOffline",
  "check.assigned",
  "check.shown",
  "check.goField",
  "check.confirmed",
  "survey.shown",
  "survey.effort",
  "survey.fatigue",
  "survey.skipped",
] as const;

export type TelemetryEventNameV1 = (typeof TELEMETRY_EVENT_NAMES)[number];

export const TELEMETRY_STEP_KEYS = [
  "worker-basic",
  "worker-work",
  "worker-photo",
  "worker-review",
  "office-0",
  "office-1",
  "office-2",
  "office-3",
  "office-4",
  "control",
  "check",
] as const;

export type TelemetryStepKeyV1 = (typeof TELEMETRY_STEP_KEYS)[number];

const FORM_TELEMETRY_STEP_KEY_SET: ReadonlySet<string> = new Set([
  "worker-basic",
  "worker-work",
  "worker-photo",
  "worker-review",
  "office-0",
  "office-1",
  "office-2",
  "office-3",
  "office-4",
]);

const TELEMETRY_EVENT_ID_REGEX = /^[\w-]{8,100}$/;
const TELEMETRY_PAST_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const TELEMETRY_FUTURE_WINDOW_MS = 60 * 1000;

export const ResearchTelemetryEventV1Schema = z.strictObject({
  id: z.string().regex(TELEMETRY_EVENT_ID_REGEX, "id must match ^[\\w-]{8,100}$"),
  schemaVersion: z.literal(2),
  caseId: UuidV4Schema,
  eventName: z.enum(TELEMETRY_EVENT_NAMES),
  occurredAtMs: z.number().int().min(1700000000000),
  stepKey: z.enum(TELEMETRY_STEP_KEYS).nullable(),
  fieldKey: z.enum(FIELD_KEYS).nullable(),
  activeDurationMs: z.number().int().min(0).max(600000).nullable(),
  idleDurationMs: z.number().int().min(0).max(604800000).optional(),
  hiddenDurationMs: z.number().int().min(0).max(604800000).optional(),
  ratingValue: z.number().int().min(1).max(9).nullable(),
  caseVersion: z.number().int().min(1).nullable(),
  errorCode: z.string().min(1).max(64).nullable(),
});

export type ResearchTelemetryEventV1 = z.infer<typeof ResearchTelemetryEventV1Schema>;

export const ResearchTelemetryV1BodySchema = z.strictObject({
  studyId: z.literal("service-handover"),
  events: z.array(ResearchTelemetryEventV1Schema).min(1).max(40),
});

export type ResearchTelemetryV1Body = z.infer<typeof ResearchTelemetryV1BodySchema>;

export function parseResearchTelemetryBodyV1(
  raw: Record<string, unknown>,
  now: Date = new Date(),
): ResearchTelemetryV1Body {
  const result = ResearchTelemetryV1BodySchema.safeParse(raw);
  if (!result.success) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_TELEMETRY_EVENTS",
      message: "遙測事件格式無效或超出時間窗口。",
      invalidFields: zodIssuesToInvalidFields(result.error.issues),
    });
  }

  const nowMs = now.getTime();
  const minMs = nowMs - TELEMETRY_PAST_WINDOW_MS;
  const maxMs = nowMs + TELEMETRY_FUTURE_WINDOW_MS;
  const invalidFields: InvalidFieldDetail[] = [];

  for (const evt of result.data.events) {
    if (evt.occurredAtMs < minMs || evt.occurredAtMs > maxMs) {
      invalidFields.push({
        fieldKey: "occurredAtMs",
        itemId: evt.id,
        reason: "occurredAtMs must be within [-7d, +60s] of server time",
      });
    }

    const isFormEvent = evt.eventName.startsWith("form.");
    const isSurveyEvent = evt.eventName.startsWith("survey.");

    if (evt.eventName === "check.assigned") {
      if (evt.stepKey !== "control" && evt.stepKey !== "check") {
        invalidFields.push({
          fieldKey: "stepKey",
          itemId: evt.id,
          reason: 'check.assigned requires stepKey to be "control" or "check"',
        });
      }
    } else if (isFormEvent) {
      if (evt.eventName === "form.stepLeave") {
        if (evt.stepKey === null || !FORM_TELEMETRY_STEP_KEY_SET.has(evt.stepKey)) {
          invalidFields.push({
            fieldKey: "stepKey",
            itemId: evt.id,
            reason: "form.stepLeave requires a valid form stepKey",
          });
        }
      } else if (evt.stepKey !== null && !FORM_TELEMETRY_STEP_KEY_SET.has(evt.stepKey)) {
        invalidFields.push({
          fieldKey: "stepKey",
          itemId: evt.id,
          reason: "form interaction event stepKey must be a valid form step or null",
        });
      }
    } else if (evt.stepKey !== null) {
      invalidFields.push({
        fieldKey: "stepKey",
        itemId: evt.id,
        reason: `stepKey must be null for eventName "${evt.eventName}"`,
      });
    }

    const splitTime = evt.idleDurationMs !== undefined || evt.hiddenDurationMs !== undefined;
    if (splitTime && (evt.eventName !== "form.stepLeave" || evt.idleDurationMs === undefined || evt.hiddenDurationMs === undefined)) {
      invalidFields.push({fieldKey:"idleDurationMs",itemId:evt.id,reason:"Both gap totals are required and only valid on form.stepLeave"});
    }
    if (evt.eventName === "form.stepLeave" || evt.eventName === "net.slowRequest") {
      if (evt.activeDurationMs === null || evt.activeDurationMs + (evt.idleDurationMs ?? 0) + (evt.hiddenDurationMs ?? 0) < 1000) {
        invalidFields.push({
          fieldKey: "activeDurationMs",
          itemId: evt.id,
          reason: `${evt.eventName} requires activeDurationMs between 1000 and 600000`,
        });
      }
    } else if (evt.activeDurationMs !== null) {
      invalidFields.push({
        fieldKey: "activeDurationMs",
        itemId: evt.id,
        reason: `activeDurationMs must be null for eventName "${evt.eventName}"`,
      });
    }

    if (evt.eventName === "survey.effort") {
      if (evt.ratingValue === null || evt.ratingValue < 1 || evt.ratingValue > 9) {
        invalidFields.push({
          fieldKey: "ratingValue",
          itemId: evt.id,
          reason: "survey.effort requires ratingValue between 1 and 9",
        });
      }
    } else if (evt.eventName === "survey.fatigue") {
      if (evt.ratingValue === null || evt.ratingValue < 1 || evt.ratingValue > 7) {
        invalidFields.push({
          fieldKey: "ratingValue",
          itemId: evt.id,
          reason: "survey.fatigue requires ratingValue between 1 and 7",
        });
      }
    } else if (evt.eventName === "check.assigned" || evt.eventName === "check.shown") {
      if (evt.ratingValue !== null && (evt.ratingValue < 1 || evt.ratingValue > 9)) {
        invalidFields.push({
          fieldKey: "ratingValue",
          itemId: evt.id,
          reason: `${evt.eventName} ratingValue must be between 1 and 9 or null`,
        });
      }
    } else if (evt.ratingValue !== null) {
      invalidFields.push({
        fieldKey: "ratingValue",
        itemId: evt.id,
        reason: `ratingValue must be null for eventName "${evt.eventName}"`,
      });
    }

    if (isSurveyEvent) {
      if (evt.caseVersion === null || evt.caseVersion < 1) {
        invalidFields.push({
          fieldKey: "caseVersion",
          itemId: evt.id,
          reason: `${evt.eventName} requires caseVersion >= 1`,
        });
      }
    } else if (evt.caseVersion !== null) {
      invalidFields.push({
        fieldKey: "caseVersion",
        itemId: evt.id,
        reason: `caseVersion must be null for eventName "${evt.eventName}"`,
      });
    }

    if (evt.eventName === "net.apiError") {
      if (evt.errorCode === null || evt.errorCode.trim().length === 0) {
        invalidFields.push({
          fieldKey: "errorCode",
          itemId: evt.id,
          reason: "net.apiError requires a non-empty errorCode",
        });
      }
    } else if (evt.errorCode !== null) {
      invalidFields.push({
        fieldKey: "errorCode",
        itemId: evt.id,
        reason: `errorCode must be null for eventName "${evt.eventName}"`,
      });
    }
  }

  if (invalidFields.length > 0) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_TELEMETRY_EVENTS",
      message: "遙測事件格式無效或超出時間窗口。",
      invalidFields,
    });
  }

  return result.data;
}

export const HANDOVER_CODING_TARGET_KINDS = ["returnItem", "correctionTriple"] as const;
export type HandoverCodingTargetKindV1 = (typeof HANDOVER_CODING_TARGET_KINDS)[number];

export const HANDOVER_HUMAN_THEMES = [
  "missing",
  "interpretation",
  "coordination",
  "other",
  "unknown",
] as const;
export type HandoverHumanThemeV1 = (typeof HANDOVER_HUMAN_THEMES)[number];

const RETURN_REASON_CODE_SET: ReadonlySet<string> = new Set(RETURN_REASON_CODES);
const CORRECTION_REASON_CODE_SET: ReadonlySet<string> = new Set(CORRECTION_REASON_CODES);

export const HandoverCodingV1BodySchema = z.strictObject({
  targetId: UuidV4Schema,
  targetKind: z.enum(HANDOVER_CODING_TARGET_KINDS),
  humanTheme: z.enum(HANDOVER_HUMAN_THEMES),
  humanReasonCode: z.string().min(1).max(64),
  aiQuoteVerified: z.boolean().nullable(),
});

export type HandoverCodingV1Body = z.infer<typeof HandoverCodingV1BodySchema>;

export function parseHandoverCodingBodyV1(raw: Record<string, unknown>): HandoverCodingV1Body {
  const result = HandoverCodingV1BodySchema.safeParse(raw);
  if (!result.success) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_REQUEST_BODY",
      message: "請求內容格式不正確。",
      invalidFields: zodIssuesToInvalidFields(result.error.issues),
    });
  }

  const { targetKind, humanReasonCode } = result.data;
  const validReason =
    targetKind === "returnItem"
      ? RETURN_REASON_CODE_SET.has(humanReasonCode)
      : CORRECTION_REASON_CODE_SET.has(humanReasonCode);

  if (!validReason) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_REQUEST_BODY",
      message: "請求內容格式不正確。",
      invalidFields: [
        {
          fieldKey: "humanReasonCode",
          itemId: result.data.targetId,
          reason:
            targetKind === "returnItem"
              ? "humanReasonCode must be a valid ReturnReasonCode when targetKind is returnItem"
              : "humanReasonCode must be a valid CorrectionReasonCode when targetKind is correctionTriple",
        },
      ],
    });
  }

  return result.data;
}

export const DATASET_EXPORT_KINDS = ["ocel2", "correctionTriples", "episodes"] as const;
export type DatasetExportKindV1 = (typeof DATASET_EXPORT_KINDS)[number];

export const ResearchPeriodIdSchema = z.union([z.literal("before"), z.uuid()]).optional();

const DatasetExportQuerySchema = z.strictObject({
  periodId: ResearchPeriodIdSchema,
  datasetKind: z.enum(DATASET_EXPORT_KINDS),
  from: HkDateSchema,
  to: HkDateSchema,
  excludeTest: z.enum(["0", "1"]).default("1"),
});

export interface DatasetExportQueryV1 {
  periodId?: string;
  datasetKind: DatasetExportKindV1;
  from: string;
  to: string;
  excludeTest: boolean;
}

export function parseDatasetExportQueryV1(searchParams: URLSearchParams): DatasetExportQueryV1 {
  const result = DatasetExportQuerySchema.safeParse(searchParamsToStrictRecord(searchParams));
  if (!result.success) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_EXPORT_RANGE",
      message: "請選擇 1 至 366 日的有效匯出期間。",
      invalidFields: zodIssuesToInvalidFields(result.error.issues),
    });
  }

  const fromMs = Date.parse(`${result.data.from}T00:00:00.000Z`);
  const toMs = Date.parse(`${result.data.to}T00:00:00.000Z`);
  const inclusiveDays = Math.floor((toMs - fromMs) / 86_400_000) + 1;

  if (
    !Number.isFinite(fromMs) ||
    !Number.isFinite(toMs) ||
    toMs < fromMs ||
    inclusiveDays < 1 ||
    inclusiveDays > 366
  ) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_EXPORT_RANGE",
      message: "請選擇 1 至 366 日的有效匯出期間。",
      invalidFields: [
        {
          fieldKey: toMs < fromMs ? "to" : "from",
          itemId: null,
          reason: "Date range must satisfy to >= from and span 1 to 366 inclusive days",
        },
      ],
    });
  }

  return {
    datasetKind: result.data.datasetKind,
    from: result.data.from,
    to: result.data.to,
    excludeTest: result.data.excludeTest === "1",
    ...(result.data.periodId && { periodId: result.data.periodId }),
  };
}

export const ResearchWindowQuerySchema = z.strictObject({
  periodId: ResearchPeriodIdSchema,
  from: HkDateSchema,
  to: HkDateSchema,
  excludeTest: z.enum(["0", "1"]).default("1"),
});

export interface ResearchWindowQueryV1 {
  periodId?: string;
  from: string;
  to: string;
  excludeTest: boolean;
}

function parseResearchWindowQueryInternalV1(
  searchParams: URLSearchParams,
  maxInclusiveDays: 93 | 366,
  errorMessage: string,
): ResearchWindowQueryV1 {
  const result = ResearchWindowQuerySchema.safeParse(searchParamsToStrictRecord(searchParams));
  if (!result.success) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_DATE_RANGE",
      message: errorMessage,
      invalidFields: zodIssuesToInvalidFields(result.error.issues),
    });
  }

  const fromMs = Date.parse(`${result.data.from}T00:00:00.000Z`);
  const toMs = Date.parse(`${result.data.to}T00:00:00.000Z`);
  const inclusiveDays = Math.floor((toMs - fromMs) / 86_400_000) + 1;

  if (
    !Number.isFinite(fromMs) ||
    !Number.isFinite(toMs) ||
    toMs < fromMs ||
    inclusiveDays < 1 ||
    inclusiveDays > maxInclusiveDays
  ) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_DATE_RANGE",
      message: errorMessage,
      invalidFields: [
        {
          fieldKey: toMs < fromMs ? "to" : "from",
          itemId: null,
          reason: `Date range must satisfy to >= from and span 1 to ${maxInclusiveDays} inclusive days`,
        },
      ],
    });
  }

  return {
    from: result.data.from,
    to: result.data.to,
    excludeTest: result.data.excludeTest === "1",
    ...(result.data.periodId && { periodId: result.data.periodId }),
  };
}

export function parseResearchOverviewQueryV1(
  searchParams: URLSearchParams,
): ResearchWindowQueryV1 {
  return parseResearchWindowQueryInternalV1(
    searchParams,
    93,
    "請選擇 1 至 93 日的期間。",
  );
}

export function parseResearchProcessMapQueryV1(
  searchParams: URLSearchParams,
): ResearchWindowQueryV1 {
  return parseResearchWindowQueryInternalV1(
    searchParams,
    93,
    "請選擇 1 至 93 日的期間。",
  );
}

export function parseResearchLaboratoryQueryV1(
  searchParams: URLSearchParams,
): ResearchWindowQueryV1 {
  return parseResearchWindowQueryInternalV1(
    searchParams,
    366,
    "請選擇 1 至 366 日的有效期間。",
  );
}

export const ResearchSnapshotRefreshV1BodySchema = z.strictObject({
  rangeFrom: HkDateSchema,
  rangeTo: HkDateSchema,
  excludeTest: z.boolean(),
});

export type ResearchSnapshotRefreshBodyV1 = z.infer<
  typeof ResearchSnapshotRefreshV1BodySchema
>;

export function parseResearchSnapshotRefreshBodyV1(
  raw: Record<string, unknown>,
): ResearchSnapshotRefreshBodyV1 {
  const result = ResearchSnapshotRefreshV1BodySchema.safeParse(raw);
  if (!result.success) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_DATE_RANGE",
      message: "請選擇 1 至 366 日的有效期間。",
      invalidFields: zodIssuesToInvalidFields(result.error.issues),
    });
  }

  const fromMs = Date.parse(`${result.data.rangeFrom}T00:00:00.000Z`);
  const toMs = Date.parse(`${result.data.rangeTo}T00:00:00.000Z`);
  const inclusiveDays = Math.floor((toMs - fromMs) / 86_400_000) + 1;

  if (
    !Number.isFinite(fromMs) ||
    !Number.isFinite(toMs) ||
    toMs < fromMs ||
    inclusiveDays < 1 ||
    inclusiveDays > 366
  ) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_DATE_RANGE",
      message: "請選擇 1 至 366 日的有效期間。",
      invalidFields: [
        {
          fieldKey: toMs < fromMs ? "rangeTo" : "rangeFrom",
          itemId: null,
          reason: "Date range must satisfy rangeTo >= rangeFrom and span 1 to 366 inclusive days",
        },
      ],
    });
  }

  return result.data;
}
