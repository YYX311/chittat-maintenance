import { getStaff } from "../../../../lib/access";
import { db } from "../../../../lib/db";
import { sameOrigin } from "../../../../lib/http";
import { dailyEffort } from "../../../../lib/v1/daily-effort";
import { forbiddenOriginV1Error, parseJsonBodyV1, unauthorizedV1Error, v1ErrorResponse } from "../../../../lib/v1/http";

export const runtime = "nodejs";

async function handle(req:Request) {
  try {
    const write = req.method === "POST";
    if (write && !sameOrigin(req)) throw forbiddenOriginV1Error();
    const actor = await getStaff(req);
    if (!actor) throw unauthorizedV1Error();
    const result = await dailyEffort(db(),actor,write ? await parseJsonBodyV1(req) : undefined);
    return Response.json(result, {headers:{"Cache-Control":"private, no-store"}});
  } catch (error) {
    return v1ErrorResponse(error);
  }
}
export { handle as GET, handle as POST };
