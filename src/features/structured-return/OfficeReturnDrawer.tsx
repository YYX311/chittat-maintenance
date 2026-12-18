import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { useDrawerFocus } from "../useDrawerFocus";
import type {
  ReturnCaseItemInput,
  ReturnReasonCode,
  ReturnableFieldKey,
} from "../../api/v1/types";
import { ApiV1Error } from "../../api/v1/client";
import type { CaseViewErrorLike } from "../case-list/CaseStateViews";
import type { UiLang } from "../handover-ball/ballState";
import {
  MAX_RETURN_INSTRUCTION_LENGTH,
  MAX_RETURN_ITEMS,
  RETURNABLE_FIELD_KEYS,
  RETURN_REASON_OPTIONS,
  getReturnFieldLabel,
  getReturnReasonLabel,
  isItemLevelReturnFieldKey,
  validateReturnDraftItem,
} from "./returnCatalog";

export interface ReturnTargetSelection {
  fieldKey: ReturnableFieldKey;
  itemId: string | null;
  photoId: string | null;
  editingId?: string | null;
}

export interface StagedReturnItem extends ReturnCaseItemInput {
  id: string;
}

export interface ReturnWorkItemOption {
  id: string;
  description?: string;
  model?: string;
}

export interface ReturnPhotoOption {
  id: string;
  name?: string;
  caption?: string;
}

function extractErrorInfo(error: CaseViewErrorLike, lang: UiLang): {
  errorCode: string;
  message: string;
  requestId: string | null;
} | null {
  if (!error) return null;
  if (error instanceof ApiV1Error) {
    return {
      errorCode: error.errorCode,
      message: error.message,
      requestId: error.requestId,
    };
  }
  if (
    typeof error === "object" &&
    "errorCode" in error &&
    typeof error.errorCode === "string"
  ) {
    return {
      errorCode: error.errorCode,
      message: error.message,
      requestId: error.requestId || null,
    };
  }
  return {
    errorCode: "SERVICE_UNAVAILABLE",
    message:
      error.message ||
      (lang === "en"
        ? "Could not submit return items. Please retry."
        : "退回提交失敗，請稍後重試。"),
    requestId: null,
  };
}

export interface FieldReturnTriggerButtonProps {
  fieldKey: ReturnableFieldKey;
  displayLabel?: string;
  itemId?: string | null;
  photoId?: string | null;
  stagedCount?: number;
  active?: boolean;
  variant?: "inline" | "photo";
  lang?: UiLang;
  disabled?: boolean;
  onTrigger: (target: ReturnTargetSelection) => void;
}

export function FieldReturnTriggerButton({
  fieldKey,
  displayLabel,
  itemId = null,
  photoId = null,
  stagedCount = 0,
  active = false,
  variant = "inline",
  lang = "zh-HK",
  disabled = false,
  onTrigger,
}: FieldReturnTriggerButtonProps) {
  const label = lang === "en" ? "Mark return" : "標記退回";
  const fieldName = displayLabel ?? getReturnFieldLabel(fieldKey, lang);
  const visibleLabel = stagedCount > 0 ? (lang === "en" ? "Marked" : lang === "zh-CN" ? "已标记" : "已標記") : (lang === "en" ? "Flag" : lang === "zh-CN" ? "标记" : "標記");
  const resolvedItemId = isItemLevelReturnFieldKey(fieldKey) ? itemId : null;

  return (
    <button
      type="button"
      className={
        "return-trigger-btn" +
        (variant === "photo" ? " variant-photo" : "") +
        (active ? " is-active" : "") +
        (stagedCount > 0 ? " has-staged" : "")
      }
      disabled={disabled}
      aria-pressed={active || stagedCount > 0}
      aria-label={`${label}: ${fieldName}`}
      data-return-trigger={fieldKey}
      data-return-item-id={resolvedItemId ?? ""}
      data-return-photo-id={photoId ?? ""}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onTrigger({
          fieldKey,
          itemId: resolvedItemId,
          photoId,
        });
      }}
    >
      <span>{visibleLabel}</span>
      {stagedCount > 0 && (
        <span className="return-trigger-badge" aria-label={`${stagedCount}`}>
          {stagedCount}
        </span>
      )}
    </button>
  );
}

