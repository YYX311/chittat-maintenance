import { getStaff } from "../../../../../lib/access";
import { db, transaction } from "../../../../../lib/db";
import { sameOrigin } from "../../../../../lib/http";
import { patchCaseV1 } from "../../../../../lib/v1/correction-confirm-service";
import {
  forbiddenOriginV1Error,
  parseJsonBodyV1,
  unauthorizedV1Error,
  v1ErrorResponse,
} from "../../../../../lib/v1/http";
import {
  parseCaseDetailQueryV1,
  parseCaseIdV1,
  parseOptionalIdempotencyKey,
  parsePatchCaseBodyV1,
} from "../../../../../lib/v1/schemas";
import { getCaseDetailV1 } from "../../../../../lib/v1/workspace-service";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ caseId: string }> },
) {
  try {
    const staff = await getStaff(request);
    if (!staff) return v1ErrorResponse(unauthorizedV1Error());

    const { caseId } = await params;
    const url = new URL(request.url);
    const query = parseCaseDetailQueryV1(url.searchParams);

    const client = db();
    const detail = await getCaseDetailV1(client, staff, caseId, query);
    return Response.json(detail, {
      status: 200,
      headers: {
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return v1ErrorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ caseId: string }> },
) {
  try {
    if (!sameOrigin(request)) {
      return v1ErrorResponse(forbiddenOriginV1Error());
    }

    const staff = await getStaff(request);
    if (!staff) return v1ErrorResponse(unauthorizedV1Error());

    const { caseId: rawCaseId } = await params;
    const caseId = parseCaseIdV1(rawCaseId);
    const idempotencyKey = parseOptionalIdempotencyKey(
      request.headers.get("x-idempotency-key"),
      caseId,
    );
    const rawBody = await parseJsonBodyV1(request);
    const body = parsePatchCaseBodyV1(rawBody, caseId);

    const payload = await transaction((client) =>
      patchCaseV1(client, staff, caseId, body, { idempotencyKey }),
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
