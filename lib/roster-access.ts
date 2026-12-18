// Both session creation and every subsequent API request use the same policy.
// Roster mode requires an explicit import. A role edit alone grants no access.
export function rosterFilter() {
  if (process.env.ROSTER_ONLY !== "1") return "";
  return ` AND (
    (e.roster_scope='worker' AND e.role='worker' AND NOT e.can_work AND NOT e.office_intake_member)
    OR (e.roster_scope='office' AND e.role='office' AND NOT e.can_work AND e.office_intake_member)
    OR (e.roster_scope='dual' AND e.role='office' AND e.can_work AND e.office_intake_member)
    OR (e.roster_scope='research' AND e.role='worker' AND NOT e.can_work AND NOT e.office_intake_member)
  )`;
}

export function researchOnlyRoute(path: string) {
  return path === "/api/me" || /^\/api\/(?:v1\/)?research(?:\/|$)/.test(path);
}
