// Compare the same submission values in the form and the resubmission API.
function asString(value: unknown): string {
  return value == null ? "" : String(value);
}

function normalizePhotosForDiff(raw: unknown): string {
  if (!Array.isArray(raw)) return "[]";
  const list = raw
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === "object"))
    .map((p) => ({
      id: asString(p.id).trim(),
      assetKey: asString(p.assetKey).trim(),
      sha256: asString(p.sha256).trim().toLowerCase(),
      name: asString(p.name).trim(),
      caption: asString(p.caption).trim(),
    }));
  return JSON.stringify(list);
}

function normalizeItemsForDiff(raw: unknown): string {
  if (!Array.isArray(raw)) return "[]";
  const list = raw
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === "object"))
    .map((item) => ({
      id: asString(item.id).trim(),
      preset: Number(item.preset),
      description: asString(item.description).trim(),
      model: asString(item.model).trim(),
      brand: asString(item.brand).trim(),
      qty: Number(item.qty),
      unit: asString(item.unit).trim(),
      reference: asString(item.reference).trim(),
    }));
  return JSON.stringify(list);
}

export function hasReturnedFieldChanged(
  fieldKey: string,
  itemId: string | null,
  currentData: Record<string, unknown>,
  priorSnapshot: Record<string, unknown> | null,
): boolean {
  if (!priorSnapshot) return false;

  if (itemId) {
    const currItems = Array.isArray(currentData.items)
      ? (currentData.items as Record<string, unknown>[])
      : [];
    const prevItems = Array.isArray(priorSnapshot.items)
      ? (priorSnapshot.items as Record<string, unknown>[])
      : [];
    const currItem = currItems.find((entry) => entry && String(entry.id) === itemId);
    const prevItem = prevItems.find((entry) => entry && String(entry.id) === itemId);
    if (!currItem || !prevItem) {
      return Boolean(currItem) !== Boolean(prevItem);
    }
    if (fieldKey === "preset" || fieldKey === "qty") {
      return Number(currItem[fieldKey]) !== Number(prevItem[fieldKey]);
    }
    return asString(currItem[fieldKey]).trim() !== asString(prevItem[fieldKey]).trim();
  }

  if (fieldKey === "photos") {
    return normalizePhotosForDiff(currentData.photos) !== normalizePhotosForDiff(priorSnapshot.photos);
  }

  if (fieldKey === "items") {
    return normalizeItemsForDiff(currentData.items) !== normalizeItemsForDiff(priorSnapshot.items);
  }

  return asString(currentData[fieldKey]).trim() !== asString(priorSnapshot[fieldKey]).trim();
}
