import { getStaff } from "../../../../../../lib/access";
import { transaction } from "../../../../../../lib/db";
import { sameOrigin } from "../../../../../../lib/http";
import {
  forbiddenOriginV1Error,
  parseJsonBodyV1,
  unauthorizedV1Error,
  v1ErrorResponse,
} from "../../../../../../lib/v1/http";
import {
  listHandoverCodingSamplesV1,
  submitHandoverCodingV1,
} from "../../../../../../lib/v1/research-events-service";
import { parseHandoverCodingBodyV1, parseResearchLaboratoryQueryV1 } from "../../../../../../lib/v1/schemas";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const staff = await getStaff(request);
    if (!staff) return v1ErrorResponse(unauthorizedV1Error());

    const params = new URL(request.url).searchParams;
    const range = params.size ? parseResearchLaboratoryQueryV1(params) : undefined;
    const payload = await transaction((client) =>
      listHandoverCodingSamplesV1(client, staff, {range}),
    );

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

export async function POST(request: Request) {
  try {
    if (!sameOrigin(request)) {
      return v1ErrorResponse(forbiddenOriginV1Error());
    }

    const staff = await getStaff(request);
    if (!staff) return v1ErrorResponse(unauthorizedV1Error());

    const rawBody = await parseJsonBodyV1(request);
    const body = parseHandoverCodingBodyV1(rawBody);

    const payload = await transaction((client) =>
      submitHandoverCodingV1(client, staff, body),
    );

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
