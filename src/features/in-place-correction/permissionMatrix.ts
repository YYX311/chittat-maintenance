import type {
  CaseSource,
  CaseStatus,
  CorrectionReasonCode,
  FieldKey,
  PatchCaseFieldsV1,
  PendingCorrectionV1,
  StaffRole,
} from "../../api/v1/types";
import type { UiLang } from "../handover-ball/ballState";

export type FieldPermissionTier = "L0" | "L1" | "L2";

export type FieldLockedReason =
  | "workerFactLocked"
  | "officeCommercialOnly"
  | "statusReadOnly";

export const L0_FIELD_KEYS = [
  "startedAt",
  "completedAt",
  "timeConfirmed",
  "photos",
] as const;

export const L1_SCALAR_FIELD_KEYS = [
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
  "serviceRemark1",
  "serviceRemark2",
  "serviceRemark3",
] as const;

export const L1_ITEM_FIELD_KEYS = [
  "preset",
  "description",
  "model",
  "brand",
  "qty",
  "unit",
  "reference",
] as const;

export const L1_FIELD_KEYS = [
  ...L1_SCALAR_FIELD_KEYS,
  "items",
  "preset",
  "description",
  "model",
  "qty",
  "unit",
  "reference",
] as const;

export const L2_FIELD_KEYS = [
  "projectId",
  "projectCode",
  "projectName",
  "contractRef",
  "coverage",
  "coverageNotes",
  "remark",
  "remarkTemplate",
  "paymentTerms",
  "invoiceDate",
  "invoiceRef",
  "discountAmount",
  "chargeAmount",
  "priceDrafts",
  "ledger",
  "price",
] as const;

const L0_KEY_SET = new Set<string>(L0_FIELD_KEYS);
const L1_KEY_SET = new Set<string>(L1_FIELD_KEYS);
const L2_KEY_SET = new Set<string>(L2_FIELD_KEYS);

const WORKER_EDITABLE_STATUSES = new Set<CaseStatus>(["editing", "needsInfo"]);
const OFFICE_EDITABLE_STATUSES = new Set<CaseStatus>([
  "submitted",
  "draft",
  "revision",
]);

export interface CorrectionReasonOption {
  code: CorrectionReasonCode;
  labelZhHk: string;
  labelZhCn: string;
  labelEn: string;
}

export const CORRECTION_REASON_OPTIONS: readonly CorrectionReasonOption[] = [
  {
    code: "typoCleanup",
    labelZhHk: "修正錯別字／格式整理",
    labelZhCn: "修正错别字／格式整理",
    labelEn: "Typo / formatting cleanup",
  },
  {
    code: "inferredFromPhoto",
    labelZhHk: "依銘牌／現場相片補全",
    labelZhCn: "依铭牌／现场相片补全",
    labelEn: "Inferred from photo / nameplate",
  },
  {
    code: "customerMasterAligned",
    labelZhHk: "對齊客戶／物業主檔資料",
    labelZhCn: "对齐客户／物业主档资料",
    labelEn: "Aligned with customer master",
  },
  {
    code: "unitQuantityNormalized",
    labelZhHk: "規範化單位或數量表述",
    labelZhCn: "规范化单位或数量表述",
    labelEn: "Unit / quantity normalized",
  },
  {
    code: "wordingRefined",
    labelZhHk: "潤飾現場描述與用詞",
    labelZhCn: "润饰现场描述与用词",
    labelEn: "Description wording refined",
  },
  {
    code: "other",
    labelZhHk: "其他資料整理原因",
    labelZhCn: "其他资料整理原因",
    labelEn: "Other adjustment reason",
  },
] as const;

const CORRECTION_REASON_CODE_SET = new Set<string>(
  CORRECTION_REASON_OPTIONS.map((opt) => opt.code),
);

export function isCorrectionReasonCode(
  code: string,
): code is CorrectionReasonCode {
  return CORRECTION_REASON_CODE_SET.has(code);
}

