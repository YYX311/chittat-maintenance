"use client";

import React from "react";
import type {
  CalibrationBinV1,
  ResearchEvidenceLevel,
  ResearchLaboratoryV1Response,
  ResearchSnapshotRefreshV1Response,
} from "../../api/v1/types";
import type { ResearchPanelErrorInfo } from "./ResearchOverviewPanel";

export interface ResearchLaboratoryPanelProps {
  data?: ResearchLaboratoryV1Response | null;
  isLoading?: boolean;
  error?: ResearchPanelErrorInfo | null;
  onRetry?: () => void;
  periodScoped?: boolean;
  onRequestRefresh?: () => void;
  isRefreshingSnapshot?: boolean;
  refreshResult?: ResearchSnapshotRefreshV1Response | null;
  refreshError?: ResearchPanelErrorInfo | null;
}

const EVIDENCE_LABEL: Record<ResearchEvidenceLevel, string> = {
  strong: "強證據",
  moderate: "中等證據",
  preliminary: "初步趨勢",
  insufficient: "樣本不足",
};

const DISPATCH_MODE_LABEL: Record<
  ResearchSnapshotRefreshV1Response["dispatchMode"],
  string
> = {
  webhookDispatched: "已透過 Webhook 喚醒離線分析任務",
  queuedForNextBatch: "已登記至下次離線批處理佇列",
  dockerWorkerClaimed: "Docker Python 分析節點已接手執行",
};

function formatPct(val: number | null, digits = 1): string {
  if (val === null || !Number.isFinite(val)) return "—";
  return `${(val * 100).toFixed(digits)}%`;
}

function formatSignedPp(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return "—";
  const pp = val * 100;
  return `${pp >= 0 ? "+" : ""}${pp.toFixed(1)} pp`;
}

function CalibrationCurveSvg({ bins }: { bins: CalibrationBinV1[] }) {
  if (bins.length === 0) {
    return (
      <p className="rw-muted" data-testid="calibration-empty-msg">
        樣本尚未達校準評估門檻或等待離線快照計算，暫無校準曲線分箱數據。
      </p>
    );
  }

  const width = 420;
  const height = 220;
  const padL = 44;
  const padR = 18;
  const padT = 18;
  const padB = 36;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const xAt = (v: number) => padL + v * innerW;
  const yAt = (v: number) => padT + innerH - v * innerH;

  const polyline = bins
    .map(
      (b) =>
        `${xAt(b.meanPredictedProb).toFixed(1)},${yAt(b.observedReturnRate).toFixed(1)}`,
    )
    .join(" ");

  return (
    <svg
      className="rw-chart-svg"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="影子風險模型校準曲線"
      data-testid="shadow-calibration-svg"
    >
      {/* Ideal diagonal */}
      <line
        x1={xAt(0)}
        y1={yAt(0)}
        x2={xAt(1)}
        y2={yAt(1)}
        stroke="#94a3b8"
        strokeWidth="1.4"
        strokeDasharray="5 4"
      />
      {[0, 0.25, 0.5, 0.75, 1].map((v) => (
        <g key={v}>
          <line
            x1={padL}
            y1={yAt(v)}
            x2={width - padR}
            y2={yAt(v)}
            stroke="#E2E8F0"
            strokeWidth="1"
          />
          <text
            x={padL - 8}
            y={yAt(v) + 4}
            textAnchor="end"
            fontSize="10.5"
            fill="#64748B"
          >
            {`${Math.round(v * 100)}%`}
          </text>
          <text
            x={xAt(v)}
            y={height - 12}
            textAnchor="middle"
            fontSize="10.5"
            fill="#64748B"
          >
            {`${Math.round(v * 100)}%`}
          </text>
        </g>
      ))}
      <polyline
        fill="none"
        stroke="#1E40AF"
        strokeWidth="2.2"
        points={polyline}
      />
      {bins.map((b) => (
        <circle
          key={b.binIndex}
          cx={xAt(b.meanPredictedProb)}
          cy={yAt(b.observedReturnRate)}
          r={4}
          fill="#1E40AF"
          stroke="#FFFFFF"
          strokeWidth="1.6"
        >
          <title>{`分箱 #${b.binIndex}: 預測 ${(b.meanPredictedProb * 100).toFixed(1)}% / 實測 ${(b.observedReturnRate * 100).toFixed(1)}% (n=${b.count})`}</title>
        </circle>
      ))}
    </svg>
  );
}

