import type {
  BallOwnerRole,
  BallState,
  CaseStatus,
  NextActionCode,
} from "../../api/v1/types";

export type UiLang = "zh-HK" | "zh-CN" | "en";

export interface LegacyCaseLike {
  id: string;
  status: string;
  technician?: string;
  createdByName?: string;
  ownerUserId?: string | null;
  stageEnteredAt?: string | null;
  submittedAt?: string | null;
  approvedAt?: string | null;
  issuedAt?: string | null;
  updatedAt?: string | null;
  createdAt?: string | null;
  ballState?: BallState | null;
}

export function formatWaitingMinutes(
  waitingMinutes: number,
  lang: UiLang = "zh-HK",
): string {
  const safe = Number.isFinite(waitingMinutes)
    ? Math.max(0, Math.floor(waitingMinutes))
    : 0;

  if (lang === "en") {
    if (safe < 1) return "< 1 min";
    if (safe < 60) return `${safe} min`;
    const totalHours = Math.floor(safe / 60);
    const remMinutes = safe % 60;
    if (totalHours < 24) {
      return remMinutes > 0
        ? `${totalHours} hr ${remMinutes} min`
        : `${totalHours} hr`;
    }
    const days = Math.floor(totalHours / 24);
    const remHours = totalHours % 24;
    return remHours > 0 ? `${days} d ${remHours} hr` : `${days} d`;
  }

  const isCn = lang === "zh-CN";
  const minUnit = isCn ? "分钟" : "分鐘";
  const hourUnit = isCn ? "小时" : "小時";
  const dayUnit = "天";

  if (safe < 1) return `< 1 ${minUnit}`;
  if (safe < 60) return `${safe} ${minUnit}`;

  const totalHours = Math.floor(safe / 60);
  const remMinutes = safe % 60;
  if (totalHours < 24) {
    return remMinutes > 0
      ? `${totalHours} ${hourUnit} ${remMinutes} ${minUnit}`
      : `${totalHours} ${hourUnit}`;
  }

  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return remHours > 0
    ? `${days} ${dayUnit} ${remHours} ${hourUnit}`
    : `${days} ${dayUnit}`;
}

export function ballToneClass(role: BallOwnerRole): string {
  if (role === "worker") return "ball-role-worker";
  if (role === "office") return "ball-role-office";
  return "ball-role-none";
}

function normalizeStatus(status: string): CaseStatus {
  switch (status) {
    case "editing":
    case "submitted":
    case "needsInfo":
    case "draft":
    case "revision":
    case "approved":
    case "issued":
      return status;
    default:
      return "draft";
  }
}

function resolveStageEnteredAt(record: LegacyCaseLike, nowIso: string): string {
  const candidates = [
    record.stageEnteredAt,
    record.status === "issued" ? record.issuedAt : null,
    record.status === "approved" ? record.approvedAt : null,
    record.status === "submitted" ? record.submittedAt : null,
    record.updatedAt,
    record.createdAt,
  ];
  for (const value of candidates) {
    if (typeof value === "string" && value.trim()) {
      const parsed = Date.parse(value);
      if (!Number.isNaN(parsed)) return new Date(parsed).toISOString();
    }
  }
  return nowIso;
}

/**
 * Fallback helper used ONLY while v1 workspace ballState is not yet available
 * for a legacy record. Always prefer server-provided `ballState` when present.
 */
export function deriveFallbackBallState(
  record: LegacyCaseLike,
  now: Date = new Date(),
): BallState {
  if (record.ballState) return record.ballState;

  const status = normalizeStatus(record.status);
  const nowIso = now.toISOString();
  const stageEnteredAt = resolveStageEnteredAt(record, nowIso);
  const elapsedMs = Math.max(0, now.getTime() - Date.parse(stageEnteredAt));
  const waitingMinutes =
    status === "issued" ? 0 : Math.floor(elapsedMs / 60_000);

  const workerName = record.createdByName?.trim() || record.technician?.trim() || "維修師傅";

  const mapping: Record<
    CaseStatus,
    {
      ballOwnerRole: BallOwnerRole;
      ballOwnerUserId: string | null;
      ballOwnerName: string | null;
      stageLabel: string;
      nextActionCode: NextActionCode;
      nextActionLabel: string;
    }
  > = {
    editing: {
      ballOwnerRole: "worker",
      ballOwnerUserId: record.ownerUserId ?? null,
      ballOwnerName: workerName,
      stageLabel: "現場草稿填寫中",
      nextActionCode: "completeAndSubmit",
      nextActionLabel: "請完成現場記錄並提交維修部",
    },
    submitted: {
      ballOwnerRole: "office",
      ballOwnerUserId: null,
      ballOwnerName: "維修部",
      stageLabel: "待維修部覆核",
      nextActionCode: "reviewCase",
      nextActionLabel: "請維修部開啟覆核並確認或退回",
    },
    needsInfo: {
      ballOwnerRole: "worker",
      ballOwnerUserId: record.ownerUserId ?? null,
      ballOwnerName: workerName,
      stageLabel: "待師傅補交資料",
      nextActionCode: "fixReturnedFields",
      nextActionLabel: "請師傅補充退回欄位後重交",
    },
    draft: {
      ballOwnerRole: "office",
      ballOwnerUserId: null,
      ballOwnerName: "維修部",
      stageLabel: "維修部草稿填寫中",
      nextActionCode: "confirmOrReturn",
      nextActionLabel: "請補齊資料後確認出單",
    },
    revision: {
      ballOwnerRole: "office",
      ballOwnerUserId: null,
      ballOwnerName: "維修部",
      stageLabel: "修改中 · 待重新確認",
      nextActionCode: "confirmOrReturn",
      nextActionLabel: "請完成修訂並重新確認",
    },
    approved: {
      ballOwnerRole: "office",
      ballOwnerUserId: null,
      ballOwnerName: "維修部",
      stageLabel: "已確認 · 待簽發單據",
      nextActionCode: "issueDocuments",
      nextActionLabel: "請生成正式報價單或發票 PDF",
    },
    issued: {
      ballOwnerRole: "none",
      ballOwnerUserId: null,
      ballOwnerName: null,
      stageLabel: "已完成單據簽發",
      nextActionCode: "none",
      nextActionLabel: "已完成單據簽發",
    },
  };

  const entry = mapping[status];
  return {
    ...entry,
    stageEnteredAt,
    waitingMinutes,
  };
}

export function resolveBallState(
  record: LegacyCaseLike,
  v1BallStateMap?: ReadonlyMap<string, BallState>,
  now?: Date,
): BallState {
  const serverBall = v1BallStateMap?.get(record.id) ?? record.ballState;
  if (serverBall) return serverBall;
  return deriveFallbackBallState(record, now);
}
