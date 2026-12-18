import { getStaff } from "../../../../lib/access";
import { db } from "../../../../lib/db";
import { unauthorizedV1Error, v1ErrorResponse } from "../../../../lib/v1/http";
import { parseWorkspaceQueryV1 } from "../../../../lib/v1/schemas";
import { getWorkspaceFingerprintV1, getWorkspaceV1 } from "../../../../lib/v1/workspace-service";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const staff = await getStaff(request);
    if (!staff) return v1ErrorResponse(unauthorizedV1Error());

    const url = new URL(request.url);
    const query = parseWorkspaceQueryV1(url.searchParams);

    const client = db();
    const etag = await getWorkspaceFingerprintV1(client, staff, query.statusFilter);
    if (request.headers.get("if-none-match") === etag) {
      return new Response(null, {
        status: 304,
        headers: {
          ETag: etag,
          "Cache-Control": "private, no-cache",
        },
      });
    }

    const payload = await getWorkspaceV1(client, staff, query);
    return Response.json(payload, {
      status: 200,
      headers: {
        ETag: etag,
        "Cache-Control": "private, no-cache",
      },
    });
  } catch (error) {
    return v1ErrorResponse(error);
  }
}