export interface OfficeReturnDrawerProps {
  caseId: string;
  stagedItems: readonly StagedReturnItem[];
  draftTarget?: ReturnTargetSelection | null;
  workItems?: readonly ReturnWorkItemOption[];
  photos?: readonly ReturnPhotoOption[];
  isLoading?: boolean;
  error?: CaseViewErrorLike;
  successMessage?: string | null;
  lang?: UiLang;
  onStageItem: (item: ReturnCaseItemInput, editingId?: string | null) => void;
  onRemoveStagedItem: (id: string) => void;
  onEditStagedItem?: (item: StagedReturnItem) => void;
  onCloseDraft?: () => void;
  onSubmitReturn: () => void;
  onRetry?: () => void;
  onClearAll?: () => void;
}

export function OfficeReturnDrawer({
  caseId,
  stagedItems,
  draftTarget = null,
  workItems = [],
  photos = [],
  isLoading = false,
  error = null,
  successMessage = null,
  lang = "zh-HK",
  onStageItem,
  onRemoveStagedItem,
  onEditStagedItem,
  onCloseDraft,
  onSubmitReturn,
  onRetry,
  onClearAll,
}: OfficeReturnDrawerProps) {
  const editingExisting = draftTarget?.editingId
    ? stagedItems.find((item) => item.id === draftTarget.editingId) ?? null
    : null;

  const [fieldKey, setFieldKey] = useState<ReturnableFieldKey>(
    editingExisting?.fieldKey ?? draftTarget?.fieldKey ?? "notes",
  );
  const [itemId, setItemId] = useState<string>(
    editingExisting?.itemId ?? draftTarget?.itemId ?? (workItems[0]?.id ?? ""),
  );
  const [photoId, setPhotoId] = useState<string>(
    editingExisting?.photoId ?? draftTarget?.photoId ?? "",
  );
  const [reasonCode, setReasonCode] = useState<ReturnReasonCode>(
    editingExisting?.reasonCode ??
      (draftTarget?.photoId ? "blurryPhoto" : "unclearDescription"),
  );
  const [instruction, setInstruction] = useState<string>(
    editingExisting?.instruction ?? "",
  );
  const [validationError, setValidationError] = useState<string>("");
  const [queueOpen, setQueueOpen] = useState(false);
  const previousDraftKey = useRef<string | null>(null);
  const [collapsed, setCollapsed] = useState<{target: ReturnTargetSelection | null; error: CaseViewErrorLike} | null>(null);
  const queueId = useId();
  const defaultItemId = workItems[0]?.id ?? "";
  const isDrawerExpanded = Boolean(
    queueOpen || isLoading || (draftTarget && draftTarget !== collapsed?.target) ||
    (error && error !== collapsed?.error)
  );

  const collapse = useCallback(() => {
    setQueueOpen(false);
    setCollapsed({target:draftTarget, error});
  }, [draftTarget, error]);
  const dock = useDrawerFocus(isDrawerExpanded, collapse);

  useEffect(() => {
    if (!isDrawerExpanded || isLoading) return;
    const onOutside = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element) || dock.current?.contains(target) || target.closest("[data-return-trigger]")) return;
      collapse();
    };
    document.addEventListener("pointerdown", onOutside, true);
    return () => {
      document.removeEventListener("pointerdown", onOutside, true);
    };
  }, [isDrawerExpanded, isLoading, collapse, dock]);

  useEffect(() => {
    if (!draftTarget) {
      previousDraftKey.current = null;
      return;
    }
    const key = JSON.stringify([caseId, draftTarget.fieldKey, draftTarget.itemId, draftTarget.photoId, draftTarget.editingId]);
    if (previousDraftKey.current === key) return;
    previousDraftKey.current = key;
    const existing = editingExisting;
    const nextFieldKey = existing?.fieldKey ?? draftTarget.fieldKey;
    setFieldKey(nextFieldKey);
    setItemId(
      existing?.itemId ??
        draftTarget.itemId ??
        (isItemLevelReturnFieldKey(nextFieldKey) ? defaultItemId : ""),
    );
    setPhotoId(existing?.photoId ?? draftTarget.photoId ?? "");
    setReasonCode(
      existing?.reasonCode ??
        (draftTarget.photoId || nextFieldKey === "photos"
          ? "blurryPhoto"
          : nextFieldKey === "startedAt" || nextFieldKey === "completedAt"
            ? "timeDiscrepancy"
            : nextFieldKey === "qty"
              ? "quantityDiscrepancy"
              : nextFieldKey === "model" || nextFieldKey === "brand"
                ? "equipmentMismatch"
                : ["address", "tower", "floor", "flat"].includes(nextFieldKey)
                  ? "locationMismatch"
                  : "unclearDescription"),
    );
    setInstruction(existing?.instruction ?? "");
    setValidationError("");
  }, [caseId, draftTarget, editingExisting, defaultItemId]);

  const errorInfo = extractErrorInfo(error, lang);
  const uiState: "loading" | "error" | "success" | "empty" = isLoading
    ? "loading"
    : errorInfo
      ? "error"
      : successMessage || stagedItems.length > 0
        ? "success"
        : "empty";

  const isItemField = isItemLevelReturnFieldKey(fieldKey);
  const reachedMax = !editingExisting && stagedItems.length >= MAX_RETURN_ITEMS;

  const handleStageSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (reachedMax) {
      setValidationError(
        lang === "en"
          ? `Maximum ${MAX_RETURN_ITEMS} return items per submission.`
          : `單次退回最多標註 ${MAX_RETURN_ITEMS} 項。`,
      );
      return;
    }

    const candidate: ReturnCaseItemInput = {
      fieldKey,
      itemId: isItemField ? (itemId.trim() || null) : null,
      photoId:
        fieldKey === "photos" || photoId.trim()
          ? (photoId.trim() || null)
          : null,
      reasonCode,
      instruction: instruction.trim(),
    };

    const result = validateReturnDraftItem(candidate, {
      validItemIds: workItems.length ? workItems.map((i) => i.id) : undefined,
      validPhotoIds: photos.length ? photos.map((p) => p.id) : undefined,
    });
    if (!result.valid) {
      setValidationError(result.issues[0]?.message ?? "請檢查退回欄位設定。");
      return;
    }

    setValidationError("");
    onStageItem(candidate, draftTarget?.editingId ?? null);
    setInstruction("");
    collapse();
  };

  const describeTarget = (item: ReturnCaseItemInput): string => {
    const base = getReturnFieldLabel(item.fieldKey, lang);
    if (item.itemId) {
      const workItem = workItems.find((w) => w.id === item.itemId);
      const label = workItem?.description || workItem?.model || item.itemId;
      return `${base} · ${label}`;
    }
    if (item.photoId) {
      const photo = photos.find((p) => p.id === item.photoId);
      const label = photo?.name || item.photoId;
      return `${base} · ${label}`;
    }
    return base;
  };

  return (
    <section
      ref={dock}
      tabIndex={isDrawerExpanded ? -1 : undefined}
      hidden={!isDrawerExpanded && stagedItems.length === 0}
      className={`office-return-dock${isDrawerExpanded ? " is-drawer-open" : ""}`}
      role={isDrawerExpanded ? "dialog" : undefined}
      aria-label={lang === "en" ? "Structured return panel" : "字段級結構化退回面板"}
      data-case-id={caseId}
      data-ui-state={uiState}
      aria-busy={isLoading ? "true" : undefined}
    >
      <div className={isDrawerExpanded ? "office-return-drawer-heading" : undefined}>
        {isDrawerExpanded && <strong>{lang === "en" ? "Review returns" : (draftTarget ? "標記修改" : "退回清單")}</strong>}
        <button
          type="button"
          className="ux-btn office-return-queue-toggle"
          disabled={isLoading}
          aria-expanded={isDrawerExpanded}
          aria-controls={queueId}
          title={lang === "en" ? "Return list" : "退回清單"}
          onClick={() => isDrawerExpanded ? collapse() : setQueueOpen(true)}
        >
          {isDrawerExpanded
            ? (lang === "en" ? "Close" : "收起")
            : lang === "en" ? `${stagedItems.length} marked · Not sent · Review and return` : `已標記 ${stagedItems.length} 項 · 未發送 · 檢視並退回`}
        </button>
      </div>
      <div id={queueId} hidden={!isDrawerExpanded}>
        {draftTarget && (
          <form className="office-return-popover" onSubmit={handleStageSubmit}>
            <div className="office-return-popover-head l0-sr-only">
              <h3>
                {editingExisting
                  ? lang === "en"
                    ? "Edit return annotation"
                    : "編輯退回標註"
                  : lang === "en"
                    ? "Add field return annotation"
                    : "請師傅修改"}
              </h3>
            </div>

            <div className="office-return-form-grid">
              <label className="office-return-field">
                <span>{lang === "en" ? "Target field (required)" : "要修改的欄位"}</span>
                <select
                  aria-label={lang === "en" ? "Target field" : "退回欄位"}
                  value={fieldKey}
                  onChange={(e) => {
                    const nextKey = e.target.value as ReturnableFieldKey;
                    setFieldKey(nextKey);
                    if (isItemLevelReturnFieldKey(nextKey)) {
                      setItemId((prev) => prev || workItems[0]?.id || "");
                    } else {
                      setItemId("");
                    }
                    if (nextKey !== "photos") {
                      setPhotoId("");
                    }
                  }}
                >
                  {RETURNABLE_FIELD_KEYS.map((key) => (
                    <option key={key} value={key}>
                      {getReturnFieldLabel(key, lang)}
                    </option>
                  ))}
                </select>
              </label>

              {isItemField && (
                <label className="office-return-field">
                  <span>{lang === "en" ? "Work item (required)" : "對應工作明細行（必選）"}</span>
                  <select
                    aria-label={lang === "en" ? "Work item" : "對應工作明細行"}
                    value={itemId}
                    onChange={(e) => setItemId(e.target.value)}
                  >
                    <option value="">
                      {lang === "en" ? "Select a work item" : "請選擇工作明細行"}
                    </option>
                    {workItems.map((wi, idx) => (
                      <option key={wi.id} value={wi.id}>
                        {idx + 1}. {wi.description || wi.model || wi.id}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {fieldKey === "photos" && photos.length > 0 && (
                <label className="office-return-field">
                  <span>{lang === "en" ? "Specific photo (optional)" : "指定現場相片（選填）"}</span>
                  <select
                    aria-label={lang === "en" ? "Specific photo" : "指定現場相片"}
                    value={photoId}
                    onChange={(e) => setPhotoId(e.target.value)}
                  >
                    <option value="">
                      {lang === "en" ? "All photos / missing photo" : "整體相片區／補拍新相片"}
                    </option>
                    {photos.map((photo, idx) => (
                      <option key={photo.id} value={photo.id}>
                        {idx + 1}. {photo.name || photo.id}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="office-return-field">
                <span>{lang === "en" ? "Return reason (required)" : "原因"}</span>
                <select
                  aria-label={lang === "en" ? "Return reason" : "退回原因"}
                  value={reasonCode}
                  onChange={(e) => setReasonCode(e.target.value as ReturnReasonCode)}
                >
                  {RETURN_REASON_OPTIONS.map((option) => (
                    <option key={option.code} value={option.code}>
                      {lang === "en" ? option.labelEn : option.labelZh}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="office-return-field">
              <span>
                {lang === "en"
                  ? "Specific instruction for worker (1–500 chars)"
                  : "師傅需要怎樣修改？"}
              </span>
              <textarea
                aria-label={lang === "en" ? "Return instruction" : "具體補充指引"}
                maxLength={MAX_RETURN_INSTRUCTION_LENGTH}
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                placeholder={
                  lang === "en"
                    ? "Explain clearly what the worker needs to re-verify or re-upload..."
                    : "請具體說明需要師傅核對、修改或補拍的內容…"
                }
              />
            </label>

            <div className="office-return-meta-row">
              <span>
                {instruction.trim().length} / {MAX_RETURN_INSTRUCTION_LENGTH}
              </span>
              {validationError && (
                <span className="field-error" role="alert">
                  {validationError}
                </span>
              )}
            </div>

            <div className="ux-actions">
              <button
                type="submit"
                className="ux-btn primary"
                disabled={isLoading || reachedMax}
              >
                {editingExisting
                  ? lang === "en"
                    ? "Update annotation"
                    : "更新退回標註"
                  : lang === "en"
                    ? "Add to return list"
                    : "加入退回清單"}
              </button>
              {onCloseDraft && (
                <button type="button" className="ux-btn" onClick={() => { collapse(); onCloseDraft(); }}>
                  {lang === "en" ? "Cancel" : "取消"}
                </button>
              )}
            </div>
          </form>
        )}

        <div className="office-return-bar" hidden={Boolean(draftTarget && !errorInfo && !isLoading && !stagedItems.length)}>
          {isLoading && (
            <div
              className="office-return-state is-loading"
              role="status"
              aria-live="polite"
            >
              <span>
                {lang === "en"
                  ? "Submitting structured return items to worker..."
                  : "正在提交退回標註並通知維修師傅…"}
              </span>
            </div>
          )}

          {errorInfo && (
            <div
              className="office-return-state is-error"
              role="alert"
              data-error-code={errorInfo.errorCode}
            >
              <div className="v1-state-error-head">
                <code className="v1-error-code">{errorInfo.errorCode}</code>
                <span>{errorInfo.message}</span>
                {errorInfo.requestId && (
                  <small className="v1-error-request-id">({errorInfo.requestId})</small>
                )}
              </div>
              {onRetry && (
                <button
                  type="button"
                  className="ux-btn"
                  disabled={isLoading}
                  onClick={onRetry}
                >
                  {lang === "en" ? "Retry" : "重試"}
                </button>
              )}
            </div>
          )}

          {successMessage && !isLoading && !errorInfo && (
            <div className="office-return-state is-success" role="status">
              <span>{successMessage}</span>
            </div>
          )}

          {stagedItems.length > 0 && !isLoading && (
            <p className="office-return-empty" role="status">
              {lang === "en"
                ? "The worker will be notified when you confirm the return."
                : "確認退回後，維修人員才會收到補交提示。"}
            </p>
          )}
          <div className="office-return-bar-head">
            <div className="office-return-bar-summary">
              <strong>
                {lang === "en" ? "Structured return queue" : "待退回欄位清單"}
              </strong>
              <span className="office-return-count-chip">
                {stagedItems.length} / {MAX_RETURN_ITEMS}
              </span>
            </div>
            <div className="ux-actions">
              {onClearAll && stagedItems.length > 0 && (
                <button
                  type="button"
                  className="ux-btn"
                  disabled={isLoading}
                  onClick={onClearAll}
                >
                  {lang === "en" ? "Clear all" : "清空標註"}
                </button>
              )}
              <button
                type="button"
                className="ux-btn primary"
                disabled={
                  isLoading ||
                  Boolean(draftTarget) ||
                  stagedItems.length < 1 ||
                  stagedItems.length > MAX_RETURN_ITEMS
                }
                onClick={onSubmitReturn}
              >
                {isLoading
                  ? lang === "en"
                    ? "Returning..."
                    : "正在退回師傅…"
                  : lang === "en"
                    ? "Confirm return to worker"
                    : "確認退回師傅"}
              </button>
            </div>
          </div>

          {stagedItems.length === 0 ? (
            <p className="office-return-empty" role="status">
              {lang === "en"
                ? 'No fields marked for return yet. Click "Mark return" next to any field.'
                : "尚未標記任何退回欄位，請點擊欄位旁的「標記退回」"}
            </p>
          ) : (
            <ul className="office-return-staged-list">
              {stagedItems.map((item) => (
                <li key={item.id} className="office-return-staged-item">
                  <div className="office-return-staged-copy">
                    <div className="v1-state-error-head">
                      <span className="return-target-tag">
                        {describeTarget(item)}
                      </span>
                      <span className="return-reason-chip">
                        {getReturnReasonLabel(item.reasonCode, lang)}
                      </span>
                    </div>
                    <p>{item.instruction}</p>
                  </div>
                  <div className="office-return-staged-actions">
                    {onEditStagedItem && (
                      <button
                        type="button"
                        className="ux-btn"
                        disabled={isLoading}
                        onClick={() => onEditStagedItem(item)}
                      >
                        {lang === "en" ? "Edit" : "編輯"}
                      </button>
                    )}
                    <button
                      type="button"
                      className="ux-btn"
                      disabled={isLoading}
                      onClick={() => onRemoveStagedItem(item.id)}
                    >
                      {lang === "en" ? "Remove" : "移除"}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
