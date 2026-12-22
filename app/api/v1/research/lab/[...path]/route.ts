import { z } from "zod";
import { getStaff } from "../../../../../../lib/access";
import { transaction } from "../../../../../../lib/db";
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
      const id = url.searchParams.get("id");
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
        return { ...data, rows: data.rows.map(({ trace, nodes, ...r }) => r) };
      }
      if ((!post && path === "export") || (post && path === "mcda/export")) {
        const { sample, payload, hash } = await snapshot(db, id || "");
        let file: Uint8Array, ext: string;
        if (post) {
          const m = matrix(sample, body?.options);
          ext = url.searchParams.get("format") === "csv" ? "csv" : "xlsx";
          file =
            ext === "csv" ? new TextEncoder().encode(csv(m)) : await excel(m);
        } else {
          file = await bundle(sample, payload, hash, id!);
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
