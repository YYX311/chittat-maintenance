import { resolveResearchWindow } from "./research-periods";
import { getDailyEffort } from "./daily-effort";
import { officeIntakeMetrics, type OfficeIntakeMetrics } from "../office-intake-metrics";
import type { Staff } from "../access";
import type { Queryable } from "../case-service";
import { ApiV1HttpError, generateRequestId } from "./http";
import {
  assertResearchAdminV1,
  pseudonymizeIdV1,
  type ResearchAdminOptionsV1,
} from "./research-events-service";
import {
  RETURNABLE_FIELD_KEYS,
  type ResearchSnapshotRefreshBodyV1,
  type ResearchWindowQueryV1,
} from "./schemas";

// ============================================================================
// §8.1 Overview Types
// ============================================================================

export type EvidenceLevelV1 = "strong" | "moderate" | "preliminary" | "insufficient";

export interface KpiSparklinePointV1 {
  weekStart: string;
  value: number | null;
  n: number;
}

export interface KpiMetricCardV1 {
  label: string;
  unit: "ratio" | "minutes" | "hours" | "count";
  currentValue: number | null;
  previousPeriodValue: number | null;
  deltaValue: number | null;
  deltaDirection: "up" | "down" | "flat" | "unavailable";
  isImprovement: boolean | null;
  sampleSize: number;
  weeklySparkline: KpiSparklinePointV1[];
}

export interface ResearchDataHealthV1 {
  firstReview?: { passed:number; returned:number };
  dailyEffort?: {
    responses: number;
    mean: number | null;
    days: Array<{ day: string; n: number; mean: number; reviewed: number; returned: number; correctedOrders: number }>;
  };
  fieldEvidence?: {
    reviewed: number;
    returned: number;
    codedReturns: number;
    correctedOrders: number;
    fields: Array<{ key: string; returned: number; corrected: number }>;
  };
  officeCorrections?: number;
  stepTime?: Array<{role:string; activeMs:number; idleMs:number; hiddenMs:number; segments:number; legacy:number}>;
  telemetryCoverageRate: number | null;
  totalEpisodes: number;
  activeWorkerCount: number;
  surveyResponseRate: number | null;
  missingTimingCount: number;
  warnings: string[];
}

export interface ResearchWeeklyInsightV1 {
  id: string;
  headline: string;
  plainDetail: string;
  sampleSize: number;
  evidenceLevel: EvidenceLevelV1;
  targetTab: "processMap" | "laboratory" | "codings";
}

export interface ResearchOverviewResponseV1 {
  officeIntake: OfficeIntakeMetrics;
  rangeFrom: string;
  rangeTo: string;
  computedAt: string;
  dataHealth: ResearchDataHealthV1;
  northStarKpis: {
    firstPassYield: KpiMetricCardV1;
    submitToConfirmMinutes: KpiMetricCardV1;
    fieldToInvoiceHours: KpiMetricCardV1;
    returnedEpisodeCount: KpiMetricCardV1;
  };
  weeklyInsights: ResearchWeeklyInsightV1[];
}

// ============================================================================
// §8.2 Process Map & SPC / Survival Types
// ============================================================================

export interface DfgNodeV1 {
  nodeId: string;
  label: string;
  caseCount: number;
  activeStayingCount: number;
}

export interface DfgEdgeReasonCountV1 {
  reasonCode: string;
  count: number;
}

export interface DfgEdgeFieldCountV1 {
  fieldKey: string;
  count: number;
}

export interface DfgEdgeV1 {
  edgeId: string;
  sourceNodeId: string;
  targetNodeId: string;
  transitionCount: number;
  medianMinutes: number;
  p90Minutes: number;
  isBottleneck: boolean;
  isReturnLoop: boolean;
  topReasons: DfgEdgeReasonCountV1[];
  topFields: DfgEdgeFieldCountV1[];
  sampleCaseAliases: string[];
}

export interface ProcessVariantV1 {
  pathLabels: string[];
  caseCount: number;
  shareRatio: number;
  isConformingIdealPath: boolean;
}

export interface SpcControlPointV1 {
  weekStart: string;
  totalSubmissions: number;
  returnedCount: number;
  returnRate: number | null;
  lowerControlLimit: number | null;
  upperControlLimit: number | null;
  limitMethod: "exactBinomial" | "normal3Sigma" | "none";
  lowSampleWarning: boolean;
  outOfControl: boolean;
}

export interface SpcControlChartV1 {
  metricName: string;
  centerLine: number | null;
  points: SpcControlPointV1[];
}

export interface SurvivalCurveStepV1 {
  elapsedHours: number;
  unconfirmedProbability: number;
  atRiskCount: number;
  censoredAtStepCount: number;
}

export interface SurvivalCurveV1 {
  totalSubmittedCases: number;
  confirmedEventCount: number;
  rightCensoredCount: number;
  medianSurvivalHours: number | null;
  steps: SurvivalCurveStepV1[];
}

export interface ResearchProcessMapResponseV1 {
  dfgNodes: DfgNodeV1[];
  dfgEdges: DfgEdgeV1[];
  variants: ProcessVariantV1[];
  spcControlChart: SpcControlChartV1;
  survivalCurve: SurvivalCurveV1;
}

// ============================================================================
// §8.3 Laboratory & Shadow Risk Model Types
// ============================================================================

export type HypothesisCodeV1 = "H1" | "H2" | "H3" | "H4";

export interface ResearchHypothesisV1 {
  hypothesisCode: HypothesisCodeV1;
  title: string;
  currentSampleSize: number;
  targetSampleSize: number;
  evidenceLevel: EvidenceLevelV1;
  plainSummary: string;
  posteriorMeanEffect: number | null;
  hdi95Lower: number | null;
  hdi95Upper: number | null;
  posteriorDirectionProb: number | null;
}

export interface MrtSummaryV1 {
  controlCount: number;
  controlReturnRate: number | null;
  checkCardCount: number;
  checkCardReturnRate: number | null;
}

export interface ShadowCalibrationBinV1 {
  binIndex: number;
  meanPredictedProb: number;
  observedReturnRate: number;
  count: number;
}

export interface ShadowShapFeatureV1 {
  featureName: string;
  plainLabel: string;
  meanAbsShap: number;
}

export interface ShadowRiskModelV1 {
  deploymentMode: "shadowOnly" | "mrtArm";
  modelVersion: string;
  evaluatedCaseCount: number;
  promotionThresholdCases: number;
  aucRoc: number | null;
  brierScore: number | null;
  readyForMrtPromotion: boolean;
  calibrationBins: ShadowCalibrationBinV1[];
  topShapFeatures: ShadowShapFeatureV1[];
}

export interface ResearchLaboratoryResponseV1 {
  snapshotStatus: "ready" | "pendingBatch";
  algoVersion: string;
  computedAt: string | null;
  hypotheses: ResearchHypothesisV1[];
  mrtSummary: MrtSummaryV1;
  shadowRiskModel: ShadowRiskModelV1;
}

// ============================================================================
// §8.4 Snapshot Refresh Types
// ============================================================================

export type SnapshotDispatchModeV1 =
  | "webhookDispatched"
  | "queuedForNextBatch"
  | "dockerWorkerClaimed";

export interface ResearchSnapshotRefreshResponseV1 {
  jobId: string;
  status: "queued" | "running";
  requestedAt: string;
  dispatchMode: SnapshotDispatchModeV1;
}

export interface ResearchSnapshotRefreshOptionsV1 extends ResearchAdminOptionsV1 {
  webhookUrl?: string;
  webhookToken?: string;
  fetchImpl?: typeof fetch;
  dockerWorkerEnabled?: boolean;
}

// ============================================================================
// Pure Utilities (Workers + Node.js Isomorphic)
// ============================================================================

const DAY_MS = 86_400_000;
const HK_OFFSET_MS = 8 * 3_600_000;
const REFRESH_DEDUP_WINDOW_MS = 5 * 60 * 1000;
const SHADOW_PROMOTION_MIN_CASES = 200;
const SHADOW_PROMOTION_MAX_BRIER = 0.2;
const SHADOW_PROMOTION_MIN_AUC = 0.7;

const DFG_NODE_DEFS: ReadonlyArray<{ nodeId: string; label: string }> = [
  { nodeId: "fieldFill", label: "現場填單" },
  { nodeId: "submitted", label: "已提交待覆核" },
  { nodeId: "returned", label: "退回師傅補充" },
  { nodeId: "confirmed", label: "維修部已確認" },
  { nodeId: "issued", label: "已簽發報價/發票" },
];

const DFG_NODE_LABEL_MAP = new Map<string, string>(
  DFG_NODE_DEFS.map((n) => [n.nodeId, n.label]),
);

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function toIsoUtc(value: unknown, fallback: Date): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  if (typeof value === "string" && value.trim()) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }
  return fallback.toISOString();
}

function toMs(value: unknown): number | null {
  if (value instanceof Date) {
    const t = value.getTime();
    return Number.isFinite(t) ? t : null;
  }
  if (typeof value === "string" && value.trim()) {
    const t = Date.parse(value);
    return Number.isFinite(t) ? t : null;
  }
  return null;
}

function isTestCaseData(
  serviceNo: unknown,
  data: Record<string, unknown> | null | undefined,
): boolean {
  const sNo = String(serviceNo ?? "").trim();
  if (/^TEST/i.test(sNo)) return true;
  if (!data || typeof data !== "object") return false;
  if (data.isTest === true || data.isTest === "true") return true;
  return [data.customer, data.notes, data.address].some(value =>
    /\[TEST\]|灰度測試|灰度测试|灰度實測|灰度实测/i.test(String(value ?? "")),
  );
}

function addDaysYmd(ymd: string, deltaDays: number): string {
  const baseMs = Date.parse(`${ymd}T00:00:00.000Z`);
  return new Date(baseMs + deltaDays * DAY_MS).toISOString().slice(0, 10);
}

