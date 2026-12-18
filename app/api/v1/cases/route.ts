import { getStaff } from "../../../../lib/access";
import { transaction } from "../../../../lib/db";
import { sameOrigin } from "../../../../lib/http";
import {
  forbiddenOriginV1Error,
  parseJsonBodyV1,
  unauthorizedV1Error,
  v1ErrorResponse,
  type InvalidFieldDetail,
} from "../../../../lib/v1/http";
import { parseCreateCaseBodyV1, UUID_V4_REGEX } from "../../../../lib/v1/schemas";
import { createCaseV1 } from "../../../../lib/v1/workspace-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    if (!sameOrigin(request)) {
      return v1ErrorResponse(forbiddenOriginV1Error());
    }

    const staff = await getStaff(request);
    if (!staff) return v1ErrorResponse(unauthorizedV1Error());

    const rawBody = await parseJsonBodyV1(request);

    // If a worker submits commercial project fields (even malformed), return 403 FORBIDDEN_ORIGIN
    // once clientId itself is valid so error precedence matches Interface 1.2 contract.
    if (
      staff.role === "worker" &&
      typeof rawBody.clientId === "string" &&
      UUID_V4_REGEX.test(rawBody.clientId)
    ) {
      const forbiddenFields: InvalidFieldDetail[] = [];
      if (rawBody.projectId !== undefined && rawBody.projectId !== null) {
        forbiddenFields.push({
          fieldKey: "projectId",
          itemId: null,
          reason: "Workers are not allowed to specify projectId",
        });
      }
      if (rawBody.projectCode !== undefined && rawBody.projectCode !== "") {
        forbiddenFields.push({
          fieldKey: "projectCode",
          itemId: null,
          reason: "Workers are not allowed to specify projectCode",
        });
      }
      if (forbiddenFields.length > 0) {
        return v1ErrorResponse(forbiddenOriginV1Error(forbiddenFields));
      }
    }

    const body = parseCreateCaseBodyV1(rawBody);
    const detail = await transaction((client) => createCaseV1(client, staff, body));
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
