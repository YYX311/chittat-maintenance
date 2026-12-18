export interface InvalidFieldDetail {
  fieldKey: string;
  itemId: string | null;
  reason: string;
}

export interface ErrorDetails {
  caseId: string | null;
  expectedServerVersion: number | null;
  currentServerVersion: number | null;
  invalidFields: InvalidFieldDetail[];
}

export interface ErrorEnvelope {
  errorCode: string;
  message: string;
  requestId: string;
  details: ErrorDetails;
}

export interface ApiV1ErrorInit {
  status: number;
  errorCode: string;
  message: string;
  caseId?: string | null;
  expectedServerVersion?: number | null;
  currentServerVersion?: number | null;
  invalidFields?: InvalidFieldDetail[];
}

export function generateRequestId(): string {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi?.randomUUID === "function") {
    return cryptoApi.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof cryptoApi?.getRandomValues === "function") {
    cryptoApi.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function buildErrorEnvelope(
  errorCode: string,
  message: string,
  details?: Partial<ErrorDetails>,
  requestId = generateRequestId(),
): ErrorEnvelope {
  return {
    errorCode,
    message,
    requestId,
    details: {
      caseId: details?.caseId ?? null,
      expectedServerVersion: details?.expectedServerVersion ?? null,
      currentServerVersion: details?.currentServerVersion ?? null,
      invalidFields: (details?.invalidFields ?? []).map((entry) => ({
        fieldKey: String(entry.fieldKey || "request").slice(0, 64),
        itemId: entry.itemId == null ? null : String(entry.itemId).slice(0, 100),
        reason: String(entry.reason || "Invalid value").slice(0, 300),
      })),
    },
  };
}

export class ApiV1HttpError extends Error {
  readonly status: number;
  readonly errorCode: string;
  readonly details: ErrorDetails;

  constructor(init: ApiV1ErrorInit) {
    super(init.message);
    this.name = "ApiV1HttpError";
    this.status = init.status;
    this.errorCode = init.errorCode;
    this.details = {
      caseId: init.caseId ?? null,
      expectedServerVersion: init.expectedServerVersion ?? null,
      currentServerVersion: init.currentServerVersion ?? null,
      invalidFields: init.invalidFields ?? [],
    };
  }
}

export function v1ErrorResponse(error: unknown, requestId = generateRequestId()): Response {
  if (error instanceof ApiV1HttpError) {
    return Response.json(
      buildErrorEnvelope(error.errorCode, error.message, error.details, requestId),
      { status: error.status, headers: { "Cache-Control": "private, no-store" } },
    );
  }
  const errObj = error as { code?: string; message?: string } | undefined;
  console.error("API v1 operation failed", {
    requestId,
    code: errObj?.code,
    message: errObj?.message ?? String(error),
  });
  return Response.json(
    buildErrorEnvelope("SERVICE_UNAVAILABLE", "系統暫時繁忙，請稍後重試。", undefined, requestId),
    { status: 503, headers: { "Cache-Control": "private, no-store" } },
  );
}

export function unauthorizedV1Error(): ApiV1HttpError {
  return new ApiV1HttpError({
    status: 401,
    errorCode: "UNAUTHORIZED",
    message: "登入已過期，請重新登入。",
  });
}

export function forbiddenOriginV1Error(invalidFields?: InvalidFieldDetail[]): ApiV1HttpError {
  return new ApiV1HttpError({
    status: 403,
    errorCode: "FORBIDDEN_ORIGIN",
    message: "請求來源未獲授權。",
    invalidFields,
  });
}

const MAX_JSON_BODY_BYTES = 1_000_000;

export async function parseJsonBodyV1(request: Request): Promise<Record<string, unknown>> {
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (Number.isFinite(declaredLength) && declaredLength > MAX_JSON_BODY_BYTES) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_REQUEST_BODY",
      message: "請求內容格式不正確。",
      invalidFields: [{ fieldKey: "body", itemId: null, reason: "Request payload exceeds 1MB limit" }],
    });
  }
  const raw = await request.text();
  if (raw.length > MAX_JSON_BODY_BYTES) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_REQUEST_BODY",
      message: "請求內容格式不正確。",
      invalidFields: [{ fieldKey: "body", itemId: null, reason: "Request payload exceeds 1MB limit" }],
    });
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_REQUEST_BODY",
      message: "請求內容格式不正確。",
      invalidFields: [{ fieldKey: "body", itemId: null, reason: "Malformed JSON body" }],
    });
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new ApiV1HttpError({
      status: 400,
      errorCode: "INVALID_REQUEST_BODY",
      message: "請求內容格式不正確。",
      invalidFields: [{ fieldKey: "body", itemId: null, reason: "JSON body must be an object" }],
    });
  }
  return parsed as Record<string, unknown>;
}

export function zodIssuesToInvalidFields(
  issues: ReadonlyArray<{ code?: string; path: ReadonlyArray<PropertyKey>; message: string; keys?: ReadonlyArray<string> }>,
): InvalidFieldDetail[] {
  const fields: InvalidFieldDetail[] = [];
  for (const issue of issues) {
    if (issue.code === "unrecognized_keys" && Array.isArray(issue.keys) && issue.keys.length > 0) {
      for (const key of issue.keys) {
        fields.push({
          fieldKey: String(key).slice(0, 64),
          itemId: null,
          reason: `Unrecognized field: ${key}`,
        });
      }
      continue;
    }
    const fieldKey = issue.path.length > 0 ? String(issue.path[0]) : "request";
    fields.push({
      fieldKey: fieldKey.slice(0, 64),
      itemId: null,
      reason: issue.message.slice(0, 300),
    });
  }
  return fields;
}
