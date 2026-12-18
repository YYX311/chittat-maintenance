import React from "react";
import type { InPlaceCorrection } from "../../api/v1/types";
import { ApiV1Error } from "../../api/v1/client";
import type { CaseViewErrorLike } from "../case-list/CaseStateViews";
import type { UiLang } from "../handover-ball/ballState";
import {
  getCorrectionReasonLabel,
  getFieldDisplayLabel,
} from "./permissionMatrix";

function extractNoticeError(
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
        ? "Could not load office adjustment records. Please retry."
        : "暫時未能載入維修部資料整理記錄，請重試。"),
    requestId: null,
  };
}

function formatNoticeValue(value: string, lang: UiLang): string {
  if (!value.trim()) {
    return lang === "en" ? "(empty)" : "（空白）";
  }
  return value;
}

export interface WorkerCorrectionNoticeCardProps {
  inPlaceCorrections: readonly InPlaceCorrection[];
  isLoading?: boolean;
  error?: CaseViewErrorLike;
  defaultOpen?: boolean;
  lang?: UiLang;
  onRetry?: () => void;
}

export function WorkerCorrectionNoticeCard({
  inPlaceCorrections,
  isLoading = false,
  error = null,
  defaultOpen = false,
  lang = "zh-HK",
  onRetry,
}: WorkerCorrectionNoticeCardProps) {
  const errorInfo = extractNoticeError(error, lang);
  const uiState: "loading" | "error" | "success" | "empty" = isLoading
    ? "loading"
    : errorInfo
      ? "error"
      : inPlaceCorrections.length > 0
        ? "success"
        : "empty";

  const title =
    lang === "en"
      ? "Office Data Adjustment Log (No Action Needed)"
      : lang === "zh-CN"
        ? "维修部资料整理记录（免操作）"
        : "維修部資料整理記錄（免操作）";

  const reassuringBanner =
    lang === "en"
      ? "For reference only — no resubmission needed."
      : lang === "zh-CN"
        ? "仅供参考，无需您重新提交"
        : "僅供參考，無需您重新提交";

  return (
    <details
      className="worker-correction-notice"
      open={defaultOpen || undefined}
      data-ui-state={uiState}
      aria-busy={isLoading ? "true" : undefined}
    >
      <summary className="worker-correction-summary">
        <span className="worker-correction-title">{title}</span>
        <span className="worker-correction-summary-right">
          {!isLoading && !errorInfo && (
            <span className="worker-correction-count-badge">
              {inPlaceCorrections.length}
              {lang === "en" ? " item(s)" : " 項"}
            </span>
          )}
          <span className="worker-correction-chevron" aria-hidden="true">
            ▸
          </span>
        </span>
      </summary>

      <div className="worker-correction-body">
        {isLoading && (
          <div
            className="worker-correction-skeleton"
            role="status"
            aria-live="polite"
          >
            <div className="skeleton-line wide" />
            <div className="skeleton-line medium" />
            <span>
              {lang === "en"
                ? "Loading office data adjustments..."
                : "正在載入維修部資料整理記錄…"}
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
              <button type="button" className="ux-btn" onClick={onRetry}>
                {lang === "en" ? "Retry" : "重試"}
              </button>
            )}
          </div>
        )}

        {!isLoading && !errorInfo && inPlaceCorrections.length === 0 && (
          <p className="loop3-empty-note" role="status">
            {lang === "en"
              ? "The maintenance office confirmed this order without modifying your field entries. No action is needed."
              : "本次確認中維修部未修改您填報的現場資料，無需任何操作。"}
          </p>
        )}

        {!isLoading && !errorInfo && inPlaceCorrections.length > 0 && (
          <>
            <div className="worker-correction-reassure" role="note">
              <strong>{reassuringBanner}</strong>
              <small>
                {lang === "en"
                  ? "The office normalized minor details below during review so you do not need to re-handle this task."
                  : "以下欄位由維修部於覆核時直接代為整理歸檔，供您日後填單參考對齊規範。"}
              </small>
            </div>
            <ul className="worker-correction-list">
              {inPlaceCorrections.map((item) => (
                <li key={item.id} className="worker-correction-row">
                  <div className="worker-correction-row-head">
                    <strong>
                      {getFieldDisplayLabel(item.fieldKey, lang)}
                      {item.itemId ? ` (${item.itemId})` : ""}
                    </strong>
                    <span className="l1-reason-chip">
                      {getCorrectionReasonLabel(item.reasonCode, lang)}
                    </span>
                  </div>
                  <div className="worker-correction-diff">
                    <span className="worker-diff-old">
                      {formatNoticeValue(item.workerOriginalValue, lang)}
                    </span>
                    <span className="l1-diff-arrow" aria-hidden="true">
                      →
                    </span>
                    <span className="worker-diff-new">
                      {formatNoticeValue(item.officeFinalValue, lang)}
                    </span>
                  </div>
                  <small className="worker-correction-meta">
                    {item.correctedByName} ·{" "}
                    {item.correctedAt.slice(0, 16).replace("T", " ")}
                  </small>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </details>
  );
}
