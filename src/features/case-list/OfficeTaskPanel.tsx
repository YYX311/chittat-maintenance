import React from "react";
import type {
  CaseStatus,
  WorkspaceCaseSummary,
  WorkspaceStatusFilter,
  WorkspaceSummaryCounts,
} from "../../api/v1/types";
import type { UiLang } from "../handover-ball/ballState";
import { HandoverBallBadge } from "../handover-ball/HandoverBallBadge";
import {
  CaseListEmptyState,
  CaseListErrorState,
  CaseListLoadingState,
  type CaseViewErrorLike,
} from "./CaseStateViews";
import { sortOfficeCases } from "./sorting";

interface OfficeDraftBulkActionsProps {
  selectedCount: number;
  allSelected: boolean;
  t: (hk: string, en: string) => string;
  onToggleAll: () => void;
  onDelete: () => void;
}

export function OfficeDraftBulkActions({ selectedCount, allSelected, t, onToggleAll, onDelete }: OfficeDraftBulkActionsProps) {
  if (selectedCount === 0) return null;
  return (
    <div className="ux-actions task-bulk-actions office-bulk-toolbar" data-testid="office-bulk-toolbar">
      <button type="button" className="ux-btn" onClick={onToggleAll}>
        {allSelected ? t("取消全選", "Deselect all") : t("全選可刪除任務", "Select all deletable tasks")}
      </button>
      <button type="button" className="ux-btn danger-text" onClick={onDelete}>
        {t("刪除所選任務", "Delete selected tasks")} ({selectedCount})
      </button>
    </div>
  );
}

export interface OfficeSummaryCardDef {
  key: keyof Pick<
    WorkspaceSummaryCounts,
    "submitted" | "revision" | "draft" | "needsInfo"
  >;
  titleHk: string;
  titleCn: string;
  titleEn: string;
  descHk: string;
  descCn: string;
  descEn: string;
}

export const OFFICE_SUMMARY_CARDS: readonly OfficeSummaryCardDef[] = [
  {
    key: "submitted",
    titleHk: "待覆核",
    titleCn: "待复核",
    titleEn: "To review",
    descHk: "維修人員已提交，請先處理",
    descCn: "维修人员已提交，请先处理",
    descEn: "Submitted by workers — handle first",
  },
  {
    key: "revision",
    titleHk: "修改中",
    titleCn: "修改中",
    titleEn: "In revision",
    descHk: "已確認後重開，需重新確認",
    descCn: "已确认后重开，需重新确认",
    descEn: "Reopened after confirmation — reconfirm",
  },
  {
    key: "draft",
    titleHk: "草稿",
    titleCn: "草稿",
    titleEn: "Drafts",
    descHk: "維修部自建，尚未填妥",
    descCn: "维修部自建，尚未填妥",
    descEn: "Office-created, incomplete",
  },
  {
    key: "needsInfo",
    titleHk: "待維修人員回覆",
    titleCn: "待维修人员回复",
    titleEn: "Awaiting worker",
    descHk: "已退回，等待補交",
    descCn: "已退回，等待补交",
    descEn: "Returned, awaiting resubmission",
  },
];

export interface OfficeTaskPanelProps {
  isLoading?: boolean;
  error?: CaseViewErrorLike;
  onRetry?: () => void;
  summaryCounts: WorkspaceSummaryCounts;
  cases: readonly WorkspaceCaseSummary[];
  activeStatusFilter: WorkspaceStatusFilter | "pending";
  onSelectStatus: (nextStatus: WorkspaceStatusFilter | "pending") => void;
  onOpenCase: (item: WorkspaceCaseSummary) => void;
  onCreateCase?: () => void;
  lang?: UiLang;
}

function pickText(lang: UiLang, hk: string, cn: string, en: string): string {
  if (lang === "en") return en;
  if (lang === "zh-CN") return cn;
  return hk;
}

function formatStatusLabel(status: CaseStatus, lang: UiLang): string {
  const labels: Record<CaseStatus, [string, string, string]> = {
    editing: ["未提交", "未提交", "Not submitted"],
    submitted: ["待處理", "待处理", "To process"],
    needsInfo: ["待維修人員確認", "待维修人员确认", "Awaiting worker"],
    draft: ["草稿 · 未完成", "草稿 · 未完成", "Draft · Incomplete"],
    revision: ["修改中", "修改中", "In revision"],
    approved: ["已確認 · 待簽發", "已确认 · 待签发", "Confirmed · Pending issue"],
    issued: ["已簽發", "已签发", "Issued"],
  };
  return pickText(lang, ...labels[status]);
}

