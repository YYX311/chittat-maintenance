import { z } from "zod";
import { getStaff } from "../../../../../../lib/access";
import { db as pool, transaction } from "../../../../../../lib/db";
import { sameOrigin } from "../../../../../../lib/http";
import { assertResearchAdminV1 } from "../../../../../../lib/v1/research-events-service";
import {
  catalog,
  changeLab,
  current,
  recordNode,
  reject,
  snapshot,
} from "../../../../../../lib/v1/lab-service";
import { member } from "../../../../../../lib/v1/lab-membership";
import { measureLab } from "../../../../../../lib/v1/lab-data";
import {
  bundle,
  trainingBundle,
  csv,
  excel,
  matrix,
} from "../../../../../../lib/v1/lab-export";
import {
  v1ErrorResponse,
  parseJsonBodyV1,
  unauthorizedV1Error,
  forbiddenOriginV1Error,
} from "../../../../../../lib/v1/http";
import { health, checks } from "../../../../../../lib/v1/lab-health";
import { mcdaRequest } from "../../../../../../lib/v1/lab-mcda";
export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };
async function handle(req: Request) {
  try {
    const url = new URL(req.url),
      path = url.pathname.split("/research/lab/")[1];
    const post = req.method === "POST";
    if (post && !sameOrigin(req)) throw forbiddenOriginV1Error();
    const user = await getStaff(req);
    if (!user) throw unauthorizedV1Error();
    if (!["participation", "decisions"].includes(path))
      assertResearchAdminV1(user);
    const body = post ? await parseJsonBodyV1(req) : null;
    // The optional study sits below the independent business counters.
    // An intentionally disabled lab has no active catalogue, not a failed dashboard.
    if (!post && path === "protocols" && process.env.LAB_ENABLED === "false")
      return Response.json({versions:[], snapshots:[], ready:false, mcdaEnabled:false}, {headers});
    if (path !== "participation" && process.env.LAB_ENABLED === "false")
      reject("研究中心暫停開放", 503);
    const id = url.searchParams.get("id");
    if (path.startsWith("mcda/") && path !== "mcda/export")
      return Response.json(
        await mcdaRequest(pool(), path, post, url, body, user.userId),
        { headers },
      );
    if (post && path === "training/export") {
      z.strictObject({}).parse(body);
      const db = pool();
      const { sample, hash } = await snapshot(db, id || "");
      const bytes = await trainingBundle(sample, hash);
      await db.query(
        "INSERT INTO research_lab_exports(snapshot,actor,kind) VALUES($1,$2,$3)",
        [id, user.userId, "first-review-candidates-v1"],
      );
      return new Response(new Uint8Array(bytes), {
        headers: {
          ...headers,
          "Content-Type": "application/zip",
          "Content-Disposition": 'attachment; filename="first-review-candidates.zip"',
        },
      });
    }
    if (!post && path === "health")
      return Response.json(await health(pool()), { headers });
    if (
      (!post && path === "snapshots/export") ||
      (post && path === "mcda/export")
    ) {
      const db = pool();
      const { sample, payload, hash } = await snapshot(db, id || "");
      if (sample.protocol.config?.notice !== "voluntary-v1")
        reject("舊版參與記錄不能匯出", 403);
      if (post && process.env.LAB_MCDA_ENABLED === "false")
        reject("MCDA 已暫停", 503);
      let file: Uint8Array, ext: string;
      if (post) {
        const m = matrix(sample, body?.options);
        ext = url.searchParams.get("format") === "csv" ? "csv" : "xlsx";
        file =
          ext === "csv" ? new TextEncoder().encode(csv(m)) : await excel(m);
      } else {
        const run = url.searchParams.get("run");
        const saved = run
          ? (
              await db.query(
                "SELECT options,result FROM research_mcda_runs WHERE id=$1 AND snapshot=$2",
                [z.uuid().parse(run), id],
              )
            ).rows[0]
          : null;
        if (run && !saved) reject("找不到分析記錄", 404);
        file = await bundle(
          sample,
          payload,
          hash,
          id!,
          saved?.options,
          saved?.result.robustness.concentration,
        );
        ext = "zip";
      }
      await db.query(
        "INSERT INTO research_lab_exports(snapshot,actor,kind) VALUES($1,$2,$3)",
        [id, user.userId, ext],
      );
      return new Response(new Uint8Array(file), {
        headers: {
          ...headers,
          "Content-Type": "application/octet-stream",
          "Content-Disposition":
            'attachment; filename="research-export.' + ext + '"',
        },
      });
    }
    const output = await transaction(async (db) => {
      if (!post)
        await db.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
      if (!post && path === "participation")
        return (await member(db, user.userId)) ?? null;
      if (post && path === "decisions") return recordNode(db, user, body);
      if (
        post &&
        [
          "protocols",
          "protocols/version",
          "protocols/transition",
          "participation",
          "snapshots",
        ].includes(path)
      )
        return changeLab(db, path, body, user);
      if (!post && ["protocols", "snapshots"].includes(path))
        return catalog(db);

      if (!post && ["summary", "behaviour", "quality"].includes(path)) {
        const p = await current(db);
        const data = id
          ? (await snapshot(db, id)).sample
          : p && p.stage === "pilot"
            ? await measureLab(db, p, new Date().toISOString())
            : null;
        if (!data) return null;
        if (path === "quality")
          return { flow: data.flow, summary: data.summary };
        if (path === "behaviour")
          return data.rows.map((r) => r.trace.map((e) => e.name));
        return {
          ...data,
          checks: checks(data),
          rows: data.rows.map(({ trace, nodes, ...r }) => r),
        };
      }
      reject("Unknown endpoint", 404);
    });
    return output instanceof Response
      ? output
      : Response.json(output, { headers });
  } catch (err) {
    const response =
      err instanceof z.ZodError
        ? Response.json({ message: "請核對輸入資料" }, { status: 400 })
        : v1ErrorResponse(err);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }
}
export { handle as GET, handle as POST };
