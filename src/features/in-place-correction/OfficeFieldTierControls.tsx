import React from "react";
import type {
  CorrectionReasonCode,
  FieldKey,
  PendingCorrectionV1,
  ReturnableFieldKey,
} from "../../api/v1/types";
import { ApiV1Error } from "../../api/v1/client";
import type { CaseViewErrorLike } from "../case-list/CaseStateViews";
import type { UiLang } from "../handover-ball/ballState";
import type { ReturnTargetSelection } from "../structured-return/OfficeReturnDrawer";
import {
  CORRECTION_REASON_OPTIONS,
  type FieldPermissionTier,
  getCorrectionReasonLabel,
  getFieldDisplayLabel,
  getFieldTierLabel,
  makeCorrectionKey,
} from "./permissionMatrix";

function extractLoop3Error(
  error: CaseViewErrorLike,
  lang: UiLang,
): { errorCode: string; message: string; requestId: string | null } | null {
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
        ? "Could not save in-place corrections. Please retry."
        : "就地修正同步失敗，請稍後重試。"),
    requestId: null,
  };
}

function formatCorrectionValue(value: string, lang: UiLang): string {
  if (!value.trim()) {
    return lang === "en" ? "(empty)" : "（空白）";
  }
  return value;
}

export interface FieldTierBadgeProps {
  tier: FieldPermissionTier;
  lang?: UiLang;
  compact?: boolean;
}

export function FieldTierBadge({
  tier,
  lang = "zh-HK",
  compact = false,
}: FieldTierBadgeProps) {
  const label = compact ? tier : getFieldTierLabel(tier, lang);
  return (
    <span
      className={`tier-badge tier-${tier.toLowerCase()}`}
      data-field-tier={tier}
    >
      {tier === "L0" && <span aria-hidden="true">🔒</span>}
      <span>{label}</span>
    </span>
  );
}

export interface L0LockedBannerProps {
  fieldKey: ReturnableFieldKey;
  itemId?: string | null;
  photoId?: string | null;
  canQuickReturn?: boolean;
  captionEditableNote?: boolean;
  lang?: UiLang;
  onQuickReturn?: (target: ReturnTargetSelection) => void;
}

export function L0LockedBanner({
  fieldKey,
  itemId = null,
  photoId = null,
  canQuickReturn = true,
  captionEditableNote = false,
  lang = "zh-HK",
  onQuickReturn,
}: L0LockedBannerProps) {
  const fieldLabel = getFieldDisplayLabel(fieldKey, lang);
  const lockCopy = lang === "en"
    ? fieldLabel + " can only be changed by the worker."
    : fieldLabel + (lang === "zh-CN" ? "只可由师傅修改。" : "只可由師傅修改。");

  const shortcutLabel =
    lang === "en"
      ? "Issue found? Return this field"
      : lang === "zh-CN"
        ? "有问题？点此按字段退回"
        : "有問題？點此按欄位退回";

  const compactButtonLabel =
    lang === "en" ? "Mark return" : "標記退回";

  return (
    <div
      className="l0-locked-banner"
      data-field-tier="L0"
      data-locked-field={fieldKey}
      role="note"
      title={lockCopy}
    >
      <div className="l0-locked-copy" title={lockCopy}>
        <span>{lang === "en" ? "Worker only" : lang === "zh-CN" ? "由师傅修改" : "由師傅修改"}</span>
        {captionEditableNote && (
          <span className="l0-caption-hint">
            {lang === "en" ? "Captions editable" : "僅可編輯相片說明"}
          </span>
        )}
        <span className="l0-sr-only">{lockCopy}</span>
      </div>
      {canQuickReturn && onQuickReturn && (
        <button
          type="button"
          className="l0-quick-return-btn"
          data-l0-quick-return={fieldKey}
          title={shortcutLabel}
          aria-label={shortcutLabel}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onQuickReturn({
              fieldKey,
              itemId,
              photoId,
            });
          }}
        >
          {compactButtonLabel}
        </button>
      )}
    </div>
  );
}

