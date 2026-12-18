import React from "react";
import type { BallState } from "../../api/v1/types";
import {
  ballToneClass,
  formatWaitingMinutes,
  type UiLang,
} from "./ballState";

export interface HandoverBallBadgeProps {
  ballState: BallState;
  caseTone?: string;
  viewerRole?: "worker" | "office";
  lang?: UiLang;
  compact?: boolean;
  showOwnerDetails?: boolean;
  showNextAction?: boolean;
  className?: string;
}

function ownerPrefix(ballState: BallState, lang: UiLang, showName: boolean): string {
  if (ballState.ballOwnerRole === "none") {
    if (lang === "en") return "Documents issued";
    return lang === "zh-CN" ? "已完成单据签发" : "已完成單據簽發";
  }

  if (ballState.ballOwnerRole === "worker") {
    const name = showName ? ballState.ballOwnerName?.trim() : undefined;
    if (lang === "en") return name ? `With worker · ${name}` : "With worker";
    const base = lang === "zh-CN" ? "待师傅处理" : "待師傅處理";
    return name ? `${base} · ${name}` : base;
  }

  const officeName = showName ? ballState.ballOwnerName?.trim() : undefined;
  if (lang === "en") {
    return officeName ? `With office · ${officeName}` : "With office";
  }
  const base = lang === "zh-CN" ? "维修部处理中" : "維修部處理中";
  return officeName && officeName !== "維修部" && officeName !== "维修部"
    ? `${base} · ${officeName}`
    : base;
}

function waitingLabel(minutes: number, lang: UiLang): string {
  const formatted = formatWaitingMinutes(minutes, lang);
  if (lang === "en") return `Waiting ${formatted}`;
  return lang === "zh-CN" ? `已停留 ${formatted}` : `已停留 ${formatted}`;
}

function actionStatus(ballState: BallState, lang: UiLang, viewerRole?: "worker" | "office"): string {
  const label = (hk: string, cn: string, en: string) => lang === "en" ? en : lang === "zh-CN" ? cn : hk;
  switch (ballState.nextActionCode) {
    case "fixReturnedFields":
      return viewerRole === "worker"
        ? label("請修改後補交", "请修改后补交", "Revise and resubmit")
        : label("已退回 · 待師傅補交", "已退回 · 待师傅补交", "Returned · awaiting resubmission");
    case "reviewCase":
      return label("待維修部覆核", "待维修部复核", "Awaiting office review");
    case "confirmOrReturn":
      return label("維修部處理中", "维修部处理中", "Office processing");
    case "issueDocuments":
      return label("已確認 · 待出單", "已确认 · 待出单", "Confirmed · awaiting documents");
    case "completeAndSubmit":
      return label("草稿 · 未提交", "草稿 · 未提交", "Draft · not submitted");
    case "none":
      return label("已簽發", "已签发", "Issued");
  }
}

export function HandoverBallBadge({
  ballState,
  viewerRole,
  caseTone,
  lang = "zh-HK",
  compact = false,
  showOwnerDetails = true,
  showNextAction = false,
  className = "",
}: HandoverBallBadgeProps) {
  const tone = ballToneClass(ballState.ballOwnerRole);
  const isCompleted = ballState.ballOwnerRole === "none";
  const status = caseTone === "resubmitted" ? (lang === "en" ? "Resubmitted for review" : lang === "zh-CN" ? "已补交 · 待复核" : "已補交 · 待覆核") : actionStatus(ballState, lang, viewerRole);
  const ownerText = ownerPrefix(ballState, lang, showOwnerDetails);
  const durationText = isCompleted
    ? ""
    : waitingLabel(ballState.waitingMinutes, lang);

  const fullDescription = [...new Set([status, ownerText])].join(" · ") +
    `${durationText ? ` · ${durationText}` : ""} — ${ballState.nextActionLabel}`;

  return (
    <span
      className={`handover-ball-badge ${tone}${compact ? " is-compact" : ""}${className ? ` ${className}` : ""}`}
      data-case-tone={caseTone}
      data-ball-owner-role={ballState.ballOwnerRole}
      data-next-action-code={ballState.nextActionCode}
      title={fullDescription}
      aria-label={fullDescription}
    >
      <span className="handover-ball-dot" aria-hidden="true" />
      <span className="handover-ball-short" aria-hidden="true">
        {status}
      </span>
      <span className="handover-ball-main">
        <span className="handover-ball-owner">{status}</span>
        {showNextAction && showOwnerDetails && !isCompleted && (
          <span className="handover-ball-wait" data-waiting-minutes={ballState.waitingMinutes}>
            {durationText}
          </span>
        )}
      </span>
      {showNextAction && !isCompleted && (
        <span className="handover-ball-next">{ballState.nextActionLabel}</span>
      )}
    </span>
  );
}

export default HandoverBallBadge;
