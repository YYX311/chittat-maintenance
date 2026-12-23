import {collectionLock, legacyFixture, member} from "../../../../../lib/v1/lab-membership";
import { getStaff } from "../../../../../lib/access";
import { transaction } from "../../../../../lib/db";
import { sameOrigin } from "../../../../../lib/http";
import {
  forbiddenOriginV1Error,
  parseJsonBodyV1,
  unauthorizedV1Error,
  v1ErrorResponse,
} from "../../../../../lib/v1/http";
import { recordResearchTelemetryV1 } from "../../../../../lib/v1/research-events-service";
import { parseResearchTelemetryBodyV1 } from "../../../../../lib/v1/schemas";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    if (!sameOrigin(request)) {
      return v1ErrorResponse(forbiddenOriginV1Error());
    }

    const staff = await getStaff(request);
    if (!staff) return v1ErrorResponse(unauthorizedV1Error());

    const rawBody = await parseJsonBodyV1(request);
    const body = parseResearchTelemetryBodyV1(rawBody);

    const payload = await transaction(async(client) => {
      await collectionLock(client);
      const lab = await member(client,staff.userId);
      if (!lab && legacyFixture()) return recordResearchTelemetryV1(client,staff,body);
      const inactive = {studyId:body.studyId,collectionActive:false,phase:"adaptive",recordedCount:0,deduplicatedCount:0};
      if (!lab?.collecting || staff.role !== "worker" ||
          request.headers.get("X-Study-Scope") !== [lab.id,lab.stage,new Date(lab.joined_at).toISOString()].join(":")) return inactive;
      const owned = await client.query(
        "SELECT id FROM cases WHERE owner_user_id=$1 AND source='worker' AND deleted_at IS NULL AND created_at>=$2 AND id=ANY($3::text[])",
        [staff.userId,lab.joined_at,body.events.map(e=>e.caseId)],
      );
      const eligible = new Set(owned.rows.map(r => r.id));
      const joined = new Date(lab.joined_at).getTime();
      body.events = body.events.filter(e => eligible.has(e.caseId) &&
        e.occurredAtMs - (e.activeDurationMs ?? 0) - (e.idleDurationMs ?? 0) - (e.hiddenDurationMs ?? 0) >= joined);
      if (!body.events.length) return {...inactive,collectionActive:true};
      return {...await recordResearchTelemetryV1(client,staff,body),phase:"adaptive"};
    });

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