function getWeekStartMondayYmd(ms: number): string {
  const d = new Date(ms + 8 * 3600000); // Hong Kong calendar week
  const utcDay = d.getUTCDay(); // 0=Sun, 1=Mon, ...
  const diffToMonday = utcDay === 0 ? -6 : 1 - utcDay;
  const mondayMs =
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) +
    diffToMonday * DAY_MS;
  return new Date(mondayMs).toISOString().slice(0, 10);
}

function quantile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 1) return sorted[0];
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function classifyEvidenceLevel(sampleSize: number): EvidenceLevelV1 {
  if (sampleSize >= 100) return "strong";
  if (sampleSize >= 30) return "moderate";
  if (sampleSize >= 10) return "preliminary";
  return "insufficient";
}

function buildKpiCard(params: {
  label: string;
  unit: "ratio" | "minutes" | "hours" | "count";
  currentValue: number | null;
  previousPeriodValue: number | null;
  higherIsBetter: boolean;
  sampleSize: number;
  weeklySparkline: KpiSparklinePointV1[];
}): KpiMetricCardV1 {
  const {
    label,
    unit,
    currentValue,
    previousPeriodValue,
    higherIsBetter,
    sampleSize,
    weeklySparkline,
  } = params;

  let deltaValue: number | null = null;
  let deltaDirection: "up" | "down" | "flat" | "unavailable" = "unavailable";
  let isImprovement: boolean | null = null;

  if (currentValue !== null && previousPeriodValue !== null) {
    const rawDelta = currentValue - previousPeriodValue;
    deltaValue =
      unit === "ratio"
        ? round4(rawDelta)
        : unit === "count"
          ? Math.round(rawDelta)
          : round1(rawDelta);

    if (Math.abs(deltaValue) < 1e-9) {
      deltaValue = 0;
      deltaDirection = "flat";
      isImprovement = null;
    } else if (deltaValue > 0) {
      deltaDirection = "up";
      isImprovement = higherIsBetter;
    } else {
      deltaDirection = "down";
      isImprovement = !higherIsBetter;
    }
  }

  return {
    label,
    unit,
    currentValue,
    previousPeriodValue,
    deltaValue,
    deltaDirection,
    isImprovement,
    sampleSize,
    weeklySparkline,
  };
}

/**
 * Computes exact binomial control limits for SPC p-chart when n < 20,
 * or 3-sigma normal approximation limits when n >= 20.
 * Exported for deterministic unit testing.
 */
export function computeSpcControlLimitsV1(
  n: number,
  centerLine: number | null,
  alpha = 0.0027,
): {
  lowerControlLimit: number | null;
  upperControlLimit: number | null;
  limitMethod: "exactBinomial" | "normal3Sigma" | "none";
  lowSampleWarning: boolean;
} {
  if (n <= 0 || centerLine === null || !Number.isFinite(centerLine)) {
    return {
      lowerControlLimit: null,
      upperControlLimit: null,
      limitMethod: "none",
      lowSampleWarning: true,
    };
  }

  const p = Math.min(1, Math.max(0, centerLine));

  if (n < 20) {
    if (p <= 0) {
      return {
        lowerControlLimit: 0,
        upperControlLimit: 0,
        limitMethod: "exactBinomial",
        lowSampleWarning: true,
      };
    }
    if (p >= 1) {
      return {
        lowerControlLimit: 1,
        upperControlLimit: 1,
        limitMethod: "exactBinomial",
        lowSampleWarning: true,
      };
    }

    // Exact binomial PMF via stable recurrence
    const pmf: number[] = new Array(n + 1).fill(0);
    pmf[0] = Math.pow(1 - p, n);
    const odds = p / (1 - p);
    for (let k = 0; k < n; k += 1) {
      pmf[k + 1] = pmf[k] * ((n - k) / (k + 1)) * odds;
    }

    const lowerTail = alpha / 2;
    const upperTail = 1 - alpha / 2;

    let cdf = 0;
    let kLower = 0;
    let foundLower = false;
    let kUpper = n;
    let foundUpper = false;

    for (let k = 0; k <= n; k += 1) {
      cdf += pmf[k];
      if (!foundLower && cdf > lowerTail) {
        kLower = k;
        foundLower = true;
      }
      if (!foundUpper && cdf >= upperTail) {
        kUpper = k;
        foundUpper = true;
      }
    }

    return {
      lowerControlLimit: round4(Math.max(0, Math.min(1, kLower / n))),
      upperControlLimit: round4(Math.max(0, Math.min(1, kUpper / n))),
      limitMethod: "exactBinomial",
      lowSampleWarning: true,
    };
  }

  // n >= 20: 3-sigma normal approximation
  const se = Math.sqrt((p * (1 - p)) / n);
  const lcl = Math.max(0, p - 3 * se);
  const ucl = Math.min(1, p + 3 * se);

  return {
    lowerControlLimit: round4(lcl),
    upperControlLimit: round4(ucl),
    limitMethod: "normal3Sigma",
    lowSampleWarning: false,
  };
}

export interface SurvivalObservationV1 {
  elapsedHours: number;
  confirmed: boolean;
}

/**
 * Empirical Kaplan-Meier estimator for handover confirmation cycle time,
 * explicitly accounting for right-censored unconfirmed cases.
 * Exported for deterministic unit testing.
 */
export function computeKaplanMeierSurvivalV1(
  observations: SurvivalObservationV1[],
): SurvivalCurveV1 {
  const totalSubmittedCases = observations.length;
  if (totalSubmittedCases === 0) {
    return {
      totalSubmittedCases: 0,
      confirmedEventCount: 0,
      rightCensoredCount: 0,
      medianSurvivalHours: null,
      steps: [],
    };
  }

  let confirmedEventCount = 0;
  let rightCensoredCount = 0;

  const grouped = new Map<number, { events: number; censored: number }>();
  for (const obs of observations) {
    const t = round2(Math.max(0, obs.elapsedHours));
    const bucket = grouped.get(t) ?? { events: 0, censored: 0 };
    if (obs.confirmed) {
      bucket.events += 1;
      confirmedEventCount += 1;
    } else {
      bucket.censored += 1;
      rightCensoredCount += 1;
    }
    grouped.set(t, bucket);
  }

  const distinctTimes = [...grouped.keys()].sort((a, b) => a - b);
  let atRisk = totalSubmittedCases;
  let survivalProb = 1.0;
  let medianSurvivalHours: number | null = null;

  const steps: SurvivalCurveStepV1[] = [];

  // Always start with t = 0 anchor if no observations at t = 0
  if (distinctTimes[0] > 0) {
    steps.push({
      elapsedHours: 0,
      unconfirmedProbability: 1.0,
      atRiskCount: totalSubmittedCases,
      censoredAtStepCount: 0,
    });
  }

  for (const t of distinctTimes) {
    const { events, censored } = grouped.get(t)!;
    if (atRisk > 0 && events > 0) {
      survivalProb = survivalProb * (1 - events / atRisk);
    }
    atRisk = Math.max(0, atRisk - events - censored);
    const roundedProb = round4(Math.max(0, Math.min(1, survivalProb)));
    if (medianSurvivalHours === null && roundedProb <= 0.5) {
      medianSurvivalHours = t;
    }
    steps.push({
      elapsedHours: t,
      unconfirmedProbability: roundedProb,
      atRiskCount: atRisk,
      censoredAtStepCount: censored,
    });
  }

  return {
    totalSubmittedCases,
    confirmedEventCount,
    rightCensoredCount,
    medianSurvivalHours,
    steps,
  };
}

/**
 * Hard-locked cold-start gate for the Shadow Risk Model.
 * Enforces deploymentMode = "shadowOnly" and readyForMrtPromotion = false whenever:
 *   - evaluatedCaseCount < 200
 *   - brierScore is null or > 0.20
 *   - aucRoc is null or < 0.70
 * Exported for deterministic unit testing.
 */
export function enforceShadowRiskColdStartGateV1(
  raw: Partial<ShadowRiskModelV1> | null | undefined,
): ShadowRiskModelV1 {
  const evaluatedCaseCount = Math.max(0, Math.floor(Number(raw?.evaluatedCaseCount ?? 0)));
  const promotionThresholdCases = Math.max(
    SHADOW_PROMOTION_MIN_CASES,
    Math.floor(Number(raw?.promotionThresholdCases ?? SHADOW_PROMOTION_MIN_CASES)),
  );

  const rawAuc =
    typeof raw?.aucRoc === "number" && Number.isFinite(raw.aucRoc)
      ? Math.max(0, Math.min(1, round4(raw.aucRoc)))
      : null;
  const rawBrier =
    typeof raw?.brierScore === "number" && Number.isFinite(raw.brierScore)
      ? Math.max(0, Math.min(1, round4(raw.brierScore)))
      : null;

  const passesColdStartGate =
    evaluatedCaseCount >= promotionThresholdCases &&
    rawBrier !== null &&
    rawBrier <= SHADOW_PROMOTION_MAX_BRIER &&
    rawAuc !== null &&
    rawAuc >= SHADOW_PROMOTION_MIN_AUC;

  const readyForMrtPromotion = passesColdStartGate;
  const deploymentMode: "shadowOnly" | "mrtArm" =
    passesColdStartGate && raw?.deploymentMode === "mrtArm" ? "mrtArm" : "shadowOnly";

  const calibrationBins: ShadowCalibrationBinV1[] = Array.isArray(raw?.calibrationBins)
    ? raw.calibrationBins
        .filter(
          (b): b is ShadowCalibrationBinV1 =>
            Boolean(b) &&
            typeof b === "object" &&
            Number.isInteger(b.binIndex) &&
            b.binIndex >= 1 &&
            b.binIndex <= 10 &&
            typeof b.meanPredictedProb === "number" &&
            typeof b.observedReturnRate === "number" &&
            Number.isInteger(b.count) &&
            b.count >= 1,
        )
        .map((b) => ({
          binIndex: b.binIndex,
          meanPredictedProb: Math.max(0, Math.min(1, round4(b.meanPredictedProb))),
          observedReturnRate: Math.max(0, Math.min(1, round4(b.observedReturnRate))),
          count: b.count,
        }))
    : [];

  const topShapFeatures: ShadowShapFeatureV1[] = Array.isArray(raw?.topShapFeatures)
    ? raw.topShapFeatures
        .filter(
          (f): f is ShadowShapFeatureV1 =>
            Boolean(f) &&
            typeof f === "object" &&
            typeof f.featureName === "string" &&
            f.featureName.trim().length > 0 &&
            typeof f.plainLabel === "string" &&
            typeof f.meanAbsShap === "number" &&
            Number.isFinite(f.meanAbsShap) &&
            f.meanAbsShap >= 0,
        )
        .map((f) => ({
          featureName: f.featureName,
          plainLabel: f.plainLabel,
          meanAbsShap: round4(f.meanAbsShap),
        }))
    : [];

  return {
    deploymentMode,
    modelVersion:
      typeof raw?.modelVersion === "string" && raw.modelVersion.trim().length > 0
        ? raw.modelVersion.trim()
        : "lgbm-shadow-0.1.0",
    evaluatedCaseCount,
    promotionThresholdCases,
    aucRoc: rawAuc,
    brierScore: rawBrier,
    readyForMrtPromotion,
    calibrationBins,
    topShapFeatures,
  };
}

