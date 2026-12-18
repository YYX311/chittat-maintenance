"use client";

import React from "react";
import { downloadBlob } from "../../attachments";
import type {
  KpiMetricCardV1,
  ResearchEvidenceLevel,
  ResearchInsightTargetTab,
  ResearchOverviewV1Response,
  WeeklySparklinePointV1,
} from "../../api/v1/types";

export interface ResearchPanelErrorInfo {
  errorCode?: string;
  message: string;
}

export interface ResearchOverviewPanelProps {
  data?: ResearchOverviewV1Response | null;
  isLoading?: boolean;
  error?: ResearchPanelErrorInfo | null;
  onRetry?: () => void;
  onNavigateTab?: (tab: ResearchInsightTargetTab) => void;
}

const EVIDENCE_LABEL: Record<ResearchEvidenceLevel, string> = {
  strong: "強證據",
  moderate: "中等證據",
  preliminary: "初步趨勢",
  insufficient: "樣本不足",
};

const TARGET_TAB_LABEL: Record<ResearchInsightTargetTab, string> = {
  processMap: "前往流程地圖與監測 →",
  laboratory: "前往研究實驗室 →",
  codings: "查看 AI 訓練資料",
};

export function formatKpiValue(metric: KpiMetricCardV1): string {
  if (metric.currentValue === null || !Number.isFinite(metric.currentValue)) {
    return "—";
  }
  switch (metric.unit) {
    case "ratio":
      return `${(metric.currentValue * 100).toFixed(1)}%`;
    case "minutes":
      return `${Math.round(metric.currentValue)} 分鐘`;
    case "hours":
      return `${metric.currentValue.toFixed(1)} 小時`;
    case "count":
      return `${Math.round(metric.currentValue)} 次`;
    default:
      return String(metric.currentValue);
  }
}

export function formatKpiDelta(metric: KpiMetricCardV1): string {
  if (
    metric.deltaValue === null ||
    metric.deltaDirection === "unavailable" ||
    !Number.isFinite(metric.deltaValue)
  ) {
    return "無前期對比";
  }
  const arrow =
    metric.deltaDirection === "up"
      ? "↑"
      : metric.deltaDirection === "down"
        ? "↓"
        : "→";
  const absVal = Math.abs(metric.deltaValue);
  switch (metric.unit) {
    case "ratio":
      return `${arrow} ${(absVal * 100).toFixed(1)} pp`;
    case "minutes":
      return `${arrow} ${Math.round(absVal)} 分鐘`;
    case "hours":
      return `${arrow} ${absVal.toFixed(1)} 小時`;
    case "count":
      return `${arrow} ${Math.round(absVal)} 次`;
    default:
      return `${arrow} ${absVal}`;
  }
}

function intakeTime(minutes: number | null) {
  if (minutes == null) return "—";
  if (minutes < 1) return "少於 1 分鐘";
  return minutes < 60 ? minutes.toFixed(1) + " 分鐘" : (minutes / 60).toFixed(1) + " 小時";
}

function formatRate(rate: number | null): string {
  if (rate === null || !Number.isFinite(rate)) return "—";
  return `${(rate * 100).toFixed(1)}%`;
}

function weekEnd(weekStart: string): string {
  const start = Date.parse(`${weekStart}T00:00:00Z`);
  return Number.isFinite(start) ? new Date(start + 6 * 86_400_000).toISOString().slice(0, 10) : weekStart;
}

export function weeklyOverviewCsv(data: ResearchOverviewV1Response): string {
  const rows: (string | number | null)[][] = [
    ["查詢開始", "查詢結束", "週開始", "週結束", "指標", "單位", "數值", "樣本數"],
  ];
  for (const metric of Object.values(data.northStarKpis)) {
    for (const point of metric.weeklySparkline) {
      rows.push([data.rangeFrom, data.rangeTo, point.weekStart, weekEnd(point.weekStart), metric.label, metric.unit, point.value, point.n]);
    }
  }
  return "\uFEFF" + rows.map(row => row.map(value => {
    if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
    if (!value) return "";
    const safe = /^[\s]*[=+\-@]|^[\t\r\n]/.test(value) ? `'${value}` : value;
    return `"${safe.replaceAll('"', '""')}"`;
  }).join(",")).join("\r\n") + "\r\n";
}

