import {
  QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  ApiV1Error,
  confirmCaseV1,
  createCaseV1,
  exportResearchDatasetV1,
  fetchCaseDetailV1,
  fetchNotificationsV1,
  fetchWorkspaceV1,
  generateDocumentV1,
  getResearchLaboratoryV1,
  getResearchOverviewV1,
  getResearchProcessMapV1,
  managePushSubscriptionV1,
  markNotificationsReadV1,
  patchCaseV1,
  postHandoverCodingV1,
  postResearchSnapshotRefreshV1,
  postResearchTelemetryV1,
  returnCaseV1,
  submitCaseV1,
  syncBatchV1,
  uploadCaseAssetV1,
} from "./client";
import type {
  CaseDetailV1,
  ConfirmCaseV1Request,
  ConfirmCaseV1Response,
  CreateCaseV1Request,
  DatasetExportQueryV1,
  GenerateDocumentV1Request,
  GenerateDocumentV1Response,
  HandoverCodingV1Request,
  HandoverCodingV1Response,
  MarkNotificationsReadV1Request,
  MarkNotificationsReadV1Response,
  NotificationsV1Response,
  PatchCaseV1Request,
  PatchCaseV1Response,
  PushSubscriptionV1Request,
  PushSubscriptionV1Response,
  ResearchDatasetExportV1Response,
  ResearchLaboratoryV1Response,
  ResearchOverviewV1Response,
  ResearchProcessMapV1Response,
  ResearchRangeQueryV1,
  ResearchSnapshotRefreshV1Request,
  ResearchSnapshotRefreshV1Response,
  ResearchTelemetryV1Request,
  ResearchTelemetryV1Response,
  ReturnCaseV1Request,
  ReturnCaseV1Response,
  StaffRole,
  SubmitCaseV1Request,
  SubmitCaseV1Response,
  SyncBatchV1Request,
  SyncBatchV1Response,
  UploadCaseAssetV1Input,
  UploadCaseAssetV1Response,
  WorkspaceResponse,
  WorkspaceStatusFilter,
} from "./types";

export const v1QueryKeys = {
  all: ["v1"] as const,
  workspaceAll: () => ["v1", "workspace"] as const,
  workspace: (statusFilter: WorkspaceStatusFilter = "all") =>
    ["v1", "workspace", statusFilter] as const,
  caseDetail: (caseId: string, markReviewOpened = false) =>
    ["v1", "cases", caseId, { markReviewOpened }] as const,
  notificationsAll: () => ["v1", "notifications"] as const,
  notifications: (unreadOnly: "0" | "1" = "0") =>
    ["v1", "notifications", unreadOnly] as const,
  researchDatasetExport: (query: DatasetExportQueryV1) =>
    ["v1", "research", "datasets", "export", query] as const,
  researchOverview: (query: ResearchRangeQueryV1) =>
    ["v1", "research", "overview", query] as const,
  researchProcessMap: (query: ResearchRangeQueryV1) =>
    ["v1", "research", "processMap", query] as const,
  researchLaboratory: (query: ResearchRangeQueryV1) =>
    ["v1", "research", "laboratory", query] as const,
  researchLaboratoryAll: () => ["v1", "research", "laboratory"] as const,
};

export function createV1QueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 4_000,
        gcTime: 5 * 60_000,
        retry: (failureCount, error) => {
          if (error instanceof ApiV1Error) {
            if (error.status >= 400 && error.status < 500) return false;
          }
          return failureCount < 1;
        },
        refetchOnWindowFocus: true,
      },
      mutations: {
        retry: false,
      },
    },
  });
}

export interface UseWorkspaceV1QueryOptions {
  statusFilter?: WorkspaceStatusFilter;
  enabled?: boolean;
  refetchInterval?: number | false;
}

export function useWorkspaceV1Query(options: UseWorkspaceV1QueryOptions = {}) {
  const statusFilter: WorkspaceStatusFilter = options.statusFilter ?? "all";
  return useQuery<WorkspaceResponse, ApiV1Error>({
    queryKey: v1QueryKeys.workspace(statusFilter),
    queryFn: ({ signal }) =>
      fetchWorkspaceV1({
        statusFilter,
        conditional: true,
        signal,
      }),
    enabled: options.enabled ?? true,
    refetchInterval: options.refetchInterval ?? 10_000,
  });
}

