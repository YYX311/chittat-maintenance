import type { Row, Sample } from "./lab-data";

// This projection is shared by the summary screen and export. Never spread a
// source row into a training example. Survey answers and review-side activity
// happen after prediction time; MCDA estimates describe groups, not labels.
export const featureDictionary = {
  itemCount: "核對時項目數 · Items at the selected check (10 = 10+)",
  flagCount: "核對項數 · Check flags (0–3)",
  validationBlocks: "提交前攔截 · Recorded validation blocks (5 = 5+)",
  refillCount: "提交前重填 · Recorded field refills (5 = 5+)",
  activeTimeBand: "前台活躍分鐘 · Recorded active minutes: 0 <1, 1 [1,3), 2 [3,10), 3 ≥10",
  offline: "核對時離線 · Offline at the selected check",
};
const features = Object.keys(featureDictionary) as (keyof typeof featureDictionary)[];
const natural = (x: number) => Number.isSafeInteger(x) && x >= 0;
const cap = (x: number | null, top: number) =>
  x == null ? null : Math.min(top, x);

function project(r: Row) {
  const ms = r.activeMs;
  if (
    ![0, 1].includes(r.returned) ||
    ![ms, r.itemCount, r.flagCount, r.validationBlocks, r.refillCount]
      .every(x => x == null || natural(x)) ||
    (r.flagCount ?? 0) > 3 ||
    (r.itemCount ?? 0) > 10000 ||
    (r.offline != null && typeof r.offline !== "boolean") ||
    !natural(r.workerCluster) || !natural(r.reviewerCluster) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(r.day) ||
    !Number.isFinite(Date.parse(r.day))
  ) return null;
  return {
    itemCount: cap(r.itemCount, 10),
    flagCount: r.flagCount ?? null,
    validationBlocks: cap(r.validationBlocks, 5),
    refillCount: cap(r.refillCount, 5),
    activeTimeBand: ms == null ? null : ms < 60000 ? 0 : ms < 180000 ? 1 : ms < 600000 ? 2 : 3,
    offline: r.offline ?? null,
  };
}

type Example = { source: Row; input: NonNullable<ReturnType<typeof project>> };

function prepare(rows: Row[]) {
  const examples: Example[] = [];
  const excluded = { noSignals: 0, invalid: 0 };
  const missing: Record<string, number> = Object.fromEntries(features.map(k => [k, 0]));
  let returned = 0;
  for (const source of rows) {
    const input = project(source);
    if (!input) {
      excluded.invalid++;
      continue;
    }
    if (features.every(k => input[k] == null)) {
      excluded.noSignals++;
      continue;
    }
    examples.push({ source, input });
    returned += source.returned;
    for (const k of features) if (input[k] == null) missing[k]++;
  }
  const count = examples.length;
  return {
    examples,
    summary: {
      count, returned, confirmed: count - returned, excluded, missing, features,
      days: new Set(examples.map(e => e.source.day)).size,
      workers: new Set(examples.map(e => e.source.workerCluster)).size,
      reviewers: new Set(examples.map(e => e.source.reviewerCluster)).size,
    },
  };
}

export function trainingSummary(sample: Pick<Sample, "rows">) {
  return prepare(sample.rows).summary;
}

// Days are local HK calendar days. The snapshot stores rounded review minutes
// and only the submission day. Use latest possible submission and compensate
// for rounding to keep training labels available before the first held-out day.
function evaluation(examples: Example[]) {
  const days = [...new Set(examples.map(e => e.source.day))];
  if (days.length < 2) return { status: "need_more_days" };
  const cutoff = days[Math.floor(days.length * 0.8)];
  const first = examples.findIndex(e => e.source.day === cutoff);
  const train: Example[] = [], purge: number[] = [];
  for (let i = 0; i < first; i++) {
    const { day, reviewMinutes } = examples[i].source;
    const latest = Date.parse(day) + 86400000 + ((reviewMinutes ?? 0) + 0.005) * 60000;
    if (reviewMinutes == null || reviewMinutes < 0 || !Number.isFinite(reviewMinutes)
      || latest >= Date.parse(cutoff)) purge.push(i + 1);
    else train.push(examples[i]);
  }
  const holdout = examples.slice(first);
  const shared = (key: "workerCluster" | "reviewerCluster") => {
    const a = new Set(train.map(e => e.source[key]));
    return new Set(holdout.map(e => e.source[key]).filter(id => a.has(id))).size;
  };
  const twoClasses = (items: Example[]) => new Set(items.map(e => e.source.returned)).size === 2;
  return {
    status: !train.length ? "need_more_days_or_known_review_times" :
      !twoClasses(train) || !twoClasses(holdout) ? "single_class_partition" : "candidate_split",
    rule: "Sorted by submission day in Hong Kong. Last ~20% of distinct days held out. 1-based JSONL lines. Exclude purged lines from training because label availability by cutoff is uncertain.",
    holdoutFromLine: first + 1,
    purgeFromEarlierLines: purge,
    trainingRows: train.length,
    holdoutRows: holdout.length,
    sharedWorkers: shared("workerCluster"),
    sharedReviewers: shared("reviewerCluster"),
  };
}

export function candidateData(sample: Sample) {
  const { examples, summary } = prepare(sample.rows);
  examples.sort((a, b) => a.source.day.localeCompare(b.source.day));
  const jsonl = examples.map(({ input, source }) =>
    JSON.stringify({ input, target: source.returned }) + "\n").join("");
  return { jsonl, summary, evaluation: evaluation(examples) };
}