function SparklineSvg({
  points,
  isImprovement,
  label,
}: {
  points: WeeklySparklinePointV1[];
  isImprovement: boolean | null;
  label: string;
}) {
  const valid = points
    .map((pt, idx) => ({ ...pt, idx }))
    .filter((pt): pt is WeeklySparklinePointV1 & { idx: number; value: number } =>
      typeof pt.value === "number" && Number.isFinite(pt.value),
    );
  const single = valid.length === 1;

  if (valid.length === 0) {
    return (
      <div className="rw-sparkline-block"><svg
        className="rw-sparkline"
        viewBox="0 0 180 46"
        role="img"
        aria-label={`${label} 8 週趨勢（暫無數據）`}
      >
        <line
          x1="8"
          y1="23"
          x2="172"
          y2="23"
          stroke="var(--ds-border-strong)"
          strokeWidth="1.5"
          strokeDasharray="4 4"
        />
      </svg><span className="rw-sparkline-caption">資料累積中（n=0）</span></div>
    );
  }

  const values = valid.map((p) => p.value);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const range = maxVal - minVal || 1;
  const totalSlots = Math.max(points.length - 1, 1);

  const coords = valid.map((pt) => {
    const x = 8 + (pt.idx / totalSlots) * 164;
    const y = single ? 23 : 38 - ((pt.value - minVal) / range) * 30;
    return { x, y, pt };
  });

  const polylinePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const strokeColor =
    isImprovement === true
      ? "var(--rw-good)"
      : isImprovement === false
        ? "var(--rw-danger)"
        : "var(--rw-accent)";
  const last = coords[coords.length - 1];

  return (
    <div className="rw-sparkline-block"><svg
      className="rw-sparkline"
      viewBox="0 0 180 46"
      role="img"
      aria-label={`${label} 8 週趨勢折線圖`}
      data-testid="kpi-sparkline-svg"
    >
      {single ? (
        <line x1="8" y1="23" x2="172" y2="23" stroke="var(--ds-border-strong)" strokeWidth="1.5" strokeDasharray="4 4" />
      ) : <polyline
        fill="none"
        stroke={strokeColor}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={polylinePoints}
      />}
      {coords.map((c) => (
        <circle
          key={c.pt.weekStart}
          cx={c.x}
          cy={c.y}
          r={c === last ? 3.5 : 2.2}
          fill={c === last ? strokeColor : "var(--ds-bg-surface)"}
          stroke={strokeColor}
          strokeWidth="1.6"
        >
          <title>{`${c.pt.weekStart} 至 ${weekEnd(c.pt.weekStart)}：${c.pt.value} (n=${c.pt.n})`}</title>
        </circle>
      ))}
    </svg>{single && <span className="rw-sparkline-caption">資料累積中（n={last.pt.n}）</span>}</div>
  );
}

