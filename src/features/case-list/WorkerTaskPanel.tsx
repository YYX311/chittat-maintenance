import React from "react";
import type { WorkspaceCaseSummary } from "../../api/v1/types";
import type { UiLang } from "../handover-ball/ballState";
import { HandoverBallBadge } from "../handover-ball/HandoverBallBadge";
import {
  CaseListEmptyState,
  CaseListErrorState,
  CaseListLoadingState,
  type CaseViewErrorLike,
} from "./CaseStateViews";
import { splitWorkerCases } from "./sorting";

export interface WorkerTaskPanelProps {
  isLoading?: boolean;
  error?: CaseViewErrorLike;
  onRetry?: () => void;
  cases: readonly WorkspaceCaseSummary[];
  onOpenCase: (item: WorkspaceCaseSummary) => void;
  onCreateCase?: () => void;
  lang?: UiLang;
}

function pickText(lang: UiLang, hk: string, cn: string, en: string): string {
  if (lang === "en") return en;
  if (lang === "zh-CN") return cn;
  return hk;
}

export function WorkerTaskPanel({
  isLoading = false,
  error = null,
  onRetry,
  cases,
  onOpenCase,
  onCreateCase,
  lang = "zh-HK",
}: WorkerTaskPanelProps) {
  if (isLoading) {
    return <CaseListLoadingState lang={lang} rows={3} />;
  }

  if (error) {
    return <CaseListErrorState error={error} lang={lang} onRetry={onRetry} />;
  }

  const { needsInfo, inProgressAndCompleted } = splitWorkerCases(cases);
  const hasAny = needsInfo.length > 0 || inProgressAndCompleted.length > 0;

  if (!hasAny) {
    return (
      <CaseListEmptyState
        title={pickText(
          lang,
          "目前沒有進行中的任務",
          "目前没有进行中的任务",
          "No active tasks yet",
        )}
        description={pickText(
          lang,
          "完成現場工作後，按「新增現場記錄」開始填報。",
          "完成现场工作后，按「新增现场记录」开始填报。",
          "After site work, choose New site report to get started.",
        )}
        actionLabel={
          onCreateCase
            ? pickText(lang, "＋ 新增現場記錄", "＋ 新增现场记录", "+ New site report")
            : undefined
        }
        onAction={onCreateCase}
      />
    );
  }

  const renderCard = (item: WorkspaceCaseSummary, isNeedsInfo: boolean) => {
    const locationText = [
      item.address || pickText(lang, "現場記錄", "现场记录", "Site report"),
      item.customer || "—",
    ].join(" · ");

    const hasRow3 =
      (isNeedsInfo && item.unresolvedFeedbackCount > 0) ||
      (!isNeedsInfo && item.ballState.ballOwnerRole === "office");

    return (
      <article
        className="ux-task-wrap case-card-shell"
        key={item.id}
        data-case-id={item.id}
      >
        <button
          type="button"
          className={`ux-note-card case-card-3row${isNeedsInfo ? " needs-info-card" : ""}`}
          onClick={() => onOpenCase(item)}
        >
          <div className="case-card-row-1">
            <span className="case-card-service-no case-tabular-num">
              {item.serviceNo || item.entryNo || "—"}
            </span>
            <HandoverBallBadge
              ballState={item.ballState}
              lang={lang}
              compact
            />
          </div>

          <div className="case-card-row-2" title={locationText}>
            {locationText}
          </div>

          {hasRow3 && (
            <div className="case-card-row-3">
              {isNeedsInfo && item.unresolvedFeedbackCount > 0 && (
                <span className="worker-feedback-count-pill">
                  {pickText(
                    lang,
                    `待改欄位：${item.unresolvedFeedbackCount} 項`,
                    `待改字段：${item.unresolvedFeedbackCount} 项`,
                    `${item.unresolvedFeedbackCount} field(s) to fix`,
                  )}
                </span>
              )}
              {!isNeedsInfo && item.ballState.ballOwnerRole === "office" && (
                <span className="worker-office-review-note">
                  {pickText(
                    lang,
                    "維修部覆核中 · 暫無需操作",
                    "维修部复核中 · 暂无需操作",
                    "Office reviewing · No action needed",
                  )}
                </span>
              )}
            </div>
          )}
        </button>
      </article>
    );
  };

  return (
    <div className="v1-worker-task-panel" data-ui-state="success">
      {needsInfo.length > 0 && (
        <section
          className="worker-task-group"
          data-worker-section="needsInfo"
          aria-label={pickText(lang, "需您補交", "需您补交", "Needs your revision")}
        >
          <h2 className="worker-group-title">
            {pickText(lang, "需您補交", "需您补交", "Needs your revision")}{" "}
            <span>{needsInfo.length}</span>
          </h2>
          <div className="ux-task-grid">
            {needsInfo.map((item) => renderCard(item, true))}
          </div>
        </section>
      )}

      {inProgressAndCompleted.length > 0 && (
        <section
          className="worker-task-group"
          data-worker-section="inProgressAndCompleted"
          aria-label={pickText(
            lang,
            "處理中與已完成",
            "处理中与已完成",
            "In progress and completed",
          )}
        >
          <h2 className="worker-group-title">
            {pickText(
              lang,
              "處理中與已完成",
              "处理中与已完成",
              "In progress and completed",
            )}{" "}
            <span>{inProgressAndCompleted.length}</span>
          </h2>
          <div className="ux-task-grid">
            {inProgressAndCompleted.map((item) => renderCard(item, false))}
          </div>
        </section>
      )}
    </div>
  );
}

export default WorkerTaskPanel;
