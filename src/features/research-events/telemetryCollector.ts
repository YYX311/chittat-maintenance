import {
  ApiV1Error,
  postResearchTelemetryV1,
  type V1Transport,
} from "../../api/v1/client";
import type {
  FieldKey,
  ResearchPhase,
  ResearchTelemetryV1Response,
  StaffRole,
  TelemetryEventInputV1,
  TelemetryEventName,
  TelemetryStepKey,
} from "../../api/v1/types";

export const TELEMETRY_STUDY_ID = "service-handover" as const;
export const TELEMETRY_SCHEMA_VERSION = 2 as const;
export const TELEMETRY_MAX_BATCH_SIZE = 40;
export const SLOW_REQUEST_THRESHOLD_MS = 1500;
export const ACTIVE_DURATION_MIN_MS = 1000;
export const ACTIVE_DURATION_MAX_MS = 600_000;

export const TELEMETRY_EVENT_NAMES: readonly TelemetryEventName[] = [
  "form.stepLeave",
  "form.validationBlock",
  "form.fieldRefill",
  "net.offline",
  "net.reconnect",
  "net.slowRequest",
  "net.apiError",
  "pwa.queuedOffline",
  "check.assigned",
  "check.shown",
  "check.goField",
  "check.confirmed",
  "survey.shown",
  "survey.effort",
  "survey.fatigue",
  "survey.skipped",
] as const;

const UUID_V4_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

let eventSeq = 0;

