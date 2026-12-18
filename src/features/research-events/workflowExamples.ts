import type { ResearchDatasetExportV1Response } from "../../api/v1/types";

// A separate, restricted export. No raw text, identities, timestamps or post-decision
// fields in the inputs. The group is for case-level train/test splits only.
export function workflowExamples(data: ResearchDatasetExportV1Response) {
  const rows: Array<{group:string;input:Record<string,unknown>;target:string}> = [];
  if (data.datasheet.excludeTest !== true) return rows;
  for (const ep of data.episodesPayload ?? []) {
    if (ep.timingMethod!=="split30s" || ep.fillActiveMinutes==null || ep.fillActiveMinutes<=0) continue;
    if (ep.reviewOutcome!=="confirm" && ep.reviewOutcome!=="return") continue;
    if (ep.returned !== (ep.reviewOutcome==="return")) continue;
    rows.push({group:ep.caseAlias,input:{submissionRound:ep.submissionRound,
      isLateShift:ep.isLateShift,fillActiveMinutes:ep.fillActiveMinutes},target:ep.reviewOutcome});
  }
  for (const item of data.correctionTriplesPayload ?? []) {
    if (!item.humanVerifiedTheme || item.humanVerifiedTheme==="unknown") continue;
    rows.push({group:item.caseAlias,input:{fieldKey:item.fieldKey,reasonCode:item.reasonCode},
      target:item.humanVerifiedTheme});
  }
  const last = new Map<string,string>();
  for (const event of data.ocel2Payload?.events ?? []) {
    if (!["case.created","case.submitted","case.returned","case.confirmed","document.generated"].includes(event.type)) continue;
    const group = event.relationships.find(rel=>rel.qualifier==="subject" && rel.objectId.startsWith("CASE"))?.objectId;
    if (!group) continue;
    const previous=last.get(group);
    if (previous && previous!==event.type) rows.push({group,input:{previous},target:event.type});
    last.set(group,event.type);
  }
  return rows;
}
