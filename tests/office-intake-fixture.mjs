// Historical migration tests also use these identities before the intake roster existed.
export async function grantFixtureOffice(db, id, role) {
  if (role !== "office" && role !== "manager") return;
  const {rows} = await db.query("SELECT 1 FROM information_schema.columns WHERE table_name='employees' AND column_name='office_intake_member'");
  if (rows.length) await db.query("UPDATE employees SET office_intake_member=true WHERE user_id=$1", [id]);
}