export interface UseCaseDetailV1QueryOptions {
  caseId: string | null | undefined;
  markReviewOpened?: boolean;
  enabled?: boolean;
}

export function useCaseDetailV1Query(options: UseCaseDetailV1QueryOptions) {
  const caseId = options.caseId ?? "";
  const markReviewOpened = Boolean(options.markReviewOpened);

  return useQuery<CaseDetailV1, ApiV1Error>({
    queryKey: v1QueryKeys.caseDetail(caseId, markReviewOpened),
    queryFn: ({ signal }) =>
      fetchCaseDetailV1(caseId, {
        markReviewOpened,
        signal,
      }),
    enabled: Boolean(caseId) && (options.enabled ?? true),
    staleTime: 0,
  });
}

export function useCreateCaseV1Mutation() {
  const queryClient = useQueryClient();
  return useMutation<CaseDetailV1, ApiV1Error, CreateCaseV1Request>({
    mutationFn: (payload) => createCaseV1(payload),
    onSuccess: (created) => {
      queryClient.setQueryData(
        v1QueryKeys.caseDetail(created.id, false),
        created,
      );
      void queryClient.invalidateQueries({ queryKey: v1QueryKeys.workspaceAll() });
    },
  });
}

export interface ReturnCaseV1MutationVariables {
  caseId: string;
  body: ReturnCaseV1Request;
  idempotencyKey?: string;
}

export function useReturnCaseV1Mutation() {
  const queryClient = useQueryClient();
  return useMutation<ReturnCaseV1Response, ApiV1Error, ReturnCaseV1MutationVariables>({
    mutationFn: ({ caseId, body, idempotencyKey }) =>
      returnCaseV1(caseId, body, { idempotencyKey }),
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: v1QueryKeys.workspaceAll() });
      void queryClient.invalidateQueries({
        queryKey: v1QueryKeys.caseDetail(variables.caseId),
      });
      void queryClient.invalidateQueries({
        queryKey: ["v1", "cases", variables.caseId],
      });
    },
  });
}

export interface SubmitCaseV1MutationVariables {
  caseId: string;
  body: SubmitCaseV1Request;
  idempotencyKey?: string;
}

export function useSubmitCaseV1Mutation() {
  const queryClient = useQueryClient();
  return useMutation<SubmitCaseV1Response, ApiV1Error, SubmitCaseV1MutationVariables>({
    mutationFn: ({ caseId, body, idempotencyKey }) =>
      submitCaseV1(caseId, body, { idempotencyKey }),
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: v1QueryKeys.workspaceAll() });
      void queryClient.invalidateQueries({
        queryKey: v1QueryKeys.caseDetail(variables.caseId),
      });
      void queryClient.invalidateQueries({
        queryKey: ["v1", "cases", variables.caseId],
      });
    },
  });
}

export interface PatchCaseV1MutationVariables {
  caseId: string;
  body: PatchCaseV1Request;
  workspaceRole?: StaffRole;
  idempotencyKey?: string;
}

export function usePatchCaseV1Mutation() {
  const queryClient = useQueryClient();
  return useMutation<PatchCaseV1Response, ApiV1Error, PatchCaseV1MutationVariables>({
    mutationFn: ({ caseId, body, workspaceRole, idempotencyKey }) =>
      patchCaseV1(caseId, body, { workspaceRole, idempotencyKey }),
    onSuccess: (data, variables) => {
      queryClient.setQueriesData<CaseDetailV1>(
        { queryKey: ["v1", "cases", variables.caseId] },
        (prev) =>
          prev
            ? {
                ...prev,
                status: data.status,
                serverVersion: data.serverVersion,
                updatedAt: data.updatedAt,
                lastEditedById: data.lastEditedById,
                lastEditedByName: data.lastEditedByName,
                ballState: data.ballState,
              }
            : prev,
      );
      void queryClient.invalidateQueries({ queryKey: v1QueryKeys.workspaceAll() });
      void queryClient.invalidateQueries({
        queryKey: v1QueryKeys.caseDetail(variables.caseId),
      });
      void queryClient.invalidateQueries({
        queryKey: ["v1", "cases", variables.caseId],
      });
    },
  });
}