export function getCorrectionReasonLabel(
  code: CorrectionReasonCode,
  lang: UiLang = "zh-HK",
): string {
  const found = CORRECTION_REASON_OPTIONS.find((item) => item.code === code);
  if (!found) return code;
  if (lang === "en") return found.labelEn;
  if (lang === "zh-CN") return found.labelZhCn;
  return found.labelZhHk;
}

export const FIELD_TIER_LABELS: Record<
  FieldPermissionTier,
  { zhHk: string; zhCn: string; en: string }
> = {
  L0: {
    zhHk: "L0 現場事實鎖定",
    zhCn: "L0 现场事实锁定",
    en: "L0 Locked Site Fact",
  },
  L1: {
    zhHk: "L1 可就地修正",
    zhCn: "L1 可就地修正",
    en: "L1 In-Place Editable",
  },
  L2: {
    zhHk: "L2 商務核定",
    zhCn: "L2 商务核定",
    en: "L2 Commercial",
  },
};

export function getFieldTierLabel(
  tier: FieldPermissionTier,
  lang: UiLang = "zh-HK",
): string {
  const entry = FIELD_TIER_LABELS[tier];
  if (lang === "en") return entry.en;
  if (lang === "zh-CN") return entry.zhCn;
  return entry.zhHk;
}

const FIELD_DISPLAY_LABELS: Record<string, { zhHk: string; zhCn: string; en: string }> = {
  date: { zhHk: "日期", zhCn: "日期", en: "Date" },
  address: { zhHk: "地址／屋苑", zhCn: "地址／屋苑", en: "Address / Property" },
  tower: { zhHk: "座數", zhCn: "座数", en: "Tower" },
  floor: { zhHk: "樓層", zhCn: "楼层", en: "Floor" },
  flat: { zhHk: "單位", zhCn: "单位", en: "Flat" },
  customerType: { zhHk: "客戶類型", zhCn: "客户类型", en: "Customer type" },
  customer: { zhHk: "客戶名稱", zhCn: "客户名称", en: "Customer name" },
  contact: { zhHk: "聯絡人", zhCn: "联络人", en: "Contact person" },
  occupant: { zhHk: "住戶資料", zhCn: "住户资料", en: "Occupant details" },
  phone: { zhHk: "客戶聯絡電話", zhCn: "客户联络电话", en: "Customer phone" },
  brand: { zhHk: "空調品牌", zhCn: "空调品牌", en: "AC brand" },
  material: { zhHk: "使用材料", zhCn: "使用材料", en: "Materials" },
  notes: { zhHk: "現場描述", zhCn: "现场描述", en: "Site description" },
  startedAt: { zhHk: "開工時間", zhCn: "开工时间", en: "Commencement time" },
  completedAt: { zhHk: "完工時間", zhCn: "完工时间", en: "Completion time" },
  timeConfirmed: { zhHk: "時間確認狀態", zhCn: "时间确认状态", en: "Time confirmation" },
  serviceRemark1: { zhHk: "服務備註一", zhCn: "服务备注一", en: "Service remark 1" },
  serviceRemark2: { zhHk: "服務備註二", zhCn: "服务备注二", en: "Service remark 2" },
  serviceRemark3: { zhHk: "服務備註三", zhCn: "服务备注三", en: "Service remark 3" },
  items: { zhHk: "工作項目清單", zhCn: "工作项目清单", en: "Work items" },
  preset: { zhHk: "項目類別", zhCn: "项目类别", en: "Work preset" },
  description: { zhHk: "項目說明", zhCn: "项目说明", en: "Item description" },
  model: { zhHk: "設備型號", zhCn: "设备型号", en: "Equipment model" },
  qty: { zhHk: "數量", zhCn: "数量", en: "Quantity" },
  unit: { zhHk: "單位", zhCn: "单位", en: "Unit" },
  reference: { zhHk: "項目備註／參考", zhCn: "项目备注／参考", en: "Item reference" },
  photos: { zhHk: "現場相片", zhCn: "现场相片", en: "Site photos" },
  projectId: { zhHk: "地盤項目 ID", zhCn: "地盘项目 ID", en: "Project ID" },
  projectCode: { zhHk: "Project Code", zhCn: "Project Code", en: "Project Code" },
  projectName: { zhHk: "地盤名稱", zhCn: "地盘名称", en: "Project name" },
  contractRef: { zhHk: "合約／報價參考", zhCn: "合约／报价参考", en: "Contract / quote ref" },
  coverage: { zhHk: "保養狀態", zhCn: "保养状态", en: "Maintenance coverage" },
  coverageNotes: { zhHk: "保養及服務條件", zhCn: "保养及服务条件", en: "Coverage notes" },
  remark: { zhHk: "報價備註", zhCn: "报价备注", en: "Quotation remarks" },
  remarkTemplate: { zhHk: "報價備註範本", zhCn: "报价备注范本", en: "Remark template" },
  paymentTerms: { zhHk: "付款條款", zhCn: "付款条款", en: "Payment terms" },
  invoiceDate: { zhHk: "發票日期", zhCn: "发票日期", en: "Invoice date" },
  invoiceRef: { zhHk: "發票編號", zhCn: "发票编号", en: "Invoice ref" },
  discountAmount: { zhHk: "優惠金額", zhCn: "优惠金额", en: "Discount amount" },
  chargeAmount: { zhHk: "工程收費", zhCn: "工程收费", en: "Service charge" },
  priceDrafts: { zhHk: "定價草稿", zhCn: "定价草稿", en: "Price drafts" },
  ledger: { zhHk: "INDEX 台賬", zhCn: "INDEX 台账", en: "INDEX ledger" },
  price: { zhHk: "單價", zhCn: "单价", en: "Unit price" },
};

