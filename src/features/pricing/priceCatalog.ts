import type {
  PriceCatalogCategory,
  PriceCatalogItem,
} from "../../api/v1/types";

export type PriceCatalogByPreset = ReadonlyMap<number, PriceCatalogItem>;

/**
 * Loop 1 read-only price catalog indexer.
 * Indexes `priceCatalog` returned by `GET /api/v1/workspace` by `preset` (0..14).
 */
export function indexPriceCatalogByPreset(
  priceCatalog: readonly PriceCatalogItem[] | null | undefined,
): PriceCatalogByPreset {
  const map = new Map<number, PriceCatalogItem>();
  if (!priceCatalog) return map;
  for (const entry of priceCatalog) {
    map.set(entry.preset, entry);
  }
  return map;
}

export function getPriceCatalogItem(
  index: PriceCatalogByPreset,
  preset: number,
): PriceCatalogItem | null {
  return index.get(preset) ?? null;
}

export function listActivePriceCatalog(
  priceCatalog: readonly PriceCatalogItem[] | null | undefined,
  category?: PriceCatalogCategory | "all",
): PriceCatalogItem[] {
  if (!priceCatalog) return [];
  return priceCatalog
    .filter((item) => {
      if (!item.active) return false;
      if (category && category !== "all" && item.category !== category) {
        return false;
      }
      return true;
    })
    .sort((a, b) => a.preset - b.preset);
}
