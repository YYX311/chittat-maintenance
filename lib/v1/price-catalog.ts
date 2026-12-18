export type PriceCatalogCategoryV1 = "inspect" | "replace" | "purchase" | "clean" | "other";

export interface PriceCatalogItemV1 {
  preset: number;
  category: PriceCatalogCategoryV1;
  titleZh: string;
  titleEn: string;
  unit: string;
  defaultUnitPrice: string;
  allowWorkerCustomPrice: boolean;
  autoApproveMaxQty: number;
  active: boolean;
}

/**
 * Canonical read-only 15-item field price catalog aligned 1:1 with src/workspace-model.js ITEMS (preset 0..14).
 */
export const PRICE_CATALOG_V1: readonly PriceCatalogItemV1[] = Object.freeze([
  {
    preset: 0,
    category: "inspect",
    titleZh: "檢查室外機",
    titleEn: "Inspect outdoor unit",
    unit: "部",
    defaultUnitPrice: "500.00",
    allowWorkerCustomPrice: false,
    autoApproveMaxQty: 10,
    active: true,
  },
  {
    preset: 1,
    category: "inspect",
    titleZh: "檢查室內機",
    titleEn: "Inspect indoor unit",
    unit: "部",
    defaultUnitPrice: "450.00",
    allowWorkerCustomPrice: false,
    autoApproveMaxQty: 10,
    active: true,
  },
  {
    preset: 2,
    category: "replace",
    titleZh: "更換室內機",
    titleEn: "Replace indoor unit",
    unit: "部",
    defaultUnitPrice: "3800.00",
    allowWorkerCustomPrice: false,
    autoApproveMaxQty: 10,
    active: true,
  },
  {
    preset: 3,
    category: "replace",
    titleZh: "更換室外機",
    titleEn: "Replace outdoor unit",
    unit: "部",
    defaultUnitPrice: "4500.00",
    allowWorkerCustomPrice: false,
    autoApproveMaxQty: 10,
    active: true,
  },
  {
    preset: 4,
    category: "purchase",
    titleZh: "購買室內機",
    titleEn: "Purchase indoor unit",
    unit: "部",
    defaultUnitPrice: "3200.00",
    allowWorkerCustomPrice: false,
    autoApproveMaxQty: 10,
    active: true,
  },
  {
    preset: 5,
    category: "purchase",
    titleZh: "購買室外機",
    titleEn: "Purchase outdoor unit",
    unit: "部",
    defaultUnitPrice: "3900.00",
    allowWorkerCustomPrice: false,
    autoApproveMaxQty: 10,
    active: true,
  },
  {
    preset: 6,
    category: "clean",
    titleZh: "清洗室內機連塵網",
    titleEn: "Clean indoor unit and filter",
    unit: "部",
    defaultUnitPrice: "550.00",
    allowWorkerCustomPrice: false,
    autoApproveMaxQty: 10,
    active: true,
  },
  {
    preset: 7,
    category: "clean",
    titleZh: "清洗室內機去水喉",
    titleEn: "Clean indoor drain pipe",
    unit: "條",
    defaultUnitPrice: "450.00",
    allowWorkerCustomPrice: false,
    autoApproveMaxQty: 10,
    active: true,
  },
  {
    preset: 8,
    category: "clean",
    titleZh: "清洗室內機去水泵及水盤",
    titleEn: "Clean indoor pump and drain pan",
    unit: "部",
    defaultUnitPrice: "650.00",
    allowWorkerCustomPrice: false,
    autoApproveMaxQty: 10,
    active: true,
  },
  {
    preset: 9,
    category: "replace",
    titleZh: "代購更換室內機電子板",
    titleEn: "Purchase and replace indoor control board",
    unit: "塊",
    defaultUnitPrice: "1800.00",
    allowWorkerCustomPrice: false,
    autoApproveMaxQty: 10,
    active: true,
  },
  {
    preset: 10,
    category: "replace",
    titleZh: "代購更換室外機電子板",
    titleEn: "Purchase and replace outdoor control board",
    unit: "塊",
    defaultUnitPrice: "2200.00",
    allowWorkerCustomPrice: false,
    autoApproveMaxQty: 10,
    active: true,
  },
  {
    preset: 11,
    category: "replace",
    titleZh: "更換電掣",
    titleEn: "Replace electrical switch",
    unit: "個",
    defaultUnitPrice: "350.00",
    allowWorkerCustomPrice: false,
    autoApproveMaxQty: 10,
    active: true,
  },
  {
    preset: 12,
    category: "replace",
    titleZh: "更換控制線",
    titleEn: "Replace control cable",
    unit: "條",
    defaultUnitPrice: "400.00",
    allowWorkerCustomPrice: false,
    autoApproveMaxQty: 10,
    active: true,
  },
  {
    preset: 13,
    category: "replace",
    titleZh: "更換保溫棉",
    titleEn: "Replace insulation",
    unit: "項",
    defaultUnitPrice: "500.00",
    allowWorkerCustomPrice: false,
    autoApproveMaxQty: 10,
    active: true,
  },
  {
    preset: 14,
    category: "other",
    titleZh: "其他",
    titleEn: "Other",
    unit: "項",
    defaultUnitPrice: "0.00",
    allowWorkerCustomPrice: true,
    autoApproveMaxQty: 10,
    active: true,
  },
]);