export function getFieldDisplayLabel(
  fieldKey: string,
  lang: UiLang = "zh-HK",
): string {
  const entry = FIELD_DISPLAY_LABELS[fieldKey];
  if (!entry) return fieldKey;
  if (lang === "en") return entry.en;
  if (lang === "zh-CN") return entry.zhCn;
  return entry.zhHk;
}

export function getFieldTier(fieldKey: string): FieldPermissionTier {
  if (L0_KEY_SET.has(fieldKey)) return "L0";
  if (L2_KEY_SET.has(fieldKey)) return "L2";
  if (L1_KEY_SET.has(fieldKey)) return "L1";
  return "L1";
}

export interface FieldPermissionState {
  tier: FieldPermissionTier;
  editable: boolean;
  lockedReason: FieldLockedReason | null;
  canQuickReturn: boolean;
  tracksInPlaceCorrection: boolean;
  canEditPhotoCaptionOnly: boolean;
}

export function getFieldPermissionState(
  role: StaffRole,
  source: CaseSource,
  status: CaseStatus,
  fieldKey: string,
): FieldPermissionState {
  const tier = getFieldTier(fieldKey);

  if (role === "worker") {
    if (!WORKER_EDITABLE_STATUSES.has(status)) {
      return {
        tier,
        editable: false,
        lockedReason: "statusReadOnly",
        canQuickReturn: false,
        tracksInPlaceCorrection: false,
        canEditPhotoCaptionOnly: false,
      };
    }

    if (tier === "L2") {
      return {
        tier,
        editable: false,
        lockedReason: "officeCommercialOnly",
        canQuickReturn: false,
        tracksInPlaceCorrection: false,
        canEditPhotoCaptionOnly: false,
      };
    }

    return {
      tier,
      editable: true,
      lockedReason: null,
      canQuickReturn: false,
      tracksInPlaceCorrection: false,
      canEditPhotoCaptionOnly: false,
    };
  }

  // office / manager roles
  if (!OFFICE_EDITABLE_STATUSES.has(status)) {
    return {
      tier,
      editable: false,
      lockedReason: "statusReadOnly",
      canQuickReturn: false,
      tracksInPlaceCorrection: false,
      canEditPhotoCaptionOnly: false,
    };
  }

  if (tier === "L0") {
    if (source === "worker") {
      return {
        tier,
        editable: false,
        lockedReason: "workerFactLocked",
        canQuickReturn: status === "submitted" || status === "draft",
        tracksInPlaceCorrection: false,
        canEditPhotoCaptionOnly: fieldKey === "photos",
      };
    }
    // source === "office": office may edit startedAt/completedAt/photos, but not timeConfirmed
    const officeCanEditL0 =
      fieldKey === "startedAt" ||
      fieldKey === "completedAt" ||
      fieldKey === "photos";
    return {
      tier,
      editable: officeCanEditL0,
      lockedReason: officeCanEditL0 ? null : "workerFactLocked",
      canQuickReturn: false,
      tracksInPlaceCorrection: false,
      canEditPhotoCaptionOnly: false,
    };
  }

  if (tier === "L1") {
    return {
      tier,
      editable: true,
      lockedReason: null,
      canQuickReturn: false,
      tracksInPlaceCorrection: source === "worker",
      canEditPhotoCaptionOnly: false,
    };
  }

  // L2 commercial fields
  return {
    tier,
    editable: true,
    lockedReason: null,
    canQuickReturn: false,
    tracksInPlaceCorrection: false,
    canEditPhotoCaptionOnly: false,
  };
}

