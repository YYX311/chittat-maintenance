"use client";

import React, { useMemo, useState } from "react";
import {getFieldDisplayLabel} from "../in-place-correction/permissionMatrix";
import {
  ApiV1Error,
  postHandoverCodingV1,
  type V1Transport,
} from "../../api/v1/client";
import type {
  AgreementStatsV1,
  CodingTargetKind,
  CorrectionReasonCode,
  HandoverCodingV1Request,
  HandoverCodingV1Response,
  HumanTheme,
  ReturnReasonCode,
} from "../../api/v1/types";
import type { DoubleBlindCodingSample } from "../../mocks/v1/workspaceMocks";

export const HUMAN_THEME_OPTIONS: ReadonlyArray<{
  value: HumanTheme;
  label: string;
}> = [
  { value: "missing", label: "資料缺漏 (missing)" },
  { value: "interpretation", label: "理解偏差 (interpretation)" },
  { value: "coordination", label: "跨崗協調 (coordination)" },
  { value: "other", label: "其他原因 (other)" },
  { value: "unknown", label: "證據不足 (unknown)" },
];

export const RETURN_REASON_CODE_OPTIONS: ReadonlyArray<{
  value: ReturnReasonCode;
  label: string;
}> = [
  { value: "missingPhoto", label: "缺少現場相片 (missingPhoto)" },
  { value: "blurryPhoto", label: "相片模糊不清 (blurryPhoto)" },
  { value: "equipmentMismatch", label: "設備型號／品牌不符 (equipmentMismatch)" },
  { value: "quantityDiscrepancy", label: "數量與現場不符 (quantityDiscrepancy)" },
  { value: "unclearDescription", label: "工作描述不明確 (unclearDescription)" },
  { value: "timeDiscrepancy", label: "到場／完工時間異常 (timeDiscrepancy)" },
  { value: "locationMismatch", label: "地點／樓層資料不符 (locationMismatch)" },
  { value: "customerRequestChanged", label: "客戶要求變更 (customerRequestChanged)" },
  { value: "other", label: "其他退回原因 (other)" },
];

export const CORRECTION_REASON_CODE_OPTIONS: ReadonlyArray<{
  value: CorrectionReasonCode;
  label: string;
}> = [
  { value: "inferredFromPhoto", label: "由相片推斷補齊 (inferredFromPhoto)" },
  { value: "typoCleanup", label: "錯別字／格式整理 (typoCleanup)" },
  { value: "customerMasterAligned", label: "對齊客戶主檔資料 (customerMasterAligned)" },
  { value: "unitQuantityNormalized", label: "單位與數量標準化 (unitQuantityNormalized)" },
  { value: "wordingRefined", label: "潤飾標準術語措辭 (wordingRefined)" },
  { value: "other", label: "其他修正原因 (other)" },
];

export interface DoubleBlindCodingPanelProps {
  samples?: DoubleBlindCodingSample[];
  initialStats?: AgreementStatsV1;
  initialRevealedTargetIds?: string[];
  isLoading?: boolean;
  error?: { errorCode?: string; message: string } | ApiV1Error | null;
  onRetry?: () => void;
  onSubmitCoding?: (
    body: HandoverCodingV1Request,
  ) => Promise<HandoverCodingV1Response>;
  transport?: V1Transport;
}

interface SampleDraft {
  humanTheme: HumanTheme | "";
  humanReasonCode: ReturnReasonCode | CorrectionReasonCode | "";
  revealed: boolean;
  aiQuoteVerified: boolean | null;
  codedAt: string | null;
}

function formatRate(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return `${(value * 100).toFixed(1)}%`;
}

function formatKappa(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return value.toFixed(4);
}

function themeLabel(theme: HumanTheme | null | undefined): string {
  if (!theme) return "—";
  return HUMAN_THEME_OPTIONS.find((opt) => opt.value === theme)?.label ?? theme;
}

function reasonLabel(
  kind: CodingTargetKind,
  code: ReturnReasonCode | CorrectionReasonCode | null | undefined,
): string {
  if (!code) return "—";
  const list =
    kind === "returnItem"
      ? RETURN_REASON_CODE_OPTIONS
      : CORRECTION_REASON_CODE_OPTIONS;
  return list.find((opt) => opt.value === code)?.label ?? code;
}

