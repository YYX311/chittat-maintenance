import React from "react";
import type {
  CaseStatus,
  ConfirmCaseV1Response,
  DocumentKind,
  GenerateDocumentV1Response,
  IssuedDocumentMeta,
  PendingCorrectionV1,
  StaffRole,
} from "../../api/v1/types";
import { ApiV1Error } from "../../api/v1/client";
import type { CaseViewErrorLike } from "../case-list/CaseStateViews";
import type { UiLang } from "../handover-ball/ballState";
import {
  getCorrectionReasonLabel,
  getFieldDisplayLabel,
  makeCorrectionKey,
} from "./permissionMatrix";

function mapConfirmError(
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
        ? "Confirmation failed. Please check fields and retry."
        : "確認失敗，請檢查商務欄位後重試。"),
    requestId: null,
  };
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getDocumentKindLabel(
  kind: DocumentKind,
  lang: UiLang = "zh-HK",
): string {
  const labels: Record<DocumentKind, { zhHk: string; zhCn: string; en: string }> = {
    service: { zhHk: "正式服務單 PDF", zhCn: "正式服务单 PDF", en: "Service Order PDF" },
    confirmation: { zhHk: "覆核確認書 PDF", zhCn: "复核确认书 PDF", en: "Confirmation PDF" },
    quotation: { zhHk: "正式報價單 PDF", zhCn: "正式报价单 PDF", en: "Quotation PDF" },
    invoice: { zhHk: "正式發票 PDF", zhCn: "正式发票 PDF", en: "Invoice PDF" },
  };
  const entry = labels[kind];
  if (lang === "en") return entry.en;
  if (lang === "zh-CN") return entry.zhCn;
  return entry.zhHk;
}

export interface ConfirmCaseDialogProps {
  caseId: string;
  serverVersion: number;
  pendingCorrections: readonly PendingCorrectionV1[];
  isLoading?: boolean;
  error?: CaseViewErrorLike;
  confirmResult?: ConfirmCaseV1Response | null;
  disabled?: boolean;
  lang?: UiLang;
  onConfirm: () => void;
  onCancel?: () => void;
  onRetry?: () => void;
}