// ============================================================================
// §8.1 GET /api/v1/research/overview
// ============================================================================

interface OverviewEpisodeRecord {
  caseId: string;
  revision: number;
  submissionRound: number;
  workerUserId: string;
  submittedMs: number;
  weekStart: string;
  returned: boolean;
  firstPass: boolean | null;
  submitToConfirmMin: number | null;
  fieldToInvoiceHr: number | null;
  hasStepTiming: boolean;
  hasSurveyResponse: boolean;
}

type DailyReviewCounts = { reviewed: number; returned: number; correctedOrders: number };

// A service revision is unique per case. Only the first review qualifies, and
// several comments or line items on one field count once per original order.
function initialFieldEvidence(
  episodes: OverviewEpisodeRecord[],
  returns: Map<string, string[]>,
  corrections: Map<string, string[]>,
) {
  const byDay = new Map<string, DailyReviewCounts>();
  const byField = new Map<string, { key: string; returned: number; corrected: number }>();
  let reviewed = 0, returned = 0, codedReturns = 0, correctedOrders = 0;
  for (const ep of episodes) {
    if (ep.firstPass === null) continue;
    const day = new Date(ep.submittedMs + HK_OFFSET_MS).toISOString().slice(0, 10);
    const counts = byDay.get(day) ?? { reviewed: 0, returned: 0, correctedOrders: 0 };
    byDay.set(day, counts);
    counts.reviewed++;
    reviewed++;
    if (!ep.firstPass) {
      counts.returned++;
      returned++;
    }
    const fields = (ep.firstPass ? corrections : returns).get(ep.caseId);
    if (!fields?.length) continue;
    if (ep.firstPass) {
      counts.correctedOrders++;
      correctedOrders++;
    } else codedReturns++;
    for (const key of fields) {
      const row = byField.get(key) ?? { key, returned: 0, corrected: 0 };
      if (ep.firstPass) row.corrected++;
      else row.returned++;
      byField.set(key, row);
    }
  }
  const fieldEvidence = {
    reviewed, returned, codedReturns, correctedOrders,
    fields: [...byField.values()].sort((a, b) => a.key.localeCompare(b.key)),
  };
  return { fieldEvidence, byDay };
}

// Compare independent daily aggregates only. Small groups contribute to the
// response count but never to either the daily or the overall displayed mean.
function summarizeDailyEffort(
  ratings: Awaited<ReturnType<typeof getDailyEffort>>,
  reviews: Map<string, DailyReviewCounts>,
  now: Date,
): NonNullable<ResearchDataHealthV1["dailyEffort"]> {
  const today = new Date(now.getTime() + HK_OFFSET_MS).toISOString().slice(0, 10);
  let responses = 0, visible = 0, total = 0;
  const days = [];
  for (const { day, n, sum } of ratings) {
    if (day > today) continue;
    responses += n;
    // A changing same-day mean would reveal each new answer by subtraction.
    if (n < 3 || day === today) continue;
    visible += n;
    total += sum;
    const counts = reviews.get(day) ?? { reviewed: 0, returned: 0, correctedOrders: 0 };
    days.push({ day, n, mean: round2(sum / n), ...counts });
  }
  return { responses, mean: visible ? round2(total / visible) : null, days };
}

