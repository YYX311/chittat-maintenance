import type { Queryable } from "../case-service";
import { sampleCandidates } from "./research-sampling";
export const schema = "first-review-observation-v2";
type Event = {
  name: string;
  at: string;
  step: string | null;
  field: string | null;
  node: string | null;
  rating: number | null;
  invitationProbability?: number;
};
type Node = {
  id: string;
  at: string;
  seq: number;
  items: number;
  flags: number;
  triggered: boolean;
  offline?: boolean;
  expectedSeq?: number;
};
export function observe(input: any[]) {
  const flow = {
    submitted: input.length,
    test: 0,
    repeat: 0,
    withdrawn: 0,
    carryover: 0,
    excluded: 0,
    pending: 0,
    reviewed: 0,
  };
  const workers = new Map(),
    reviewers = new Map();
  function alias(m: Map<string, number>, id: string): number {
    if (!m.has(id)) m.set(id, m.size + 1);
    return m.get(id)!;
  }
  const rows = [];
  for (const r of input) {
    if (["test", "withdrawn", "repeat", "carryover"].includes(r.result)) {
      flow[r.result as keyof typeof flow]++;
      continue;
    }
    if (!r.consent || (r.result !== "pending" && !r.reviewed_consent)) {
      flow.excluded++;
      continue;
    }
    if (r.result === "pending") {
      flow.pending++;
      continue;
    }
    if (r.result !== "return" && r.result !== "confirm") {
      flow.excluded++;
      continue;
    }
    const nodes: Node[] = r.nodes ?? [],
      logs: Event[] = r.logs ?? [];
    const node = nodes.find((n) => n.flags > 0) ?? nodes[0];
    const seen = node?.triggered
      ? logs.find(
          (e) =>
            e.node === node.id &&
            e.name === "check.shown" &&
            Date.parse(e.at) >= Date.parse(node.at),
        )
      : undefined;
    const shown = !node
      ? null
      : !node.triggered
        ? false
        : seen
          ? true
          : logs.some((e) => e.node === node.id && e.name === "check.not_shown")
            ? false
            : null;
    const action =
      seen &&
      logs.find(
        (e) =>
          e.node === node.id &&
          Date.parse(e.at) >= Date.parse(seen.at) &&
          ["check.go_field", "check.confirmed", "check.left"].includes(e.name),
      );
    const count = (name: string) => logs.filter((e) => e.name === name).length;
    const num = (v: unknown) => (v == null ? null : Number(v));
    const time = new Date(+new Date(r.sent) + 28800000);
    const survey = (name: string) =>
      logs.find((e) => e.name === name)?.rating ?? null;
    const effort = survey("survey.effort"),
      fatigue = survey("survey.fatigue");
    const trace = [
      ...nodes.map((n) => ({
        at: n.at,
        name: "decision",
        step: null,
        field: null,
        node: n.id,
      })),
      ...logs,
    ]
      .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
      .map((e) => ({
        name: e.name,
        step: e.step,
        field: e.field,
        offsetMs: Date.parse(e.at) - Date.parse(r.sent),
        node: e.node
          ? nodes.findIndex((n) => n.id === e.node) + 1 || null
          : null,
      }));
    rows.push({
      caseKey: "C" + ++flow.reviewed,
      workerCluster: alias(workers, r.actor_user_id),
      reviewerCluster: alias(reviewers, r.reviewer),
      day: time.toISOString().slice(0, 10),
      late: time.getUTCHours() >= 17,
      returned: Number(r.result === "return"),
      reviewMinutes: num(r.review_minutes),
      effort,
      fatigue,
      activeMs: num(r.active),
      idleMs: num(r.idle),
      hiddenMs: num(r.hidden),
      eligible: node ? node.flags > 0 : null,
      triggered: node?.triggered ?? null,
      promptShown: shown,
      flagCount: node?.flags ?? null,
      promptResponse: action?.name.slice(6) ?? null,
      promptLatencyMs:
        action && seen ? Date.parse(action.at) - Date.parse(seen.at) : null,
      postPromptEdits:
        seen &&
        logs.some(
          (e) =>
            e.node === seen.node && Date.parse(e.at) >= Date.parse(seen.at) &&
            (e.name === "check.edit" || e.name === "check.confirmed" ||
             e.name === "form.step_leave"),
        )
          ? logs.filter(
              (e) =>
                e.name === "check.edit" &&
                e.node === seen.node &&
                Date.parse(e.at) >= Date.parse(seen.at),
            ).length
          : null,
      validationBlocks: logs.some((e) => e.name.startsWith("form."))
        ? count("form.validation_block")
        : null,
      refillCount: logs.some((e) => e.name.startsWith("form."))
        ? count("form.field_refill")
        : null,
      offline: node?.offline ?? null,
      expectedSeq: node?.expectedSeq ?? null,
      invitationProbability:
        logs.find((e) => e.name === "survey.shown")?.invitationProbability ??
        null,
      taskSeqToday: node?.seq ?? null,
      itemCount: node?.items ?? null,
      fieldsCorrected: num(r.fixes),
      surveyStatus:
        effort && fatigue
          ? "answered"
          : count("survey.skipped")
            ? "skipped"
            : count("survey.shown")
              ? "invited"
              : null,
      trace,
      nodes: nodes.map(({ seq, items, flags, triggered }) => ({
        seq,
        items,
        flags,
        triggered,
      })),
    });
  }
  return { flow, rows };
}
export type Row = ReturnType<typeof observe>["rows"][number];
export function stats(values: (number | null)[]) {
  const nums = values
    .filter((x): x is number => x != null && Number.isFinite(x))
    .sort((a, b) => a - b);
  const n = nums.length,
    mean = n ? nums.reduce((a, b) => a + b, 0) / n : null;
  const q = (p: number) => {
    const k = (n - 1) * p,
      i = Math.floor(k);
    return n ? nums[i] + (nums[Math.ceil(k)] - nums[i]) * (k - i) : null;
  };
  return {
    n,
    missing: values.length - n,
    mean,
    sd:
      n > 1
        ? Math.sqrt(nums.reduce((a, b) => a + (b - mean!) ** 2, 0) / (n - 1))
        : null,
    min: q(0),
    q1: q(0.25),
    median: q(0.5),
    q3: q(0.75),
    max: q(1),
  };
}
export const metrics = [
  "returned",
  "effort",
  "fatigue",
  "activeMs",
  "idleMs",
  "hiddenMs",
  "reviewMinutes",
  "itemCount",
  "flagCount",
  "taskSeqToday",
  "fieldsCorrected",
  "validationBlocks",
  "refillCount",
  "postPromptEdits",
  "promptLatencyMs",
] as const;
export function summarize(rows: Row[]) {
  const groups = [
    rows,
    ...[false, true].map((v) =>
      rows.filter((r) => r.eligible && r.promptShown === v),
    ),
  ];
  const cell = (r: Row) =>
    [r.taskSeqToday, r.itemCount, r.flagCount, r.late].join("/");
  const keys = groups.slice(1).map((g) => new Set(g.map(cell)));
  const overlap = groups
    .slice(1)
    .map((g, i) => g.filter((r) => keys[1 - i].has(cell(r))).length);
  return {
    workers: new Set(rows.map((r) => r.workerCluster)).size,
    overlap,
    groups: groups.map((g) =>
      Object.fromEntries(metrics.map((k) => [k, stats(g.map((r) => r[k]))])),
    ),
    eligible: rows.filter((r) => r.eligible).length,
    triggered: rows.filter((r) => r.triggered).length,
    shown: groups[2].length,
    responded: rows.filter((r) => r.promptResponse).length,
    answered: rows.filter((r) => r.surveyStatus === "answered").length,
    invited: rows.filter((r) => r.surveyStatus).length,
    missing: Object.fromEntries(
      Object.keys(rows[0] ?? {}).map((k) => [
        k,
        rows.filter((r) => r[k as keyof Row] == null).length,
      ]),
    ),
  };
}
export async function measureLab(db: Queryable, p: any, cutoff: string) {
  const data = observe(
    await sampleCandidates(db, new Date(p.started_at).toISOString(), cutoff, p),
  );
  return {
    schema,
    protocol: {
      id: p.id,
      version: p.version,
      stage: p.stage,
      started_at: p.started_at,
      config: Object.fromEntries(
        Object.entries(p.config).filter(([k]) =>
          [
            "design",
            "unit",
            "primary",
            "secondary",
            "rule",
            "threshold",
            "notice",
            "modelLock",
            "primaryMcda",
            "mcdaWeights",
            "survey",
            "surveyRate",
            "withdrawal",
          ].includes(k),
        ),
      ),
    },
    cutoff,
    code: process.env.LAB_BUILD_ID || process.env.APP_GIT_SHA || "local",
    rule: "adaptive-v1",
    threshold: 4,
    sampling: `v1 hash % 4 then bounded ${process.env.LAB_SURVEY_RATE || "0.4"}, Paas 1–9 / Samn–Perelli 1–7`,
    ...data,
    summary: summarize(data.rows),
  };
}
export type Sample = Awaited<ReturnType<typeof measureLab>>;
export async function digest(s: string | Uint8Array) {
  const bytes =
    typeof s === "string" ? new TextEncoder().encode(s) : new Uint8Array(s);
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (v) => v.toString(16).padStart(2, "0"),
  ).join("");
}
