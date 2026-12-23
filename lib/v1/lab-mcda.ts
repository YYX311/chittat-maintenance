import { z } from "zod";
import type { Queryable } from "../case-service";
import { evaluate } from "./lab-evaluate";
export { evaluate };
import { MCDA_VERSION } from "./mcda";
import { criteria, observedMatrix, type Option } from "./lab-criteria";
import { reject, snapshot } from "./lab-service";
import type { Sample } from "./lab-data";

export const optionsSchema = z
  .array(
    z.strictObject({
      name: z.string(),
      direction: z.enum(["cost", "benefit"]),
      weight: z.number().min(0).max(100),
    }),
  )
  .max(8)
  .refine(
    (opts) =>
      opts.every(
        (o) =>
          criteria.some(([k]) => k === o.name) &&
          o.direction === (o.name === "PassRate" ? "benefit" : "cost"),
      ) && new Set(opts.map((o) => o.name)).size === opts.length,
  )
  .transform((opts) => opts.filter((o) => o.weight > 0))
  .refine(
    (opts) =>
      opts.length >= 2 &&
      opts.filter((o) => ["ReturnRate", "PassRate"].includes(o.name)).length <=
        1,
  );
export function matrix(sample: Sample, input: unknown) {
  const opts = optionsSchema.parse(input);
  try {
    return observedMatrix(sample.summary, opts);
  } catch {
    return reject("兩組均需具備所有選用指標。請檢查缺失值。", 422);
  }
}

export async function mcdaRequest(
  db: Queryable,
  path: string,
  post: boolean,
  url: URL,
  body: unknown,
  actor: string,
) {
  if (process.env.LAB_MCDA_ENABLED === "false") reject("MCDA 已暫停", 503);
  if (path === "mcda/profiles") {
    if (!post)
      return (
        await db.query(
          "SELECT name,version,options FROM research_mcda_profiles ORDER BY created_at DESC LIMIT 100",
        )
      ).rows;
    const { name, options } = z
      .strictObject({
        name: z.string().trim().min(1).max(60),
        options: optionsSchema,
      })
      .parse(body);
    return (
      await db.query(
        `INSERT INTO research_mcda_profiles(id,name,options,actor,version)
     SELECT $1,$2,$3,$4,coalesce(max(version),0)+1 FROM research_mcda_profiles WHERE name=$2 RETURNING name,version,options`,
        [crypto.randomUUID(), name, JSON.stringify(options), actor],
      )
    ).rows[0];
  }
  if (path === "mcda/runs" && !post) {
    const id = z.uuid().parse(url.searchParams.get("id"));
    const run = url.searchParams.get("run");
    if (run)
      return (
        (
          await db.query(
            "SELECT id,version,options,result,digest FROM research_mcda_runs WHERE snapshot=$1 AND id=$2",
            [id, z.uuid().parse(run)],
          )
        ).rows[0] ?? null
      );
    return (
      await db.query(
        "SELECT id,version,options,created_at FROM research_mcda_runs WHERE snapshot=$1 ORDER BY created_at DESC LIMIT 100",
        [id],
      )
    ).rows;
  }
  if (!post || !["mcda/calculate", "mcda/sensitivity"].includes(path))
    reject("Unknown endpoint", 404);
  const { id, options, concentration, save } = z
    .strictObject({
      id: z.uuid(),
      options: optionsSchema,
      concentration: z
        .union([z.literal(10), z.literal(50), z.literal(100)])
        .default(50),
      save: z.boolean().default(false),
    })
    .parse(body);
  const { sample, hash } = await snapshot(db, id);
  if (sample.protocol.config?.notice !== "voluntary-v1")
    reject("舊版參與記錄不能用於分析", 403);
  const result = evaluate(matrix(sample, options), concentration);
  const run = save ? crypto.randomUUID() : null;
  if (run)
    await db.query(
      "INSERT INTO research_mcda_runs(id,snapshot,actor,version,digest,options,result) VALUES($1,$2,$3,$4,$5,$6,$7)",
      [
        run,
        id,
        actor,
        MCDA_VERSION,
        hash,
        JSON.stringify(options),
        JSON.stringify(result),
      ],
    );
  return {
    run,
    digest: hash,
    result: path === "mcda/sensitivity" ? result.sensitivity : result,
  };
}