export function makeCorrectionKey(
  fieldKey: FieldKey | string,
  itemId: string | null = null,
): string {
  return itemId ? `${fieldKey}::${itemId}` : String(fieldKey);
}

export function defaultCorrectionReasonForField(
  fieldKey: string,
): CorrectionReasonCode {
  if (fieldKey === "model" || fieldKey === "brand") return "inferredFromPhoto";
  if (
    fieldKey === "customer" ||
    fieldKey === "customerType" ||
    fieldKey === "contact" ||
    fieldKey === "occupant" ||
    fieldKey === "phone" ||
    fieldKey === "address" ||
    fieldKey === "tower" ||
    fieldKey === "floor" ||
    fieldKey === "flat"
  ) {
    return "customerMasterAligned";
  }
  if (fieldKey === "qty" || fieldKey === "unit") {
    return "unitQuantityNormalized";
  }
  if (
    fieldKey === "notes" ||
    fieldKey === "description" ||
    fieldKey === "material" ||
    fieldKey === "serviceRemark1" ||
    fieldKey === "serviceRemark2" ||
    fieldKey === "serviceRemark3" ||
    fieldKey === "reference"
  ) {
    return "wordingRefined";
  }
  return "typoCleanup";
}

export interface SnapshotWorkItemLike {
  id: string;
  preset?: number | string;
  description?: string | null;
  model?: string | null;
  brand?: string | null;
  qty?: number | string | null;
  unit?: string | null;
  reference?: string | null;
}

export interface CaseSnapshotLike {
  date?: string | null;
  address?: string | null;
  tower?: string | null;
  floor?: string | null;
  flat?: string | null;
  customerType?: string | null;
  customer?: string | null;
  contact?: string | null;
  occupant?: string | null;
  phone?: string | null;
  brand?: string | null;
  material?: string | null;
  notes?: string | null;
  serviceRemark1?: string | null;
  serviceRemark2?: string | null;
  serviceRemark3?: string | null;
  items?: readonly SnapshotWorkItemLike[] | null;
  serviceDocuments?: readonly { snapshot?: CaseSnapshotLike | null }[] | null;
}

function normalizeComparableValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value);
}

export function extractWorkerSnapshot(
  record: CaseSnapshotLike | null | undefined,
  explicitSnapshot?: CaseSnapshotLike | null,
): CaseSnapshotLike | null {
  if (explicitSnapshot) return explicitSnapshot;
  const docs = record?.serviceDocuments;
  if (Array.isArray(docs) && docs.length > 0) {
    for (let idx = docs.length - 1; idx >= 0; idx -= 1) {
      const snap = docs[idx]?.snapshot;
      if (snap && typeof snap === "object") {
        return snap;
      }
    }
  }
  return null;
}

