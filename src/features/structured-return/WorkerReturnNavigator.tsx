import React, { useRef } from "react";
import type { FeedbackItem, FieldKey, ReturnReasonCode } from "../../api/v1/types";
import { ApiV1Error } from "../../api/v1/client";
import type { CaseViewErrorLike } from "../case-list/CaseStateViews";
import type { UiLang } from "../handover-ball/ballState";
import {
  MAX_WORKER_REPLY_LENGTH,
  MIN_UNCHANGED_WORKER_REPLY_LENGTH,
  canResubmitReturnedCase,
  getReturnFieldLabel,
  isFeedbackItemReadyForSubmit,
  isReturnReasonCode,
  resolveReturnAnchor,
  type FeedbackResolutionDraft,
  type ReturnAnchorTarget,
} from "./returnCatalog";

function extractWorkerErrorInfo(error: CaseViewErrorLike, lang: UiLang): {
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
        ? "Could not submit service order. Please retry."
        : "提交服務單失敗，請重試。"),
    requestId: null,
  };
}

export interface LegacyOrV1FeedbackLike {
  id: string;
  submissionRound?: number;
  fieldKey?: string;
  field?: string;
  itemId?: string | null;
  photoId?: string | null;
  reasonCode?: string;
  reason?: string;
  instruction?: string;
  text?: string;
  createdByName?: string;
  createdAt?: string;
  addressed?: boolean;
  workerReply?: string;
  resolved?: boolean;
  resolvedAt?: string | null;
}

export function normalizeFeedbackItems(
  items: readonly LegacyOrV1FeedbackLike[] | null | undefined,
): FeedbackItem[] {
  if (!Array.isArray(items)) return [];
  return items.filter((item) => (item.fieldKey ?? item.field) !== "customerSignature").map((raw) => {
    const rawKey = raw.fieldKey ?? raw.field ?? "notes";
    const fieldKey = (rawKey === "photo" ? "photos" : rawKey) as FieldKey;
    const rawReason = raw.reasonCode ?? raw.reason ?? "other";
    const reasonCode: ReturnReasonCode = isReturnReasonCode(rawReason)
      ? rawReason
      : "other";
    return {
      id: raw.id,
      submissionRound: raw.submissionRound ?? 1,
      fieldKey,
      itemId: raw.itemId ?? null,
      photoId: raw.photoId ?? null,
      reasonCode,
      instruction: raw.instruction ?? raw.text ?? "",
      createdByName: raw.createdByName ?? "維修部",
      createdAt: raw.createdAt ?? "",
      addressed: Boolean(raw.addressed),
      workerReply: raw.workerReply ?? "",
      resolved: Boolean(raw.resolved),
      resolvedAt: raw.resolvedAt ?? null,
    };
  });
}

export function focusReturnAnchorElement(
  anchorId: string,
  fallbackAnchorId?: string,
): HTMLElement | null {
  if (typeof document === "undefined") return null;
  document
    .querySelectorAll(".return-anchor-highlighted")
    .forEach((node) => node.classList.remove("return-anchor-highlighted"));

  const exactSelector = `[data-return-anchor="${CSS.escape ? CSS.escape(anchorId) : anchorId}"]`;
  let target =
    (document.querySelector(`dialog[open] ${exactSelector}`) as HTMLElement | null) ??
    (document.querySelector(exactSelector) as HTMLElement | null);

  if (!target && fallbackAnchorId) {
    const fallbackSelector = `[data-return-anchor="${CSS.escape ? CSS.escape(fallbackAnchorId) : fallbackAnchorId}"]`;
    target =
      (document.querySelector(`dialog[open] ${fallbackSelector}`) as HTMLElement | null) ??
      (document.querySelector(fallbackSelector) as HTMLElement | null);
  }

  if (!target) return null;

  target.classList.add("return-anchor-highlighted");
  target.scrollIntoView({
    block: "center",
    behavior:
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
        ? "instant"
        : "smooth",
  });

  const focusable =
    (target.querySelector(
      'input:not([type="hidden"]):not(:disabled), textarea:not(:disabled), select:not(:disabled)',
    ) as HTMLElement | null) ??
    target.querySelector<HTMLElement>('button:not(:disabled)') ??
    target;
  focusable.focus?.({ preventScroll: true });

  return target;
}

export interface WorkerReturnNavigatorProps {
  feedbackItems: readonly FeedbackItem[];
  resolutionDrafts?: Record<string, FeedbackResolutionDraft>;
  activeFeedbackId?: string | null;
  isLoading?: boolean;
  isSubmitting?: boolean;
  error?: CaseViewErrorLike;
  successMessage?: string | null;
  lang?: UiLang;
  onJumpToItem: (item: FeedbackItem, target: ReturnAnchorTarget) => void;
  onResubmit?: () => void;
  onRetry?: () => void;
}

