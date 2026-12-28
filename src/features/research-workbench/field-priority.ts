import type { ResearchOverviewV1Response } from "../../api/v1/types";
import { getReturnFieldLabel, isReturnableFieldKey } from "../structured-return/returnCatalog";

type FieldEvidence = NonNullable<ResearchOverviewV1Response["dataHealth"]["fieldEvidence"]>;

// Decision alternatives are fields, never employees. Weights are scenarios, not estimates.
export const priorities = [
  { name: "均衡", id: "balanced", returned: 50, corrected: 50 },
  { name: "重視退回", id: "returns", returned: 75, corrected: 25 },
  { name: "重視代改", id: "corrections", returned: 25, corrected: 75 },
] as const;

export function fieldPriority(evidence: FieldEvidence) {
  const { reviewed, fields, codedReturns, returned, correctedOrders } = evidence;
  const valid = (n: number) => Number.isSafeInteger(n) && n >= 0;
  if (!valid(reviewed) || !valid(returned) || !valid(codedReturns) || !valid(correctedOrders)
    || returned + correctedOrders > reviewed || codedReturns > returned
    || new Set(fields.map(f => f.key)).size !== fields.length
    || fields.some(f => !isReturnableFieldKey(f.key) || !valid(f.returned) || !valid(f.corrected)
      || f.returned > codedReturns || f.corrected > correctedOrders)
    || fields.reduce((n, f) => n + f.returned, 0) < codedReturns
    || fields.reduce((n, f) => n + f.corrected, 0) < correctedOrders) return null;
  const observed = fields.filter(f => f.returned + f.corrected > 0);
  const scenarios = priorities.map(profile => {
    const rows = observed.map(f => {
      const a = f.returned * profile.returned;
      const b = f.corrected * profile.corrected;
      return { ...f, label: getReturnFieldLabel(f.key), numerator: a + b, rank: 0,
        fromReturn: a / reviewed, fromCorrection: b / reviewed, score: (a + b) / reviewed };
    }).sort((a, b) => b.numerator - a.numerator || a.key.localeCompare(b.key, "en"));
    // Competition ranking. Equal numerators remain tied even across the top-five cutoff.
    rows.forEach((r, i) => { r.rank = i && rows[i-1].numerator === r.numerator ? rows[i-1].rank : i + 1; });
    const leaders = rows.filter(r => r.rank === 1).map(r => r.key);
    return { ...profile, rows, leaders };
  });
  const stable = new Set(scenarios.map(s => s.leaders.join(","))).size === 1;
  const status = !observed.length ? "empty" : codedReturns < returned ? "partial" :
    observed.length === 1 ? "single" : !stable ? "changed" :
    scenarios[0].leaders.length > 1 ? "tied" : "stable";
  return { scenarios, status };
}

// All string cells are static labels, allow-listed field names or validated timestamps.
// No form values, comments, user or work order identifiers.
export function fieldPriorityCsv(data: ResearchOverviewV1Response) {
  const evidence = data.dataHealth.fieldEvidence;
  if (!evidence) return null;
  const comparison = fieldPriority(evidence);
  if (!comparison || comparison.status === "empty") return null;
  const { reviewed, returned, codedReturns, correctedOrders } = evidence;
  const cells = [
    ["method","from_hkt","to_hkt","computed_utc","first_review_n","returned_n","coded_return_n","corrected_order_n",
      "profile","return_weight_pct","correction_weight_pct","field","欄位","return_orders","correction_orders",
      "return_points","correction_points","priority_0_100","rank","leader_check"],
    ...comparison.scenarios.flatMap(p => p.rows.map(r => [
      "handoff-field-v1",data.rangeFrom,data.rangeTo,new Date(data.computedAt).toISOString(),
      reviewed,returned,codedReturns,correctedOrders,p.id,p.returned,p.corrected,r.key,r.label,r.returned,r.corrected,
      r.fromReturn,r.fromCorrection,r.score,r.rank,comparison.status,
    ])),
  ];
  return "\ufeff" + cells.map(row => row.map(v => '"' + String(v).replaceAll('"','""') + '"').join(",")).join("\r\n") + "\r\n";
}