export async function getResearchOverviewV1(
  client: Queryable,
  staff: Staff,
  query: ResearchWindowQueryV1,
  options: ResearchAdminOptionsV1 = {},
): Promise<ResearchOverviewResponseV1> {
  assertResearchAdminV1(staff, options.researchAdminPhone);

  const now = options.now ?? new Date();
  const window = await resolveResearchWindow(client, query);
  const rangeStartMs = window.start;
  const rangeEndExclusiveMs = window.end;
  const spanDays = Math.max(1, Math.floor((rangeEndExclusiveMs - rangeStartMs) / DAY_MS));

  const prevStartMs = Math.max(window.phaseStart, rangeStartMs - spanDays * DAY_MS);

  // 8-week sparkline window ending on the week containing rangeTo
  const endWeekMonday = getWeekStartMondayYmd(rangeEndExclusiveMs - 1);
  const sparklineWeeks: string[] = [];
  for (let i = 7; i >= 0; i -= 1) {
    sparklineWeeks.push(addDaysYmd(endWeekMonday, -i * 7));
  }
  const sparklineStartMs = Date.parse(`${sparklineWeeks[0]}T00:00:00.000+08:00`);
  const extendedStartIso = new Date(Math.max(window.phaseStart, Math.min(prevStartMs, sparklineStartMs))).toISOString();
  const rangeEndExclusiveIso = new Date(rangeEndExclusiveMs).toISOString();

  // Strictly sequential DB queries (Hyperdrive max:1 safe)
  const versionsRes = await client.query(
    `SELECT
       cv.id,
       cv.case_id,
       cv.revision,
       cv.created_by,
       cv.created_at,
       c.owner_user_id,
       c.service_no AS case_service_no,
       c.created_at AS case_created_at,
       c.data AS case_data
     FROM case_versions cv
     INNER JOIN cases c ON c.id = cv.case_id
     WHERE cv.kind = 'service'
       AND c.deleted_at IS NULL
       AND cv.created_at >= $1::timestamptz
       AND cv.created_at < $2::timestamptz
     ORDER BY cv.created_at ASC, cv.id ASC`,
    [extendedStartIso, rangeEndExclusiveIso],
  );

  const filteredVersions = versionsRes.rows.filter((row) => {
    const caseData =
      row.case_data && typeof row.case_data === "object"
        ? (row.case_data as Record<string, unknown>)
        : null;
    return !(query.excludeTest && isTestCaseData(row.case_service_no, caseData));
  });

  const caseIds = [...new Set(filteredVersions.map((r) => String(r.case_id)))];

  const returnedRounds = new Set<string>();
  const reviewRound = new Map<string, number>();
  const firstOutcome = new Map<string, string>();
  const confirmTimesByCase = new Map<string, number[]>();
  const invoiceTimesByCase = new Map<string, number[]>();
  // Use event end time to include saved drafts even when they have no submission yet.
  const timeResult = await client.query(`SELECT
    CASE WHEN e.actor_role='worker' THEN 'worker' ELSE 'office' END AS role,
    count(*) FILTER (WHERE e.attributes->>'idleDurationMs' IS NULL)::int AS legacy,
    count(*) FILTER (WHERE e.attributes->>'idleDurationMs' IS NOT NULL)::int AS segments,
    COALESCE(sum((e.attributes->>'activeDurationMs')::bigint) FILTER (WHERE e.attributes->>'idleDurationMs' IS NOT NULL),0)::float8 AS "activeMs",
    COALESCE(sum((e.attributes->>'idleDurationMs')::bigint),0)::float8 AS "idleMs",
    COALESCE(sum((e.attributes->>'hiddenDurationMs')::bigint),0)::float8 AS "hiddenMs"
    FROM domain_events_outbox e JOIN cases c ON c.id=e.case_id
    WHERE e.event_type='telemetry.form.stepLeave' AND c.deleted_at IS NULL
      AND e.occurred_at >= $1::timestamptz AND e.occurred_at < $2::timestamptz
      AND (NOT $3::boolean OR NOT (coalesce(c.data->>'isTest','')='true' OR coalesce(c.service_no,'') ILIKE 'TEST%'
        OR concat_ws(' ', c.data->>'customer', c.data->>'notes', c.data->>'address')
          ~* '(\\[TEST\\]|灰度測試|灰度测试|灰度實測|灰度实测)'))
    GROUP BY 1`,[new Date(rangeStartMs).toISOString(),rangeEndExclusiveIso,query.excludeTest]);
  const stepTimingCaseIds = new Set<string>();
  const surveyCaseIds = new Set<string>();
  const correctionsByField = new Map<string, number>();
  const initialReturnFields = new Map<string, string[]>();
  const initialCorrectionFields = new Map<string, string[]>();
  let totalCurrentCorrections = 0;

  if (caseIds.length > 0) {
    const feedbackRes = await client.query(
      `SELECT case_id, submission_round, count(*)::int AS n,
              array_agg(DISTINCT field_key) FILTER (
                WHERE submission_round = 1 AND created_at >= $3::timestamptz
                  AND field_key = ANY($4::text[])
              ) AS initial_fields
       FROM case_feedback_items
       WHERE case_id = ANY($1::text[])
         AND ($2::timestamptz IS NULL OR created_at < $2::timestamptz)
       GROUP BY case_id, submission_round`,
      [caseIds, window.endIso, window.startIso, RETURNABLE_FIELD_KEYS],
    );
    for (const row of feedbackRes.rows) {
      if (row.initial_fields?.length) initialReturnFields.set(String(row.case_id), row.initial_fields);
      if (Number(row.n ?? 0) > 0) {
        returnedRounds.add(`${String(row.case_id)}:${Number(row.submission_round)}`);
      }
    }

    const otherVersionsRes = await client.query(
      `SELECT case_id, kind, created_at
       FROM case_versions
       WHERE case_id = ANY($1::text[])
         AND kind IN ('confirmation', 'invoice')
         AND ($2::timestamptz IS NULL OR created_at < $2::timestamptz)
       ORDER BY created_at ASC`,
      [caseIds, window.endIso],
    );
    for (const row of otherVersionsRes.rows) {
      const cid = String(row.case_id);
      const t = toMs(row.created_at);
      if (t === null) continue;
      if (row.kind === "confirmation") {
        const arr = confirmTimesByCase.get(cid) ?? [];
        arr.push(t);
        confirmTimesByCase.set(cid, arr);
      } else if (row.kind === "invoice") {
        const arr = invoiceTimesByCase.get(cid) ?? [];
        arr.push(t);
        invoiceTimesByCase.set(cid, arr);
      }
    }

    const auditRes = await client.query(
      `SELECT case_id, action, created_at
       FROM audit_events
       WHERE case_id = ANY($1::text[])
         AND action IN ('submit', 'confirm', 'issue', 'return', 'withdraw')
         AND ($2::timestamptz IS NULL OR created_at < $2::timestamptz)
       ORDER BY id ASC`,
      [caseIds, window.endIso],
    );
    for (const row of auditRes.rows) {
      const cid = String(row.case_id);
      const t = toMs(row.created_at);
      if (t === null) continue;
      if (row.action === "submit") {
        reviewRound.set(cid, (reviewRound.get(cid) ?? 0) + 1);
        continue;
      }
      const round = reviewRound.get(cid) ?? 1;
      if (row.action === "return") returnedRounds.add(cid + ":" + round);
      if (round === 1 && row.action !== "issue" && !firstOutcome.has(cid)) {
        firstOutcome.set(cid, String(row.action));
      }
      if (row.action === "confirm") {
        const arr = confirmTimesByCase.get(cid) ?? [];
        arr.push(t);
        confirmTimesByCase.set(cid, arr);
      } else if (row.action === "issue") {
        const arr = invoiceTimesByCase.get(cid) ?? [];
        arr.push(t);
        invoiceTimesByCase.set(cid, arr);
      }
    }

    for (const arr of confirmTimesByCase.values()) arr.sort((a, b) => a - b);
    for (const arr of invoiceTimesByCase.values()) arr.sort((a, b) => a - b);

    const telemetryRes = await client.query(
      `SELECT DISTINCT case_id, event_type
       FROM domain_events_outbox
       WHERE case_id = ANY($1::text[])
         AND event_type IN ('telemetry.form.stepLeave', 'telemetry.survey.effort', 'telemetry.survey.fatigue')
         AND ($2::timestamptz IS NULL OR occurred_at >= $2::timestamptz)
         AND ($3::timestamptz IS NULL OR occurred_at < $3::timestamptz)`,
      [caseIds, window.startIso, window.endIso],
    );
    for (const row of telemetryRes.rows) {
      const cid = String(row.case_id);
      if (row.event_type === "telemetry.form.stepLeave") {
        stepTimingCaseIds.add(cid);
      } else {
        surveyCaseIds.add(cid);
      }
    }

    const triplesRes = await client.query(
      `SELECT field_key, count(*)::int AS n,
              array_agg(DISTINCT case_id) FILTER (
                WHERE service_revision = 0 AND confirmation_revision = 0
                  AND field_key = ANY($4::text[])
              ) AS initial_cases
       FROM case_correction_triples
       WHERE case_id = ANY($1::text[])
         AND corrected_at >= $2::timestamptz
         AND corrected_at < $3::timestamptz
       GROUP BY field_key
       ORDER BY n DESC, field_key ASC`,
      [caseIds, window.startIso, rangeEndExclusiveIso, RETURNABLE_FIELD_KEYS],
    );
    for (const row of triplesRes.rows) {
      const cnt = Number(row.n ?? 0);
      totalCurrentCorrections += cnt;
      if (!RETURNABLE_FIELD_KEYS.includes(row.field_key)) continue;
      correctionsByField.set(row.field_key, cnt);
      for (const id of row.initial_cases ?? []) {
        const fields = initialCorrectionFields.get(id) ?? [];
        fields.push(row.field_key);
        initialCorrectionFields.set(id, fields);
      }
    }
  }

  const allEpisodes: OverviewEpisodeRecord[] = [];
  const confirmToInvoiceMinutesCurrent: number[] = [];

  for (const row of filteredVersions) {
    const caseId = String(row.case_id);
    const revision = Number(row.revision);
    const submissionRound = revision + 1;
    const workerUserId = String(row.created_by || row.owner_user_id);
    const submittedMs = toMs(row.created_at) ?? now.getTime();
    const caseData =
      row.case_data && typeof row.case_data === "object"
        ? (row.case_data as Record<string, unknown>)
        : null;

    const returned = returnedRounds.has(`${caseId}:${submissionRound}`);

    const confirmList = confirmTimesByCase.get(caseId) ?? [];
    const nextConfirmMs = confirmList.find((t) => t >= submittedMs);
    const submitToConfirmMin =
      nextConfirmMs !== undefined
        ? Math.max(0, (nextConfirmMs - submittedMs) / 60_000)
        : null;

    const invoiceList = invoiceTimesByCase.get(caseId) ?? [];
    const nextInvoiceMs = invoiceList.find((t) => t >= submittedMs);

    const fieldCompleteMs =
      toMs(caseData?.completedAt) ?? toMs(row.case_created_at) ?? submittedMs;
    const fieldToInvoiceHr =
      nextInvoiceMs !== undefined && nextInvoiceMs >= fieldCompleteMs
        ? Math.max(0, (nextInvoiceMs - fieldCompleteMs) / 3_600_000)
        : null;

    if (
      submittedMs >= rangeStartMs &&
      submittedMs < rangeEndExclusiveMs &&
      nextConfirmMs !== undefined &&
      nextInvoiceMs !== undefined &&
      nextInvoiceMs >= nextConfirmMs
    ) {
      confirmToInvoiceMinutesCurrent.push((nextInvoiceMs - nextConfirmMs) / 60_000);
    }

    allEpisodes.push({
      caseId,
      revision,
      submissionRound,
      workerUserId,
      submittedMs,
      weekStart: getWeekStartMondayYmd(submittedMs),
      returned,
      // A pending or withdrawn submission is not evidence of a first pass.
      firstPass: revision !== 0 || firstOutcome.get(caseId) === "withdraw" ? null
        : returned ? false : firstOutcome.get(caseId) === "confirm" ? true : null,
      submitToConfirmMin,
      fieldToInvoiceHr,
      hasStepTiming: stepTimingCaseIds.has(caseId),
      hasSurveyResponse: surveyCaseIds.has(caseId),
    });
  }

  const currentEpisodes = allEpisodes.filter(
    (ep) => ep.submittedMs >= rangeStartMs && ep.submittedMs < rangeEndExclusiveMs,
  );
  const previousEpisodes = allEpisodes.filter(
    (ep) => ep.submittedMs >= prevStartMs && ep.submittedMs < rangeStartMs,
  );

  // Data Health
  const totalEpisodes = currentEpisodes.length;
  const activeWorkerCount = new Set(currentEpisodes.map((ep) => ep.workerUserId)).size;
  const missingTimingCount = currentEpisodes.filter((ep) => !ep.hasStepTiming).length;
  const surveyRespondedCount = currentEpisodes.filter((ep) => ep.hasSurveyResponse).length;

  const telemetryCoverageRate =
    totalEpisodes > 0 ? round4((totalEpisodes - missingTimingCount) / totalEpisodes) : null;
  const surveyResponseRate =
    totalEpisodes > 0 ? round4(surveyRespondedCount / totalEpisodes) : null;

  const warnings: string[] = [];
  if (totalEpisodes === 0) {
    warnings.push("選定期間內暫無已提交的服務單記錄。");
  }
  if (missingTimingCount > 0) {
    warnings.push(
      `有 ${missingTimingCount} 次提交缺少步驟停留時間遙測記錄。`,
    );
  }
  if (surveyResponseRate !== null && surveyResponseRate < 0.5) {
    warnings.push("期間主觀負荷問卷回應率低於 50%，解讀疲勞指標時請留意選擇偏差。");
  }

  // Helper to aggregate KPI values for any slice of episodes
  const calcFpy = (eps: OverviewEpisodeRecord[]) => {
    const reviewed = eps.filter(e => e.firstPass !== null);
    const n = reviewed.length;
    return { n, value: n ? round4(reviewed.filter(e => e.firstPass).length / n) : null };
  };
  const firstReviews = calcFpy(currentEpisodes);
  const { fieldEvidence, byDay } = initialFieldEvidence(currentEpisodes, initialReturnFields, initialCorrectionFields);
  // A legacy research period can split a calendar day. Never expose a
  // partial-day group or assign a whole day's answers to a partial period.
  const fullDayStart = Math.ceil((window.start + HK_OFFSET_MS) / DAY_MS) * DAY_MS - HK_OFFSET_MS;
  const fullDayEnd = Math.floor((window.end + HK_OFFSET_MS) / DAY_MS) * DAY_MS - HK_OFFSET_MS;
  const dailyEffort = summarizeDailyEffort(fullDayStart < fullDayEnd
    ? await getDailyEffort(client, new Date(fullDayStart).toISOString(), new Date(fullDayEnd).toISOString())
    : [], byDay, now);

  const calcSubmitToConfirm = (eps: OverviewEpisodeRecord[]): { val: number | null; n: number } => {
    const vals = eps
      .map((e) => e.submitToConfirmMin)
      .filter((v): v is number => v !== null);
    const med = quantile(vals, 0.5);
    return { val: med !== null ? round1(med) : null, n: vals.length };
  };

  const calcFieldToInvoice = (eps: OverviewEpisodeRecord[]): { val: number | null; n: number } => {
    const vals = eps
      .map((e) => e.fieldToInvoiceHr)
      .filter((v): v is number => v !== null);
    const med = quantile(vals, 0.5);
    return { val: med !== null ? round1(med) : null, n: vals.length };
  };

  const calcReturnedCount = (eps: OverviewEpisodeRecord[]): number =>
    eps.filter((e) => e.returned).length;

  // Build 8-week sparklines
  const episodesByWeek = new Map<string, OverviewEpisodeRecord[]>();
  for (const w of sparklineWeeks) episodesByWeek.set(w, []);
  for (const ep of allEpisodes) {
    const bucket = episodesByWeek.get(ep.weekStart);
    if (bucket) bucket.push(ep);
  }

  const fpySparkline: KpiSparklinePointV1[] = [];
  const s2cSparkline: KpiSparklinePointV1[] = [];
  const f2iSparkline: KpiSparklinePointV1[] = [];
  const retSparkline: KpiSparklinePointV1[] = [];

  for (const w of sparklineWeeks) {
    const eps = episodesByWeek.get(w) ?? [];
    fpySparkline.push({ weekStart: w, ...calcFpy(eps) });
    const s2c = calcSubmitToConfirm(eps);
    s2cSparkline.push({ weekStart: w, value: s2c.val, n: s2c.n });
    const f2i = calcFieldToInvoice(eps);
    f2iSparkline.push({ weekStart: w, value: f2i.val, n: f2i.n });
    retSparkline.push({ weekStart: w, value: calcReturnedCount(eps), n: eps.length });
  }

  const curS2c = calcSubmitToConfirm(currentEpisodes);
  const prevS2c = calcSubmitToConfirm(previousEpisodes);
  const curF2i = calcFieldToInvoice(currentEpisodes);
  const prevF2i = calcFieldToInvoice(previousEpisodes);

  const northStarKpis = {
    firstPassYield: buildKpiCard({
      label: "首次通過率",
      unit: "ratio",
      currentValue: firstReviews.value,
      previousPeriodValue: calcFpy(previousEpisodes).value,
      higherIsBetter: true,
      sampleSize: firstReviews.n,
      weeklySparkline: fpySparkline,
    }),
    submitToConfirmMinutes: buildKpiCard({
      label: "提交→確認中位耗時",
      unit: "minutes",
      currentValue: curS2c.val,
      previousPeriodValue: prevS2c.val,
      higherIsBetter: false,
      sampleSize: curS2c.n,
      weeklySparkline: s2cSparkline,
    }),
    fieldToInvoiceHours: buildKpiCard({
      label: "現場完工→簽發發票中位時數",
      unit: "hours",
      currentValue: curF2i.val,
      previousPeriodValue: prevF2i.val,
      higherIsBetter: false,
      sampleSize: curF2i.n,
      weeklySparkline: f2iSparkline,
    }),
    returnedEpisodeCount: buildKpiCard({
      label: "期間退回補交次數",
      unit: "count",
      currentValue: calcReturnedCount(currentEpisodes),
      previousPeriodValue: previousEpisodes.length > 0 ? calcReturnedCount(previousEpisodes) : null,
      higherIsBetter: false,
      sampleSize: currentEpisodes.length,
      weeklySparkline: retSparkline,
    }),
  };

  // Build up to 3 plain-language weeklyInsights
  const weeklyInsights: ResearchWeeklyInsightV1[] = [];

  const medianConfirmToInvoice = quantile(confirmToInvoiceMinutesCurrent, 0.5);
  if (
    medianConfirmToInvoice !== null &&
    (curS2c.val === null || medianConfirmToInvoice >= curS2c.val)
  ) {
    weeklyInsights.push({
      id: "insight-bottleneck",
      headline: "最大耗時環節集中在「已確認 → 簽發發票 PDF」",
      plainDetail: `該環節中位耗時為 ${Math.round(medianConfirmToInvoice)} 分鐘（樣本 n=${confirmToInvoiceMinutesCurrent.length}），建議在流程地圖進一步檢視滯留單據。`,
      sampleSize: confirmToInvoiceMinutesCurrent.length,
      evidenceLevel: classifyEvidenceLevel(confirmToInvoiceMinutesCurrent.length),
      targetTab: "processMap",
    });
  } else if (curS2c.val !== null) {
    weeklyInsights.push({
      id: "insight-bottleneck",
      headline: "主要等待時間集中在「已提交 → 維修部確認」",
      plainDetail: `覆核確認環節中位耗時為 ${Math.round(curS2c.val)} 分鐘（樣本 n=${curS2c.n}），可於流程地圖查看各階段耗時分佈。`,
      sampleSize: curS2c.n,
      evidenceLevel: classifyEvidenceLevel(curS2c.n),
      targetTab: "processMap",
    });
  }

  if (correctionsByField.size > 0) {
    const topFieldEntry = [...correctionsByField.entries()][0];
    weeklyInsights.push({
      id: "insight-in-place",
      headline: `維修部就地修正了 ${totalCurrentCorrections} 個欄位`,
      plainDetail: `期間最高頻的就地補全欄位為 ${topFieldEntry[0]}（${topFieldEntry[1]} 次），建議於交接編碼頁檢視典型案例。`,
      sampleSize: Math.max(curS2c.n, totalCurrentCorrections),
      evidenceLevel: classifyEvidenceLevel(Math.max(curS2c.n, totalCurrentCorrections)),
      targetTab: "codings",
    });
  }

  const curReturned = calcReturnedCount(currentEpisodes);
  if (weeklyInsights.length < 3 && totalEpisodes > 0) {
    weeklyInsights.push({
      id: "insight-sample-progress",
      headline: firstReviews.value === null
        ? "暫無已覆核的首次提交"
        : "首次通過率 " + Math.round(firstReviews.value * 100) + "% · 已覆核 " + firstReviews.n + " 宗首單",
      plainDetail: "期間共提交 " + totalEpisodes + " 次，其中 " + curReturned + " 次被退回。首次通過率不計補交、撤回及待覆核的提交。",
      sampleSize: firstReviews.n,
      evidenceLevel: classifyEvidenceLevel(firstReviews.n),
      targetTab: "laboratory",
    });
  }

  return {
    rangeFrom: query.from,
    rangeTo: query.to,
    computedAt: now.toISOString(),
    dataHealth: {
      dailyEffort,
      fieldEvidence,
      firstReview: {
        passed: fieldEvidence.reviewed - fieldEvidence.returned,
        returned: fieldEvidence.returned,
      },
      officeCorrections: totalCurrentCorrections,
      stepTime: timeResult.rows as ResearchDataHealthV1["stepTime"],
      telemetryCoverageRate,
      totalEpisodes,
      activeWorkerCount,
      surveyResponseRate,
      missingTimingCount,
      warnings,
    },
    northStarKpis,
    weeklyInsights: weeklyInsights.slice(0, 3),
    officeIntake: await officeIntakeMetrics(client, query.from, query.to, query.excludeTest, {
      ...window, phaseEndIso:rangeEndExclusiveMs <= now.getTime() ? window.endIso : null,
    }),
  };
}

