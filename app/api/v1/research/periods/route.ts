import { z } from "zod";
import { readSample } from "../../../../../lib/v1/research-sampling";
import { getStaff } from "../../../../../lib/access";
import { db, transaction } from "../../../../../lib/db";
import { sameOrigin } from "../../../../../lib/http";
import { assertResearchAdminV1 } from "../../../../../lib/v1/research-events-service";
import { listResearchPeriods, startResearchPeriod } from "../../../../../lib/v1/research-periods";
import { ApiV1HttpError, forbiddenOriginV1Error, parseJsonBodyV1, unauthorizedV1Error, v1ErrorResponse } from "../../../../../lib/v1/http";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };
const newPeriod = z.strictObject({
  id: z.uuid(),
  previousId: z.uuid().nullable(),
  title: z.string().trim().min(1).max(60),
});

async function researchAdmin(request: Request) {
  const staff = await getStaff(request);
  if (!staff) throw unauthorizedV1Error();
  assertResearchAdminV1(staff);
  return staff;
}

export async function GET(request: Request) {
  try {
    await researchAdmin(request);
    const sample = new URL(request.url).searchParams.get("sample");
    if (sample !== null) {
      if (!z.uuid().safeParse(sample).success) return Response.json({}, { status:400, headers });
      return Response.json(await readSample(db(), sample), {headers});
    }
    return Response.json(await listResearchPeriods(db()), { headers });
  } catch (error) {
    return v1ErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    if (!sameOrigin(request)) throw forbiddenOriginV1Error();
    const staff = await researchAdmin(request);
    const json = await parseJsonBodyV1(request);
    const finish = z.strictObject({ finishId:z.uuid() }).safeParse(json);
    if (finish.success) {
      const data = await transaction(async (client) => {
        await readSample(client, finish.data.finishId, true);
        return listResearchPeriods(client);
      });
      return Response.json(data, {headers});
    }
    const body = newPeriod.safeParse(json);
    if (!body.success) {
      throw new ApiV1HttpError({ status: 400, errorCode: "INVALID_RESEARCH_PERIOD", message: "請輸入 1 至 60 字的取樣名稱。" });
    }
    const data = await transaction((client) => startResearchPeriod(client, staff.userId, body.data));
    return Response.json(data, { headers });
  } catch (error) {
    return v1ErrorResponse(error);
  }
}
