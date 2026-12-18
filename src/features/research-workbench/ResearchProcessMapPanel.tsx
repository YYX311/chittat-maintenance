"use client";

import React, { useMemo, useState } from "react";
import { useDrawerFocus } from "../useDrawerFocus";
import type {
  DfgEdgeV1,
  DfgNodeV1,
  ResearchProcessMapV1Response,
  SpcControlChartV1,
  SurvivalCurveV1,
} from "../../api/v1/types";
import type { ResearchPanelErrorInfo } from "./ResearchOverviewPanel";

export interface ResearchProcessMapPanelProps {
  data?: ResearchProcessMapV1Response | null;
  isLoading?: boolean;
  error?: ResearchPanelErrorInfo | null;
  onRetry?: () => void;
  initialSelectedEdgeId?: string | null;
}

const NODE_COORDS: Record<string, { x: number; y: number }> = {
  fieldFill: { x: 90, y: 120 },
  submitted: { x: 300, y: 120 },
  returned: { x: 300, y: 270 },
  confirmed: { x: 520, y: 120 },
  issued: { x: 740, y: 120 },
};

const NODE_W = 148;
const NODE_H = 70;

function getNodePosition(node: DfgNodeV1, index: number): { x: number; y: number } {
  if (NODE_COORDS[node.nodeId]) return NODE_COORDS[node.nodeId];
  return { x: 90 + index * 170, y: 120 };
}

function buildEdgePath(
  source: { x: number; y: number },
  target: { x: number; y: number },
  isReturnLoop: boolean,
): { d: string; labelX: number; labelY: number } {
  const sx = source.x;
  const sy = source.y;
  const tx = target.x;
  const ty = target.y;

  // Vertical return loop (submitted <-> returned)
  if (Math.abs(sx - tx) < 10) {
    if (ty > sy) {
      // submitted -> returned (curve left)
      const x1 = sx - 32;
      const y1 = sy + NODE_H / 2;
      const x2 = tx - 32;
      const y2 = ty - NODE_H / 2;
      const cx = sx - 96;
      const cy = (y1 + y2) / 2;
      return {
        d: `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`,
        labelX: cx - 10,
        labelY: cy,
      };
    }
    // returned -> submitted (curve right)
    const x1 = sx + 32;
    const y1 = sy - NODE_H / 2;
    const x2 = tx + 32;
    const y2 = ty + NODE_H / 2;
    const cx = sx + 96;
    const cy = (y1 + y2) / 2;
    return {
      d: `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`,
      labelX: cx + 10,
      labelY: cy,
    };
  }

  // Horizontal forward edge
  const startX = tx > sx ? sx + NODE_W / 2 : sx - NODE_W / 2;
  const endX = tx > sx ? tx - NODE_W / 2 : tx + NODE_W / 2;
  const midX = (startX + endX) / 2;
  const arcOffset = isReturnLoop ? 36 : 0;
  const midY = (sy + ty) / 2 + arcOffset;
  return {
    d:
      arcOffset === 0
        ? `M ${startX} ${sy} L ${endX} ${ty}`
        : `M ${startX} ${sy} Q ${midX} ${midY} ${endX} ${ty}`,
    labelX: midX,
    labelY: midY - 12,
  };
}

function formatDurationMinutes(minutes: number): string {
  if (!Number.isFinite(minutes)) return "—";
  if (minutes >= 120) {
    return `${Math.round(minutes)} 分鐘 (${(minutes / 60).toFixed(1)}h)`;
  }
  return `${Math.round(minutes)} 分鐘`;
}