export function WorkerReturnNavigator({
  feedbackItems,
  resolutionDrafts = {},
  activeFeedbackId = null,
  isLoading = false,
  isSubmitting = false,
  error = null,
  successMessage = null,
  lang = "zh-HK",
  onJumpToItem,
  onResubmit,
  onRetry,
}: WorkerReturnNavigatorProps) {
  const unresolved = feedbackItems.filter((item) => !item.resolved);
  const readyCount = unresolved.filter((item) =>
    isFeedbackItemReadyForSubmit(item, resolutionDrafts[item.id]),
  ).length;
  const totalCount = unresolved.length;
  const canResubmit = canResubmitReturnedCase(feedbackItems, resolutionDrafts);
  const errorInfo = extractWorkerErrorInfo(error, lang);

  const uiState: "loading" | "error" | "empty" | "success" = isLoading
    ? "loading"
    : errorInfo
      ? "error"
      : totalCount === 0
        ? "empty"
        : "success";

  return (
    <section
      className="worker-return-nav"
      aria-label={lang === "en" ? "Returned fields navigator" : "退回欄位修復導航"}
      data-ui-state={uiState}
      aria-busy={isLoading || isSubmitting ? "true" : undefined}
    >
      {isLoading && (
        <div className="office-return-state is-loading" role="status">
          <span>
            {lang === "en"
              ? "Loading returned field checklist..."
              : "正在載入退回欄位修復清單…"}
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
            <button type="button" className="ux-btn" onClick={onRetry}>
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

      {!isLoading && totalCount === 0 ? (
        <div className="worker-return-nav-head">
          <div className="worker-return-nav-title">
            <strong>
              {lang === "en"
                ? "All returned annotations have been handled"
                : "所有退回標註已完成處理"}
            </strong>
          </div>
          {onResubmit && (
            <button
              type="button"
              className="ux-btn primary"
              disabled={isSubmitting}
              onClick={onResubmit}
            >
              {isSubmitting
                ? lang === "en"
                  ? "Resubmitting..."
                  : "正在重新提交…"
                : lang === "en"
                  ? "Resubmit service order"
                  : "重新提交服務單"}
            </button>
          )}
        </div>
      ) : null}

      {!isLoading && totalCount > 0 ? (
        <>
          <div className="worker-return-nav-head">
            <div className="worker-return-nav-title">
              <strong>
                {lang === "en" ? "Changes requested by the office" : "維修部要求修改"}
              </strong>
              <span
                className={
                  "worker-return-progress-pill" +
                  (readyCount === totalCount ? " is-complete" : "")
                }
                data-return-progress={`${readyCount}/${totalCount}`}
              >
                {lang === "en"
                  ? `Handled ${readyCount} / ${totalCount}`
                  : `已處理 ${readyCount} / 共 ${totalCount} 項`}
              </span>
            </div>
          </div>

          <div className="worker-return-pills" role="list">
            {unresolved.map((item) => {
              const target = resolveReturnAnchor(item);
              const isReady = isFeedbackItemReadyForSubmit(
                item,
                resolutionDrafts[item.id],
              );
              const isActive = activeFeedbackId === item.id;
              return (
                <div key={item.id} role="listitem">
                  <button
                    type="button"
                    className={
                      "worker-return-pill" +
                      (isReady ? " is-ready" : "") +
                      (isActive ? " is-active" : "")
                    }
                    aria-pressed={isActive}
                    data-return-pill={item.id}
                    data-return-step={target.step}
                    data-return-target-anchor={target.anchorId}
                    onClick={() => onJumpToItem(item, target)}
                  >
                    <span className="worker-return-field">
                      <strong>{getReturnFieldLabel(item.fieldKey, lang)}</strong>
                      <span>{item.instruction}</span>
                    </span>
                    <span className="worker-return-row-action">
                      {isReady ? (lang === "en" ? "Handled" : "已處理") : (lang === "en" ? "Edit →" : "去修改 →")}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
          <div className="worker-return-nav-actions">
            {onResubmit && (
              <button
                type="button"
                className="ux-btn primary"
                disabled={!canResubmit || isSubmitting}
                data-return-resubmit="true"
                onClick={onResubmit}
              >
                {isSubmitting
                  ? lang === "en"
                    ? "Resubmitting..."
                    : "正在重新提交…"
                  : lang === "en"
                    ? "Resubmit service order"
                    : "重新提交服務單"}
              </button>
            )}
          </div>
        </>
      ) : null}
    </section>
  );
}

export interface InlineReturnCalloutProps {
  children?: React.ReactNode;
  item: FeedbackItem;
  draft?: FeedbackResolutionDraft;
  highlighted?: boolean;
  disabled?: boolean;
  lang?: UiLang;
  onChangeReply: (feedbackId: string, workerReply: string) => void;
  onToggleAddressed: (feedbackId: string, addressed: boolean) => void;
}

export function InlineReturnCallout({
  children,
  item,
  draft,
  highlighted = false,
  disabled = false,
  lang = "zh-HK",
  onChangeReply,
  onToggleAddressed,
}: InlineReturnCalloutProps) {
  const addressed = draft ? draft.addressed : item.addressed;
  const workerReply = draft ? draft.workerReply : item.workerReply;
  const fieldChanged = Boolean(draft?.fieldChanged);
  const trimmedReplyLen = workerReply.trim().length;
  const replySatisfied =
    fieldChanged || trimmedReplyLen >= MIN_UNCHANGED_WORKER_REPLY_LENGTH;
  const isReady = isFeedbackItemReadyForSubmit(item, draft);
  const [explaining, setExplaining] = React.useState(Boolean(workerReply));
  const reply = useRef<HTMLTextAreaElement>(null);
  const edit = useRef<HTMLButtonElement>(null);
  const english = lang === "en";
  const simplified = lang === "zh-CN";
  const handledLabel = english ? "Mark handled" : simplified ? "标为已处理" : "標為已處理";

  return (
    <div
      className={
        "inline-return-callout" +
        (highlighted ? " return-anchor-highlighted" : "") +
        (isReady ? " is-addressed" : "")
      }
      data-inline-return-id={item.id}
      data-return-field-key={item.fieldKey}
      role="region"
      aria-label={`${getReturnFieldLabel(item.fieldKey, lang)} ${
        lang === "en" ? "return annotation" : "退回說明"
      }`}
    >
      <p className="inline-return-callout-instruction">
        <strong>{english ? "Office request" : "維修部要求"}</strong> · {item.instruction}
      </p>

      {children && !explaining && children}
      {!isReady && !fieldChanged && (
        <button type="button" className="change-response-mode" disabled={disabled}
          aria-expanded={explaining}
          onClick={() => {
            if (explaining) onChangeReply(item.id, "");
            else requestAnimationFrame(() => reply.current?.focus());
            setExplaining(!explaining);
          }}>
          {explaining
            ? english ? "Edit original field" : "返回修改原欄位"
            : english ? "Details correct? Explain why" : "資料正確？說明原因"}
        </button>
      )}
      {explaining && <label className="inline-return-reply-label">
        <span>
          {english ? "Reply" : simplified ? "补充说明" : "補充說明"}
        </span>
        <textarea
          aria-label={
            lang === "en"
              ? `Reply for ${getReturnFieldLabel(item.fieldKey, lang)}`
              : `${getReturnFieldLabel(item.fieldKey, lang)} 補充說明`
          }
          maxLength={MAX_WORKER_REPLY_LENGTH}
          ref={reply}
          readOnly={isReady}
          disabled={disabled}
          value={workerReply}
          onChange={(e) => onChangeReply(item.id, e.target.value)}
          placeholder={
            lang === "en"
              ? "Explain the correction or verification made on site..."
              : "請寫下核對結果，至少 2 個字"
          }
        />
      </label>}

      {(isReady || fieldChanged || explaining) && <div className="inline-return-callout-footer">
        {isReady ? (
          <>
            <strong className="inline-return-complete" role="status">
              {english ? "✓ Checked and handled" : simplified ? "✓ 已核对完成" : "✓ 已核對完成"}
            </strong>
            <button type="button" className="ux-btn" ref={edit} disabled={disabled}
              onClick={() => {
                onToggleAddressed(item.id, false);
                requestAnimationFrame(() => reply.current?.focus());
              }}>
              {english ? "Edit again" : simplified ? "重新编辑" : "重新編輯"}
            </button>
          </>
        ) : (
          <>
            {explaining && !replySatisfied && (
              <span className="inline-return-hint">
                {english ? "Enter at least 2 characters" : "請填寫至少 2 個字"}
              </span>
            )}
            <button
              type="button"
              className="inline-return-ack-btn"
              disabled={disabled || !replySatisfied}
              data-return-ack={item.id}
              onClick={() => {
                onToggleAddressed(item.id, true);
                requestAnimationFrame(() => edit.current?.focus());
              }}
            >
              {handledLabel}
            </button>
          </>
        )}
      </div>}
    </div>
  );
}
