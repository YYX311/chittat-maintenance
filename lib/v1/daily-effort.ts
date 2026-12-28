import { z } from "zod";
import type { Queryable } from "../case-service";
import type { Staff } from "../access";
import { ApiV1HttpError } from "./http";

const answer = z.strictObject({day:z.iso.date(), effort:z.number().int().min(1).max(5)});

// A different, non-reversible lookup key per worker-day. No employee or case foreign key.
// Use the server clock, and store only Hong Kong midnight, not the logout time.
export async function dailyEffort(client: Queryable, staff: Staff, input?: unknown,
  now = new Date(), secret = process.env.RESEARCH_PSEUDONYM_SECRET || process.env.BETTER_AUTH_SECRET) {
  if (staff.role !== "worker") throw new ApiV1HttpError({
    status:403, errorCode:"WORKER_ONLY", message:"只供維修人員使用。",
  });
  const day = new Date(now.getTime()+8*3600_000).toISOString().slice(0,10);
  const parsed = input === undefined ? undefined : answer.safeParse(input);
  if (parsed && (!parsed.success || parsed.data.day !== day)) throw new ApiV1HttpError({
    status:400, errorCode:"INVALID_DAILY_EFFORT", message:"請選擇今天的費力程度（1 至 5 分）。",
  });
  if (!secret?.trim()) throw new ApiV1HttpError({
    status:503, errorCode:"RATING_UNAVAILABLE", message:"暫時無法記錄評分。",
  });
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), {name:"HMAC",hash:"SHA-256"}, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode("daily-effort-v1:"+day+":"+staff.userId));
  const id = "effort-"+Array.from(new Uint8Array(sig), b=>b.toString(16).padStart(2,"0")).join("");
  if (parsed?.success) {
    await client.query(`INSERT INTO domain_events_outbox (id,event_type,actor_role,attributes,occurred_at)
      VALUES ($1,'worker.dailyEffort','worker',$2::jsonb,$3::timestamptz) ON CONFLICT (id) DO NOTHING`,
      [id,JSON.stringify({effort:parsed.data.effort}),day+"T00:00:00+08:00"]);
    return {day,answered:true};
  }
  const {rows} = await client.query("SELECT 1 FROM domain_events_outbox WHERE id=$1 AND event_type='worker.dailyEffort'",[id]);
  return {day,answered:rows.length>0};
}

export async function getDailyEffort(client: Queryable, startIso:string, endIso:string):
  Promise<Array<{day:string; n:number; sum:number}>> {
  const {rows} = await client.query(`SELECT
    to_char(occurred_at AT TIME ZONE 'Asia/Hong_Kong','YYYY-MM-DD') AS day,
    count(*)::int AS n, sum((attributes->>'effort')::int)::int AS sum
    FROM domain_events_outbox
    WHERE occurred_at >= $1::timestamptz AND occurred_at < $2::timestamptz
      AND event_type='worker.dailyEffort' AND actor_role='worker' AND actor_user_id IS NULL AND case_id IS NULL
      AND jsonb_typeof(attributes->'effort')='number' AND attributes->>'effort' ~ '^[1-5]$'
    GROUP BY 1 ORDER BY 1`,[startIso,endIso]);
  return rows.map(r=>({day:r.day,n:Number(r.n),sum:Number(r.sum)}));
}