export interface ConfirmCaseV1MutationVariables {
  caseId: string;
  body: ConfirmCaseV1Request;
  workspaceRole?: StaffRole;
  idempotencyKey?: string;
}

export function useConfirmCaseV1Mutation() {
  const queryClient = useQueryClient();
  return useMutation<ConfirmCaseV1Response, ApiV1Error, ConfirmCaseV1MutationVariables>({
    mutationFn: ({ caseId, body, workspaceRole, idempotencyKey }) =>
      confirmCaseV1(caseId, body, { workspaceRole, idempotencyKey }),
    onSuccess: (data, variables) => {
      queryClient.setQueriesData<CaseDetailV1>(
        { queryKey: ["v1", "cases", variables.caseId] },
        (prev) =>
          prev
            ? {
                ...prev,
                ref: data.ref,
                invoiceRef: data.invoiceRef,
                rev: data.rev,
                status: data.status,
                serverVersion: data.serverVersion,
                approvedAt: data.approvedAt,
                lastConfirmedByName: data.confirmedByName,
                ballState: data.ballState,
              }
            : prev,
      );
      void queryClient.invalidateQueries({ queryKey: v1QueryKeys.workspaceAll() });
      void queryClient.invalidateQueries({
        queryKey: v1QueryKeys.caseDetail(variables.caseId),
      });
      void queryClient.invalidateQueries({
        queryKey: ["v1", "cases", variables.caseId],
      });
    },
  });
}

export interface GenerateDocumentV1MutationVariables {
  caseId: string;
  body: GenerateDocumentV1Request;
  workspaceRole?: StaffRole;
}

export function useGenerateDocumentV1Mutation() {
  const queryClient = useQueryClient();
  return useMutation<
    GenerateDocumentV1Response,
    ApiV1Error,
    GenerateDocumentV1MutationVariables
  >({
    mutationFn: ({ caseId, body, workspaceRole }) =>
      generateDocumentV1(caseId, body, { workspaceRole }),
    onSuccess: (data, variables) => {
      queryClient.setQueriesData<CaseDetailV1>(
        { queryKey: ["v1", "cases", variables.caseId] },
        (prev) => {
          if (!prev) return prev;
          const nextDoc = {
            kind: data.kind,
            rev: data.revision,
            fileName: data.fileName,
            assetUrl: data.downloadUrl,
            generatedAt: data.generatedAt,
          };
          const remaining = prev.versionMeta.issuedDocuments.filter(
            (doc) => !(doc.kind === data.kind && doc.rev === data.revision),
          );
          return {
            ...prev,
            status: data.caseStatus,
            serverVersion: data.serverVersion,
            issuedAt:
              data.caseStatus === "issued"
                ? prev.issuedAt ?? data.generatedAt
                : prev.issuedAt,
            ballState: data.ballState,
            versionMeta: {
              ...prev.versionMeta,
              issuedDocuments: [...remaining, nextDoc],
            },
          };
        },
      );
      void queryClient.invalidateQueries({ queryKey: v1QueryKeys.workspaceAll() });
      void queryClient.invalidateQueries({
        queryKey: v1QueryKeys.caseDetail(variables.caseId),
      });
      void queryClient.invalidateQueries({
        queryKey: ["v1", "cases", variables.caseId],
      });
    },
  });
}

export interface UploadCaseAssetV1MutationVariables {
  caseId: string;
  input: UploadCaseAssetV1Input;
  workspaceRole?: StaffRole;
  idempotencyKey: string;
}

export function useUploadCaseAssetV1Mutation() {
  const queryClient = useQueryClient();
  return useMutation<
    UploadCaseAssetV1Response,
    ApiV1Error,
    UploadCaseAssetV1MutationVariables
  >({
    mutationFn: ({ caseId, input, workspaceRole, idempotencyKey }) =>
      uploadCaseAssetV1(caseId, input, { workspaceRole, idempotencyKey }),
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: v1QueryKeys.workspaceAll() });
      void queryClient.invalidateQueries({
        queryKey: v1QueryKeys.caseDetail(variables.caseId),
      });
      void queryClient.invalidateQueries({
        queryKey: ["v1", "cases", variables.caseId],
      });
    },
  });
}