// ============================================================================
// §8.2 GET /api/v1/research/process-map
// ============================================================================

function statusToActiveNodeId(status: string): string | null {
  switch (status) {
    case "editing":
      return "fieldFill";
    case "submitted":
      return "submitted";
    case "needsInfo":
      return "returned";
    case "draft":
    case "revision":
    case "approved":
      return "confirmed";
    case "issued":
      return null; // terminal stage: activeStayingCount = 0
    default:
      return null;
  }
}

export async function getResearchProcessMapV1(
  client: Queryable,
  staff: Staff,
  query: ResearchWindowQueryV1,
  options: ResearchAdminOptionsV1 = {},
): Promise<ResearchProcessMapResponseV1> {
  assertResearchAdminV1(staff, options.researchAdminPhone);

  const now = options.now ?? new Date();
  const window = await resolveResearchWindow(client, query);
  const rangeStartMs = window.start;
  const rangeEndExclusiveMs = window.end;
  const rangeStartIso = new Date(rangeStartMs).toISOString();
  const rangeEndExclusiveIso = new Date(rangeEndExclusiveMs).toISOString();

  // Strictly sequential DB queries (Hyperdrive max:1 safe)
  const casesRes = await client.query(
    `SELECT DISTINCT
       c.id,
       c.status,
       c.service_no,
       c.data,
       c.created_at
     FROM cases c
     LEFT JOIN case_versions cv ON cv.case_id = c.id
     WHERE c.deleted_at IS NULL
       AND (
         (c.created_at >= $1::timestamptz AND c.created_at < $2::timestamptz)
         OR (cv.created_at >= $1::timestamptz AND cv.created_at < $2::timestamptz)
         OR (EXISTS (
           SELECT 1 FROM audit_events a WHERE a.case_id=c.id
             AND a.action IN ('submit', 'return', 'confirm', 'issue')
             AND a.created_at >= $1::timestamptz AND a.created_at < $2::timestamptz
         ))
       )
     ORDER BY c.created_at ASC, c.id ASC`,
    [rangeStartIso, rangeEndExclusiveIso],
  );

  const filteredCases = casesRes.rows.filter((row) => {
    const caseData =
      row.data && typeof row.data === "object"
        ? (row.data as Record<string, unknown>)
        : null;
    return !(query.excludeTest && isTestCaseData(row.service_no, caseData));
  });

  const caseIds = filteredCases.map((r) => String(r.id));

  const versionsByCase = new Map<
    string,
    Array<{ kind: string; revision: number; createdAtMs: number }>
  >();
  const auditsByCase = new Map<
    string,
    Array<{ action: string; createdAtMs: number }>
  >();
  const feedbackByCase = new Map<
    string,
    Array<{ submissionRound: number; reasonCode: string; fieldKey: string; createdAtMs: number }>
  >();

  if (caseIds.length > 0) {
    const versionsRes = await client.query(
      `SELECT case_id, kind, revision, created_at
       FROM case_versions
       WHERE case_id = ANY($1::text[])
       ORDER BY created_at ASC, id ASC`,
      [caseIds],
    );
    for (const row of versionsRes.rows) {
      const cid = String(row.case_id);
      const t = toMs(row.created_at);
      if (t === null || t < rangeStartMs || t >= rangeEndExclusiveMs) continue;
      const list = versionsByCase.get(cid) ?? [];
      list.push({ kind: String(row.kind), revision: Number(row.revision), createdAtMs: t });
      versionsByCase.set(cid, list);
    }

    const auditRes = await client.query(
      `SELECT case_id, action, created_at
       FROM audit_events
       WHERE case_id = ANY($1::text[])
         AND action IN ('create', 'submit', 'return', 'confirm', 'issue')
       ORDER BY created_at ASC, id ASC`,
      [caseIds],
    );
    for (const row of auditRes.rows) {
      const cid = String(row.case_id);
      const t = toMs(row.created_at);
      if (t === null || t < rangeStartMs || t >= rangeEndExclusiveMs) continue;
      const list = auditsByCase.get(cid) ?? [];
      list.push({ action: String(row.action), createdAtMs: t });
      auditsByCase.set(cid, list);
    }

    const feedbackRes = await client.query(
      `SELECT case_id, submission_round, reason_code, field_key, created_at
       FROM case_feedback_items
       WHERE case_id = ANY($1::text[])
       ORDER BY created_at ASC, id ASC`,
      [caseIds],
    );
    for (const row of feedbackRes.rows) {
      const cid = String(row.case_id);
      const t = toMs(row.created_at);
      if (t === null || t < rangeStartMs || t >= rangeEndExclusiveMs) continue;
      const list = feedbackByCase.get(cid) ?? [];
      list.push({
        submissionRound: Number(row.submission_round),
        reasonCode: String(row.reason_code),
        fieldKey: String(row.field_key),
        createdAtMs: t,
      });
      feedbackByCase.set(cid, list);
    }
  }

  // Node counters
  const nodeVisitedCases = new Map<string, Set<string>>();
  const nodeActiveCases = new Map<string, Set<string>>();
  for (const def of DFG_NODE_DEFS) {
    nodeVisitedCases.set(def.nodeId, new Set());
    nodeActiveCases.set(def.nodeId, new Set());
  }

  // Edge accumulators
  interface EdgeAcc {
    sourceNodeId: string;
    targetNodeId: string;
    durationsMin: number[];
    caseIds: Set<string>;
    reasons: Map<string, number>;
    fields: Map<string, number>;
  }
  const edgeAccMap = new Map<string, EdgeAcc>();

  // Variants accumulator
  const variantCounts = new Map<string, { pathLabels: string[]; count: number }>();

  // SPC weekly accumulator
  const spcByWeek = new Map<string, { total: number; returned: number }>();

  // Survival curve observations
  const survivalObservations: SurvivalObservationV1[] = [];
  const censorCutoffMs = Math.min(now.getTime(), rangeEndExclusiveMs);

  for (const row of filteredCases) {
    const caseId = String(row.id);
    const status = String(row.status);
    const createdAtMs = toMs(row.created_at) ?? rangeStartMs;

    const activeNode = statusToActiveNodeId(status);
    if (activeNode && rangeEndExclusiveMs > now.getTime()) {
      nodeActiveCases.get(activeNode)?.add(caseId);
    }

    const versions = versionsByCase.get(caseId) ?? [];
    const audits = auditsByCase.get(caseId) ?? [];
    const feedbacks = feedbackByCase.get(caseId) ?? [];

    // Build chronological stage timeline for this case
    const rawEvents: Array<{ nodeId: string; atMs: number; order: number }> = [];
    if (createdAtMs >= rangeStartMs && createdAtMs < rangeEndExclusiveMs) {
      rawEvents.push({ nodeId: "fieldFill", atMs: createdAtMs, order: 0 });
    }

    const serviceVersions = versions.filter((v) => v.kind === "service");
    const confirmVersions = versions.filter((v) => v.kind === "confirmation");
    const issuedVersions = versions.filter(
      (v) => v.kind === "invoice" || v.kind === "quotation",
    );

    const feedbackRounds = new Set(feedbacks.map((f) => f.submissionRound));

    for (const sv of serviceVersions) {
      rawEvents.push({ nodeId: "submitted", atMs: sv.createdAtMs, order: 1 });
      // Also accumulate SPC p-chart for submissions within [rangeStartMs, rangeEndExclusiveMs)
      if (sv.createdAtMs >= rangeStartMs && sv.createdAtMs < rangeEndExclusiveMs) {
        const wk = getWeekStartMondayYmd(sv.createdAtMs);
        const bucket = spcByWeek.get(wk) ?? { total: 0, returned: 0 };
        bucket.total += 1;
        if (feedbackRounds.has(sv.revision + 1)) {
          bucket.returned += 1;
        }
        spcByWeek.set(wk, bucket);
      }
    }

    // Add return events (deduplicated by round using earliest feedback item or audit 'return')
    const returnAudits = audits.filter((a) => a.action === "return");
    if (returnAudits.length > 0) {
      for (const ra of returnAudits) {
        rawEvents.push({ nodeId: "returned", atMs: ra.createdAtMs, order: 2 });
      }
    } else if (feedbacks.length > 0) {
      const roundFirstMs = new Map<number, number>();
      for (const fb of feedbacks) {
        const prev = roundFirstMs.get(fb.submissionRound);
        if (prev === undefined || fb.createdAtMs < prev) {
          roundFirstMs.set(fb.submissionRound, fb.createdAtMs);
        }
      }
      for (const ms of roundFirstMs.values()) {
        rawEvents.push({ nodeId: "returned", atMs: ms, order: 2 });
      }
    }

    // Add confirm events
    const confirmAudits = audits.filter((a) => a.action === "confirm");
    if (confirmVersions.length > 0) {
      for (const cv of confirmVersions) {
        rawEvents.push({ nodeId: "confirmed", atMs: cv.createdAtMs, order: 3 });
      }
    } else if (confirmAudits.length > 0) {
      for (const ca of confirmAudits) {
        rawEvents.push({ nodeId: "confirmed", atMs: ca.createdAtMs, order: 3 });
      }
    }

    // Add issued events
    const issueAudits = audits.filter((a) => a.action === "issue");
    if (issuedVersions.length > 0) {
      rawEvents.push({ nodeId: "issued", atMs: issuedVersions[0].createdAtMs, order: 4 });
    } else if (issueAudits.length > 0) {
      rawEvents.push({ nodeId: "issued", atMs: issueAudits[0].createdAtMs, order: 4 });
    }

    rawEvents.sort((a, b) => a.atMs - b.atMs || a.order - b.order);

    // Deduplicate consecutive identical stages
    const trace: Array<{ nodeId: string; atMs: number }> = [];
    for (const ev of rawEvents) {
      if (trace.length === 0 || trace[trace.length - 1].nodeId !== ev.nodeId) {
        trace.push({ nodeId: ev.nodeId, atMs: ev.atMs });
      }
    }

    for (const step of trace) {
      nodeVisitedCases.get(step.nodeId)?.add(caseId);
    }

    // Transitions (edges)
    for (let i = 0; i < trace.length - 1; i += 1) {
      const src = trace[i];
      const dst = trace[i + 1];
      const edgeId = `${src.nodeId}->${dst.nodeId}`;
      let acc = edgeAccMap.get(edgeId);
      if (!acc) {
        acc = {
          sourceNodeId: src.nodeId,
          targetNodeId: dst.nodeId,
          durationsMin: [],
          caseIds: new Set(),
          reasons: new Map(),
          fields: new Map(),
        };
        edgeAccMap.set(edgeId, acc);
      }
      acc.durationsMin.push(Math.max(0, (dst.atMs - src.atMs) / 60_000));
      acc.caseIds.add(caseId);
    }

    // Attach feedback reasons & fields to submitted->returned edge
    const returnEdge = edgeAccMap.get("submitted->returned");
    if (returnEdge && feedbacks.length > 0) {
      for (const fb of feedbacks) {
        returnEdge.reasons.set(
          fb.reasonCode,
          (returnEdge.reasons.get(fb.reasonCode) ?? 0) + 1,
        );
        returnEdge.fields.set(
          fb.fieldKey,
          (returnEdge.fields.get(fb.fieldKey) ?? 0) + 1,
        );
      }
    }

    if (trace.length === 0) continue;

    // Variant path
    const pathLabels = trace.map((s) => DFG_NODE_LABEL_MAP.get(s.nodeId) ?? s.nodeId);
    const pathKey = pathLabels.join(" > ");
    const vEntry = variantCounts.get(pathKey) ?? { pathLabels, count: 0 };
    vEntry.count += 1;
    variantCounts.set(pathKey, vEntry);

    // Survival curve: any case submitted at least once
    const firstSubmittedStep = trace.find((s) => s.nodeId === "submitted");
    if (firstSubmittedStep) {
      const firstConfirmedStep = trace.find(
        (s) => s.nodeId === "confirmed" && s.atMs >= firstSubmittedStep.atMs,
      );
      if (firstConfirmedStep) {
        survivalObservations.push({
          elapsedHours: Math.max(
            0,
            (firstConfirmedStep.atMs - firstSubmittedStep.atMs) / 3_600_000,
          ),
          confirmed: true,
        });
      } else {
        survivalObservations.push({
          elapsedHours: Math.max(
            0,
            (censorCutoffMs - firstSubmittedStep.atMs) / 3_600_000,
          ),
          confirmed: false,
        });
      }
    }
  }

  // Finalize DFG Nodes
  const dfgNodes: DfgNodeV1[] = DFG_NODE_DEFS.map((def) => ({
    nodeId: def.nodeId,
    label: def.label,
    caseCount: nodeVisitedCases.get(def.nodeId)?.size ?? 0,
    activeStayingCount: nodeActiveCases.get(def.nodeId)?.size ?? 0,
  }));

  // Finalize DFG Edges (pseudonymize sample case aliases via HMAC-SHA256)
  const rawEdges: Array<Omit<DfgEdgeV1, "isBottleneck"> & { isBottleneck: boolean }> = [];
  for (const [edgeId, acc] of edgeAccMap.entries()) {
    const medianMin = round1(quantile(acc.durationsMin, 0.5) ?? 0);
    const p90Min = round1(quantile(acc.durationsMin, 0.9) ?? 0);
    const isReturnLoop =
      acc.sourceNodeId === "submitted" && acc.targetNodeId === "returned";

    const topReasons: DfgEdgeReasonCountV1[] = [...acc.reasons.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 3)
      .map(([reasonCode, count]) => ({ reasonCode, count }));

    const topFields: DfgEdgeFieldCountV1[] = [...acc.fields.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 3)
      .map(([fieldKey, count]) => ({ fieldKey, count }));

    const sampleCaseAliases: string[] = [];
    for (const cid of [...acc.caseIds].slice(0, 10)) {
      sampleCaseAliases.push(
        await pseudonymizeIdV1("CASE", cid, options.pseudonymSecret),
      );
    }

    rawEdges.push({
      edgeId,
      sourceNodeId: acc.sourceNodeId,
      targetNodeId: acc.targetNodeId,
      transitionCount: acc.durationsMin.length,
      medianMinutes: medianMin,
      p90Minutes: p90Min,
      isBottleneck: false,
      isReturnLoop,
      topReasons,
      topFields,
      sampleCaseAliases,
    });
  }

  // Mark single slowest non-return edge as bottleneck
  let bottleneckIdx = -1;
  let maxNonReturnMedian = -1;
  for (let i = 0; i < rawEdges.length; i += 1) {
    if (!rawEdges[i].isReturnLoop && rawEdges[i].medianMinutes > maxNonReturnMedian) {
      maxNonReturnMedian = rawEdges[i].medianMinutes;
      bottleneckIdx = i;
    }
  }
  if (bottleneckIdx >= 0) {
    rawEdges[bottleneckIdx].isBottleneck = true;
  }

  rawEdges.sort(
    (a, b) => b.transitionCount - a.transitionCount || a.edgeId.localeCompare(b.edgeId),
  );

  // Finalize Variants
  const totalVariantCases = filteredCases.length;
  const variants: ProcessVariantV1[] = [...variantCounts.values()]
    .sort((a, b) => b.count - a.count)
    .map((entry) => {
      const hasReturn = entry.pathLabels.includes("退回師傅補充");
      const reachedConfirmOrIssue =
        entry.pathLabels.includes("維修部已確認") ||
        entry.pathLabels.includes("已簽發報價/發票");
      return {
        pathLabels: entry.pathLabels,
        caseCount: entry.count,
        shareRatio: totalVariantCases > 0 ? round4(entry.count / totalVariantCases) : 0,
        isConformingIdealPath: !hasReturn && reachedConfirmOrIssue,
      };
    });

  // Finalize SPC Control Chart
  const sortedWeeks = [...spcByWeek.keys()].sort();
  let spcTotalSubmissions = 0;
  let spcTotalReturned = 0;
  for (const w of sortedWeeks) {
    const b = spcByWeek.get(w)!;
    spcTotalSubmissions += b.total;
    spcTotalReturned += b.returned;
  }
  const centerLine =
    spcTotalSubmissions > 0 ? round4(spcTotalReturned / spcTotalSubmissions) : null;

  const spcPoints: SpcControlPointV1[] = sortedWeeks.map((weekStart) => {
    const { total, returned } = spcByWeek.get(weekStart)!;
    const returnRate = total > 0 ? round4(returned / total) : null;
    const limits = computeSpcControlLimitsV1(total, centerLine);
    const outOfControl =
      returnRate !== null &&
      ((limits.upperControlLimit !== null && returnRate > limits.upperControlLimit) ||
        (limits.lowerControlLimit !== null && returnRate < limits.lowerControlLimit));

    return {
      weekStart,
      totalSubmissions: total,
      returnedCount: returned,
      returnRate,
      lowerControlLimit: limits.lowerControlLimit,
      upperControlLimit: limits.upperControlLimit,
      limitMethod: limits.limitMethod,
      lowSampleWarning: limits.lowSampleWarning,
      outOfControl,
    };
  });

  const spcControlChart: SpcControlChartV1 = {
    metricName: "週度服務單退回率 (p-chart)",
    centerLine,
    points: spcPoints,
  };

  // Finalize Kaplan-Meier Survival Curve
  const survivalCurve = computeKaplanMeierSurvivalV1(survivalObservations);

  return {
    dfgNodes,
    dfgEdges: rawEdges,
    variants,
    spcControlChart,
    survivalCurve,
  };
}