export function makeTelemetryEventId(prefix = "evt"): string {
  eventSeq += 1;
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${eventSeq.toString(36)}-${rand}`.slice(
    0,
    100,
  );
}

export function isValidCaseUuid(caseId: string | null | undefined): caseId is string {
  return typeof caseId === "string" && UUID_V4_RE.test(caseId);
}

function clampActiveDurationMs(durationMs: number): number | null {
  if (!Number.isFinite(durationMs) || durationMs < ACTIVE_DURATION_MIN_MS) {
    return null;
  }
  return Math.min(ACTIVE_DURATION_MAX_MS, Math.round(durationMs));
}

export interface TelemetryEventOptions {
  id?: string;
  occurredAtMs?: number;
}

export function createStepLeaveEvent(
  caseId: string,
  stepKey: TelemetryStepKey,
  activeDurationMs: number,
  options: TelemetryEventOptions & { gaps?: {idle: number; hidden: number} } = {},
): TelemetryEventInputV1 | null {
  if (!isValidCaseUuid(caseId)) return null;
  const gaps = options.gaps;
  if (gaps && activeDurationMs + gaps.idle + gaps.hidden < 1000) return null;
  const clamped = gaps ? Math.min(ACTIVE_DURATION_MAX_MS, Math.round(activeDurationMs)) : clampActiveDurationMs(activeDurationMs);
  if (clamped === null) return null;
  return {
    id: options.id ?? makeTelemetryEventId("step"),
    schemaVersion: TELEMETRY_SCHEMA_VERSION,
    caseId,
    eventName: "form.stepLeave",
    occurredAtMs: Math.round(options.occurredAtMs ?? Date.now()),
    stepKey,
    fieldKey: null,
    activeDurationMs: clamped,
    ...(gaps && {idleDurationMs:Math.min(gaps.idle,604800000), hiddenDurationMs:Math.min(gaps.hidden,604800000)}),
    ratingValue: null,
    caseVersion: null,
    errorCode: null,
  };
}

export function createValidationBlockEvent(
  caseId: string,
  stepKey: TelemetryStepKey,
  fieldKey: FieldKey | null,
  options: TelemetryEventOptions = {},
): TelemetryEventInputV1 | null {
  if (!isValidCaseUuid(caseId)) return null;
  return {
    id: options.id ?? makeTelemetryEventId("val"),
    schemaVersion: TELEMETRY_SCHEMA_VERSION,
    caseId,
    eventName: "form.validationBlock",
    occurredAtMs: Math.round(options.occurredAtMs ?? Date.now()),
    stepKey,
    fieldKey,
    activeDurationMs: null,
    ratingValue: null,
    caseVersion: null,
    errorCode: null,
  };
}

export function createFieldRefillEvent(
  caseId: string,
  stepKey: TelemetryStepKey,
  fieldKey: FieldKey,
  options: TelemetryEventOptions = {},
): TelemetryEventInputV1 | null {
  if (!isValidCaseUuid(caseId)) return null;
  return {
    id: options.id ?? makeTelemetryEventId("refill"),
    schemaVersion: TELEMETRY_SCHEMA_VERSION,
    caseId,
    eventName: "form.fieldRefill",
    occurredAtMs: Math.round(options.occurredAtMs ?? Date.now()),
    stepKey,
    fieldKey,
    activeDurationMs: null,
    ratingValue: null,
    caseVersion: null,
    errorCode: null,
  };
}

export function createOfflineEvent(
  caseId: string,
  options: TelemetryEventOptions = {},
): TelemetryEventInputV1 | null {
  if (!isValidCaseUuid(caseId)) return null;
  return {
    id: options.id ?? makeTelemetryEventId("offline"),
    schemaVersion: TELEMETRY_SCHEMA_VERSION,
    caseId,
    eventName: "net.offline",
    occurredAtMs: Math.round(options.occurredAtMs ?? Date.now()),
    stepKey: null,
    fieldKey: null,
    activeDurationMs: null,
    ratingValue: null,
    caseVersion: null,
    errorCode: null,
  };
}

export function createReconnectEvent(
  caseId: string,
  options: TelemetryEventOptions = {},
): TelemetryEventInputV1 | null {
  if (!isValidCaseUuid(caseId)) return null;
  return {
    id: options.id ?? makeTelemetryEventId("reconn"),
    schemaVersion: TELEMETRY_SCHEMA_VERSION,
    caseId,
    eventName: "net.reconnect",
    occurredAtMs: Math.round(options.occurredAtMs ?? Date.now()),
    stepKey: null,
    fieldKey: null,
    activeDurationMs: null,
    ratingValue: null,
    caseVersion: null,
    errorCode: null,
  };
}

export function createSlowRequestEvent(
  caseId: string,
  activeDurationMs: number,
  options: TelemetryEventOptions = {},
): TelemetryEventInputV1 | null {
  if (!isValidCaseUuid(caseId)) return null;
  if (!Number.isFinite(activeDurationMs) || activeDurationMs < SLOW_REQUEST_THRESHOLD_MS) {
    return null;
  }
  const clamped = clampActiveDurationMs(activeDurationMs);
  if (clamped === null) return null;
  return {
    id: options.id ?? makeTelemetryEventId("slow"),
    schemaVersion: TELEMETRY_SCHEMA_VERSION,
    caseId,
    eventName: "net.slowRequest",
    occurredAtMs: Math.round(options.occurredAtMs ?? Date.now()),
    stepKey: null,
    fieldKey: null,
    activeDurationMs: clamped,
    ratingValue: null,
    caseVersion: null,
    errorCode: null,
  };
}

export function createApiErrorEvent(
  caseId: string,
  errorCode: string,
  options: TelemetryEventOptions = {},
): TelemetryEventInputV1 | null {
  if (!isValidCaseUuid(caseId)) return null;
  const trimmed = errorCode.trim().slice(0, 64);
  if (!trimmed) return null;
  return {
    id: options.id ?? makeTelemetryEventId("apierr"),
    schemaVersion: TELEMETRY_SCHEMA_VERSION,
    caseId,
    eventName: "net.apiError",
    occurredAtMs: Math.round(options.occurredAtMs ?? Date.now()),
    stepKey: null,
    fieldKey: null,
    activeDurationMs: null,
    ratingValue: null,
    caseVersion: null,
    errorCode: trimmed,
  };
}

export function createQueuedOfflineEvent(
  caseId: string,
  options: TelemetryEventOptions = {},
): TelemetryEventInputV1 | null {
  if (!isValidCaseUuid(caseId)) return null;
  return {
    id: options.id ?? makeTelemetryEventId("pwaq"),
    schemaVersion: TELEMETRY_SCHEMA_VERSION,
    caseId,
    eventName: "pwa.queuedOffline",
    occurredAtMs: Math.round(options.occurredAtMs ?? Date.now()),
    stepKey: null,
    fieldKey: null,
    activeDurationMs: null,
    ratingValue: null,
    caseVersion: null,
    errorCode: null,
  };
}

export function createMrtCheckEvent(
  caseId: string,
  eventName: "check.assigned" | "check.shown" | "check.goField" | "check.confirmed",
  params: {
    stepKey?: "control" | "check" | null;
    fieldKey?: FieldKey | null;
    riskCount?: number | null;
  } = {},
  options: TelemetryEventOptions = {},
): TelemetryEventInputV1 | null {
  if (!isValidCaseUuid(caseId)) return null;
  let ratingValue: number | null = null;
  if (
    (eventName === "check.assigned" || eventName === "check.shown") &&
    typeof params.riskCount === "number" &&
    Number.isFinite(params.riskCount)
  ) {
    ratingValue = Math.max(1, Math.min(9, Math.round(params.riskCount)));
  }
  return {
    id: options.id ?? makeTelemetryEventId("mrt"),
    schemaVersion: TELEMETRY_SCHEMA_VERSION,
    caseId,
    eventName,
    occurredAtMs: Math.round(options.occurredAtMs ?? Date.now()),
    stepKey: eventName === "check.assigned" ? (params.stepKey ?? null) : null,
    fieldKey: eventName === "check.goField" ? (params.fieldKey ?? null) : null,
    activeDurationMs: null,
    ratingValue,
    caseVersion: null,
    errorCode: null,
  };
}

export function createSurveyShownEvent(
  caseId: string,
  caseVersion: number,
  options: TelemetryEventOptions = {},
): TelemetryEventInputV1 | null {
  if (!isValidCaseUuid(caseId) || !Number.isInteger(caseVersion) || caseVersion < 1) {
    return null;
  }
  return {
    id: options.id ?? makeTelemetryEventId("survshow"),
    schemaVersion: TELEMETRY_SCHEMA_VERSION,
    caseId,
    eventName: "survey.shown",
    occurredAtMs: Math.round(options.occurredAtMs ?? Date.now()),
    stepKey: null,
    fieldKey: null,
    activeDurationMs: null,
    ratingValue: null,
    caseVersion,
    errorCode: null,
  };
}

export function createSurveyEffortEvent(
  caseId: string,
  caseVersion: number,
  ratingValue: number,
  options: TelemetryEventOptions = {},
): TelemetryEventInputV1 | null {
  if (
    !isValidCaseUuid(caseId) ||
    !Number.isInteger(caseVersion) ||
    caseVersion < 1 ||
    !Number.isInteger(ratingValue) ||
    ratingValue < 1 ||
    ratingValue > 9
  ) {
    return null;
  }
  return {
    id: options.id ?? makeTelemetryEventId("effort"),
    schemaVersion: TELEMETRY_SCHEMA_VERSION,
    caseId,
    eventName: "survey.effort",
    occurredAtMs: Math.round(options.occurredAtMs ?? Date.now()),
    stepKey: null,
    fieldKey: null,
    activeDurationMs: null,
    ratingValue,
    caseVersion,
    errorCode: null,
  };
}

export function createSurveyFatigueEvent(
  caseId: string,
  caseVersion: number,
  ratingValue: number,
  options: TelemetryEventOptions = {},
): TelemetryEventInputV1 | null {
  if (
    !isValidCaseUuid(caseId) ||
    !Number.isInteger(caseVersion) ||
    caseVersion < 1 ||
    !Number.isInteger(ratingValue) ||
    ratingValue < 1 ||
    ratingValue > 7
  ) {
    return null;
  }
  return {
    id: options.id ?? makeTelemetryEventId("fatigue"),
    schemaVersion: TELEMETRY_SCHEMA_VERSION,
    caseId,
    eventName: "survey.fatigue",
    occurredAtMs: Math.round(options.occurredAtMs ?? Date.now()),
    stepKey: null,
    fieldKey: null,
    activeDurationMs: null,
    ratingValue,
    caseVersion,
    errorCode: null,
  };
}

export function createSurveySkippedEvent(
  caseId: string,
  caseVersion: number,
  options: TelemetryEventOptions = {},
): TelemetryEventInputV1 | null {
  if (!isValidCaseUuid(caseId) || !Number.isInteger(caseVersion) || caseVersion < 1) {
    return null;
  }
  return {
    id: options.id ?? makeTelemetryEventId("survskip"),
    schemaVersion: TELEMETRY_SCHEMA_VERSION,
    caseId,
    eventName: "survey.skipped",
    occurredAtMs: Math.round(options.occurredAtMs ?? Date.now()),
    stepKey: null,
    fieldKey: null,
    activeDurationMs: null,
    ratingValue: null,
    caseVersion,
    errorCode: null,
  };
}

export interface TelemetryCollectorOptions {
  workspaceRole?: StaffRole;
  transport?: V1Transport;
  flushDelayMs?: number;
  maxBatchSize?: number;
  maxQueueSize?: number;
  onFlushed?: (response: ResearchTelemetryV1Response) => void;
  onBudgetExceeded?: (error: ApiV1Error) => void;
}

export interface TelemetryCollectorSnapshot {
  pendingCount: number;
  flushedCount: number;
  deduplicatedCount: number;
  budgetExhausted: boolean;
  collectionActive: boolean;
  phase: ResearchPhase | null;
}

export class TelemetryCollector {
  private queue: TelemetryEventInputV1[] = [];
  private seenIds = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private flushing = false;
  private flushPromise: Promise<ResearchTelemetryV1Response[]> | null = null;
  private budgetExhausted = false;
  private collectionActive = true;
  private phase: ResearchPhase | null = null;
  private flushedCount = 0;
  private deduplicatedCount = 0;
  private workspaceRole?: StaffRole;
  private readonly transport?: V1Transport;
  private readonly flushDelayMs: number;
  private readonly maxBatchSize: number;
  private readonly maxQueueSize: number;
  private readonly onFlushed?: (response: ResearchTelemetryV1Response) => void;
  private readonly onBudgetExceeded?: (error: ApiV1Error) => void;

  constructor(options: TelemetryCollectorOptions = {}) {
    this.workspaceRole = options.workspaceRole;
    this.transport = options.transport;
    this.flushDelayMs = options.flushDelayMs ?? 3000;
    this.maxBatchSize = Math.max(
      1,
      Math.min(TELEMETRY_MAX_BATCH_SIZE, options.maxBatchSize ?? TELEMETRY_MAX_BATCH_SIZE),
    );
    this.maxQueueSize = Math.max(this.maxBatchSize, options.maxQueueSize ?? 200);
    this.onFlushed = options.onFlushed;
    this.onBudgetExceeded = options.onBudgetExceeded;
  }

  setWorkspaceRole(role?: StaffRole): void {
    this.workspaceRole = role;
  }

  enqueue(event: TelemetryEventInputV1 | null): boolean {
    if (!event || this.budgetExhausted || !this.collectionActive) {
      return false;
    }
    if (this.seenIds.has(event.id)) {
      return false;
    }
    this.seenIds.add(event.id);
    if (this.queue.length >= this.maxQueueSize) {
      this.queue.shift();
    }
    this.queue.push(event);
    if (this.queue.length >= this.maxBatchSize) {
      void this.flush();
    } else {
      this.scheduleFlush();
    }
    return true;
  }

  private scheduleFlush(): void {
    if (this.timer !== null || this.budgetExhausted || !this.collectionActive) {
      return;
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, this.flushDelayMs);
  }

  async flush(): Promise<ResearchTelemetryV1Response[]> {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.flushPromise) {
      const prior = await this.flushPromise;
      if (this.queue.length > 0 && !this.budgetExhausted && this.collectionActive) {
        const rest = await this.flush();
        return [...prior, ...rest];
      }
      return prior;
    }
    if (this.flushing || this.budgetExhausted || !this.collectionActive || this.queue.length === 0) {
      return [];
    }
    this.flushing = true;
    const run = (async (): Promise<ResearchTelemetryV1Response[]> => {
      const responses: ResearchTelemetryV1Response[] = [];
      try {
        while (
          this.queue.length > 0 &&
          !this.budgetExhausted &&
          this.collectionActive
        ) {
          const batch = this.queue.splice(0, this.maxBatchSize);
          try {
            const res = await postResearchTelemetryV1(
              {
                studyId: TELEMETRY_STUDY_ID,
                events: batch,
              },
              {
                workspaceRole: this.workspaceRole,
                transport: this.transport,
              },
            );
            this.flushedCount += res.recordedCount;
            this.deduplicatedCount += res.deduplicatedCount;
            this.collectionActive = res.collectionActive;
            this.phase = res.phase;
            responses.push(res);
            this.onFlushed?.(res);
          } catch (err) {
            if (
              err instanceof ApiV1Error &&
              (err.status === 429 ||
                err.errorCode === "TELEMETRY_DAILY_BUDGET_EXCEEDED")
            ) {
              this.budgetExhausted = true;
              this.queue = [];
              this.onBudgetExceeded?.(err);
              break;
            }
            if (err instanceof ApiV1Error && err.status >= 400 && err.status < 500) {
              // Drop invalid client batch so it does not poison subsequent flushes
              break;
            }
            // Transient error: re-queue batch at the front bounded by maxQueueSize
            this.queue = [...batch, ...this.queue].slice(0, this.maxQueueSize);
            break;
          }
        }
      } finally {
        this.flushing = false;
        this.flushPromise = null;
      }
      return responses;
    })();
    this.flushPromise = run;
    return run;
  }

  getSnapshot(): TelemetryCollectorSnapshot {
    return {
      pendingCount: this.queue.length,
      flushedCount: this.flushedCount,
      deduplicatedCount: this.deduplicatedCount,
      budgetExhausted: this.budgetExhausted,
      collectionActive: this.collectionActive,
      phase: this.phase,
    };
  }

  dispose(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}

export function createTelemetryCollector(
  options: TelemetryCollectorOptions = {},
): TelemetryCollector {
  return new TelemetryCollector(options);
}