export function ResearchOverviewPanel({
  data,
  isLoading = false,
  error = null,
  onRetry,
  onNavigateTab,
}: ResearchOverviewPanelProps) {
  if (isLoading) {
    return (
      <section
        className="rw-state-card"
        data-testid="research-overview-panel"
        data-ui-state="loading"
        aria-busy="true"
      >
        <p role="status">正在計算概覽與 8 週北極星趨勢…</p>
        <div className="rw-skeleton-grid" aria-hidden="true">
          <div className="rw-skeleton-box" />
          <div className="rw-skeleton-box" />
          <div className="rw-skeleton-box" />
          <div className="rw-skeleton-box" />
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section
        className="rw-state-card rw-state-error"
        data-testid="research-overview-panel"
        data-ui-state="error"
        role="alert"
      >
        <span className="rw-error-code">
          {error.errorCode || "OVERVIEW_LOAD_FAILED"}
        </span>
        <p>{error.message}</p>
        {onRetry && (
          <button
            type="button"
            className="rw-btn-primary"
            onClick={onRetry}
            data-testid="overview-retry-btn"
          >
            重新載入概覽
          </button>
        )}
      </section>
    );
  }

  const isEmpty =
    !data ||
    (data.dataHealth.totalEpisodes === 0 && data.weeklyInsights.length === 0 &&
      !data.dataHealth.stepTime?.length && !data.officeIntake?.claims && !data.officeIntake?.transfers && !data.officeIntake?.pendingFirstClaim && !data.officeIntake?.resubmissions);

  if (isEmpty) {
    return (
      <section
        className="rw-state-card"
        data-testid="research-overview-panel"
        data-ui-state="empty"
      >
        <h3>所選期間暫無服務單交接數據</h3>
        <p className="rw-muted">
          請擴大查詢日期範圍或取消「排除測試／灰度記錄」後再試。
        </p>
        {onRetry && (
          <button
            type="button"
            className="rw-btn-ghost"
            onClick={onRetry}
            style={{ marginTop: 12 }}
          >
            重新整理
          </button>
        )}
      </section>
    );
  }

  const kpiEntries: Array<{ key: string; metric: KpiMetricCardV1 }> = [
    { key: "firstPassYield", metric: data.northStarKpis.firstPassYield },
    {
      key: "submitToConfirmMinutes",
      metric: data.northStarKpis.submitToConfirmMinutes,
    },
    {
      key: "fieldToInvoiceHours",
      metric: data.northStarKpis.fieldToInvoiceHours,
    },
    {
      key: "returnedEpisodeCount",
      metric: data.northStarKpis.returnedEpisodeCount,
    },
  ];

  return (
    <section
      className="rw-panel"
      data-testid="research-overview-panel"
      data-ui-state="success"
    >
      {/* Top Data Health Bar */}
      {data.officeIntake && <section className="rw-card rw-intake" aria-label="維修部領單與補交">
        <div className="rw-intake-head">
          <h3>維修部領單與補交</h3>
          <span>{data.rangeFrom} 至 {data.rangeTo} · 香港時間</span>
        </div>
        <div className="rw-intake-stats">
          <div><span>期間領單</span><strong>{data.officeIntake.claims} 次</strong>
            <small>轉交 {data.officeIntake.transfers} 次</small></div>
          <div><span>首次提交至領單</span><strong>{intakeTime(data.officeIntake.medianClaimMinutes)}</strong>
            <small>中位數 · {data.officeIntake.timedClaims} 宗計時 · {data.officeIntake.pendingFirstClaim} 宗待領</small></div>
          <div><span>補交至覆核回應</span><strong>{intakeTime(data.officeIntake.medianReplyMinutes)}</strong>
            <small>中位數 · 已回應 {data.officeIntake.reviewedReplies} ／ 補交 {data.officeIntake.resubmissions} 次</small></div>
          <div><span>補交後一次通過</span><strong>{data.officeIntake.reviewedReplies ? formatRate(data.officeIntake.repliesPassed / data.officeIntake.reviewedReplies) : "—"}</strong>
            <small>通過 {data.officeIntake.repliesPassed} ／ 已覆核 {data.officeIntake.reviewedReplies} 次</small></div>
        </div>
      </section>}
      <section className="rw-card rw-step-time" aria-label="填單與覆核時間">
        <h3>填單與覆核時間</h3>
        <p className="rw-muted">按記錄時間統計，包含已儲存的草稿。前台連續 30 秒無操作，超出的時間列為靜置。切換到背景即停計操作。</p>
        {["worker","office"].map(role=>{
          const time=data.dataHealth.stepTime?.find(x=>x.role===role);
          const total=time ? time.activeMs+time.idleMs+time.hiddenMs : 0;
          const values = [time?.activeMs??0,time?.idleMs??0,time?.hiddenMs??0];
          return <div className="rw-time-row" key={role}>
            <strong>{role==="worker"?"維修人員":"維修部"}</strong>
            {time && total>0 ? <div>
              <div className="rw-time-bar" aria-hidden="true">{values.map((ms,i)=><i key={i} style={{width:100*ms/total+"%"}}/>)}</div>
              <div className="rw-time-labels">{["操作估計","前台靜置","背景"].map((label,i)=><span key={label}>{label} <b>{values[i]>0 && values[i]<6000?"<0.1":+(values[i]/60000).toFixed(1)} 分鐘</b></span>)}</div>
            </div> : <span className="rw-muted">尚無分段計時資料</span>}
          </div>;
        })}
        <small>靜置可能是閱讀、現場工作或休息，不用於判定疲勞或個人績效。舊記錄不計入此圖，交接週期仍按實際經過時間計算。</small>
      </section>
      <div className="rw-health-bar" data-testid="overview-data-health-bar">
        <div className="rw-health-metrics">
          <div className="rw-health-item">
            <span>所屬工單有計時的回合</span>
            <strong>{formatRate(data.dataHealth.telemetryCoverageRate)}</strong>
          </div>
          <div className="rw-health-item">
            <span>納入服務單回合</span>
            <strong>{data.dataHealth.totalEpisodes} 筆</strong>
          </div>
          <div className="rw-health-item">
            <span>活躍前線師傅</span>
            <strong>{data.dataHealth.activeWorkerCount} 位</strong>
          </div>
          <div className="rw-health-item">
            <span>主觀問卷回應率</span>
            <strong>{formatRate(data.dataHealth.surveyResponseRate)}</strong>
          </div>
          <div className="rw-health-item">
            <span>缺漏步驟計時</span>
            <strong>{data.dataHealth.missingTimingCount} 筆</strong>
          </div>
        </div>
        {data.dataHealth.warnings.length > 0 && (
          <ul
            className="rw-health-warnings"
            data-testid="overview-health-warnings"
            aria-label="數據缺漏提醒"
          >
            {data.dataHealth.warnings.map((warning, idx) => (
              <li key={idx}>⚠ {warning}</li>
            ))}
          </ul>
        )}
      </div>

      {/* 4 North Star KPI Cards */}
      <div className="rw-kpi-grid" data-testid="overview-kpi-grid">
        {kpiEntries.map(({ key, metric }) => {
          const deltaBadgeClass =
            metric.isImprovement === true
              ? "rw-badge rw-badge-good"
              : metric.isImprovement === false
                ? "rw-badge rw-badge-danger"
                : "rw-badge rw-badge-neutral";
          return (
            <article
              key={key}
              className="rw-kpi-card"
              data-testid={`kpi-card-${key}`}
            >
              <div className="rw-kpi-top">
                <span className="rw-kpi-label">{metric.label}</span>
                <span className={deltaBadgeClass}>
                  {formatKpiDelta(metric)}
                </span>
              </div>
              <div className="rw-kpi-value">{formatKpiValue(metric)}</div>
              <SparklineSvg
                points={metric.weeklySparkline}
                isImprovement={metric.isImprovement}
                label={metric.label}
              />
              <div className="rw-kpi-foot">
                <span>{key === "firstPassYield" ? "已覆核首次提交" : "樣本"} n={metric.sampleSize}</span>
                <span>另列近 {metric.weeklySparkline.length} 週走勢</span>
              </div>
            </article>
          );
        })}
      </div>

      {/* Weekly Plain-Language Insights (up to 3) */}
      <div className="rw-card" data-testid="overview-weekly-insights">
        <div className="rw-card-head">
          <div>
            <h3>所選日期摘要</h3>
            <p className="rw-muted">
              期間：{data.rangeFrom} 至 {data.rangeTo} · 均按真實自然經過時長統計
            </p>
          </div>
          <div className="rw-overview-actions">
            <span className="rw-badge rw-badge-info">共 {Math.min(data.weeklyInsights.length, 3)} 條洞察</span>
            <button type="button" className="rw-btn-ghost" data-testid="overview-weekly-csv"
              onClick={() => downloadBlob(new Blob([weeklyOverviewCsv(data)], { type: "text/csv;charset=utf-8" }),
                `research-weekly-${data.rangeFrom}-${data.rangeTo}.csv`)}>
              匯出趨勢 CSV
            </button>
          </div>
        </div>

        {data.weeklyInsights.length === 0 ? (
          <p className="rw-muted">本期暫無顯著異常或結構化發現。</p>
        ) : (
          <div className="rw-insight-grid">
            {data.weeklyInsights.slice(0, 3).map((insight) => (
              <article
                key={insight.id}
                className="rw-insight-card"
                data-testid={`insight-card-${insight.id}`}
              >
                <div className="rw-insight-head">
                  <span
                    className={`rw-badge rw-badge-${insight.evidenceLevel}`}
                  >
                    {EVIDENCE_LABEL[insight.evidenceLevel]}
                  </span>
                  <span className="rw-muted">n={insight.sampleSize}</span>
                </div>
                <h4>{insight.headline}</h4>
                <p>{insight.plainDetail}</p>
                {onNavigateTab && (
                  <button
                    type="button"
                    className="rw-btn-ghost"
                    onClick={() => onNavigateTab(insight.targetTab)}
                    data-testid={`insight-jump-${insight.targetTab}`}
                  >
                    {TARGET_TAB_LABEL[insight.targetTab]}
                  </button>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