export interface SyncBatchV1MutationVariables {
  body: SyncBatchV1Request;
  workspaceRole?: StaffRole;
}

export function useSyncBatchV1Mutation() {
  const queryClient = useQueryClient();
  return useMutation<
    SyncBatchV1Response,
    ApiV1Error,
    SyncBatchV1MutationVariables
  >({
    mutationFn: ({ body, workspaceRole }) =>
      syncBatchV1(body, { workspaceRole }),
    onSuccess: (data) => {
      const appliedCaseIds = new Set(
        data.results
          .filter((item) => item.outcome === "applied")
          .map((item) => item.caseId),
      );
      if (appliedCaseIds.size > 0) {
        void queryClient.invalidateQueries({
          queryKey: v1QueryKeys.workspaceAll(),
        });
        for (const caseId of appliedCaseIds) {
          void queryClient.invalidateQueries({
            queryKey: v1QueryKeys.caseDetail(caseId),
          });
          void queryClient.invalidateQueries({
            queryKey: ["v1", "cases", caseId],
          });
        }
      }
    },
  });
}

export interface UseNotificationsV1QueryOptions {
  unreadOnly?: "0" | "1";
  limit?: number;
  cursor?: string;
  enabled?: boolean;
  refetchInterval?: number | false;
  workspaceRole?: StaffRole;
}

export function useNotificationsV1Query(
  options: UseNotificationsV1QueryOptions = {},
) {
  const unreadOnly: "0" | "1" = options.unreadOnly ?? "0";
  const limit = options.limit ?? 20;
  const cursor = options.cursor;
  return useQuery<NotificationsV1Response, ApiV1Error>({
    queryKey: [
      ...v1QueryKeys.notifications(unreadOnly),
      { limit, cursor: cursor ?? null },
    ] as const,
    queryFn: ({ signal }) =>
      fetchNotificationsV1(
        { unreadOnly, limit, cursor },
        { workspaceRole: options.workspaceRole, signal },
      ),
    enabled: options.enabled ?? true,
    refetchInterval: options.refetchInterval ?? 30_000,
  });
}

export interface ManagePushSubscriptionV1MutationVariables {
  body: PushSubscriptionV1Request;
  workspaceRole?: StaffRole;
}

export function useManagePushSubscriptionV1Mutation() {
  return useMutation<
    PushSubscriptionV1Response,
    ApiV1Error,
    ManagePushSubscriptionV1MutationVariables
  >({
    mutationFn: ({ body, workspaceRole }) =>
      managePushSubscriptionV1(body, { workspaceRole }),
  });
}

export interface MarkNotificationsReadV1MutationVariables {
  body: MarkNotificationsReadV1Request;
  workspaceRole?: StaffRole;
}

export function useMarkNotificationsReadV1Mutation() {
  const queryClient = useQueryClient();
  return useMutation<
    MarkNotificationsReadV1Response,
    ApiV1Error,
    MarkNotificationsReadV1MutationVariables
  >({
    mutationFn: ({ body, workspaceRole }) =>
      markNotificationsReadV1(body, { workspaceRole }),
    onSuccess: (data, variables) => {
      const readSet = new Set(variables.body.notificationIds);
      const nowIso = new Date().toISOString();
      queryClient.setQueriesData<NotificationsV1Response>(
        { queryKey: v1QueryKeys.notificationsAll() },
        (prev) => {
          if (!prev) return prev;
          const nextItems = prev.items.map((item) => {
            if (item.readAt) return item;
            if (variables.body.markAll || readSet.has(item.id)) {
              return { ...item, readAt: nowIso };
            }
            return item;
          });
          const nextActionRequiredUnread = nextItems.filter(
            (item) => item.actionRequired && !item.readAt,
          ).length;
          return {
            ...prev,
            unreadCount: data.remainingUnreadCount,
            actionRequiredUnreadCount: variables.body.markAll
              ? 0
              : Math.min(data.remainingUnreadCount, nextActionRequiredUnread),
            items: nextItems,
          };
        },
      );
      void queryClient.invalidateQueries({
        queryKey: v1QueryKeys.notificationsAll(),
      });
      void queryClient.invalidateQueries({
        queryKey: v1QueryKeys.workspaceAll(),
      });
    },
  });
}

