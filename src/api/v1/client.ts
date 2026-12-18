import { sessionFetch } from "../../session-fetch";
import type {
  CaseDetailV1,
  ConfirmCaseV1Request,
  ConfirmCaseV1Response,
  CreateCaseV1Request,
  DatasetExportQueryV1,
  ErrorDetails,
  ErrorEnvelope,
  GenerateDocumentV1Request,
  GenerateDocumentV1Response,
  HandoverCodingV1Request,
  HandoverCodingV1Response,
  MarkNotificationsReadV1Request,
  MarkNotificationsReadV1Response,
  NotificationsQueryV1,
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
  WorkspaceQueryParams,
  WorkspaceResponse,
  WorkspaceStatusFilter,
} from "./types";

export type ApiV1Transport = (
  path: string,
  init?: RequestInit,
) => Promise<Response>;

export type V1Transport = ApiV1Transport;

const DEFAULT_ERROR_DETAILS: ErrorDetails = {
  caseId: null,
  expectedServerVersion: null,
  currentServerVersion: null,
  invalidFields: [],
};

export class ApiV1Error extends Error {
  readonly status: number;
  readonly errorCode: string;
  readonly requestId: string;
  readonly details: ErrorDetails;

  constructor(status: number, envelope: ErrorEnvelope) {
    super(envelope.message);
    this.name = "ApiV1Error";
    this.status = status;
    this.errorCode = envelope.errorCode;
    this.requestId = envelope.requestId;
    this.details = envelope.details;
  }
}

interface WorkspaceCacheEntry {
  etag: string | null;
  data: WorkspaceResponse;
}

const workspaceCache = new Map<string, WorkspaceCacheEntry>();

let customTransport: ApiV1Transport | null = null;

export function setApiV1Transport(transport: ApiV1Transport | null): void {
  customTransport = transport;
}

export function getApiV1Transport(): ApiV1Transport {
  if (customTransport) return customTransport;
  return (path, init) => sessionFetch(path, init);
}

export function resetWorkspaceV1Cache(): void {
  workspaceCache.clear();
}

export function getCachedWorkspaceV1Etag(
  statusFilter: WorkspaceStatusFilter = "all",
): string | null {
  return workspaceCache.get(statusFilter)?.etag ?? null;
}

function isErrorEnvelope(value: unknown): value is ErrorEnvelope {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.errorCode === "string" &&
    typeof candidate.message === "string" &&
    typeof candidate.requestId === "string" &&
    candidate.details !== null &&
    typeof candidate.details === "object"
  );
}

function fallbackErrorEnvelope(status: number, raw: unknown): ErrorEnvelope {
  const legacyMsg =
    raw && typeof raw === "object" && typeof (raw as Record<string, unknown>).error === "string"
      ? String((raw as Record<string, unknown>).error)
      : null;

  if (status === 401) {
    return {
      errorCode: "UNAUTHORIZED",
      message: "登入已過期，請重新登入。",
      requestId: "client-401",
      details: { ...DEFAULT_ERROR_DETAILS },
    };
  }
  if (status === 403) {
    return {
      errorCode: "FORBIDDEN_ROLE_OR_STATUS",
      message: legacyMsg || "目前任務狀態或角色不允許執行此操作。",
      requestId: "client-403",
      details: { ...DEFAULT_ERROR_DETAILS },
    };
  }
  if (status === 404) {
    return {
      errorCode: "CASE_NOT_FOUND",
      message: "找不到該任務或您無權查看。",
      requestId: "client-404",
      details: { ...DEFAULT_ERROR_DETAILS },
    };
  }
  if (status === 409) {
    return {
      errorCode: "VERSION_CONFLICT",
      message: legacyMsg || "案件已被其他人員更新，請刷新後重試。",
      requestId: "client-409",
      details: { ...DEFAULT_ERROR_DETAILS },
    };
  }
  if (status === 400) {
    return {
      errorCode: "INVALID_QUERY_PARAMS",
      message: legacyMsg || "請求參數格式不正確。",
      requestId: "client-400",
      details: { ...DEFAULT_ERROR_DETAILS },
    };
  }
  return {
    errorCode: "SERVICE_UNAVAILABLE",
    message: legacyMsg || "系統暫時繁忙，請稍後重試。",
    requestId: `client-${status || 0}`,
    details: { ...DEFAULT_ERROR_DETAILS },
  };
}