export interface L1CorrectionDiffInlineProps {
  fieldKey: FieldKey;
  itemId?: string | null;
  workerOriginalValue: string;
  currentDraftValue: string;
  reasonCode: CorrectionReasonCode;
  disabled?: boolean;
  lang?: UiLang;
  onChangeReason: (
    fieldKey: FieldKey,
    itemId: string | null,
    reasonCode: CorrectionReasonCode,
  ) => void;
  onRevert?: () => void;
}

export function L1CorrectionDiffInline({
  fieldKey,
  itemId = null,
  workerOriginalValue,
  currentDraftValue,
  reasonCode,
  disabled = false,
  lang = "zh-HK",
  onChangeReason,
  onRevert,
}: L1CorrectionDiffInlineProps) {
  const originalPrefix =
    lang === "en"
      ? "Worker entered: "
      : lang === "zh-CN"
        ? "师傅原填："
        : "師傅原填：";

  const reasonLabel =
    lang === "en"
      ? "Correction reason"
      : lang === "zh-CN"
        ? "修正原因"
        : "修正原因";

  return (
    <div
      className="l1-diff-card"
      data-field-tier="L1"
      data-l1-diff-field={fieldKey}
      data-l1-diff-item={itemId ?? ""}
    >
      <div className="l1-diff-origin-row">
        <span className="l1-original-bubble">
          {originalPrefix}
          <strong>{formatCorrectionValue(workerOriginalValue, lang)}</strong>
        </span>
        <span className="l1-diff-arrow" aria-hidden="true">
          →
        </span>
        <span className="l1-current-value">
          {formatCorrectionValue(currentDraftValue, lang)}
        </span>
        {onRevert && !disabled && (
          <button
            type="button"
            className="l1-revert-btn"
            onClick={(event) => {
              event.preventDefault();
              onRevert();
            }}
          >
            {lang === "en" ? "Revert" : "還原"}
          </button>
        )}
      </div>

      <label className="l1-reason-picker">
        <span>{reasonLabel}</span>
        <select
          aria-label={`${getFieldDisplayLabel(fieldKey, lang)} ${reasonLabel}`}
          value={reasonCode}
          disabled={disabled}
          onChange={(event) =>
            onChangeReason(
              fieldKey,
              itemId,
              event.target.value as CorrectionReasonCode,
            )
          }
        >
          {CORRECTION_REASON_OPTIONS.map((option) => (
            <option key={option.code} value={option.code}>
              {getCorrectionReasonLabel(option.code, lang)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

export interface L1PendingCorrectionsSummaryProps {
  pendingCorrections: readonly PendingCorrectionV1[];
  isLoading?: boolean;
  error?: CaseViewErrorLike;
  successMessage?: string | null;
  disabled?: boolean;
  lang?: UiLang;
  onChangeReason?: (
    fieldKey: FieldKey,
    itemId: string | null,
    reasonCode: CorrectionReasonCode,
  ) => void;
  onSaveDraft?: () => void;
  onRetry?: () => void;
}

export function L1PendingCorrectionsSummary({
  pendingCorrections,
  isLoading = false,
  error = null,
  successMessage = null,
  disabled = false,
  lang = "zh-HK",
  onChangeReason,
  onSaveDraft,
  onRetry,
}: L1PendingCorrectionsSummaryProps) {
  const errorInfo = extractLoop3Error(error, lang);
  const uiState: "loading" | "error" | "success" | "empty" = isLoading
    ? "loading"
    : errorInfo
      ? "error"
      : pendingCorrections.length > 0
        ? "success"
        : "empty";

  const title =
    lang === "en"
      ? "L1 In-Place Correction Preview"
      : lang === "zh-CN"
        ? "L1 就地修正留痕预览"
        : "L1 就地修正留痕預覽";

  return (
    <section
      className="l1-summary-panel"
      aria-label={title}
      data-ui-state={uiState}
      aria-busy={isLoading ? "true" : undefined}
    >
      <div className="l1-summary-head">
        <div className="l1-summary-title">
          <FieldTierBadge tier="L1" lang={lang} />
          <h3>{title}</h3>
          <span className="l1-count-pill">{pendingCorrections.length}</span>
        </div>
        {onSaveDraft && pendingCorrections.length > 0 && (
          <button
            type="button"
            className="ux-btn"
            disabled={disabled || isLoading}
            onClick={onSaveDraft}
          >
            {isLoading
              ? lang === "en"
                ? "Syncing..."
                : "正在同步草稿…"
              : lang === "en"
                ? "Sync L1 reasons"
                : "同步就地修正原因"}
          </button>
        )}
      </div>

      {isLoading && (
        <div className="loop3-state-box is-loading" role="status" aria-live="polite">
          <span>
            {lang === "en"
              ? "Saving L1 in-place corrections and refreshing diff..."
              : "正在同步 L1 就地修正並計算差異對照…"}
          </span>
        </div>
      )}

      {errorInfo && (
        <div
          className="loop3-state-box is-error"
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
        <div className="loop3-state-box is-success" role="status">
          <span>{successMessage}</span>
        </div>
      )}

      {!isLoading && !errorInfo && pendingCorrections.length === 0 && (
        <p className="loop3-empty-note" role="status">
          {lang === "en"
            ? "No L1 fields differ from the worker's submitted snapshot yet."
            : "目前尚未修改任何 L1 現場欄位，與師傅原填內容一致。"}
        </p>
      )}

      {!isLoading && !errorInfo && pendingCorrections.length > 0 && (
        <ul className="l1-summary-list">
          {pendingCorrections.map((entry) => {
            const key = makeCorrectionKey(entry.fieldKey, entry.itemId);
            return (
              <li key={key} className="l1-summary-row">
                <div className="l1-summary-field">
                  <strong>
                    {getFieldDisplayLabel(entry.fieldKey, lang)}
                    {entry.itemId ? ` (${entry.itemId})` : ""}
                  </strong>
                  <div className="l1-summary-values">
                    <span className="l1-original-bubble">
                      {lang === "en" ? "Worker: " : "師傅原填："}
                      {formatCorrectionValue(entry.workerOriginalValue, lang)}
                    </span>
                    <span className="l1-diff-arrow" aria-hidden="true">
                      →
                    </span>
                    <span className="l1-current-value">
                      {formatCorrectionValue(entry.currentDraftValue, lang)}
                    </span>
                  </div>
                </div>
                {onChangeReason ? (
                  <select
                    aria-label={`${getFieldDisplayLabel(entry.fieldKey, lang)} 修正原因`}
                    value={entry.reasonCode}
                    disabled={disabled}
                    onChange={(event) =>
                      onChangeReason(
                        entry.fieldKey,
                        entry.itemId,
                        event.target.value as CorrectionReasonCode,
                      )
                    }
                  >
                    {CORRECTION_REASON_OPTIONS.map((option) => (
                      <option key={option.code} value={option.code}>
                        {getCorrectionReasonLabel(option.code, lang)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="l1-reason-chip">
                    {getCorrectionReasonLabel(entry.reasonCode, lang)}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export interface L2CommercialSectionHeaderProps {
  title: string;
  lang?: UiLang;
}

export function L2CommercialSectionHeader({
  title,
  lang = "zh-HK",
}: L2CommercialSectionHeaderProps) {
  return (
    <div className="l2-section-header" data-field-tier="L2">
      <div className="l2-section-title-group">
        <FieldTierBadge tier="L2" lang={lang} />
        <h3>{title}</h3>
      </div>
      <small>
        {lang === "en"
          ? "Commercial decision fields · Not tracked as worker corrections"
          : lang === "zh-CN"
            ? "商务核定专属区 · 不产生师傅就地修正留痕"
            : "商務核定專屬區 · 不產生師傅就地修正留痕"}
      </small>
    </div>
  );
}