function SpcControlChartSvg({ chart }: { chart: SpcControlChartV1 }) {
  const points = chart.points;
  if (points.length === 0) {
    return <p className="rw-muted">本期暫無週度 SPC 控制圖數據。</p>;
  }

  const width = 560;
  const height = 240;
  const padL = 48;
  const padR = 20;
  const padT = 22;
  const padB = 42;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const maxY = Math.max(
    0.5,
    chart.centerLine ?? 0,
    ...points.map((p) =>
      Math.max(p.returnRate ?? 0, p.upperControlLimit ?? 0),
    ),
  );
  const yCeiling = Math.min(1, Math.ceil(maxY * 10) / 10 + 0.05);

  const xAt = (i: number) =>
    points.length === 1
      ? padL + innerW / 2
      : padL + (i / (points.length - 1)) * innerW;
  const yAt = (v: number) => padT + innerH - (v / yCeiling) * innerH;

  const validRates = points
    .map((p, i) => ({ p, i }))
    .filter((entry) => entry.p.returnRate !== null);
  const ratePolyline = validRates
    .map(({ p, i }) => `${xAt(i).toFixed(1)},${yAt(p.returnRate ?? 0).toFixed(1)}`)
    .join(" ");

  const hasExactBinomial = points.some(
    (p) => p.limitMethod === "exactBinomial" || p.lowSampleWarning,
  );
  const outOfControlCount = points.filter((p) => p.outOfControl).length;

  return (
    <div data-testid="spc-p-chart">
      <div className="rw-stat-pills">
        <span className="rw-stat-pill">
          中心線 CL
          <strong>
            {chart.centerLine !== null
              ? `${(chart.centerLine * 100).toFixed(1)}%`
              : "—"}
          </strong>
        </span>
        <span className="rw-stat-pill">
          越限告警
          <strong>{outOfControlCount} 週</strong>
        </span>
        {hasExactBinomial && (
          <span
            className="rw-badge rw-badge-warn"
            data-testid="spc-exact-binomial-badge"
          >
            含低樣本 (n&lt;20) 精確二項虛線控制限
          </span>
        )}
      </div>

      <svg
        className="rw-chart-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={chart.metricName}
      >
        {/* Horizontal grid */}
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
          const val = yCeiling * ratio;
          const y = yAt(val);
          return (
            <g key={ratio}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="#e2ebf6"
                strokeWidth="1"
              />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="11"
                fill="#516884"
              >
                {`${Math.round(val * 100)}%`}
              </text>
            </g>
          );
        })}

        {/* Center Line (CL) */}
        {chart.centerLine !== null && (
          <g data-testid="spc-center-line">
            <line
              x1={padL}
              y1={yAt(chart.centerLine)}
              x2={width - padR}
              y2={yAt(chart.centerLine)}
              stroke="#225da5"
              strokeWidth="1.6"
              strokeDasharray="6 4"
            />
          </g>
        )}

        {/* Per-week UCL / LCL segments (dashed when exactBinomial / lowSampleWarning) */}
        {points.map((pt, i) => {
          const x = xAt(i);
          const halfStep =
            points.length > 1 ? innerW / (points.length - 1) / 2.2 : 24;
          const isDashed =
            pt.limitMethod === "exactBinomial" || pt.lowSampleWarning;
          return (
            <g
              key={pt.weekStart}
              data-limit-method={pt.limitMethod}
              data-low-sample={pt.lowSampleWarning ? "true" : "false"}
            >
              {pt.upperControlLimit !== null && (
                <line
                  x1={Math.max(padL, x - halfStep)}
                  y1={yAt(pt.upperControlLimit)}
                  x2={Math.min(width - padR, x + halfStep)}
                  y2={yAt(pt.upperControlLimit)}
                  stroke="#d97706"
                  strokeWidth="1.8"
                  strokeDasharray={isDashed ? "4 3" : undefined}
                />
              )}
              {pt.lowerControlLimit !== null && (
                <line
                  x1={Math.max(padL, x - halfStep)}
                  y1={yAt(pt.lowerControlLimit)}
                  x2={Math.min(width - padR, x + halfStep)}
                  y2={yAt(pt.lowerControlLimit)}
                  stroke="#94a3b8"
                  strokeWidth="1.4"
                  strokeDasharray={isDashed ? "4 3" : undefined}
                />
              )}
              <text
                x={x}
                y={height - 14}
                textAnchor="middle"
                fontSize="10.5"
                fill="#516884"
              >
                {pt.weekStart.slice(5)}
              </text>
            </g>
          );
        })}

        {/* Return rate polyline */}
        {ratePolyline && (
          <polyline
            fill="none"
            stroke="#163252"
            strokeWidth="2.2"
            points={ratePolyline}
          />
        )}

        {/* Data points */}
        {validRates.map(({ p, i }) => {
          const cx = xAt(i);
          const cy = yAt(p.returnRate ?? 0);
          return (
            <g key={`pt-${p.weekStart}`}>
              <circle
                cx={cx}
                cy={cy}
                r={p.outOfControl ? 5.5 : 4}
                fill={p.outOfControl ? "#dc2626" : "#163252"}
                stroke="#ffffff"
                strokeWidth="1.8"
                data-out-of-control={p.outOfControl ? "true" : "false"}
              >
                <title>
                  {`${p.weekStart}: 退回 ${p.returnedCount}/${p.totalSubmissions} (${((p.returnRate ?? 0) * 100).toFixed(1)}%)` +
                    (p.outOfControl ? " [越限]" : "")}
                </title>
              </circle>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function SurvivalCurveSvg({ curve }: { curve: SurvivalCurveV1 }) {
  const steps = curve.steps;
  if (steps.length === 0) {
    return <p className="rw-muted">本期暫無交接週期生存曲線數據。</p>;
  }

  const width = 560;
  const height = 240;
  const padL = 48;
  const padR = 20;
  const padT = 22;
  const padB = 42;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const maxHours = Math.max(
    4,
    ...steps.map((s) => s.elapsedHours),
  );
  const xAt = (h: number) => padL + (h / maxHours) * innerW;
  const yAt = (prob: number) => padT + innerH - prob * innerH;

  // Step path: horizontal then vertical drop
  let stepPath = "";
  steps.forEach((step, idx) => {
    const x = xAt(step.elapsedHours);
    const y = yAt(step.unconfirmedProbability);
    if (idx === 0) {
      stepPath = `M ${x.toFixed(1)} ${y.toFixed(1)}`;
    } else {
      const prevY = yAt(steps[idx - 1].unconfirmedProbability);
      stepPath += ` L ${x.toFixed(1)} ${prevY.toFixed(1)} L ${x.toFixed(1)} ${y.toFixed(1)}`;
    }
  });

  const censoredSteps = steps.filter((s) => s.censoredAtStepCount > 0);

  return (
    <div data-testid="km-survival-curve">
      <div className="rw-stat-pills">
        <span className="rw-stat-pill">
          已提交總單數<strong>{curve.totalSubmittedCases}</strong>
        </span>
        <span className="rw-stat-pill">
          已確認事件<strong>{curve.confirmedEventCount}</strong>
        </span>
        <span className="rw-stat-pill">
          右刪失（未確認）<strong>{curve.rightCensoredCount}</strong>
        </span>
        <span className="rw-stat-pill">
          中位確認時數
          <strong>
            {curve.medianSurvivalHours !== null
              ? `${curve.medianSurvivalHours.toFixed(2)}h`
              : "未達 50%"}
          </strong>
        </span>
      </div>

      <svg
        className="rw-chart-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="交接週期 Kaplan-Meier 生存曲線"
      >
        {/* Grid lines */}
        {[0, 0.25, 0.5, 0.75, 1].map((prob) => {
          const y = yAt(prob);
          return (
            <g key={prob}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke={prob === 0.5 ? "#93c5fd" : "#e2ebf6"}
                strokeWidth="1"
                strokeDasharray={prob === 0.5 ? "5 4" : undefined}
              />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="11"
                fill="#516884"
              >
                {`${Math.round(prob * 100)}%`}
              </text>
            </g>
          );
        })}

        {/* X axis ticks */}
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
          const h = maxHours * ratio;
          const x = xAt(h);
          return (
            <text
              key={ratio}
              x={x}
              y={height - 14}
              textAnchor="middle"
              fontSize="10.5"
              fill="#516884"
            >
              {`${h.toFixed(1)}h`}
            </text>
          );
        })}

        {/* KM Step Curve */}
        <path
          d={stepPath}
          fill="none"
          stroke="#225da5"
          strokeWidth="2.4"
          data-testid="km-step-path"
        />

        {/* Right-censored tick marks (+) */}
        {censoredSteps.map((step) => {
          const cx = xAt(step.elapsedHours);
          const cy = yAt(step.unconfirmedProbability);
          return (
            <g
              key={`censor-${step.elapsedHours}`}
              data-testid="km-censored-tick"
              data-censored-count={step.censoredAtStepCount}
            >
              <line
                x1={cx - 5}
                y1={cy}
                x2={cx + 5}
                y2={cy}
                stroke="#d97706"
                strokeWidth="2.2"
              />
              <line
                x1={cx}
                y1={cy - 5}
                x2={cx}
                y2={cy + 5}
                stroke="#d97706"
                strokeWidth="2.2"
              />
              <title>{`${step.elapsedHours}h 處有 ${step.censoredAtStepCount} 筆右刪失（尚未確認）樣本`}</title>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function ResearchProcessMapPanel({
  data,
  isLoading = false,
  error = null,
  onRetry,
  initialSelectedEdgeId = null,
}: ResearchProcessMapPanelProps) {
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(
    initialSelectedEdgeId,
  );

  const nodeMap = useMemo(() => {
    const map = new Map<string, { node: DfgNodeV1; pos: { x: number; y: number } }>();
    if (!data) return map;
    data.dfgNodes.forEach((node, idx) => {
      map.set(node.nodeId, { node, pos: getNodePosition(node, idx) });
    });
    return map;
  }, [data]);

  const selectedEdge: DfgEdgeV1 | null = useMemo(() => {
    if (!data || !selectedEdgeId) return null;
    return data.dfgEdges.find((e) => e.edgeId === selectedEdgeId) ?? null;
  }, [data, selectedEdgeId]);
  const edgeDrawer = useDrawerFocus(Boolean(selectedEdge), () => setSelectedEdgeId(null));

  if (isLoading) {
    return (
      <section
        className="rw-state-card"
        data-testid="research-process-map-panel"
        data-ui-state="loading"
        aria-busy="true"
      >
        <p role="status">正在繪製直接跟隨流程地圖（DFG）與 SPC 控制圖…</p>
      </section>
    );
  }

  if (error) {
    return (
      <section
        className="rw-state-card rw-state-error"
        data-testid="research-process-map-panel"
        data-ui-state="error"
        role="alert"
      >
        <span className="rw-error-code">
          {error.errorCode || "PROCESS_MAP_LOAD_FAILED"}
        </span>
        <p>{error.message}</p>
        {onRetry && (
          <button
            type="button"
            className="rw-btn-primary"
            onClick={onRetry}
            data-testid="process-map-retry-btn"
          >
            重新載入流程地圖
          </button>
        )}
      </section>
    );
  }

  const isEmpty =
    !data || (data.dfgNodes.length === 0 && data.dfgEdges.length === 0);

  if (isEmpty) {
    return (
      <section
        className="rw-state-card"
        data-testid="research-process-map-panel"
        data-ui-state="empty"
      >
        <h3>所選期間暫無流程流轉紀錄</h3>
        <p className="rw-muted">
          請選擇包含已提交服務單的日期範圍後再檢視流程地圖與控制圖。
        </p>
      </section>
    );
  }

  return (
    <section
      className="rw-panel"
      data-testid="research-process-map-panel"
      data-ui-state="success"
    >
      {/* DFG Directly-Follows Graph Card */}
      <div className="rw-card">
        <div className="rw-card-head">
          <div>
            <h3>直接跟隨流程地圖（DFG）</h3>
            <p className="rw-muted">
              點擊任一條有向邊可展開鑽取抽屜，檢視 Top 3 退回原因、高頻問題欄位與化名案件編號。
            </p>
          </div>
          <div className="rw-dfg-legend">
            <span>
              <i className="rw-legend-dot" style={{ background: "#225da5" }} />
              一般流轉
            </span>
            <span>
              <i className="rw-legend-dot" style={{ background: "#d97706" }} />
              最慢瓶頸邊
            </span>
            <span>
              <i className="rw-legend-dot" style={{ background: "#dc2626" }} />
              退回補交回路
            </span>
          </div>
        </div>

        <div className="rw-dfg-layout">
          <div className="rw-dfg-canvas-wrap">
            <svg
              className="rw-dfg-svg"
              viewBox="0 0 840 340"
              role="img"
              aria-label="直接跟隨流程地圖"
              data-testid="dfg-svg"
            >
              <defs>
                <marker
                  id="rw-arrow-normal"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#225da5" />
                </marker>
                <marker
                  id="rw-arrow-bottleneck"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#d97706" />
                </marker>
                <marker
                  id="rw-arrow-return"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#dc2626" />
                </marker>
              </defs>

              {/* Edges */}
              {data.dfgEdges.map((edge) => {
                const src = nodeMap.get(edge.sourceNodeId);
                const tgt = nodeMap.get(edge.targetNodeId);
                if (!src || !tgt) return null;
                const geom = buildEdgePath(src.pos, tgt.pos, edge.isReturnLoop);
                const stroke = edge.isReturnLoop
                  ? "#dc2626"
                  : edge.isBottleneck
                    ? "#d97706"
                    : "#225da5";
                const markerEnd = edge.isReturnLoop
                  ? "url(#rw-arrow-return)"
                  : edge.isBottleneck
                    ? "url(#rw-arrow-bottleneck)"
                    : "url(#rw-arrow-normal)";
                const isSelected = selectedEdgeId === edge.edgeId;

                return (
                  <g
                    key={edge.edgeId}
                    className="rw-dfg-edge-group"
                    style={{"--rw-edge-focus-width": isSelected ? 6 : edge.isBottleneck || edge.isReturnLoop ? 5 : 4.2} as React.CSSProperties}
                    role="button"
                    tabIndex={0}
                    aria-expanded={isSelected}
                    aria-label={`流程邊 ${edge.edgeId}，流轉 ${edge.transitionCount} 次，中位耗時 ${Math.round(edge.medianMinutes)} 分鐘`}
                    data-testid={`dfg-edge-${edge.edgeId}`}
                    data-bottleneck={edge.isBottleneck ? "true" : "false"}
                    data-return-loop={edge.isReturnLoop ? "true" : "false"}
                    onClick={() => setSelectedEdgeId(edge.edgeId)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedEdgeId(edge.edgeId);
                      }
                    }}
                  >
                    {/* Wider transparent hit target */}
                    <path d={geom.d} fill="none" stroke="transparent" strokeWidth="16" />
                    <path
                      className="rw-dfg-edge-stroke"
                      d={geom.d}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={isSelected ? 4 : edge.isBottleneck || edge.isReturnLoop ? 3 : 2.2}
                      strokeDasharray={edge.isReturnLoop ? "6 3" : undefined}
                      markerEnd={markerEnd}
                    />
                    <rect
                      x={geom.labelX - 54}
                      y={geom.labelY - 14}
                      width={108}
                      height={26}
                      rx={8}
                      fill={isSelected ? "#e2efff" : "#ffffff"}
                      stroke={stroke}
                      strokeWidth={isSelected ? 1.8 : 1}
                    />
                    <text
                      x={geom.labelX}
                      y={geom.labelY + 3}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="700"
                      fill={stroke}
                    >
                      {`${edge.transitionCount}次 · ${Math.round(edge.medianMinutes)}m`}
                    </text>
                  </g>
                );
              })}

              {/* Nodes */}
              {data.dfgNodes.map((node, idx) => {
                const pos = getNodePosition(node, idx);
                const x = pos.x - NODE_W / 2;
                const y = pos.y - NODE_H / 2;
                const isReturnedNode = node.nodeId === "returned";
                return (
                  <g
                    key={node.nodeId}
                    data-testid={`dfg-node-${node.nodeId}`}
                  >
                    <rect
                      x={x}
                      y={y}
                      width={NODE_W}
                      height={NODE_H}
                      rx={14}
                      fill={isReturnedNode ? "#fff5f5" : "#ffffff"}
                      stroke={isReturnedNode ? "#f3b4b4" : "#b9d2f2"}
                      strokeWidth="1.8"
                    />
                    <text
                      x={pos.x}
                      y={pos.y - 8}
                      textAnchor="middle"
                      fontSize="13"
                      fontWeight="700"
                      fill="#163252"
                    >
                      {node.label}
                    </text>
                    <text
                      x={pos.x}
                      y={pos.y + 12}
                      textAnchor="middle"
                      fontSize="11.5"
                      fill="#516884"
                    >
                      {`累計 ${node.caseCount} · 停留 ${node.activeStayingCount}`}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Slide-over Edge Detail Drawer */}
          {selectedEdge && (
            <aside
              ref={edgeDrawer}
              role="dialog"
              tabIndex={-1}
              className="rw-edge-drawer"
              data-testid="dfg-edge-drawer"
              aria-label="流程邊鑽取詳情"
            >
              <div className="rw-card-head" style={{ marginBottom: 8 }}>
                <div>
                  <h4 style={{ margin: 0, fontSize: 16 }}>
                    邊詳情：{selectedEdge.edgeId}
                  </h4>
                  <p className="rw-muted">
                    流轉 {selectedEdge.transitionCount} 次 · 中位耗時{" "}
                    {formatDurationMinutes(selectedEdge.medianMinutes)} · P90{" "}
                    {formatDurationMinutes(selectedEdge.p90Minutes)}
                  </p>
                </div>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  {selectedEdge.isBottleneck && (
                    <span className="rw-badge rw-badge-warn">最慢瓶頸邊</span>
                  )}
                  {selectedEdge.isReturnLoop && (
                    <span className="rw-badge rw-badge-danger">退回補交回路</span>
                  )}
                  <button
                    type="button"
                    className="rw-btn-ghost"
                    onClick={() => setSelectedEdgeId(null)}
                    data-testid="dfg-edge-drawer-close"
                  >
                    關閉
                  </button>
                </div>
              </div>

              <div className="rw-drawer-grid">
                <div className="rw-drawer-box">
                  <h5>Top 3 退回原因</h5>
                  {selectedEdge.topReasons.length === 0 ? (
                    <p className="rw-muted">此流轉邊無退回原因紀錄。</p>
                  ) : (
                    <ul className="rw-drawer-list">
                      {selectedEdge.topReasons.slice(0, 3).map((item) => (
                        <li key={item.reasonCode}>
                          <code>{item.reasonCode}</code>
                          <strong>{item.count} 次</strong>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rw-drawer-box">
                  <h5>Top 3 高頻問題欄位</h5>
                  {selectedEdge.topFields.length === 0 ? (
                    <p className="rw-muted">此流轉邊無集中問題欄位。</p>
                  ) : (
                    <ul className="rw-drawer-list">
                      {selectedEdge.topFields.slice(0, 3).map((item) => (
                        <li key={item.fieldKey}>
                          <code>{item.fieldKey}</code>
                          <strong>{item.count} 次</strong>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rw-drawer-box">
                  <h5>化名案件樣本</h5>
                  {selectedEdge.sampleCaseAliases.length === 0 ? (
                    <p className="rw-muted">暫無化名樣本。</p>
                  ) : (
                    <div className="rw-alias-chips">
                      {selectedEdge.sampleCaseAliases.map((alias) => (
                        <span key={alias} className="rw-alias-chip">
                          {alias}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </aside>
          )}
        </div>
      </div>

      {/* Main Process Variants */}
      <div className="rw-card" data-testid="process-variants-card">
        <div className="rw-card-head">
          <div>
            <h3>主流流程變體（Process Variants）</h3>
            <p className="rw-muted">
              依實際事件序列歸納主要流轉路徑，標記符合理想直通路徑之比例。
            </p>
          </div>
        </div>
        {data.variants.length === 0 ? (
          <p className="rw-muted">暫無流程變體統計。</p>
        ) : (
          <div className="rw-variants-list">
            {data.variants.map((variant, idx) => (
              <div
                key={idx}
                className="rw-variant-row"
                data-testid={`variant-row-${idx}`}
              >
                <div className="rw-variant-path">
                  {variant.pathLabels.join(" → ")}
                </div>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <span
                    className={
                      variant.isConformingIdealPath
                        ? "rw-badge rw-badge-good"
                        : "rw-badge rw-badge-neutral"
                    }
                  >
                    {variant.isConformingIdealPath ? "理想直通路徑" : "含退回／分支"}
                  </span>
                  <strong>
                    {variant.caseCount} 單 ({(variant.shareRatio * 100).toFixed(1)}%)
                  </strong>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* SPC p-chart & KM Survival Curve */}
      <div className="rw-two-col">
        <div className="rw-card">
          <div className="rw-card-head">
            <div>
              <h3>{data.spcControlChart.metricName}</h3>
              <p className="rw-muted">
                n &lt; 20 週期自動切換精確二項控制限並以虛線顯示；越限點以紅點標示。
              </p>
            </div>
          </div>
          <SpcControlChartSvg chart={data.spcControlChart} />
        </div>

        <div className="rw-card">
          <div className="rw-card-head">
            <div>
              <h3>交接週期 Kaplan–Meier 生存曲線</h3>
              <p className="rw-muted">
                縱軸為提交後仍未確認比例，橙色「+」標記尚未確認之右刪失案件。
              </p>
            </div>
          </div>
          <SurvivalCurveSvg curve={data.survivalCurve} />
        </div>
      </div>
    </section>
  );
}
