import { getStaff } from "../../../../../../lib/access";
import { transaction } from "../../../../../../lib/db";
import { sameOrigin } from "../../../../../../lib/http";
import { confirmCaseV1 } from "../../../../../../lib/v1/correction-confirm-service";
import {
  forbiddenOriginV1Error,
  parseJsonBodyV1,
  unauthorizedV1Error,
  v1ErrorResponse,
} from "../../../../../../lib/v1/http";
import {
  parseCaseIdV1,
  parseConfirmCaseBodyV1,
  parseOptionalIdempotencyKey,
} from "../../../../../../lib/v1/schemas";

export const runtime = "nodejs";

export async function POST(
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
    const body = parseConfirmCaseBodyV1(rawBody, caseId);

    const payload = await transaction((client) =>
      confirmCaseV1(client, staff, caseId, body, { idempotencyKey }),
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