async function parseErrorResponse(response: Response): Promise<ApiV1Error> {
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  const envelope = isErrorEnvelope(payload)
    ? payload
    : fallbackErrorEnvelope(response.status, payload);
  return new ApiV1Error(response.status, envelope);
}

export interface FetchWorkspaceV1Options extends WorkspaceQueryParams {
  conditional?: boolean;
  signal?: AbortSignal;
  transport?: ApiV1Transport;
}

export async function fetchWorkspaceV1(
  options: FetchWorkspaceV1Options = {},
): Promise<WorkspaceResponse> {
  const statusFilter: WorkspaceStatusFilter = options.statusFilter ?? "all";
  const conditional = options.conditional ?? true;
  const transport = options.transport ?? getApiV1Transport();
  const cached = workspaceCache.get(statusFilter);

  const search = new URLSearchParams();
  if (options.statusFilter) {
    search.set("statusFilter", options.statusFilter);
  }
  const queryString = search.toString();
  const path = queryString
    ? `/api/v1/workspace?${queryString}`
    : "/api/v1/workspace";

  const headers = new Headers();
  if (conditional && cached?.etag) {
    headers.set("If-None-Match", cached.etag);
  }

  let response: Response;
  try {
    response = await transport(path, {
      method: "GET",
      headers,
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof ApiV1Error) throw error;
    const status =
      error && typeof error === "object" && typeof (error as { status?: unknown }).status === "number"
        ? (error as { status: number }).status
        : 503;
    throw new ApiV1Error(status, fallbackErrorEnvelope(status, null));
  }

  if (response.status === 304) {
    if (cached) {
      const nextEtag = response.headers.get("etag") ?? cached.etag;
      workspaceCache.set(statusFilter, { etag: nextEtag, data: cached.data });
      return cached.data;
    }
    throw new ApiV1Error(503, {
      errorCode: "CACHE_MISS_ON_304",
      message: "工作台快取已失效，請重新整理。",
      requestId: "client-304-miss",
      details: { ...DEFAULT_ERROR_DETAILS },
    });
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const data = (await response.json()) as WorkspaceResponse;
  const etag = response.headers.get("etag");
  workspaceCache.set(statusFilter, { etag, data });
  return data;
}

export interface CreateCaseV1Options {
  signal?: AbortSignal;
  transport?: ApiV1Transport;
}

export async function createCaseV1(
  body: CreateCaseV1Request,
  options: CreateCaseV1Options = {},
): Promise<CaseDetailV1> {
  const transport = options.transport ?? getApiV1Transport();
  let response: Response;
  try {
    response = await transport("/api/v1/cases", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof ApiV1Error) throw error;
    const status =
      error && typeof error === "object" && typeof (error as { status?: unknown }).status === "number"
        ? (error as { status: number }).status
        : 503;
    throw new ApiV1Error(status, fallbackErrorEnvelope(status, null));
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return (await response.json()) as CaseDetailV1;
}

export interface FetchCaseDetailV1Options {
  markReviewOpened?: boolean;
  signal?: AbortSignal;
  transport?: ApiV1Transport;
}

export async function fetchCaseDetailV1(
  caseId: string,
  options: FetchCaseDetailV1Options = {},
): Promise<CaseDetailV1> {
  const transport = options.transport ?? getApiV1Transport();
  const suffix = options.markReviewOpened ? "?markReviewOpened=true" : "";
  const path = `/api/v1/cases/${encodeURIComponent(caseId)}${suffix}`;

  let response: Response;
  try {
    response = await transport(path, {
      method: "GET",
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof ApiV1Error) throw error;
    const status =
      error && typeof error === "object" && typeof (error as { status?: unknown }).status === "number"
        ? (error as { status: number }).status
        : 503;
    throw new ApiV1Error(status, fallbackErrorEnvelope(status, null));
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return (await response.json()) as CaseDetailV1;
}

export interface ReturnCaseV1Options {
  idempotencyKey?: string;
  signal?: AbortSignal;
  transport?: V1Transport;
}

export async function returnCaseV1(
  caseId: string,
  body: ReturnCaseV1Request,
  options: ReturnCaseV1Options = {},
): Promise<ReturnCaseV1Response> {
  const transport = options.transport ?? getApiV1Transport();
  const path = `/api/v1/cases/${encodeURIComponent(caseId)}/return`;
  const headers = new Headers({
    "Content-Type": "application/json",
  });
  if (options.idempotencyKey) {
    headers.set("X-Idempotency-Key", options.idempotencyKey);
  }

  let response: Response;
  try {
    response = await transport(path, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof ApiV1Error) throw error;
    const status =
      error && typeof error === "object" && typeof (error as { status?: unknown }).status === "number"
        ? (error as { status: number }).status
        : 503;
    throw new ApiV1Error(status, fallbackErrorEnvelope(status, null));
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return (await response.json()) as ReturnCaseV1Response;
}

export interface SubmitCaseV1Options {
  idempotencyKey?: string;
  signal?: AbortSignal;
  transport?: V1Transport;
}

export async function submitCaseV1(
  caseId: string,
  body: SubmitCaseV1Request,
  options: SubmitCaseV1Options = {},
): Promise<SubmitCaseV1Response> {
  const transport = options.transport ?? getApiV1Transport();
  const path = `/api/v1/cases/${encodeURIComponent(caseId)}/submit`;
  const headers = new Headers({
    "Content-Type": "application/json",
  });
  if (options.idempotencyKey) {
    headers.set("X-Idempotency-Key", options.idempotencyKey);
  }

  let response: Response;
  try {
    response = await transport(path, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof ApiV1Error) throw error;
    const status =
      error && typeof error === "object" && typeof (error as { status?: unknown }).status === "number"
        ? (error as { status: number }).status
        : 503;
    throw new ApiV1Error(status, fallbackErrorEnvelope(status, null));
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return (await response.json()) as SubmitCaseV1Response;
}

export interface PatchCaseV1Options {
  workspaceRole?: StaffRole;
  idempotencyKey?: string;
  signal?: AbortSignal;
  transport?: V1Transport;
}

export async function patchCaseV1(
  caseId: string,
  body: PatchCaseV1Request,
  options: PatchCaseV1Options = {},
): Promise<PatchCaseV1Response> {
  const transport = options.transport ?? getApiV1Transport();
  const path = `/api/v1/cases/${encodeURIComponent(caseId)}`;
  const headers = new Headers({
    "Content-Type": "application/json",
  });
  if (options.workspaceRole) {
    headers.set("X-Workspace-Role", options.workspaceRole);
  }
  if (options.idempotencyKey) {
    headers.set("X-Idempotency-Key", options.idempotencyKey);
  }

  let response: Response;
  try {
    response = await transport(path, {
      method: "PATCH",
      headers,
      body: JSON.stringify(body),
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof ApiV1Error) throw error;
    const status =
      error && typeof error === "object" && typeof (error as { status?: unknown }).status === "number"
        ? (error as { status: number }).status
        : 503;
    throw new ApiV1Error(status, fallbackErrorEnvelope(status, null));
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return (await response.json()) as PatchCaseV1Response;
}

export interface ConfirmCaseV1Options {
  workspaceRole?: StaffRole;
  idempotencyKey?: string;
  signal?: AbortSignal;
  transport?: V1Transport;
}

export async function confirmCaseV1(
  caseId: string,
  body: ConfirmCaseV1Request,
  options: ConfirmCaseV1Options = {},
): Promise<ConfirmCaseV1Response> {
  const transport = options.transport ?? getApiV1Transport();
  const path = `/api/v1/cases/${encodeURIComponent(caseId)}/confirm`;
  const headers = new Headers({
    "Content-Type": "application/json",
  });
  if (options.workspaceRole) {
    headers.set("X-Workspace-Role", options.workspaceRole);
  }
  if (options.idempotencyKey) {
    headers.set("X-Idempotency-Key", options.idempotencyKey);
  }

  let response: Response;
  try {
    response = await transport(path, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof ApiV1Error) throw error;
    const status =
      error && typeof error === "object" && typeof (error as { status?: unknown }).status === "number"
        ? (error as { status: number }).status
        : 503;
    throw new ApiV1Error(status, fallbackErrorEnvelope(status, null));
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return (await response.json()) as ConfirmCaseV1Response;
}

export interface GenerateDocumentV1Options {
  workspaceRole?: StaffRole;
  signal?: AbortSignal;
  transport?: V1Transport;
}

export async function generateDocumentV1(
  caseId: string,
  body: GenerateDocumentV1Request,
  options: GenerateDocumentV1Options = {},
): Promise<GenerateDocumentV1Response> {
  const transport = options.transport ?? getApiV1Transport();
  const path = `/api/v1/cases/${encodeURIComponent(caseId)}/documents`;
  const headers = new Headers({
    "Content-Type": "application/json",
  });
  if (options.workspaceRole) {
    headers.set("X-Workspace-Role", options.workspaceRole);
  }

  let response: Response;
  try {
    response = await transport(path, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof ApiV1Error) throw error;
    const status =
      error && typeof error === "object" && typeof (error as { status?: unknown }).status === "number"
        ? (error as { status: number }).status
        : 503;
    throw new ApiV1Error(status, fallbackErrorEnvelope(status, null));
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return (await response.json()) as GenerateDocumentV1Response;
}

const UUID_V4_LOWER_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export interface UploadCaseAssetV1Options {
  workspaceRole?: StaffRole;
  idempotencyKey: string;
  signal?: AbortSignal;
  transport?: V1Transport;
}

export async function uploadCaseAssetV1(
  caseId: string,
  input: UploadCaseAssetV1Input,
  options: UploadCaseAssetV1Options,
): Promise<UploadCaseAssetV1Response> {
  if (!options?.idempotencyKey || !UUID_V4_LOWER_RE.test(options.idempotencyKey)) {
    throw new ApiV1Error(400, {
      errorCode: "INVALID_IDEMPOTENCY_KEY",
      message: "缺少有效的小寫 UUID v4 冪等鍵。",
      requestId: "client-400-idempotency",
      details: {
        ...DEFAULT_ERROR_DETAILS,
        caseId,
      },
    });
  }

  const transport = options.transport ?? getApiV1Transport();
  const path = `/api/v1/cases/${encodeURIComponent(caseId)}/assets`;
  const formData = new FormData();
  const fileName =
    input.fileName ??
    (typeof File !== "undefined" && input.file instanceof File
      ? input.file.name
      : "photo.jpg");
  formData.append("file", input.file, fileName);
  formData.append("sha256", input.sha256.toLowerCase());
  if (
    typeof input.originalByteSize === "number" &&
    Number.isFinite(input.originalByteSize) &&
    input.originalByteSize > 0
  ) {
    formData.append(
      "originalByteSize",
      String(Math.round(input.originalByteSize)),
    );
  }
  if (input.capturedAt) {
    formData.append("capturedAt", input.capturedAt);
  }

  const headers = new Headers();
  headers.set("X-Idempotency-Key", options.idempotencyKey);
  if (options.workspaceRole) {
    headers.set("X-Workspace-Role", options.workspaceRole);
  }

  let response: Response;
  try {
    response = await transport(path, {
      method: "POST",
      headers,
      body: formData,
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof ApiV1Error) throw error;
    const status =
      error &&
      typeof error === "object" &&
      typeof (error as { status?: unknown }).status === "number"
        ? (error as { status: number }).status
        : 503;
    throw new ApiV1Error(status, fallbackErrorEnvelope(status, null));
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return (await response.json()) as UploadCaseAssetV1Response;
}

export interface SyncBatchV1Options {
  workspaceRole?: StaffRole;
  signal?: AbortSignal;
  transport?: V1Transport;
}

export async function syncBatchV1(
  body: SyncBatchV1Request,
  options: SyncBatchV1Options = {},
): Promise<SyncBatchV1Response> {
  const transport = options.transport ?? getApiV1Transport();
  const headers = new Headers({
    "Content-Type": "application/json",
  });
  if (options.workspaceRole) {
    headers.set("X-Workspace-Role", options.workspaceRole);
  }

  let response: Response;
  try {
    response = await transport("/api/v1/sync/batch", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof ApiV1Error) throw error;
    const status =
      error &&
      typeof error === "object" &&
      typeof (error as { status?: unknown }).status === "number"
        ? (error as { status: number }).status
        : 503;
    throw new ApiV1Error(status, fallbackErrorEnvelope(status, null));
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return (await response.json()) as SyncBatchV1Response;
}

export interface ManagePushSubscriptionV1Options {
  workspaceRole?: StaffRole;
  signal?: AbortSignal;
  transport?: V1Transport;
}

export async function managePushSubscriptionV1(
  body: PushSubscriptionV1Request,
  options: ManagePushSubscriptionV1Options = {},
): Promise<PushSubscriptionV1Response> {
  const transport = options.transport ?? getApiV1Transport();
  const headers = new Headers({
    "Content-Type": "application/json",
  });
  if (options.workspaceRole) {
    headers.set("X-Workspace-Role", options.workspaceRole);
  }

  let response: Response;
  try {
    response = await transport("/api/v1/notifications/subscriptions", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof ApiV1Error) throw error;
    const status =
      error &&
      typeof error === "object" &&
      typeof (error as { status?: unknown }).status === "number"
        ? (error as { status: number }).status
        : 503;
    throw new ApiV1Error(status, fallbackErrorEnvelope(status, null));
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return (await response.json()) as PushSubscriptionV1Response;
}

export interface FetchNotificationsV1Options {
  workspaceRole?: StaffRole;
  signal?: AbortSignal;
  transport?: V1Transport;
}

export async function fetchNotificationsV1(
  query: NotificationsQueryV1 = {},
  options: FetchNotificationsV1Options = {},
): Promise<NotificationsV1Response> {
  const transport = options.transport ?? getApiV1Transport();
  const search = new URLSearchParams();
  if (query.unreadOnly !== undefined) {
    search.set("unreadOnly", query.unreadOnly);
  }
  if (query.limit !== undefined) {
    search.set("limit", String(query.limit));
  }
  if (query.cursor !== undefined && query.cursor !== "") {
    search.set("cursor", query.cursor);
  }
  const qs = search.toString();
  const path = qs ? `/api/v1/notifications?${qs}` : "/api/v1/notifications";

  const headers = new Headers();
  if (options.workspaceRole) {
    headers.set("X-Workspace-Role", options.workspaceRole);
  }

  let response: Response;
  try {
    response = await transport(path, {
      method: "GET",
      headers,
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof ApiV1Error) throw error;
    const status =
      error &&
      typeof error === "object" &&
      typeof (error as { status?: unknown }).status === "number"
        ? (error as { status: number }).status
        : 503;
    throw new ApiV1Error(status, fallbackErrorEnvelope(status, null));
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return (await response.json()) as NotificationsV1Response;
}

export interface MarkNotificationsReadV1Options {
  workspaceRole?: StaffRole;
  signal?: AbortSignal;
  transport?: V1Transport;
}

export async function markNotificationsReadV1(
  body: MarkNotificationsReadV1Request,
  options: MarkNotificationsReadV1Options = {},
): Promise<MarkNotificationsReadV1Response> {
  const transport = options.transport ?? getApiV1Transport();
  const headers = new Headers({
    "Content-Type": "application/json",
  });
  if (options.workspaceRole) {
    headers.set("X-Workspace-Role", options.workspaceRole);
  }

  let response: Response;
  try {
    response = await transport("/api/v1/notifications/read", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof ApiV1Error) throw error;
    const status =
      error &&
      typeof error === "object" &&
      typeof (error as { status?: unknown }).status === "number"
        ? (error as { status: number }).status
        : 503;
    throw new ApiV1Error(status, fallbackErrorEnvelope(status, null));
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return (await response.json()) as MarkNotificationsReadV1Response;
}

export interface PostResearchTelemetryV1Options {
  workspaceRole?: StaffRole;
  signal?: AbortSignal;
  transport?: V1Transport;
}

export async function postResearchTelemetryV1(
  body: ResearchTelemetryV1Request,
  options: PostResearchTelemetryV1Options = {},
): Promise<ResearchTelemetryV1Response> {
  const transport = options.transport ?? getApiV1Transport();
  const headers = new Headers({
    "Content-Type": "application/json",
  });
  if (options.workspaceRole) {
    headers.set("X-Workspace-Role", options.workspaceRole);
  }

  let response: Response;
  try {
    response = await transport("/api/v1/research/telemetry", {
      keepalive: true,
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof ApiV1Error) throw error;
    const status =
      error &&
      typeof error === "object" &&
      typeof (error as { status?: unknown }).status === "number"
        ? (error as { status: number }).status
        : 503;
    throw new ApiV1Error(status, fallbackErrorEnvelope(status, null));
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return (await response.json()) as ResearchTelemetryV1Response;
}

export interface PostHandoverCodingV1Options {
  signal?: AbortSignal;
  transport?: V1Transport;
}

export async function postHandoverCodingV1(
  body: HandoverCodingV1Request,
  options: PostHandoverCodingV1Options = {},
): Promise<HandoverCodingV1Response> {
  const transport = options.transport ?? getApiV1Transport();
  const headers = new Headers({
    "Content-Type": "application/json",
  });

  let response: Response;
  try {
    response = await transport("/api/v1/research/handover/codings", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof ApiV1Error) throw error;
    const status =
      error &&
      typeof error === "object" &&
      typeof (error as { status?: unknown }).status === "number"
        ? (error as { status: number }).status
        : 503;
    throw new ApiV1Error(status, fallbackErrorEnvelope(status, null));
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return (await response.json()) as HandoverCodingV1Response;
}

export interface GetHandoverCodingSamplesV1Options {
  range?: {from:string; to:string; excludeTest:"0"|"1"; periodId?:string};
  signal?: AbortSignal;
  transport?: V1Transport;
}

export interface HandoverCodingSamplesV1Response {
  samples: Array<{
    targetId: string;
    targetKind: "returnItem" | "correctionTriple";
    caseAlias: string;
    fieldKey: import("./types").FieldKey;
    sourceKind?: "workers-ai" | "baseline";
    summaryText: string;
    evidenceSnippet: string;
    recordedAt: string;
    aiTheme: "missing" | "interpretation" | "coordination" | "other" | "unknown" | null;
    aiReasonCode:
      | import("./types").ReturnReasonCode
      | import("./types").CorrectionReasonCode
      | null;
    aiEvidenceQuote: string | null;
    humanTheme: "missing" | "interpretation" | "coordination" | "other" | "unknown" | null;
    humanReasonCode:
      | import("./types").ReturnReasonCode
      | import("./types").CorrectionReasonCode
      | null;
    aiQuoteVerified: boolean | null;
    codedAt: string | null;
  }>;
  agreementStats: import("./types").AgreementStatsV1;
}

export async function getHandoverCodingSamplesV1(
  options: GetHandoverCodingSamplesV1Options = {},
): Promise<HandoverCodingSamplesV1Response> {
  const transport = options.transport ?? getApiV1Transport();

  let response: Response;
  try {
    const suffix = options.range ? "?" + buildResearchRangeSearch(options.range) : "";
    response = await transport("/api/v1/research/handover/codings"+suffix, {
      method: "GET",
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof ApiV1Error) throw error;
    const status =
      error &&
      typeof error === "object" &&
      typeof (error as { status?: unknown }).status === "number"
        ? (error as { status: number }).status
        : 503;
    throw new ApiV1Error(status, fallbackErrorEnvelope(status, null));
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return (await response.json()) as HandoverCodingSamplesV1Response;
}

export interface ExportResearchDatasetV1Options {
  signal?: AbortSignal;
  transport?: V1Transport;
}

export async function exportResearchDatasetV1(
  query: DatasetExportQueryV1,
  options: ExportResearchDatasetV1Options = {},
): Promise<ResearchDatasetExportV1Response> {
  const transport = options.transport ?? getApiV1Transport();
  const search = new URLSearchParams({
    datasetKind: query.datasetKind,
    from: query.from,
    to: query.to,
  });
  if (query.excludeTest !== undefined) {
    search.set("excludeTest", query.excludeTest);
  }
  if (query.periodId) search.set("periodId", query.periodId);
  const path = `/api/v1/research/datasets/export?${search.toString()}`;

  let response: Response;
  try {
    response = await transport(path, {
      method: "GET",
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof ApiV1Error) throw error;
    const status =
      error &&
      typeof error === "object" &&
      typeof (error as { status?: unknown }).status === "number"
        ? (error as { status: number }).status
        : 503;
    throw new ApiV1Error(status, fallbackErrorEnvelope(status, null));
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return (await response.json()) as ResearchDatasetExportV1Response;
}

export async function fetchResearchSample(id: string, signal?: AbortSignal): Promise<import("../../../lib/v1/research-sampling").SamplingReport> {
  const response = await getApiV1Transport()("/api/v1/research/periods?sample="+encodeURIComponent(id), {signal});
  if (!response.ok) throw await parseErrorResponse(response);
  return response.json();
}

export interface ResearchPeriod {
  sampling: boolean;
  id: string;
  title: string;
  startedAt: string;
  endedAt: string | null;
}

export async function fetchResearchPeriods(
  newPeriod?: {id: string; previousId: string | null; title: string} | {finishId:string},
  signal?: AbortSignal,
): Promise<{periods: ResearchPeriod[]}> {
  const response = await getApiV1Transport()("/api/v1/research/periods", {
    method: newPeriod ? "POST" : "GET",
    signal,
    ...(newPeriod && {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newPeriod),
    }),
  });
  if (!response.ok) throw await parseErrorResponse(response);
  return response.json();
}

export interface ResearchQueryV1Options {
  signal?: AbortSignal;
  transport?: V1Transport;
}

function buildResearchRangeSearch(query: ResearchRangeQueryV1): string {
  const search = new URLSearchParams({
    from: query.from,
    to: query.to,
  });
  if (query.excludeTest !== undefined) {
    search.set("excludeTest", query.excludeTest);
  }
  if (query.periodId) search.set("periodId", query.periodId);
  return search.toString();
}

export async function getResearchOverviewV1(
  query: ResearchRangeQueryV1,
  options: ResearchQueryV1Options = {},
): Promise<ResearchOverviewV1Response> {
  const transport = options.transport ?? getApiV1Transport();
  const path = `/api/v1/research/overview?${buildResearchRangeSearch(query)}`;

  let response: Response;
  try {
    response = await transport(path, {
      method: "GET",
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof ApiV1Error) throw error;
    const status =
      error &&
      typeof error === "object" &&
      typeof (error as { status?: unknown }).status === "number"
        ? (error as { status: number }).status
        : 503;
    throw new ApiV1Error(status, fallbackErrorEnvelope(status, null));
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return (await response.json()) as ResearchOverviewV1Response;
}

export async function getResearchProcessMapV1(
  query: ResearchRangeQueryV1,
  options: ResearchQueryV1Options = {},
): Promise<ResearchProcessMapV1Response> {
  const transport = options.transport ?? getApiV1Transport();
  const path = `/api/v1/research/process-map?${buildResearchRangeSearch(query)}`;

  let response: Response;
  try {
    response = await transport(path, {
      method: "GET",
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof ApiV1Error) throw error;
    const status =
      error &&
      typeof error === "object" &&
      typeof (error as { status?: unknown }).status === "number"
        ? (error as { status: number }).status
        : 503;
    throw new ApiV1Error(status, fallbackErrorEnvelope(status, null));
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return (await response.json()) as ResearchProcessMapV1Response;
}

export async function getResearchLaboratoryV1(
  query: ResearchRangeQueryV1,
  options: ResearchQueryV1Options = {},
): Promise<ResearchLaboratoryV1Response> {
  const transport = options.transport ?? getApiV1Transport();
  const path = `/api/v1/research/laboratory?${buildResearchRangeSearch(query)}`;

  let response: Response;
  try {
    response = await transport(path, {
      method: "GET",
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof ApiV1Error) throw error;
    const status =
      error &&
      typeof error === "object" &&
      typeof (error as { status?: unknown }).status === "number"
        ? (error as { status: number }).status
        : 503;
    throw new ApiV1Error(status, fallbackErrorEnvelope(status, null));
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return (await response.json()) as ResearchLaboratoryV1Response;
}

export async function postResearchSnapshotRefreshV1(
  body: ResearchSnapshotRefreshV1Request,
  options: ResearchQueryV1Options = {},
): Promise<ResearchSnapshotRefreshV1Response> {
  const transport = options.transport ?? getApiV1Transport();
  const headers = new Headers({
    "Content-Type": "application/json",
  });

  let response: Response;
  try {
    response = await transport("/api/v1/research/snapshots/refresh", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof ApiV1Error) throw error;
    const status =
      error &&
      typeof error === "object" &&
      typeof (error as { status?: unknown }).status === "number"
        ? (error as { status: number }).status
        : 503;
    throw new ApiV1Error(status, fallbackErrorEnvelope(status, null));
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return (await response.json()) as ResearchSnapshotRefreshV1Response;
}
