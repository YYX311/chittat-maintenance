import { getStaff } from "../../../../../lib/access";
import { transaction } from "../../../../../lib/db";
import { sameOrigin } from "../../../../../lib/http";
import {
  ApiV1HttpError,
  forbiddenOriginV1Error,
  parseJsonBodyV1,
  v1ErrorResponse,
} from "../../../../../lib/v1/http";
import { syncBatchV1 } from "../../../../../lib/v1/offline-sync-service";
import { parseSyncBatchBodyV1 } from "../../../../../lib/v1/schemas";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    if (!sameOrigin(request)) {
      return v1ErrorResponse(forbiddenOriginV1Error());
    }

    const staff = await getStaff(request);
    if (!staff) {
      return v1ErrorResponse(
        new ApiV1HttpError({
          status: 401,
          errorCode: "UNAUTHORIZED",
          message: "登入已過期，請重新登入後繼續同步（本機草稿已保留）。",
        }),
      );
    }

    const rawBody = await parseJsonBodyV1(request);
    const body = parseSyncBatchBodyV1(rawBody);

    const payload = await transaction((client) => syncBatchV1(client, staff, body));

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