export function OfficeTaskPanel({
  isLoading = false,
  error = null,
  onRetry,
  summaryCounts,
  cases,
  activeStatusFilter,
  onSelectStatus,
  onOpenCase,
  onCreateCase,
  lang = "zh-HK",
}: OfficeTaskPanelProps) {
  const filteredCases = cases.filter((item) => {
    if (activeStatusFilter === "all") return true;
    if (activeStatusFilter === "pending") {
      return ["submitted", "revision", "draft", "needsInfo"].includes(
        item.status,
      );
    }
    return item.status === activeStatusFilter;
  });

  const sortedCases = sortOfficeCases(filteredCases);

  return (
    <section
      className="v1-office-task-panel"
      aria-label={pickText(lang, "維修部任務隊列", "维修部任务队列", "Office task queue")}
    >
      <div
        className="office-queue"
        role="group"
        aria-label={pickText(lang, "工作隊列", "工作队列", "Work queues")}
      >
        {OFFICE_SUMMARY_CARDS.map((card) => {
          const active = activeStatusFilter === card.key;
          const desc = pickText(lang, card.descHk, card.descCn, card.descEn);
          return (
            <button
              type="button"
              key={card.key}
              className={`queue-card queue-${card.key}${active ? " active" : ""}`}
              aria-pressed={active}
              data-summary-card={card.key}
              title={desc}
              onClick={() => onSelectStatus(active ? "pending" : card.key)}
            >
              <strong className="case-tabular-num">{summaryCounts[card.key]}</strong>
              <b>{pickText(lang, card.titleHk, card.titleCn, card.titleEn)}</b>
              <small className="case-sr-only">{desc}</small>
            </button>
          );
        })}
      </div>

      {isLoading ? (
        <CaseListLoadingState lang={lang} rows={4} />
      ) : error ? (
        <CaseListErrorState error={error} lang={lang} onRetry={onRetry} />
      ) : !sortedCases.length ? (
        <CaseListEmptyState
          title={pickText(
            lang,
            "目前沒有符合條件的任務",
            "目前没有符合条件的任务",
            "No matching tasks",
          )}
          description={pickText(
            lang,
            "切換上方狀態卡或建立新任務以開始處理。",
            "切换上方状态卡或建立新任务以开始处理。",
            "Switch a queue filter above or create a new task.",
          )}
          actionLabel={
            onCreateCase
              ? pickText(lang, "＋ 建立任務", "＋ 建立任务", "+ Create task")
              : undefined
          }
          onAction={onCreateCase}
        />
      ) : (
        <div className="ux-grid-scroll office-case-list-wrap" data-ui-state="success">
          <div className="office-case-cards" role="list">
            {sortedCases.map((item) => {
              const customerLocation = [item.customer || "—", item.address || "—"].join(" · ");
              const hasExceptionTag =
                item.status === "needsInfo" ||
                item.status === "revision" ||
                item.unresolvedFeedbackCount > 0;
              return (
                <article
                  key={item.id}
                  role="listitem"
                  className="case-card-shell"
                  data-case-id={item.id}
                >
                  <button
                    type="button"
                    className={`case-card-3row office-case-card${item.status === "needsInfo" ? " needs-info-card" : ""}`}
                    onClick={() => onOpenCase(item)}
                  >
                    <div className="case-card-row-1">
                      <span className="case-card-service-no">
                        {item.serviceNo || item.entryNo || "—"}
                      </span>
                      <HandoverBallBadge
                        ballState={item.ballState}
                        lang={lang}
                        compact
                      />
                    </div>
                    <div className="case-card-row-2" title={customerLocation}>
                      {customerLocation}
                    </div>
                    {hasExceptionTag && (
                      <div className="case-card-row-3">
                        <span className={`source-tag source-${item.source}`}>
                          {formatStatusLabel(item.status, lang)}
                        </span>
                        {item.unresolvedFeedbackCount > 0 && (
                          <span className="worker-feedback-count-pill">
                            {pickText(
                              lang,
                              `待改欄位：${item.unresolvedFeedbackCount} 項`,
                              `待改字段：${item.unresolvedFeedbackCount} 项`,
                              `${item.unresolvedFeedbackCount} field(s) to fix`,
                            )}
                          </span>
                        )}
                      </div>
                    )}
                  </button>
                </article>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

export default OfficeTaskPanel;