export function computePendingCorrections(
  workerSnapshot: CaseSnapshotLike | null | undefined,
  currentRecord: CaseSnapshotLike | null | undefined,
  reasonMap: Readonly<Record<string, CorrectionReasonCode>> = {},
): PendingCorrectionV1[] {
  if (!workerSnapshot || !currentRecord) return [];

  const corrections: PendingCorrectionV1[] = [];

  for (const fieldKey of L1_SCALAR_FIELD_KEYS) {
    const originalVal = normalizeComparableValue(workerSnapshot[fieldKey]);
    const currentVal = normalizeComparableValue(currentRecord[fieldKey]);
    if (originalVal !== currentVal) {
      const reasonKey = makeCorrectionKey(fieldKey, null);
      corrections.push({
        fieldKey,
        itemId: null,
        workerOriginalValue: originalVal,
        currentDraftValue: currentVal,
        reasonCode:
          reasonMap[reasonKey] ?? defaultCorrectionReasonForField(fieldKey),
      });
    }
  }

  const snapshotItems = Array.isArray(workerSnapshot.items)
    ? workerSnapshot.items
    : [];
  const currentItems = Array.isArray(currentRecord.items)
    ? currentRecord.items
    : [];
  const snapshotItemById = new Map<string, SnapshotWorkItemLike>();
  for (const item of snapshotItems) {
    if (item && typeof item.id === "string") {
      snapshotItemById.set(item.id, item);
    }
  }

  for (const currentItem of currentItems) {
    if (!currentItem || typeof currentItem.id !== "string") continue;
    const originalItem = snapshotItemById.get(currentItem.id);
    if (!originalItem) continue;

    for (const itemFieldKey of L1_ITEM_FIELD_KEYS) {
      const originalVal = normalizeComparableValue(originalItem[itemFieldKey]);
      const currentVal = normalizeComparableValue(currentItem[itemFieldKey]);
      if (originalVal !== currentVal) {
        const reasonKey = makeCorrectionKey(itemFieldKey, currentItem.id);
        corrections.push({
          fieldKey: itemFieldKey,
          itemId: currentItem.id,
          workerOriginalValue: originalVal,
          currentDraftValue: currentVal,
          reasonCode:
            reasonMap[reasonKey] ??
            defaultCorrectionReasonForField(itemFieldKey),
        });
      }
    }
  }

  return corrections;
}

export function listForbiddenPatchFieldKeys(
  role: StaffRole,
  source: CaseSource,
  status: CaseStatus,
  fields: PatchCaseFieldsV1,
  existingCase?: {
    startedAt?: string;
    completedAt?: string;
    photos?: readonly { assetKey: string }[];
  },
): string[] {
  const forbidden: string[] = [];

  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;

    if (key === "photos") {
      if (role !== "worker" && source === "worker") {
        const incomingKeys = Array.isArray(value)
          ? value.map((p: { assetKey?: string }) => String(p?.assetKey ?? ""))
          : [];
        const existingKeys = (existingCase?.photos ?? []).map((p) => p.assetKey);
        const sameSet =
          incomingKeys.length === existingKeys.length &&
          incomingKeys.every((k, idx) => k === existingKeys[idx]);
        if (!sameSet) {
          forbidden.push("photos");
        }
      }
      continue;
    }

    if (key === "items") {
      if (role === "worker" && Array.isArray(value)) {
        const hasCommercialPrice = value.some(
          (item: { price?: string | null }) =>
            item && item.price !== null && item.price !== undefined && item.price !== "",
        );
        if (hasCommercialPrice) {
          forbidden.push("price");
        }
      }
      continue;
    }

    if (key === "startedAt" || key === "completedAt") {
      if (role !== "worker" && source === "worker") {
        const existingVal = existingCase?.[key];
        if (existingVal === undefined || value !== existingVal) {
          forbidden.push(key);
        }
      }
      continue;
    }

    const perm = getFieldPermissionState(role, source, status, key);
    if (!perm.editable) {
      forbidden.push(key);
    }
  }

  return forbidden;
}
