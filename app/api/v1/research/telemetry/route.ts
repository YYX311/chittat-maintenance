import {member} from "../../../../../lib/v1/lab-membership";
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
      const lab=await member(client,staff.userId);
      if(lab){
        body.events=body.events.filter(e=>lab.joined_at && e.occurredAtMs>=new Date(lab.joined_at).getTime());
        if(!body.events.length)return {studyId:body.studyId,collectionActive:false,phase:"adaptive",recordedCount:0,deduplicatedCount:0};
      }
      return recordResearchTelemetryV1(client,staff,body);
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
