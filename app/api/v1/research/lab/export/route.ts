import { z } from "zod";
import { getStaff } from "../../../../../../lib/access";
import { db } from "../../../../../../lib/db";
import { sameOrigin } from "../../../../../../lib/http";
import { assertResearchAdminV1 } from "../../../../../../lib/v1/research-events-service";
import {
  forbiddenOriginV1Error,
  unauthorizedV1Error,
  parseJsonBodyV1,
  v1ErrorResponse,
} from "../../../../../../lib/v1/http";
import { researchArchive } from "../../../../../../lib/v1/research-lab-export";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
  try {
    if (!sameOrigin(request)) throw forbiddenOriginV1Error();
    const staff = await getStaff(request);
    if (!staff) throw unauthorizedV1Error();
    assertResearchAdminV1(staff);
    const input = z
      .strictObject({ id: z.uuid() })
      .safeParse(await parseJsonBodyV1(request));
    if (!input.success) return Response.json({}, { status: 400, headers });
    const { id } = input.data;
    const {
      rows: [period],
    } = await db().query(
      "SELECT frozen_sample FROM research_periods WHERE id=$1 AND sample_rule='first-review-v1' AND ended_at IS NOT NULL",
      [id],
    );
    if (!period?.frozen_sample)
      return Response.json({}, { status: 404, headers });
    const { hash, bytes } = await researchArchive(period.frozen_sample);
    await db().query(
      "INSERT INTO first_review_exports(period_id,exported_by,observations_sha256) VALUES ($1,$2,$3)",
      [id, staff.userId, hash],
    );
    return new Response(bytes, {
      headers: {
        ...headers,
        "Content-Type": "application/zip",
        "Content-Disposition": 'attachment; filename="Research_Export.zip"',
      },
    });
  } catch (error) {
    return v1ErrorResponse(error);
  }
}