// ============================================================================
// §8.3 GET /api/v1/research/laboratory
// ============================================================================

const VALID_HYPOTHESIS_CODES: ReadonlySet<string> = new Set(["H1", "H2", "H3", "H4"]);
const VALID_EVIDENCE_LEVELS: ReadonlySet<string> = new Set([
  "strong",
  "moderate",
  "preliminary",
  "insufficient",
]);

function sanitizeHypothesisItem(raw: unknown): ResearchHypothesisV1 | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const code = String(obj.hypothesisCode ?? "");
  if (!VALID_HYPOTHESIS_CODES.has(code)) return null;
  const evidence = String(obj.evidenceLevel ?? "insufficient");
  const evidenceLevel: EvidenceLevelV1 = VALID_EVIDENCE_LEVELS.has(evidence)
    ? (evidence as EvidenceLevelV1)
    : "insufficient";

  const numOrNull = (v: unknown): number | null =>
    typeof v === "number" && Number.isFinite(v) ? round4(v) : null;
  const probOrNull = (v: unknown): number | null => {
    const n = numOrNull(v);
    return n === null ? null : Math.max(0, Math.min(1, n));
  };

  return {
    hypothesisCode: code as HypothesisCodeV1,
    title: String(obj.title ?? ""),
    currentSampleSize: Math.max(0, Math.floor(Number(obj.currentSampleSize ?? 0))),
    targetSampleSize: Math.max(1, Math.floor(Number(obj.targetSampleSize ?? 120))),
    evidenceLevel,
    plainSummary: String(obj.plainSummary ?? ""),
    posteriorMeanEffect: numOrNull(obj.posteriorMeanEffect),
    hdi95Lower: numOrNull(obj.hdi95Lower),
    hdi95Upper: numOrNull(obj.hdi95Upper),
    posteriorDirectionProb: probOrNull(obj.posteriorDirectionProb),
  };
}

