import type { Queryable } from "../case-service";
import { ApiV1HttpError } from "./http";

interface PeriodRow {
  id: string;
  title: string;
  started_at: Date | string;
  ended_at: Date | string | null;
  sample_rule: string | null;
}

export async function listResearchPeriods(client: Queryable) {
  const { rows } = await client.query(
    "SELECT id, title, started_at, ended_at, sample_rule FROM research_periods ORDER BY started_at DESC",
  );
  const periods = (rows as PeriodRow[]).map((row, index, all) => ({
    id: row.id,
    title: row.title,
    startedAt: new Date(row.started_at).toISOString(),
    sampling: Boolean(row.sample_rule),
    endedAt: row.ended_at ? new Date(row.ended_at).toISOString() :
      index === 0 ? null : new Date(all[index - 1].started_at).toISOString(),
  }));
  return { periods };
}

// Called inside a transaction. The expected ID prevents concurrent or stale
// browser tabs from opening a second period without seeing the first.
export async function startResearchPeriod(
  client: Queryable,
  userId: string,
  input: { id: string; title: string; previousId: string | null },
) {
  await client.query("SELECT pg_advisory_xact_lock(hashtext('research-periods'))");
  const current = await listResearchPeriods(client);
  if (current.periods.some((period) => period.id === input.id)) return current;
  const latest = current.periods[0];
  if ((latest?.id ?? null) !== input.previousId || (latest?.sampling && !latest.endedAt)) {
    throw new ApiV1HttpError({
      status: 409,
      errorCode: "RESEARCH_PERIOD_CHANGED",
      message: "已有取樣進行中或記錄已變更，請重新查看時間表。",
    });
  }
  await client.query(
    "INSERT INTO research_periods (id, title, created_by, sample_rule) VALUES ($1, $2, $3, 'first-review-v1')",
    [input.id, input.title, userId],
  );
  return listResearchPeriods(client);
}

export async function resolveResearchWindow(
  client: Queryable,
  query: { from: string; to: string; periodId?: string },
) {
  const dayStart = Date.parse(`${query.from}T00:00:00+08:00`);
  const dayEnd = Date.parse(`${query.to}T00:00:00+08:00`) + 86_400_000;
  const periodId = query.periodId;
  let phaseStart = -Infinity;
  let phaseEnd = Infinity;
  let periodTitle: string | undefined;
  if (periodId) {
    const { periods } = await listResearchPeriods(client);
    if (periodId === "before") {
      const first = periods.at(-1);
      phaseEnd = first ? Date.parse(first.startedAt) : Infinity;
      periodTitle = "分階段前";
    } else {
      const period = periods.find((entry) => entry.id === periodId);
      if (!period) {
        throw new ApiV1HttpError({ status: 404, errorCode: "RESEARCH_PERIOD_NOT_FOUND", message: "找不到指定的研究階段。" });
      }
      phaseStart = Date.parse(period.startedAt);
      phaseEnd = period.endedAt ? Date.parse(period.endedAt) : Infinity;
      periodTitle = period.title;
    }
  }
  const start = Math.max(dayStart, phaseStart);
  const end = Math.max(start, Math.min(dayEnd, phaseEnd));
  return {
    start, end, phaseStart, phaseEnd, periodTitle,
    startIso: new Date(start).toISOString(), endIso: new Date(end).toISOString(),
    phaseStartIso: Number.isFinite(phaseStart) ? new Date(phaseStart).toISOString() : null,
    phaseEndIso: Number.isFinite(phaseEnd) ? new Date(phaseEnd).toISOString() : null,
  };
}
