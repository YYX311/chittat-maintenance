import {
  fetchCaseDetailV1,
  type FetchCaseDetailV1Options,
} from "../../api/v1/client";
import { useCaseDetailV1Query } from "../../api/v1/queries";
import type { CaseDetailV1, CaseStatus, StaffRole } from "../../api/v1/types";

export function shouldMarkReviewOpened(
  role: StaffRole | string | null | undefined,
  status: CaseStatus | string | null | undefined,
): boolean {
  return (role === "office" || role === "manager") && status === "submitted";
}

export interface UseCaseDetailV1Params {
  caseId: string | null | undefined;
  role: StaffRole | string | null | undefined;
  status: CaseStatus | string | null | undefined;
  enabled?: boolean;
}

export function useCaseDetailV1({
  caseId,
  role,
  status,
  enabled = true,
}: UseCaseDetailV1Params) {
  const markReviewOpened = shouldMarkReviewOpened(role, status);
  return useCaseDetailV1Query({
    caseId,
    markReviewOpened,
    enabled,
  });
}

export function fetchCaseDetailWithReviewFlag(
  caseId: string,
  role: StaffRole | string | null | undefined,
  status: CaseStatus | string | null | undefined,
  options: Omit<FetchCaseDetailV1Options, "markReviewOpened"> = {},
): Promise<CaseDetailV1> {
  return fetchCaseDetailV1(caseId, {
    ...options,
    markReviewOpened: shouldMarkReviewOpened(role, status),
  });
}
