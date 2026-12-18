import type {
  BallState,
  CaseStatus,
  WorkspaceCaseSummary,
  WorkspaceSummaryCounts,
} from "../../api/v1/types";

export const OFFICE_STATUS_PRIORITY: Record<string, number> = {
  submitted: 0,
  revision: 1,
  draft: 2,
  needsInfo: 3,
  approved: 4,
  issued: 5,
  editing: 6,
};

export interface SortableCaseLike {
  id: string;
  status: CaseStatus | string;
  source?: string;
  ballState?: Pick<BallState, "waitingMinutes"> | null;
}

export function sortOfficeCases<T extends SortableCaseLike>(
  cases: readonly T[],
  getWaitingMinutes?: (item: T) => number,
): T[] {
  const resolveWait = (item: T): number => {
    if (getWaitingMinutes) return getWaitingMinutes(item);
    return item.ballState?.waitingMinutes ?? 0;
  };

  return cases
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const pa = OFFICE_STATUS_PRIORITY[a.item.status] ?? 99;
      const pb = OFFICE_STATUS_PRIORITY[b.item.status] ?? 99;
      if (pa !== pb) return pa - pb;

      const waitDiff = resolveWait(b.item) - resolveWait(a.item);
      if (waitDiff !== 0) return waitDiff;

      return a.index - b.index;
    })
    .map(({ item }) => item);
}

export interface WorkerTaskGroups<T extends SortableCaseLike> {
  needsInfo: T[];
  inProgressAndCompleted: T[];
  drafts: T[];
}

const WORKER_BOTTOM_PRIORITY: Record<string, number> = {
  submitted: 0,
  revision: 1,
  draft: 2,
  approved: 3,
  issued: 4,
};

export function splitWorkerCases<T extends SortableCaseLike>(
  cases: readonly T[],
  getWaitingMinutes?: (item: T) => number,
): WorkerTaskGroups<T> {
  const resolveWait = (item: T): number => {
    if (getWaitingMinutes) return getWaitingMinutes(item);
    return item.ballState?.waitingMinutes ?? 0;
  };

  const needsInfo: T[] = [];
  const inProgressAndCompleted: T[] = [];
  const drafts: T[] = [];

  for (const item of cases) {
    if (item.status === "needsInfo") {
      needsInfo.push(item);
    } else if (item.status === "editing") {
      drafts.push(item);
    } else {
      inProgressAndCompleted.push(item);
    }
  }

  needsInfo.sort((a, b) => resolveWait(b) - resolveWait(a));
  inProgressAndCompleted.sort((a, b) => {
    const pa = WORKER_BOTTOM_PRIORITY[a.status] ?? 99;
    const pb = WORKER_BOTTOM_PRIORITY[b.status] ?? 99;
    if (pa !== pb) return pa - pb;
    return resolveWait(b) - resolveWait(a);
  });

  return { needsInfo, inProgressAndCompleted, drafts };
}

export function deriveSummaryCountsFromCases(
  cases: readonly Pick<WorkspaceCaseSummary, "status">[],
): WorkspaceSummaryCounts {
  const counts: WorkspaceSummaryCounts = {
    submitted: 0,
    revision: 0,
    draft: 0,
    needsInfo: 0,
    approvedPendingIssue: 0,
  };
  for (const item of cases) {
    if (item.status === "submitted") counts.submitted += 1;
    else if (item.status === "revision") counts.revision += 1;
    else if (item.status === "draft") counts.draft += 1;
    else if (item.status === "needsInfo") counts.needsInfo += 1;
    else if (item.status === "approved") counts.approvedPendingIssue += 1;
  }
  return counts;
}