export function ConfirmCaseDialog({
  caseId,
  serverVersion,
  pendingCorrections,
  isLoading = false,
  error = null,
  confirmResult = null,
  disabled = false,
  lang = "zh-HK",
  onConfirm,
  onCancel,
  onRetry,
}: ConfirmCaseDialogProps) {
  const errorInfo = mapConfirmError(error, lang);
  const uiState: "loading" | "error" | "success" | "empty" = isLoading
    ? "loading"
    : errorInfo
      ? "error"
      : confirmResult || pendingCorrections.length > 0
        ? "success"
        : "empty";

  const heading =
    lang === "en"
      ? "Confirm and Update INDEX"
      : lang === "zh-CN"
        ? "确认并更新 INDEX"
        : "確認並更新 INDEX";

  return (
    <section
      className="confirm-issue-card"
      aria-label={heading}
      data-case-id={caseId}
      data-server-version={serverVersion}
      data-ui-state={uiState}
      aria-busy={isLoading ? "true" : undefined}
    >
      <div className="confirm-issue-head">
        <h3>{heading}</h3>
        <span className="l1-count-pill">
          {lang === "en"
            ? `${pendingCorrections.length} L1 correction(s)`
            : `將歸檔 ${pendingCorrections.length} 條糾正三元組`}
        </span>
      </div>

      {isLoading && (
        <div className="loop3-state-box is-loading" role="status" aria-live="polite">
          <span>
            {lang === "en"
              ? "Confirming case, archiving correction triples, and updating INDEX..."
              : "正在確認案件、歸檔糾正三元組並更新 INDEX…"}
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

      {confirmResult && !isLoading && !errorInfo && (
        <div className="loop3-state-box is-success" role="status">
          <strong>
            {confirmResult.recordedCorrectionCount > 0
              ? lang === "en"
                ? `Archived ${confirmResult.recordedCorrectionCount} correction triple(s) and queued no-action notice to worker.`
                : `已自動歸檔 ${confirmResult.recordedCorrectionCount} 條糾正三元組並向師傅發送免操作知會`
              : lang === "en"
                ? "Case confirmed and INDEX updated. No L1 corrections to archive."
                : "案件已確認並更新 INDEX，本次無需歸檔 L1 就地修正。"}
          </strong>
          <small>
            {confirmResult.ref} · {confirmResult.invoiceRef} (Rev {confirmResult.rev})
          </small>
        </div>
      )}

      {!confirmResult && !isLoading && pendingCorrections.length === 0 && (
        <p className="loop3-empty-note" role="status">
          {lang === "en"
            ? "No L1 in-place modifications detected against the worker snapshot. Confirmation will update INDEX directly."
            : "本次覆核未修改任何 L1 現場欄位，確認後將直接寫入正式版本並更新 INDEX。"}
        </p>
      )}

      {!confirmResult && pendingCorrections.length > 0 && (
        <div className="confirm-preview-box">
          <p className="confirm-preview-caption">
            {lang === "en"
              ? `The following ${pendingCorrections.length} L1 adjustment(s) will be archived and sent as a read-only notice to the worker:`
              : `確認後將自動歸檔以下 ${pendingCorrections.length} 條 L1 就地修正三元組，並向原師傅發送免操作知會：`}
          </p>
          <ul className="l1-summary-list">
            {pendingCorrections.map((entry) => (
              <li
                key={makeCorrectionKey(entry.fieldKey, entry.itemId)}
                className="l1-summary-row"
              >
                <div className="l1-summary-field">
                  <strong>
                    {getFieldDisplayLabel(entry.fieldKey, lang)}
                    {entry.itemId ? ` (${entry.itemId})` : ""}
                  </strong>
                  <div className="l1-summary-values">
                    <span className="l1-original-bubble">
                      {entry.workerOriginalValue || (lang === "en" ? "(empty)" : "（空白）")}
                    </span>
                    <span className="l1-diff-arrow" aria-hidden="true">
                      →
                    </span>
                    <span className="l1-current-value">
                      {entry.currentDraftValue || (lang === "en" ? "(empty)" : "（空白）")}
                    </span>
                  </div>
                </div>
                <span className="l1-reason-chip">
                  {getCorrectionReasonLabel(entry.reasonCode, lang)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="ux-actions">
        <button
          type="button"
          className="ux-btn primary"
          data-confirm-case-submit="true"
          disabled={disabled || isLoading || Boolean(confirmResult)}
          onClick={onConfirm}
        >
          {isLoading
            ? lang === "en"
              ? "Confirming..."
              : "正在確認並歸檔…"
            : lang === "en"
              ? "Confirm and update INDEX"
              : "確認並更新 INDEX"}
        </button>
        {onCancel && (
          <button
            type="button"
            className="ux-btn"
            disabled={isLoading}
            onClick={onCancel}
          >
            {lang === "en" ? "Cancel" : "返回檢查"}
          </button>
        )}
      </div>
    </section>
  );
}

export interface FormalDocumentIssuePanelProps {
  caseId: string;
  caseStatus: CaseStatus;
  role: StaffRole;
  revision?: number | null;
  issuedDocuments: readonly IssuedDocumentMeta[];
  latestGenerated?: GenerateDocumentV1Response | null;
  isLoading?: boolean;
  loadingKind?: DocumentKind | null;
  error?: CaseViewErrorLike;
  lang?: UiLang;
  onGenerate: (kind: DocumentKind, revision: number | null) => void;
  onRetry?: () => void;
}

export function FormalDocumentIssuePanel({
  caseId,
  caseStatus,
  role,
  revision = null,
  issuedDocuments,
  latestGenerated = null,
  isLoading = false,
  loadingKind = null,
  error = null,
  lang = "zh-HK",
  onGenerate,
  onRetry,
}: FormalDocumentIssuePanelProps) {
  const errorInfo = mapConfirmError(error, lang);
  const availableKinds: DocumentKind[] =
    role === "worker"
      ? ["service"]
      : ["service", "quotation", "invoice"];

  const hasIssuedDocs = issuedDocuments.length > 0 || Boolean(latestGenerated);
  const uiState: "loading" | "error" | "success" | "empty" = isLoading
    ? "loading"
    : errorInfo
      ? "error"
      : hasIssuedDocs
        ? "success"
        : "empty";

  const heading =
    role === "worker"
      ? lang === "en"
        ? "Formal Service Order PDF"
        : "正式服務單 PDF"
      : lang === "en"
        ? "Formal Document Issuance (PDF)"
        : "正式單據簽發（PDF）";

  const canIssueCommercial = ["approved", "issued"].includes(caseStatus);

  return (
    <section
      className="formal-doc-panel"
      aria-label={heading}
      data-case-id={caseId}
      data-case-status={caseStatus}
      data-ui-state={uiState}
      aria-busy={isLoading ? "true" : undefined}
    >
      <div className="formal-doc-head">
        <h3>{heading}</h3>
        {caseStatus === "issued" && (
          <span className="doc-issued-badge" data-issued-transition="true">
            {lang === "en" ? "Issued · Workflow Complete" : "已簽發單據 · 流程完成"}
          </span>
        )}
      </div>

      <div className="formal-doc-actions">
        {availableKinds.map((kind) => {
          const disabled =
            isLoading ||
            (kind !== "service" && !canIssueCommercial) ||
            (role === "worker" && caseStatus === "editing");
          return (
            <button
              key={kind}
              type="button"
              className={
                "ux-btn" +
                (kind === "quotation" || kind === "invoice" ? " primary" : "")
              }
              data-doc-kind={kind}
              disabled={disabled}
              onClick={() => onGenerate(kind, revision)}
            >
              {isLoading && loadingKind === kind
                ? lang === "en"
                  ? "Generating..."
                  : "生成中…"
                : role === "worker"
                  ? lang === "en" ? "Generate PDF" : "生成 PDF"
                  : getDocumentKindLabel(kind, lang)}
            </button>
          );
        })}
      </div>

      {isLoading && (
        <div className="loop3-state-box is-loading" role="status" aria-live="polite">
          <span>
            {lang === "en"
              ? "Generating formal PDF document..."
              : "正在生成正式 PDF 單據…"}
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

      {latestGenerated && !isLoading && !errorInfo && (
        <div className="loop3-state-box is-success" role="status">
          <div className="doc-latest-row">
            <strong>{latestGenerated.fileName}</strong>
            <span>{formatByteSize(latestGenerated.byteSize)}</span>
            <a
              className="ux-link"
              href={latestGenerated.downloadUrl}
              download={latestGenerated.fileName}
              target="_blank"
              rel="noreferrer"
            >
              {lang === "en" ? "Download PDF" : "下載 PDF"}
            </a>
          </div>
          {latestGenerated.caseStatus === "issued" &&
            (latestGenerated.kind === "quotation" ||
              latestGenerated.kind === "invoice") && (
              <small>
                {lang === "en"
                  ? "Case automatically transitioned to Issued (workflow completed)."
                  : "已自動將案件狀態更新為「已簽發（issued）」，流程辦結。"}
              </small>
            )}
        </div>
      )}

      {role !== "worker" && !isLoading && !errorInfo && issuedDocuments.length === 0 && !latestGenerated && (
        <p className="loop3-empty-note" role="status">
          {lang === "en"
            ? "No formal PDF documents have been issued yet. Choose a document type above to generate."
            : "尚未簽發任何正式 PDF 單據，請點選上方單據按鈕生成。"}
        </p>
      )}

      {issuedDocuments.length > 0 && (
        <ul className="formal-doc-list">
          {issuedDocuments.map((doc) => (
            <li key={`${doc.kind}-r${doc.rev}`} className="formal-doc-row">
              <div>
                <span className="doc-kind-tag">
                  {getDocumentKindLabel(doc.kind, lang)}
                </span>
                <strong>{doc.fileName}</strong>
                <small>
                  Rev {doc.rev} · {doc.generatedAt.slice(0, 16).replace("T", " ")}
                </small>
              </div>
              <a
                className="ux-btn"
                href={doc.assetUrl}
                download={doc.fileName}
                target="_blank"
                rel="noreferrer"
              >
                {lang === "en" ? "Download" : "下載"}
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