export function getPriceCatalogItem(preset: number): PriceCatalogItemV1 {
  const index = Number.isInteger(preset) && preset >= 0 && preset < PRICE_CATALOG_V1.length ? preset : 14;
  return PRICE_CATALOG_V1[index];
}

const VALID_PRICE_CATALOG_CATEGORIES = new Set<PriceCatalogCategoryV1>([
  "inspect",
  "replace",
  "purchase",
  "clean",
  "other",
]);

function formatPriceCatalogMoney(raw: unknown, fallback: string): string {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return fallback;
  return parsed.toFixed(2);
}

/**
 * Loads active price_catalog rows from PostgreSQL sequentially, falling back to PRICE_CATALOG_V1 if empty.
 */
export async function loadPriceCatalogV1(
  client: import("../case-service").Queryable,
): Promise<PriceCatalogItemV1[]> {
  const { rows } = await client.query(
    `SELECT
       preset,
       category,
       title_zh,
       title_en,
       unit,
       default_unit_price,
       allow_worker_custom_price,
       auto_approve_max_qty,
       active
     FROM price_catalog
     WHERE active = TRUE
     ORDER BY preset ASC`,
  );

  if (!rows.length) {
    return [...PRICE_CATALOG_V1];
  }

  return rows.map((row) => {
    const preset = Number(row.preset);
    const fallback = getPriceCatalogItem(preset);
    const rawCategory = String(row.category ?? "");
    const category: PriceCatalogCategoryV1 = VALID_PRICE_CATALOG_CATEGORIES.has(
      rawCategory as PriceCatalogCategoryV1,
    )
      ? (rawCategory as PriceCatalogCategoryV1)
      : fallback.category;
    const rawMaxQty = Number(row.auto_approve_max_qty);
    return {
      preset,
      category,
      titleZh: String(row.title_zh ?? fallback.titleZh),
      titleEn: String(row.title_en ?? fallback.titleEn),
      unit: String(row.unit ?? fallback.unit),
      defaultUnitPrice: formatPriceCatalogMoney(row.default_unit_price, fallback.defaultUnitPrice),
      allowWorkerCustomPrice: Boolean(row.allow_worker_custom_price),
      autoApproveMaxQty: Number.isFinite(rawMaxQty) && rawMaxQty >= 0 ? rawMaxQty : fallback.autoApproveMaxQty,
      active: Boolean(row.active),
    };
  });
}
