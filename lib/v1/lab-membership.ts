import type { Queryable } from "../case-service";
export async function member(db: Queryable, actor: string) {
  const result = await db.query(
    `SELECT p.id,p.stage,p.version,m.joined_at FROM
  (SELECT * FROM research_lab_protocols ORDER BY version DESC LIMIT 1) p
  LEFT JOIN research_lab_participation m ON m.protocol=p.id AND m.actor=$1 AND m.scope=p.stage AND m.left_at IS NULL`,
    [actor],
  );
  return result.rows[0];
}