export function DoubleBlindCodingPanel({
  samples = [],
  initialStats = {doubleCodedCount:0,exactMatchRate:null,cohensKappa:null,quoteVerificationRate:null},
  initialRevealedTargetIds = [],
  isLoading = false,
  error = null,
  onRetry,
  onSubmitCoding,
  transport,
}: DoubleBlindCodingPanelProps) {
  const [selectedId, setSelectedId] = useState<string>(
    () => samples[0]?.targetId ?? "",
  );
  const [stats, setStats] = useState<AgreementStatsV1>(initialStats);
  const [drafts, setDrafts] = useState<Record<string, SampleDraft>>(() => {
    const revealedSet = new Set(initialRevealedTargetIds);
    const map: Record<string, SampleDraft> = {};
    for (const sample of samples) {
      map[sample.targetId] = {
        humanTheme: sample.humanTheme ?? "",
        humanReasonCode: sample.humanReasonCode ?? "",
        revealed: Boolean(sample.codedAt) || revealedSet.has(sample.targetId),
        aiQuoteVerified: sample.aiQuoteVerified ?? null,
        codedAt: sample.codedAt ?? null,
      };
    }
    return map;
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<{
    errorCode?: string;
    message: string;
  } | null>(null);
  const [submitSuccessNote, setSubmitSuccessNote] = useState<string | null>(null);

  React.useEffect(() => {
    setStats(initialStats);
  }, [
    initialStats.doubleCodedCount,
    initialStats.exactMatchRate,
    initialStats.cohensKappa,
    initialStats.quoteVerificationRate,
  ]);

  React.useEffect(() => {
    if (samples.length === 0) return;
    setSelectedId((prev) =>
      samples.some((item) => item.targetId === prev)
        ? prev
        : samples[0].targetId,
    );
    setDrafts((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const sample of samples) {
        if (!next[sample.targetId]) {
          changed = true;
          next[sample.targetId] = {
            humanTheme: sample.humanTheme ?? "",
            humanReasonCode: sample.humanReasonCode ?? "",
            revealed: Boolean(sample.codedAt),
            aiQuoteVerified: sample.aiQuoteVerified ?? null,
            codedAt: sample.codedAt ?? null,
          };
        }
      }
      return changed ? next : prev;
    });
  }, [samples]);

  const activeError = error ?? submitError;

  const selectedSample = useMemo(
    () =>
      samples.find((item) => item.targetId === selectedId) ?? samples[0] ?? null,
    [samples, selectedId],
  );

  const activeDraft: SampleDraft = selectedSample
    ? drafts[selectedSample.targetId] ?? {
        humanTheme: "",
        humanReasonCode: "",
        revealed: false,
        aiQuoteVerified: null,
        codedAt: null,
      }
    : {
        humanTheme: "",
        humanReasonCode: "",
        revealed: false,
        aiQuoteVerified: null,
        codedAt: null,
      };

  const uiState: "loading" | "empty" | "error" | "success" = isLoading
    ? "loading"
    : activeError
      ? "error"
      : samples.length === 0
        ? "empty"
        : "success";

  function updateDraft(targetId: string, patch: Partial<SampleDraft>) {
    setDrafts((prev) => ({
      ...prev,
      [targetId]: {
        ...(prev[targetId] ?? {
          humanTheme: "",
          humanReasonCode: "",
          revealed: false,
          aiQuoteVerified: null,
          codedAt: null,
        }),
        ...patch,
      },
    }));
  }

  function handleRevealAi() {
    if (!selectedSample) return;
    if (!activeDraft.humanTheme || !activeDraft.humanReasonCode) return;
    setSubmitError(null);
    setSubmitSuccessNote(null);
    updateDraft(selectedSample.targetId, {
      revealed: true,
      aiQuoteVerified:
        selectedSample.aiEvidenceQuote !== null
          ? (activeDraft.aiQuoteVerified ?? false)
          : null,
    });
  }

  async function handleSubmit() {
    if (!selectedSample) return;
    if (!activeDraft.humanTheme || !activeDraft.humanReasonCode) return;
    setSubmitting(true);
    setSubmitError(null);
    setSubmitSuccessNote(null);

    const payload: HandoverCodingV1Request = {
      targetId: selectedSample.targetId,
      targetKind: selectedSample.targetKind,
      humanTheme: activeDraft.humanTheme,
      humanReasonCode: activeDraft.humanReasonCode,
      aiQuoteVerified:
        selectedSample.aiEvidenceQuote !== null
          ? Boolean(activeDraft.aiQuoteVerified)
          : null,
    };

    try {
      const response = onSubmitCoding
        ? await onSubmitCoding(payload)
        : await postHandoverCodingV1(payload, { transport });
      setStats(response.agreementStats);
      updateDraft(selectedSample.targetId, {
        revealed: true,
        codedAt: response.codedAt,
      });
      setSubmitSuccessNote(
        `已儲存分類並更新一致率。`,
      );
    } catch (err) {
      if (err instanceof ApiV1Error) {
        setSubmitError({ errorCode: err.errorCode, message: err.message });
      } else {
        setSubmitError({
          errorCode: "CODING_SUBMIT_FAILED",
          message:
            err instanceof Error ? err.message : "提交雙盲編碼失敗，請重試。",
        });
      }
    } finally {
      setSubmitting(false);
    }
  }

  const reasonOptions =
    selectedSample?.targetKind === "correctionTriple"
      ? CORRECTION_REASON_CODE_OPTIONS
      : RETURN_REASON_CODE_OPTIONS;

  return (
    <section
      className="re-panel"
      data-testid="double-blind-coding-panel"
      data-ui-state={uiState}
    >
      <div className="re-panel-head">
        <div>
          <h2>核對修正與退回原因</h2>
          <p>先獨立分類，再對照 系統的判斷和引用。修正與退回各列最近 20 筆，以下一致性統計涵蓋所有已核對記錄。</p>
        </div>
      </div>

      <div className="re-metrics-strip" aria-label="人工與 AI 一致性指標">
        <div className="re-metric-card">
          <span>已核對樣本</span>
          <strong data-testid="coding-double-coded-count">
            {stats.doubleCodedCount}
          </strong>
        </div>
        <div className="re-metric-card">
          <span>人與系統一致率</span>
          <strong data-testid="coding-exact-match-rate">
            {formatRate(stats.exactMatchRate)}
          </strong>
        </div>
        <div className="re-metric-card">
          <span>Cohen&apos;s κ</span>
          <strong data-testid="coding-cohens-kappa">
            {formatKappa(stats.cohensKappa)}
          </strong>
        </div>
        <div className="re-metric-card">
          <span>引用核驗通過率</span>
          <strong data-testid="coding-quote-verification-rate">
            {formatRate(stats.quoteVerificationRate)}
          </strong>
        </div>
      </div>

      {uiState === "loading" && (
        <div className="re-state-box re-state-loading" role="status">
          正在載入雙盲編碼樣本與一致性統計…
        </div>
      )}

      {uiState === "error" && activeError && (
        <div className="re-state-box re-state-error" role="alert">
          <div>
            <strong>{activeError.errorCode ?? "RESEARCH_ERROR"}</strong>：
            {activeError.message}
          </div>
          <div className="re-actions">
            <button
              type="button"
              className="re-btn-secondary"
              onClick={() => {
                setSubmitError(null);
                onRetry?.();
              }}
            >
              重試
            </button>
          </div>
        </div>
      )}

      {uiState === "empty" && (
        <div className="re-state-box re-state-empty" role="status">
          目前沒有待進行雙盲編碼的退回或就地修正樣本。
        </div>
      )}

      {uiState === "success" && selectedSample && (
        <div className="re-coding-layout">
          <div className="re-sample-list" role="listbox" aria-label="編碼樣本清單">
            {samples.map((sample) => {
              const d = drafts[sample.targetId];
              const isSelected = sample.targetId === selectedSample.targetId;
              return (
                <button
                  key={sample.targetId}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`re-sample-item${isSelected ? " is-selected" : ""}`}
                  onClick={() => {
                    setSelectedId(sample.targetId);
                    setSubmitSuccessNote(null);
                    setSubmitError(null);
                  }}
                >
                  <div className="re-sample-meta">
                    <span
                      className={`re-badge ${
                        sample.targetKind === "returnItem"
                          ? "re-badge-return"
                          : "re-badge-correction"
                      }`}
                    >
                      {sample.targetKind === "returnItem"
                        ? "退回項"
                        : "就地修正"}
                    </span>
                    <strong>{sample.caseAlias}</strong>
                    <span>{getFieldDisplayLabel(sample.fieldKey)}</span>
                    <span
                      className={`re-badge ${
                        d?.codedAt ? "re-badge-done" : "re-badge-blind"
                      }`}
                    >
                      {d?.codedAt ? "已提交" : d?.revealed ? "待核驗 AI" : "待盲標"}
                    </span>
                  </div>
                  <span>{sample.summaryText}</span>
                </button>
              );
            })}
          </div>

          <div className="re-coding-card">
            <div className="re-sample-meta">
              <strong>{selectedSample.caseAlias}</strong>
              <span>目標類型：{selectedSample.targetKind}</span>
              <span>欄位：{selectedSample.fieldKey}</span>
            </div>

            <div className="re-evidence-box">
              <strong>交接證據摘要：</strong>
              <div>{selectedSample.evidenceSnippet}</div>
            </div>

            <div className="re-form-grid">
              <label className="re-field">
                <span>問題類別</span>
                <select
                  aria-label="人工主觀主題"
                  value={activeDraft.humanTheme}
                  disabled={activeDraft.revealed}
                  onChange={(e) =>
                    updateDraft(selectedSample.targetId, {
                      humanTheme: e.target.value as HumanTheme,
                    })
                  }
                >
                  <option value="" disabled>
                    請先盲選主題
                  </option>
                  {HUMAN_THEME_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label.split(" (")[0]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="re-field">
                <span>具體原因</span>
                <select
                  aria-label="人工標準原因碼"
                  value={activeDraft.humanReasonCode}
                  disabled={activeDraft.revealed}
                  onChange={(e) =>
                    updateDraft(selectedSample.targetId, {
                      humanReasonCode: e.target.value as
                        | ReturnReasonCode
                        | CorrectionReasonCode,
                    })
                  }
                >
                  <option value="" disabled>
                    請先盲選原因碼
                  </option>
                  {reasonOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label.split(" (")[0]}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {!activeDraft.revealed ? (
              <div className="re-actions" data-testid="blind-coding-step1">
                <button
                  type="button"
                  className="re-btn-primary"
                  disabled={
                    !activeDraft.humanTheme || !activeDraft.humanReasonCode
                  }
                  onClick={handleRevealAi}
                >
                  對照系統分類
                </button>
              </div>
            ) : (
              <div className="re-ai-reveal" data-testid="ai-reveal-step2">
                <h4>
                  {selectedSample.sourceKind==="workers-ai" ? "AI 分類" : "規則分類"} · 核對依據
                </h4>
                {selectedSample.aiEvidenceQuote ? (
                  <>
                    <div>
                      系統分類 · <strong>{themeLabel(selectedSample.aiTheme)}</strong>{" "}
                      · 原因
                      <strong>
                        {reasonLabel(
                          selectedSample.targetKind,
                          selectedSample.aiReasonCode,
                        )}
                      </strong>
                    </div>
                    <blockquote
                      className="re-ai-quote"
                      data-testid="ai-evidence-quote"
                    >
                      「{selectedSample.aiEvidenceQuote}」
                    </blockquote>
                    <label className="re-actions">
                      <input
                        type="checkbox"
                        checked={Boolean(activeDraft.aiQuoteVerified)}
                        onChange={(e) =>
                          updateDraft(selectedSample.targetId, {
                            aiQuoteVerified: e.target.checked,
                          })
                        }
                      />
                      <span>
                        我已核對原文，內容支持這個分類
                      </span>
                    </label>
                  </>
                ) : (
                  <p>沒有引文可供核對。</p>
                )}

                <div className="re-actions">
                  <button
                    type="button"
                    className="re-btn-primary"
                    disabled={submitting}
                    onClick={() => void handleSubmit()}
                  >
                    {submitting ? "正在提交編碼…" : "儲存核對結果"}
                  </button>
                  {!activeDraft.codedAt && (
                    <button
                      type="button"
                      className="re-btn-secondary"
                      disabled={submitting}
                      onClick={() =>
                        updateDraft(selectedSample.targetId, { revealed: false })
                      }
                    >
                      返回重選盲標
                    </button>
                  )}
                </div>
              </div>
            )}

            {submitSuccessNote && (
              <p role="status" data-testid="coding-submit-success">
                {submitSuccessNote}
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
