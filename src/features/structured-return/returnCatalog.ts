import type {
  FeedbackItem,
  ItemLevelReturnFieldKey,
  ReturnCaseItemInput,
  ReturnReasonCode,
  ReturnableFieldKey,
  SubmitFeedbackResolutionInput,
} from "../../api/v1/types";
import type { UiLang } from "../handover-ball/ballState";

export const RETURNABLE_FIELD_KEYS: readonly ReturnableFieldKey[] = [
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

export const ITEM_LEVEL_RETURN_FIELD_KEYS: readonly ItemLevelReturnFieldKey[] = [
  "preset",
  "description",
  "model",
  "brand",
  "qty",
  "unit",
  "reference",
] as const;

const RETURNABLE_FIELD_KEY_SET = new Set<string>(RETURNABLE_FIELD_KEYS);
const ITEM_LEVEL_RETURN_FIELD_KEY_SET = new Set<string>(
  ITEM_LEVEL_RETURN_FIELD_KEYS,
);

export interface ReturnReasonOption {
  code: ReturnReasonCode;
  labelZh: string;
  labelEn: string;
}

export const RETURN_REASON_OPTIONS: readonly ReturnReasonOption[] = [
  {
    code: "missingPhoto",
    labelZh: "漏拍現場相片",
    labelEn: "Missing site photo",
  },
  {
    code: "blurryPhoto",
    labelZh: "相片模糊或反光",
    labelEn: "Blurry or unreadable photo",
  },
  {
    code: "equipmentMismatch",
    labelZh: "設備品牌／型號不符",
    labelEn: "Equipment brand / model mismatch",
  },
  {
    code: "quantityDiscrepancy",
    labelZh: "工作數量有出入",
    labelEn: "Quantity discrepancy",
  },
  {
    code: "unclearDescription",
    labelZh: "現場描述不清晰",
    labelEn: "Unclear description",
  },
  {
    code: "timeDiscrepancy",
    labelZh: "開完工時間有誤",
    labelEn: "Time discrepancy",
  },
  {
    code: "locationMismatch",
    labelZh: "地址／座數樓層單位不符",
    labelEn: "Location mismatch",
  },
  {
    code: "customerRequestChanged",
    labelZh: "客戶要求有變動",
    labelEn: "Customer request changed",
  },
  {
    code: "other",
    labelZh: "其他原因",
    labelEn: "Other",
  },
] as const;

const RETURN_REASON_CODE_SET = new Set<string>(
  RETURN_REASON_OPTIONS.map((option) => option.code),
);

export const RETURNABLE_FIELD_LABELS: Record<
  ReturnableFieldKey,
  { zh: string; en: string }
> = {
  date: { zh: "日期", en: "Date" },
  address: { zh: "地址／屋苑", en: "Address / Property" },
  tower: { zh: "座數", en: "Tower" },
  floor: { zh: "樓層", en: "Floor" },
  flat: { zh: "單位", en: "Flat" },
  customerType: { zh: "客戶類型", en: "Customer type" },
  customer: { zh: "客戶名稱", en: "Customer name" },
  contact: { zh: "聯絡人", en: "Contact person" },
  occupant: { zh: "住戶資料", en: "Occupant details" },
  phone: { zh: "客戶聯絡電話", en: "Customer phone" },
  brand: { zh: "空調品牌", en: "AC brand" },
  material: { zh: "使用材料", en: "Materials" },
  notes: { zh: "現場描述", en: "Site description" },
  startedAt: { zh: "開工時間", en: "Commencement time" },
  completedAt: { zh: "完工時間", en: "Completion time" },
  serviceRemark1: { zh: "服務備註一", en: "Service remark 1" },
  serviceRemark2: { zh: "服務備註二", en: "Service remark 2" },
  serviceRemark3: { zh: "服務備註三", en: "Service remark 3" },
  items: { zh: "工作項目清單", en: "Work items" },
  preset: { zh: "項目類別", en: "Work preset" },
  description: { zh: "項目說明", en: "Item description" },
  model: { zh: "設備型號", en: "Equipment model" },
  qty: { zh: "數量", en: "Quantity" },
  unit: { zh: "單位", en: "Unit" },
  reference: { zh: "項目備註／參考", en: "Item reference" },
  photos: { zh: "現場相片", en: "Site photos" },
};

export function isReturnableFieldKey(key: string): key is ReturnableFieldKey {
  return RETURNABLE_FIELD_KEY_SET.has(key);
}

export function isItemLevelReturnFieldKey(
  key: string,
): key is ItemLevelReturnFieldKey {
  return ITEM_LEVEL_RETURN_FIELD_KEY_SET.has(key);
}

export function isReturnReasonCode(code: string): code is ReturnReasonCode {
  return RETURN_REASON_CODE_SET.has(code);
}

export function getReturnReasonLabel(
  reasonCode: ReturnReasonCode,
  lang: UiLang = "zh-HK",
): string {
  const found = RETURN_REASON_OPTIONS.find((item) => item.code === reasonCode);
  if (!found) return reasonCode;
  return lang === "en" ? found.labelEn : found.labelZh;
}

export function getReturnFieldLabel(
  fieldKey: string,
  lang: UiLang = "zh-HK",
): string {
  if (isReturnableFieldKey(fieldKey)) {
    const entry = RETURNABLE_FIELD_LABELS[fieldKey];
    return lang === "en" ? entry.en : entry.zh;
  }
  return fieldKey;
}

export type WorkerReturnStep =
  | "worker-basic"
  | "worker-work"
  | "worker-photo"
  | "worker-review";

export interface ReturnAnchorTarget {
  step: WorkerReturnStep;
  anchorId: string;
}

const BASIC_STEP_FIELDS = new Set<string>([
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
]);

const WORK_STEP_FIELDS = new Set<string>([
  "items",
  "preset",
  "description",
  "model",
  "brand",
  "qty",
  "unit",
  "reference",
]);

const PHOTO_STEP_FIELDS = new Set<string>([
  "photos",
  "notes",
  "startedAt",
  "completedAt",
  "material",
  "serviceRemark1",
  "serviceRemark2",
  "serviceRemark3",
]);

export function makeFieldReturnAnchor(fieldKey: string): string {
  return `field:${fieldKey}`;
}

export function makeItemReturnAnchor(
  itemId: string,
  fieldKey?: string,
): string {
  return fieldKey ? `item:${itemId}:${fieldKey}` : `item:${itemId}`;
}

export function makePhotoReturnAnchor(photoId: string): string {
  return `photo:${photoId}`;
}

export function resolveReturnAnchor(
  item: Pick<FeedbackItem, "fieldKey" | "itemId" | "photoId">,
): ReturnAnchorTarget {
  const normalizedKey =
    (item.fieldKey as string) === "photo" ? "photos" : item.fieldKey;

  let step: WorkerReturnStep = "worker-review";
  if (BASIC_STEP_FIELDS.has(normalizedKey)) {
    step = "worker-basic";
  } else if (WORK_STEP_FIELDS.has(normalizedKey)) {
    step = "worker-work";
  } else if (PHOTO_STEP_FIELDS.has(normalizedKey)) {
    step = "worker-photo";

  }

  if (item.photoId) {
    return {
      step: "worker-photo",
      anchorId: makePhotoReturnAnchor(item.photoId),
    };
  }
  if (item.itemId) {
    return {
      step: "worker-work",
      anchorId: makeItemReturnAnchor(item.itemId, normalizedKey),
    };
  }
  return {
    step,
    anchorId: makeFieldReturnAnchor(normalizedKey),
  };
}

export interface ReturnDraftValidationContext {
  validItemIds?: ReadonlySet<string> | readonly string[];
  validPhotoIds?: ReadonlySet<string> | readonly string[];
}

export interface ReturnValidationIssue {
  field: "fieldKey" | "itemId" | "photoId" | "reasonCode" | "instruction" | "items";
  message: string;
}

export interface ReturnValidationResult {
  valid: boolean;
  issues: ReturnValidationIssue[];
}

export const MAX_RETURN_ITEMS = 20;
export const MIN_RETURN_INSTRUCTION_LENGTH = 1;
export const MAX_RETURN_INSTRUCTION_LENGTH = 500;
export const MIN_UNCHANGED_WORKER_REPLY_LENGTH = 2;
export const MAX_WORKER_REPLY_LENGTH = 500;

function toIdSet(
  ids?: ReadonlySet<string> | readonly string[],
): ReadonlySet<string> | null {
  if (!ids) return null;
  return ids instanceof Set ? ids : new Set(ids);
}

export function validateReturnDraftItem(
  item: Partial<ReturnCaseItemInput>,
  context: ReturnDraftValidationContext = {},
): ReturnValidationResult {
  const issues: ReturnValidationIssue[] = [];
  const fieldKey = item.fieldKey;

  if (!fieldKey || !isReturnableFieldKey(fieldKey)) {
    issues.push({
      field: "fieldKey",
      message: "請選擇有效的退回欄位。",
    });
  } else if (isItemLevelReturnFieldKey(fieldKey)) {
    if (typeof item.itemId !== "string" || item.itemId.trim().length === 0) {
      issues.push({
        field: "itemId",
        message: "明細級退回欄位必須綁定有效工作項目。",
      });
    } else {
      const validItems = toIdSet(context.validItemIds);
      if (validItems && !validItems.has(item.itemId)) {
        issues.push({
          field: "itemId",
          message: "所選工作項目不存在於目前任務。",
        });
      }
    }
  } else if (item.itemId !== null && item.itemId !== undefined) {
    issues.push({
      field: "itemId",
      message: "非明細級欄位不可傳入 itemId，必須為 null。",
    });
  }

  if (item.photoId !== null && item.photoId !== undefined) {
    if (typeof item.photoId !== "string" || item.photoId.trim().length === 0) {
      issues.push({
        field: "photoId",
        message: "相片識別碼格式無效。",
      });
    } else {
      const validPhotos = toIdSet(context.validPhotoIds);
      if (validPhotos && !validPhotos.has(item.photoId)) {
        issues.push({
          field: "photoId",
          message: "所選相片不存在於目前任務。",
        });
      }
    }
  }

  if (!item.reasonCode || !isReturnReasonCode(item.reasonCode)) {
    issues.push({
      field: "reasonCode",
      message: "請選擇結構化退回原因。",
    });
  }

  const trimmedInstruction = (item.instruction ?? "").trim();
  if (trimmedInstruction.length < MIN_RETURN_INSTRUCTION_LENGTH) {
    issues.push({
      field: "instruction",
      message: "請填寫具體補充指引（1–500 字）。",
    });
  } else if (trimmedInstruction.length > MAX_RETURN_INSTRUCTION_LENGTH) {
    issues.push({
      field: "instruction",
      message: "補充指引不可超過 500 字。",
    });
  }

  return {
    valid: issues.length === 0,
    issues,
  };
}

export function validateReturnBatch(
  items: readonly ReturnCaseItemInput[],
  context: ReturnDraftValidationContext = {},
): ReturnValidationResult {
  const issues: ReturnValidationIssue[] = [];

  if (items.length < 1) {
    issues.push({
      field: "items",
      message: "請至少標註一項具體退回欄位及說明。",
    });
  } else if (items.length > MAX_RETURN_ITEMS) {
    issues.push({
      field: "items",
      message: `單次最多標註 ${MAX_RETURN_ITEMS} 項退回欄位。`,
    });
  }

  for (const item of items) {
    const result = validateReturnDraftItem(item, context);
    if (!result.valid) {
      issues.push(...result.issues);
    }
  }

  return {
    valid: issues.length === 0,
    issues,
  };
}

export interface FeedbackResolutionDraft {
  addressed: boolean;
  workerReply: string;
  fieldChanged: boolean;
}

export function isFeedbackItemReadyForSubmit(
  item: FeedbackItem,
  draft?: FeedbackResolutionDraft,
): boolean {
  if (item.resolved) return true;
  const addressed = draft ? draft.addressed : item.addressed;
  if (!addressed) return false;
  const reply = draft ? draft.workerReply : item.workerReply;
  if (reply.length > MAX_WORKER_REPLY_LENGTH) return false;
  const fieldChanged = Boolean(draft?.fieldChanged);
  if (fieldChanged) return true;
  return reply.trim().length >= MIN_UNCHANGED_WORKER_REPLY_LENGTH;
}

export function canResubmitReturnedCase(
  feedbackItems: readonly FeedbackItem[],
  resolutionDrafts: Record<string, FeedbackResolutionDraft> = {},
): boolean {
  const unresolved = feedbackItems.filter((item) => !item.resolved);
  if (unresolved.length === 0) return true;
  return unresolved.every((item) =>
    isFeedbackItemReadyForSubmit(item, resolutionDrafts[item.id]),
  );
}

export function buildSubmitResolutions(
  feedbackItems: readonly FeedbackItem[],
  resolutionDrafts: Record<string, FeedbackResolutionDraft> = {},
): SubmitFeedbackResolutionInput[] {
  return feedbackItems
    .filter((item) => !item.resolved)
    .map((item) => ({
      feedbackId: item.id,
      workerReply: (resolutionDrafts[item.id]?.workerReply ?? item.workerReply ?? "").trim(),
    }));
}
