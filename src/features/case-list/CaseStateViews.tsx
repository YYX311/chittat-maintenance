import React from "react";
import { ApiV1Error } from "../../api/v1/client";
import type { ErrorEnvelope } from "../../api/v1/types";
import type { UiLang } from "../handover-ball/ballState";

export type CaseViewErrorLike = ApiV1Error | ErrorEnvelope | Error | null | undefined;

function extractErrorFields(error: CaseViewErrorLike, lang: UiLang): {
  errorCode: string;
  message: string;
  requestId: string | null;
} {
  if (error instanceof ApiV1Error) {
    return {
      errorCode: error.errorCode,
      message: error.message,
      requestId: error.requestId,
    };
  }
  if (
    error &&
    typeof error === "object" &&
    "errorCode" in error &&
    typeof error.errorCode === "string"
  ) {
    const env = error as ErrorEnvelope;
    return {
      errorCode: env.errorCode,
      message: env.message,
      requestId: env.requestId || null,
    };
  }
  return {
    errorCode: "SERVICE_UNAVAILABLE",
    message:
      error?.message ||
      (lang === "en"
        ? "Service is temporarily busy. Please retry."
        : lang === "zh-CN"
          ? "系统暂时繁忙，请稍后重试。"
          : "系統暫時繁忙，請稍後重試。"),
    requestId: null,
  };
}

export interface CaseListLoadingStateProps {
  label?: string;
  lang?: UiLang;
  rows?: number;
}

export function CaseListLoadingState({
  label,
  lang = "zh-HK",
  rows = 3,
}: CaseListLoadingStateProps) {
  const defaultLabel =
    lang === "en"
      ? "Loading workspace tasks..."
      : lang === "zh-CN"
        ? "正在载入工作台任务…"
        : "正在載入工作台任務…";

  return (
    <section
      className="v1-state-panel v1-state-loading"
      role="status"
      aria-busy="true"
      aria-live="polite"
      data-ui-state="loading"
    >
      <p>{label ?? defaultLabel}</p>
      {Array.from({ length: Math.max(1, rows) }, (_, index) => (
        <div
          key={index}
          className={`v1-skeleton-row${index % 3 === 1 ? " is-medium" : index % 3 === 2 ? " is-short" : ""}`}
          aria-hidden="true"
        />
      ))}
    </section>
  );
}

export interface CaseListEmptyStateProps {
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function CaseListEmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: CaseListEmptyStateProps) {
  return (
    <section
      className="v1-state-panel v1-state-empty"
      role="status"
      data-ui-state="empty"
    >
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {actionLabel && onAction && (
        <button type="button" className="ux-btn primary" onClick={onAction}>
          {actionLabel}
        </button>
      )}
    </section>
  );
}

export interface CaseListErrorStateProps {
  error: CaseViewErrorLike;
  lang?: UiLang;
  onRetry?: () => void;
  compact?: boolean;
}

export function CaseListErrorState({
  error,
  lang = "zh-HK",
  onRetry,
  compact = false,
}: CaseListErrorStateProps) {
  const { errorCode, message, requestId } = extractErrorFields(error, lang);
  const retryLabel =
    lang === "en" ? "Retry" : lang === "zh-CN" ? "重试" : "重試";

  return (
    <section
      className={compact ? "v1-sync-banner is-error" : "v1-state-panel v1-state-error"}
      role="alert"
      data-ui-state="error"
      data-error-code={errorCode}
    >
      <div className="v1-state-error-head">
        <code className="v1-error-code">{errorCode}</code>
        <span>{message}</span>
        {requestId && (
          <small className="v1-error-request-id">({requestId})</small>
        )}
      </div>
      {onRetry && (
        <button type="button" className="ux-btn" onClick={onRetry}>
          {retryLabel}
        </button>
      )}
    </section>
  );
}