export function ResearchLaboratoryPanel({
  data,
  isLoading = false,
  error = null,
  onRetry,
  periodScoped = false,
  onRequestRefresh,
  isRefreshingSnapshot = false,
  refreshResult = null,
  refreshError = null,
}: ResearchLaboratoryPanelProps) {
  if (isLoading) {
    return (
      <section
        className="rw-state-card"
        data-testid="research-laboratory-panel"
        data-ui-state="loading"
        aria-busy="true"
      >
        <p role="status">正在讀取研究實驗室貝葉斯後驗與影子風險模型快照…</p>
      </section>
    );
  }

  if (error) {
    return (
      <section
        className="rw-state-card rw-state-error"
        data-testid="research-laboratory-panel"
        data-ui-state="error"
        role="alert"
      >
        <span className="rw-error-code">
          {error.errorCode || "LABORATORY_LOAD_FAILED"}
        </span>
        <p>{error.message}</p>
        {onRetry && (
          <button
            type="button"
            className="rw-btn-primary"
            onClick={onRetry}
            data-testid="laboratory-retry-btn"
          >
            重新載入研究實驗室
          </button>
        )}
      </section>
    );
  }

  const isEmpty =
    !data ||
    (data.hypotheses.length === 0 &&
      data.shadowRiskModel.evaluatedCaseCount === 0 &&
      data.mrtSummary.controlCount === 0 &&
      data.mrtSummary.checkCardCount === 0);

  if (isEmpty) {
    return (
      <section
        className="rw-state-card"
        data-testid="research-laboratory-panel"
        data-ui-state="empty"
      >
        <h3>尚無研究實驗室分析快照</h3>
        <p className="rw-muted">
          目前期間尚未累積足夠樣本或尚未生成離線分析快照。
        </p>
        {onRequestRefresh && (
          <button
            type="button"
            className="rw-btn-primary"
            onClick={onRequestRefresh}
            disabled={isRefreshingSnapshot}
            style={{ marginTop: 12 }}
            data-testid="laboratory-refresh-btn"
          >
            {isRefreshingSnapshot ? "正在提交重算請求…" : "重新計算分析快照"}
          </button>
        )}
      </section>
    );
  }

  const isPendingBatch = data.snapshotStatus === "pendingBatch";
  const isExploratory = data.algoVersion === "beta-binomial-exploratory-v1";
  const shadow = data.shadowRiskModel;
  const coldStartRatio = Math.min(
    100,
    Math.round(
      (shadow.evaluatedCaseCount / Math.max(shadow.promotionThresholdCases, 1)) *
        100,
    ),
  );
  const maxShap = Math.max(
    0.001,
    ...shadow.topShapFeatures.map((f) => f.meanAbsShap),
  );

  return (
    <section
      className="rw-panel"
      data-testid="research-laboratory-panel"
      data-ui-state="success"
    >
      {/* Snapshot Status Banner */}
      <div
        className={`rw-snapshot-banner ${isPendingBatch ? "rw-snapshot-banner-pending" : ""}`}
        data-testid="laboratory-snapshot-banner"
        data-snapshot-status={data.snapshotStatus}
      >
        <div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span
              className={
                isPendingBatch
                  ? "rw-badge rw-badge-warn"
                  : "rw-badge rw-badge-good"
              }
            >
              {periodScoped ? "時段概況" : isPendingBatch ? "等待批量計算" : "分析快照已就緒"}
            </span>
            <span className="rw-muted">演算法版本：{data.algoVersion}</span>
          </div>
          <p className="rw-muted">
            {data.computedAt
              ? `最後計算時間：${data.computedAt}`
              : periodScoped ? "顯示所選時段的監測資料。已鎖定的論文樣本請在「實驗取樣」查看。": "所選期間尚無分析快照。以下顯示即時樣本累積進度。"}
          </p>
        </div>

        {onRequestRefresh && (
          <button
            type="button"
            className="rw-btn-primary"
            onClick={onRequestRefresh}
            disabled={isRefreshingSnapshot}
            data-testid="laboratory-refresh-btn"
          >
            {isRefreshingSnapshot ? "正在排隊重算…" : "重新計算分析快照"}
          </button>
        )}
      </div>

      {/* Refresh result / 429 graceful notice */}
      {refreshResult && (
        <p
          className="rw-inline-notice rw-inline-notice-ok"
          role="status"
          data-testid="laboratory-refresh-status"
        >
          任務 {refreshResult.jobId.slice(0, 8)} 狀態：{refreshResult.status}（
          {DISPATCH_MODE_LABEL[refreshResult.dispatchMode]}）
        </p>
      )}
      {refreshError && (
        <p
          className={`rw-inline-notice ${
            refreshError.errorCode === "REFRESH_ALREADY_IN_PROGRESS"
              ? "rw-inline-notice-warn"
              : "rw-inline-notice-err"
          }`}
          role="alert"
          data-testid="laboratory-refresh-error"
        >
          [{refreshError.errorCode || "REFRESH_FAILED"}] {refreshError.message}
        </p>
      )}

      {/* H1-H4 Hypotheses (Sample Progress + Plain Summary + Collapsible Bayesian Details) */}
      <div className="rw-card" data-testid="laboratory-hypotheses-section">
        <div className="rw-card-head">
          <div>
            <h3>研究假設進度（H1–H4）</h3>
            <p className="rw-muted">
              {isExploratory
                ? "使用 Beta–Binomial 兩組探索性比較。結果反映樣本中的差異，不能單憑這些數字判定原因。"
                : "透過樣本進度及效應區間觀察各項假設。可展開查閱估計值。"}
            </p>
          </div>
        </div>

        <div className="rw-hyp-grid">
          {data.hypotheses.map((hyp) => {
            const pct = Math.min(
              100,
              Math.round(
                (hyp.currentSampleSize / Math.max(hyp.targetSampleSize, 1)) * 100,
              ),
            );
            return (
              <article
                key={hyp.hypothesisCode}
                className="rw-hyp-card"
                data-testid={`hypothesis-card-${hyp.hypothesisCode}`}
              >
                <div className="rw-insight-head">
                  <strong>
                    {hyp.hypothesisCode} · {hyp.title}
                  </strong>
                  <span className={`rw-badge rw-badge-${hyp.evidenceLevel}`}>
                    {EVIDENCE_LABEL[hyp.evidenceLevel]}
                  </span>
                </div>

                <div className="rw-progress-wrap">
                  <div className="rw-progress-meta">
                    <span>樣本收集進度</span>
                    <strong>
                      {hyp.currentSampleSize} / {hyp.targetSampleSize} ({pct}%)
                    </strong>
                  </div>
                  <div
                    className="rw-progress-track"
                    role="progressbar"
                    aria-valuenow={hyp.currentSampleSize}
                    aria-valuemin={0}
                    aria-valuemax={hyp.targetSampleSize}
                    aria-label={`${hyp.hypothesisCode} 樣本進度`}
                  >
                    <div
                      className="rw-progress-fill"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <p style={{ margin: 0, fontSize: 13.5 }}>{hyp.plainSummary}</p>

                <details
                  className="rw-bayesian-details"
                  data-testid={`bayesian-details-${hyp.hypothesisCode}`}
                >
                  <summary>查看後驗估計</summary>
                  <div className="rw-bayesian-grid">
                    <div className="rw-bayesian-item">
                      <span>後驗平均效應</span>
                      <strong>{formatSignedPp(hyp.posteriorMeanEffect)}</strong>
                    </div>
                    <div className="rw-bayesian-item">
                      <span>{isExploratory ? "95% 等尾可信區間" : "95% HDI 可信區間"}</span>
                      <strong>
                        {hyp.hdi95Lower !== null && hyp.hdi95Upper !== null
                          ? `${formatSignedPp(hyp.hdi95Lower)} 至 ${formatSignedPp(hyp.hdi95Upper)}`
                          : isPendingBatch ? "等待批次計算" : "樣本不足"}
                      </strong>
                    </div>
                    <div className="rw-bayesian-item">
                      <span>同向後驗概率</span>
                      <strong>{formatPct(hyp.posteriorDirectionProb)}</strong>
                    </div>
                  </div>
                </details>
              </article>
            );
          })}
        </div>
      </div>

      {/* MRT Summary Card */}
      <div className="rw-card" data-testid="laboratory-mrt-card">
        <div className="rw-card-head">
          <div>
            <h3>微隨機試驗摘要（MRT · 提交前核對卡）</h3>
            <p className="rw-muted">
              {isExploratory
                ? "比較已有覆核結果的兩組提交。"
                : "對照組與提交前核對卡干預組的退回率比較。"}
            </p>
          </div>
        </div>
        <div className="rw-mrt-compare">
          <div className="rw-mrt-box">
            <span className="rw-kpi-label">對照組（無核對卡）</span>
            <strong>{formatPct(data.mrtSummary.controlReturnRate)}</strong>
            <span className="rw-muted">
              樣本數：{data.mrtSummary.controlCount} 次提交
            </span>
          </div>
          <div className="rw-mrt-box">
            <span className="rw-kpi-label">干預組（顯示提交前核對卡）</span>
            <strong>{formatPct(data.mrtSummary.checkCardReturnRate)}</strong>
            <span className="rw-muted">
              樣本數：{data.mrtSummary.checkCardCount} 次提交
            </span>
          </div>
        </div>
      </div>

      {/* LightGBM + SHAP Shadow Risk Model Card */}
      <div className="rw-card" data-testid="laboratory-shadow-model-card">
        <div className="rw-card-head">
          <div>
            <h3>LightGBM + SHAP 退回風險影子模型評估</h3>
            <p className="rw-muted">
              {isExploratory
                ? "目前顯示有覆核結果的案件數。完成獨立驗證後才會顯示模型評估指標。"
                : `模型版本：${shadow.modelVersion} · 結案樣本達 ${shadow.promotionThresholdCases} 單且校準達標前，僅在後台記錄。`}
            </p>
          </div>
          <span
            className={
              shadow.deploymentMode === "mrtArm"
                ? "rw-badge rw-badge-good"
                : "rw-badge rw-badge-warn"
            }
            data-testid="shadow-deployment-mode"
          >
            {shadow.deploymentMode === "mrtArm"
              ? "mrtArm（已進入 MRT 實驗臂）"
              : "shadowOnly（影子模式冷啟動鎖定）"}
          </span>
        </div>

        <div className="rw-progress-wrap" style={{ marginBottom: 16 }}>
          <div className="rw-progress-meta">
            <span>冷啟動升級門檻進度</span>
            <strong>
              {shadow.evaluatedCaseCount} / {shadow.promotionThresholdCases} 單 (
              {coldStartRatio}%)
            </strong>
          </div>
          <div
            className="rw-progress-track"
            role="progressbar"
            aria-valuenow={shadow.evaluatedCaseCount}
            aria-valuemin={0}
            aria-valuemax={shadow.promotionThresholdCases}
            aria-label="影子模型冷啟動樣本進度"
          >
            <div
              className="rw-progress-fill"
              style={{
                width: `${coldStartRatio}%`,
                background: shadow.readyForMrtPromotion ? "var(--rw-good)" : "var(--rw-warn)",
              }}
            />
          </div>
        </div>

        <div className="rw-stat-pills">
          <span className="rw-stat-pill">
            AUC-ROC
            <strong>
              {shadow.aucRoc !== null ? shadow.aucRoc.toFixed(3) : "未達評估門檻"}
            </strong>
          </span>
          <span className="rw-stat-pill">
            Brier Score
            <strong>
              {shadow.brierScore !== null
                ? shadow.brierScore.toFixed(3)
                : "未達評估門檻"}
            </strong>
          </span>
          <span className="rw-stat-pill">
            升級資格
            <strong>{shadow.readyForMrtPromotion ? "可升級" : "鎖定中"}</strong>
          </span>
        </div>

        <details
          className="rw-shadow-details"
          data-testid="shadow-model-details"
        >
          <summary>展開校準曲線與全局 Top SHAP 風險特徵</summary>
          <div className="rw-two-col" style={{ marginTop: 14 }}>
            <div>
              <h4 style={{ margin: "0 0 8px", fontSize: 14 }}>校準曲線（Calibration Curve）</h4>
              <CalibrationCurveSvg bins={shadow.calibrationBins} />
            </div>
            <div>
              <h4 style={{ margin: "0 0 8px", fontSize: 14 }}>全局 Top SHAP 風險特徵</h4>
              {shadow.topShapFeatures.length === 0 ? (
                <p className="rw-muted">暫無 SHAP 特徵貢獻排序。</p>
              ) : (
                <div className="rw-shap-list" data-testid="shadow-shap-list">
                  {shadow.topShapFeatures.map((feat) => {
                    const widthPct = Math.round((feat.meanAbsShap / maxShap) * 100);
                    return (
                      <div key={feat.featureName} className="rw-shap-row">
                        <div>
                          <div style={{ fontWeight: 600 }}>{feat.plainLabel}</div>
                          <small className="rw-muted">{feat.featureName}</small>
                        </div>
                        <div className="rw-shap-bar-track">
                          <div
                            className="rw-shap-bar-fill"
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                        <strong style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                          {feat.meanAbsShap.toFixed(3)}
                        </strong>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </details>
      </div>
    </section>
  );
}