function sanitizeMrtSummary(raw: unknown): MrtSummaryV1 {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const rateOrNull = (v: unknown): number | null =>
    typeof v === "number" && Number.isFinite(v)
      ? Math.max(0, Math.min(1, round4(v)))
      : null;

  return {
    controlCount: Math.max(0, Math.floor(Number(obj.controlCount ?? 0))),
    controlReturnRate: rateOrNull(obj.controlReturnRate),
    checkCardCount: Math.max(0, Math.floor(Number(obj.checkCardCount ?? 0))),
    checkCardReturnRate: rateOrNull(obj.checkCardReturnRate),
  };
}

export async function getResearchLaboratoryV1(
  client: Queryable,
  staff: Staff,
  query: ResearchWindowQueryV1,
  options: ResearchAdminOptionsV1 = {},
): Promise<ResearchLaboratoryResponseV1> {
  assertResearchAdminV1(staff, options.researchAdminPhone);
  const now = options.now ?? new Date();

  // 1. Check for existing Tier-2 offline snapshot
  const snapRes = query.periodId ? { rows: [] } : await client.query(
    `SELECT algo_version, laboratory_payload, computed_at
     FROM analytics_snapshots
     WHERE range_from = $1::date
       AND range_to = $2::date
       AND exclude_test = $3
     LIMIT 1`,
    [query.from, query.to, query.excludeTest],
  );

  if (snapRes.rows.length > 0) {
    const row = snapRes.rows[0];
    const payload =
      row.laboratory_payload && typeof row.laboratory_payload === "object"
        ? (row.laboratory_payload as Record<string, unknown>)
        : {};

    const hypotheses: ResearchHypothesisV1[] = Array.isArray(payload.hypotheses)
      ? payload.hypotheses
          .map(sanitizeHypothesisItem)
          .filter((h): h is ResearchHypothesisV1 => h !== null)
      : [];

    const mrtSummary = sanitizeMrtSummary(payload.mrtSummary);
    const shadowRiskModel = enforceShadowRiskColdStartGateV1(
      payload.shadowRiskModel as Partial<ShadowRiskModelV1> | undefined,
    );

    return {
      snapshotStatus: "ready",
      algoVersion: String(row.algo_version || "pymc-lgbm-2.0.0"),
      computedAt: toIsoUtc(row.computed_at, now),
      hypotheses,
      mrtSummary,
      shadowRiskModel,
    };
  }

  // 2. No snapshot yet -> compute live sample progress & MRT summary (pendingBatch)
  const window = await resolveResearchWindow(client, query);
  const rangeStartIso = window.startIso;
  const rangeEndExclusiveIso = window.endIso;

  const versionsRes = await client.query(
    `SELECT cv.case_id, cv.revision, c.service_no, c.data
     FROM case_versions cv
     INNER JOIN cases c ON c.id = cv.case_id
     WHERE cv.kind = 'service'
       AND c.deleted_at IS NULL
       AND cv.created_at >= $1::timestamptz
       AND cv.created_at < $2::timestamptz`,
    [rangeStartIso, rangeEndExclusiveIso],
  );

  const filteredVersions = versionsRes.rows.filter((row) => {
    const caseData =
      row.data && typeof row.data === "object"
        ? (row.data as Record<string, unknown>)
        : null;
    return !(query.excludeTest && isTestCaseData(row.service_no, caseData));
  });

  const episodeCount = filteredVersions.length;
  const caseIds = [...new Set(filteredVersions.map((r) => String(r.case_id)))];

  let controlCount = 0;
  let controlReturned = 0;
  let checkCardCount = 0;
  let checkCardReturned = 0;
  let surveyCount = 0;
  let evaluatedCaseCount = 0;

  if (caseIds.length > 0) {
    const feedbackRes = await client.query(
      `SELECT DISTINCT case_id, submission_round
       FROM case_feedback_items
       WHERE case_id = ANY($1::text[])
         AND ($2::timestamptz IS NULL OR created_at < $2::timestamptz)`,
      [caseIds, window.endIso],
    );
    const returnedSet = new Set(
      feedbackRes.rows.map((r) => `${String(r.case_id)}:${Number(r.submission_round)}`),
    );

    const mrtRes = await client.query(
      `SELECT case_id, event_type, attributes
       FROM domain_events_outbox
       WHERE case_id = ANY($1::text[])
         AND event_type IN ('telemetry.check.assigned', 'telemetry.survey.effort', 'telemetry.survey.fatigue')
         AND ($2::timestamptz IS NULL OR occurred_at >= $2::timestamptz)
         AND ($3::timestamptz IS NULL OR occurred_at < $3::timestamptz)`,
      [caseIds, window.startIso, window.endIso],
    );
    const armByCase = new Map<string, "control" | "check">();
    const surveyedCases = new Set<string>();
    for (const row of mrtRes.rows) {
      const cid = String(row.case_id);
      if (row.event_type === "telemetry.check.assigned") {
        const attrs =
          row.attributes && typeof row.attributes === "object"
            ? (row.attributes as Record<string, unknown>)
            : {};
        if (attrs.stepKey === "control" || attrs.stepKey === "check") {
          armByCase.set(cid, attrs.stepKey);
        }
      } else {
        surveyedCases.add(cid);
      }
    }
    surveyCount = surveyedCases.size;

    for (const row of filteredVersions) {
      const cid = String(row.case_id);
      const round = Number(row.revision) + 1;
      const arm = armByCase.get(cid);
      const isReturned = returnedSet.has(`${cid}:${round}`);
      if (arm === "control") {
        controlCount += 1;
        if (isReturned) controlReturned += 1;
      } else if (arm === "check") {
        checkCardCount += 1;
        if (isReturned) checkCardReturned += 1;
      }
    }

    const shadowRes = await client.query(
      `SELECT count(DISTINCT case_id)::int AS n
       FROM shadow_risk_predictions
       WHERE case_id = ANY($1::text[])
         AND actual_returned IS NOT NULL
         AND ($2::timestamptz IS NULL OR predicted_at >= $2::timestamptz)
         AND ($3::timestamptz IS NULL OR predicted_at < $3::timestamptz)`,
      [caseIds, window.startIso, window.endIso],
    );
    evaluatedCaseCount = Number(shadowRes.rows[0]?.n ?? 0);
  }

  const mrtTotal = controlCount + checkCardCount;
  const hypotheses: ResearchHypothesisV1[] = [
    {
      hypothesisCode: "H1",
      title: "操作摩擦與退回補交機率的關聯",
      currentSampleSize: episodeCount,
      targetSampleSize: 120,
      evidenceLevel: "insufficient",
      plainSummary: `目前已收集 ${episodeCount}/120 筆交接樣本，尚待離線貝葉斯分層模型批次計算後驗區間。`,
      posteriorMeanEffect: null,
      hdi95Lower: null,
      hdi95Upper: null,
      posteriorDirectionProb: null,
    },
    {
      hypothesisCode: "H2",
      title: "主觀認知負荷與欄位補全成本的關聯",
      currentSampleSize: surveyCount,
      targetSampleSize: 100,
      evidenceLevel: "insufficient",
      plainSummary: `目前已收集 ${surveyCount}/100 筆主觀負荷問卷樣本，尚待離線批次計算後驗區間。`,
      posteriorMeanEffect: null,
      hdi95Lower: null,
      hdi95Upper: null,
      posteriorDirectionProb: null,
    },
    {
      hypothesisCode: "H3",
      title: "晚班與連續工單序列對退回率的影響",
      currentSampleSize: episodeCount,
      targetSampleSize: 120,
      evidenceLevel: "insufficient",
      plainSummary: `目前已收集 ${episodeCount}/120 筆提交序列樣本，尚待離線批次計算後驗區間。`,
      posteriorMeanEffect: null,
      hdi95Lower: null,
      hdi95Upper: null,
      posteriorDirectionProb: null,
    },
    {
      hypothesisCode: "H4",
      title: "提交前核對卡對退回率的影響",
      currentSampleSize: mrtTotal,
      targetSampleSize: 120,
      evidenceLevel: "insufficient",
      plainSummary: `目前已收集 ${mrtTotal}/120 筆隨機分組（MRT）樣本，尚待離線批次計算後驗區間。`,
      posteriorMeanEffect: null,
      hdi95Lower: null,
      hdi95Upper: null,
      posteriorDirectionProb: null,
    },
  ];

  return {
    snapshotStatus: "pendingBatch",
    algoVersion: "pending-batch-v1",
    computedAt: null,
    hypotheses,
    mrtSummary: {
      controlCount,
      controlReturnRate: controlCount > 0 ? round4(controlReturned / controlCount) : null,
      checkCardCount,
      checkCardReturnRate:
        checkCardCount > 0 ? round4(checkCardReturned / checkCardCount) : null,
    },
    shadowRiskModel: enforceShadowRiskColdStartGateV1({
      deploymentMode: "shadowOnly",
      modelVersion: "lgbm-shadow-0.1.0",
      evaluatedCaseCount,
      promotionThresholdCases: SHADOW_PROMOTION_MIN_CASES,
      aucRoc: null,
      brierScore: null,
      readyForMrtPromotion: false,
      calibrationBins: [],
      topShapFeatures: [],
    }),
  };
}

