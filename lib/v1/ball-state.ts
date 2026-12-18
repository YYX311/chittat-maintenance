import type { CaseStatusV1 } from "./schemas";

export type BallOwnerRoleV1 = "worker" | "office" | "none";

export type NextActionCodeV1 =
  | "completeAndSubmit"
  | "reviewCase"
  | "confirmOrReturn"
  | "fixReturnedFields"
  | "issueDocuments"
  | "none";

export interface BallStateV1 {
  ballOwnerRole: BallOwnerRoleV1;
  ballOwnerUserId: string | null;
  ballOwnerName: string | null;
  stageLabel: string;
  stageEnteredAt: string;
  waitingMinutes: number;
  nextActionCode: NextActionCodeV1;
  nextActionLabel: string;
}

export interface BallStateSourceRecord {
  status: string;
  source?: string;
  ownerUserId?: string | null;
  createdById?: string | null;
  createdByName?: string | null;
  technician?: string | null;
  lastEditedById?: string | null;
  lastEditedByName?: string | null;
  lastConfirmedById?: string | null;
  lastConfirmedByName?: string | null;
  updatedAt?: string | Date | null;
  createdAt?: string | Date | null;
  unresolvedFeedbackCount?: number;
  submissionRound?: number;
}

function toValidDate(value: string | Date | null | undefined, fallback: Date): Date {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value;
  }
  if (typeof value === "string" && value.trim()) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  return fallback;
}

function nonEmptyOrNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Pure handover ball state calculator.
 * Objective 24/7 elapsed waiting minutes with ZERO SLA thresholds or business-hour clipping.
 */
export function computeBallState(
  record: BallStateSourceRecord,
  stageEnteredAt: string | Date | null | undefined,
  now: Date = new Date(),
): BallStateV1 {
  const status = (record.status || "editing") as CaseStatusV1;
  const enteredDate = toValidDate(
    stageEnteredAt ?? record.updatedAt ?? record.createdAt,
    now,
  );
  const enteredIso = enteredDate.toISOString();
  const waitingMinutes =
    status === "issued"
      ? 0
      : Math.max(0, Math.floor((now.getTime() - enteredDate.getTime()) / 60_000));

  const workerUserId = nonEmptyOrNull(record.ownerUserId) ?? nonEmptyOrNull(record.createdById);
  const workerName = nonEmptyOrNull(record.createdByName) ?? nonEmptyOrNull(record.technician);

  switch (status) {
    case "editing":
      return {
        ballOwnerRole: "worker",
        ballOwnerUserId: workerUserId,
        ballOwnerName: workerName,
        stageLabel: "現場草稿填寫中",
        stageEnteredAt: enteredIso,
        waitingMinutes,
        nextActionCode: "completeAndSubmit",
        nextActionLabel: "請完成現場記錄並提交維修部",
      };
    case "submitted": {
      const isResubmission =
        typeof record.submissionRound === "number" && record.submissionRound > 1;
      return {
        ballOwnerRole: "office",
        ballOwnerUserId: null,
        ballOwnerName: "維修部",
        stageLabel: isResubmission ? "已補交 · 待維修部覆核" : "待維修部覆核",
        stageEnteredAt: enteredIso,
        waitingMinutes,
        nextActionCode: "reviewCase",
        nextActionLabel: isResubmission
          ? "請維修部核對師傅補交內容"
          : "請維修部開啟覆核並確認或退回",
      };
    }
    case "draft": {
      const officeUserId =
        nonEmptyOrNull(record.lastEditedById) ??
        (record.source === "office" ? workerUserId : null);
      const officeName =
        nonEmptyOrNull(record.lastEditedByName) ??
        (record.source === "office" ? nonEmptyOrNull(record.createdByName) : null) ??
        "維修部";
      return {
        ballOwnerRole: "office",
        ballOwnerUserId: officeUserId,
        ballOwnerName: officeName,
        stageLabel: "維修部草稿處理中",
        stageEnteredAt: enteredIso,
        waitingMinutes,
        nextActionCode: "confirmOrReturn",
        nextActionLabel: "請維修部補齊資料並確認出單或退回",
      };
    }
    case "revision": {
      const officeUserId =
        nonEmptyOrNull(record.lastEditedById) ??
        nonEmptyOrNull(record.lastConfirmedById);
      const officeName =
        nonEmptyOrNull(record.lastEditedByName) ??
        nonEmptyOrNull(record.lastConfirmedByName) ??
        "維修部";
      return {
        ballOwnerRole: "office",
        ballOwnerUserId: officeUserId,
        ballOwnerName: officeName,
        stageLabel: "維修部修改中",
        stageEnteredAt: enteredIso,
        waitingMinutes,
        nextActionCode: "confirmOrReturn",
        nextActionLabel: "請維修部完成修訂並重新確認出單",
      };
    }
    case "needsInfo": {
      const unresolvedCount =
        typeof record.unresolvedFeedbackCount === "number" && record.unresolvedFeedbackCount > 0
          ? Math.trunc(record.unresolvedFeedbackCount)
          : 0;
      return {
        ballOwnerRole: "worker",
        ballOwnerUserId: workerUserId,
        ballOwnerName: workerName,
        stageLabel:
          unresolvedCount > 0
            ? `待師傅補充資料（${unresolvedCount} 項）`
            : "待維修人員補交資料",
        stageEnteredAt: enteredIso,
        waitingMinutes,
        nextActionCode: "fixReturnedFields",
        nextActionLabel:
          unresolvedCount > 0
            ? `請按標註修改 ${unresolvedCount} 個欄位並重新提交`
            : "請按退回項目補交並重新提交",
      };
    }
    case "approved": {
      const officeUserId =
        nonEmptyOrNull(record.lastConfirmedById) ??
        nonEmptyOrNull(record.lastEditedById);
      const officeName =
        nonEmptyOrNull(record.lastConfirmedByName) ??
        nonEmptyOrNull(record.lastEditedByName) ??
        "維修部";
      return {
        ballOwnerRole: "office",
        ballOwnerUserId: officeUserId,
        ballOwnerName: officeName,
        stageLabel: "已確認 · 待簽發單據",
        stageEnteredAt: enteredIso,
        waitingMinutes,
        nextActionCode: "issueDocuments",
        nextActionLabel: "請生成正式報價單或發票 PDF",
      };
    }
    case "issued":
    default:
      return {
        ballOwnerRole: "none",
        ballOwnerUserId: null,
        ballOwnerName: null,
        stageLabel: "已完成單據簽發",
        stageEnteredAt: enteredIso,
        waitingMinutes: 0,
        nextActionCode: "none",
        nextActionLabel: "單據已簽發，無需跟進",
      };
  }
}
