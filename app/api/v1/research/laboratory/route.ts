import { getStaff } from "../../../../../lib/access";
import { db } from "../../../../../lib/db";
import { unauthorizedV1Error, v1ErrorResponse } from "../../../../../lib/v1/http";
import { getResearchLaboratoryV1 } from "../../../../../lib/v1/research-workbench-service";
import { parseResearchLaboratoryQueryV1 } from "../../../../../lib/v1/schemas";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const staff = await getStaff(request);
    if (!staff) return v1ErrorResponse(unauthorizedV1Error());

    const url = new URL(request.url);
    const query = parseResearchLaboratoryQueryV1(url.searchParams);

    const payload = await getResearchLaboratoryV1(db(), staff, query);

    return Response.json(payload, {
      status: 200,
      headers: {
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return v1ErrorResponse(error);
  }
}