// ============================================================================
// §8.4 POST /api/v1/research/snapshots/refresh
// ============================================================================

export async function requestResearchSnapshotRefreshV1(
  client: Queryable,
  staff: Staff,
  body: ResearchSnapshotRefreshBodyV1,
  options: ResearchSnapshotRefreshOptionsV1 = {},
): Promise<ResearchSnapshotRefreshResponseV1> {
  assertResearchAdminV1(staff, options.researchAdminPhone);

  const now = options.now ?? new Date();
  const dedupCutoffIso = new Date(now.getTime() - REFRESH_DEDUP_WINDOW_MS).toISOString();

  // Check 5-minute deduplication window for identical (rangeFrom, rangeTo, excludeTest)
  const existingRes = await client.query(
    `SELECT id, status, requested_at
     FROM analytics_refresh_jobs
     WHERE range_from = $1::date
       AND range_to = $2::date
       AND exclude_test = $3
       AND status IN ('queued', 'running')
       AND requested_at >= $4::timestamptz
     ORDER BY requested_at DESC
     LIMIT 1`,
    [body.rangeFrom, body.rangeTo, body.excludeTest, dedupCutoffIso],
  );

  if (existingRes.rows.length > 0) {
    throw new ApiV1HttpError({
      status: 429,
      errorCode: "REFRESH_ALREADY_IN_PROGRESS",
      message: "相同期間的分析任務正在計算中，請稍候刷新查看。",
    });
  }

  const jobId = generateRequestId().toLowerCase();
  const requestedAt = now.toISOString();

  const webhookUrl = (
    options.webhookUrl ??
    process.env.RESEARCH_SNAPSHOT_WEBHOOK_URL ??
    ""
  ).trim();
  const webhookToken = (
    options.webhookToken ??
    process.env.RESEARCH_SNAPSHOT_WEBHOOK_TOKEN ??
    ""
  ).trim();
  const dockerWorkerEnabled =
    options.dockerWorkerEnabled ?? process.env.RESEARCH_DOCKER_WORKER_ENABLED === "1";

  let dispatchMode: SnapshotDispatchModeV1 = dockerWorkerEnabled
    ? "dockerWorkerClaimed"
    : "queuedForNextBatch";

  if (webhookUrl && /^https?:\/\//i.test(webhookUrl)) {
    try {
      const fetchFn = options.fetchImpl ?? globalThis.fetch;
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (webhookToken) {
        headers.Authorization = `Bearer ${webhookToken}`;
      }
      const res = await fetchFn(webhookUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({
          jobId,
          rangeFrom: body.rangeFrom,
          rangeTo: body.rangeTo,
          excludeTest: body.excludeTest,
          requestedAt,
        }),
      });
      if (res.ok) {
        dispatchMode = "webhookDispatched";
      }
    } catch {
      // Fallback cleanly to queuedForNextBatch without failing the request
      dispatchMode = dockerWorkerEnabled ? "dockerWorkerClaimed" : "queuedForNextBatch";
    }
  }

  await client.query(
    `INSERT INTO analytics_refresh_jobs (
       id, range_from, range_to, exclude_test, status, dispatch_mode, requested_by, requested_at
     )
     VALUES ($1, $2::date, $3::date, $4, 'queued', $5, $6, $7::timestamptz)`,
    [
      jobId,
      body.rangeFrom,
      body.rangeTo,
      body.excludeTest,
      dispatchMode,
      staff.userId,
      requestedAt,
    ],
  );

  return {
    jobId,
    status: "queued",
    requestedAt,
    dispatchMode,
  };
}