export interface PostResearchTelemetryV1MutationVariables {
  body: ResearchTelemetryV1Request;
  workspaceRole?: StaffRole;
}

export function usePostResearchTelemetryV1Mutation() {
  return useMutation<
    ResearchTelemetryV1Response,
    ApiV1Error,
    PostResearchTelemetryV1MutationVariables
  >({
    mutationFn: ({ body, workspaceRole }) =>
      postResearchTelemetryV1(body, { workspaceRole }),
  });
}

export interface PostHandoverCodingV1MutationVariables {
  body: HandoverCodingV1Request;
}

export function usePostHandoverCodingV1Mutation() {
  return useMutation<
    HandoverCodingV1Response,
    ApiV1Error,
    PostHandoverCodingV1MutationVariables
  >({
    mutationFn: ({ body }) => postHandoverCodingV1(body),
  });
}

export interface ExportResearchDatasetV1MutationVariables {
  query: DatasetExportQueryV1;
}

export function useExportResearchDatasetV1Mutation() {
  return useMutation<
    ResearchDatasetExportV1Response,
    ApiV1Error,
    ExportResearchDatasetV1MutationVariables
  >({
    mutationFn: ({ query }) => exportResearchDatasetV1(query),
  });
}

export interface UseResearchRangeQueryV1Options extends ResearchRangeQueryV1 {
  enabled?: boolean;
}

export function useResearchOverviewV1(options: UseResearchRangeQueryV1Options) {
  const query: ResearchRangeQueryV1 = {
    from: options.from,
    to: options.to,
    excludeTest: options.excludeTest ?? "1",
    periodId: options.periodId,
  };
  return useQuery<ResearchOverviewV1Response, ApiV1Error>({
    queryKey: v1QueryKeys.researchOverview(query),
    queryFn: ({ signal }) => getResearchOverviewV1(query, { signal }),
      refetchInterval: 30_000,
    enabled: Boolean(options.from && options.to) && (options.enabled ?? true),
    staleTime: 20_000,
  });
}

export function useResearchProcessMapV1(options: UseResearchRangeQueryV1Options) {
  const query: ResearchRangeQueryV1 = {
    from: options.from,
    to: options.to,
    excludeTest: options.excludeTest ?? "1",
    periodId: options.periodId,
  };
  return useQuery<ResearchProcessMapV1Response, ApiV1Error>({
    queryKey: v1QueryKeys.researchProcessMap(query),
    queryFn: ({ signal }) => getResearchProcessMapV1(query, { signal }),
    enabled: Boolean(options.from && options.to) && (options.enabled ?? true),
    staleTime: 20_000,
  });
}

export function useResearchLaboratoryV1(options: UseResearchRangeQueryV1Options) {
  const query: ResearchRangeQueryV1 = {
    from: options.from,
    to: options.to,
    excludeTest: options.excludeTest ?? "1",
    periodId: options.periodId,
  };
  return useQuery<ResearchLaboratoryV1Response, ApiV1Error>({
    queryKey: v1QueryKeys.researchLaboratory(query),
    queryFn: ({ signal }) => getResearchLaboratoryV1(query, { signal }),
    enabled: Boolean(options.from && options.to) && (options.enabled ?? true),
    staleTime: 20_000,
  });
}

export interface RefreshResearchSnapshotV1MutationVariables {
  body: ResearchSnapshotRefreshV1Request;
}

export function useRefreshResearchSnapshotV1() {
  const queryClient = useQueryClient();
  return useMutation<
    ResearchSnapshotRefreshV1Response,
    ApiV1Error,
    RefreshResearchSnapshotV1MutationVariables
  >({
    mutationFn: ({ body }) => postResearchSnapshotRefreshV1(body),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: v1QueryKeys.researchLaboratoryAll(),
      });
    },
  });
}
