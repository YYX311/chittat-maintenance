import { readFile, readdir } from "node:fs/promises";
import {migrationHash,matchesMigration} from './migration-checksum.mjs';
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { parseOptions } from './cli-options.mjs';
import { selectMigrationPlan } from './migration-plan.mjs';

const directory = fileURLToPath(new URL("../migrations/", import.meta.url));
const options = parseOptions(process.argv.slice(2));
if (Object.keys(options).some(key => key !== 'from')) throw new Error('Supported option: --from=<migration filename>');
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  await client.query("SELECT pg_advisory_lock(hashtext('chittat-maintenance-migrations'))");
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
  )`);
  const names = (await readdir(directory)).filter(name => name.endsWith('.sql')).sort();
  const applied = (await client.query('SELECT name FROM schema_migrations')).rows.map(row => row.name);
  const plan = selectMigrationPlan(names, applied, options.from);
  if (options.from) process.stdout.write(`Explicit upgrade range: ${options.from}; earlier migration history is preserved without re-baselining.\n`);
  for (const name of plan) {
    const sql = await readFile(join(directory, name), "utf8");
    const sha256 = migrationHash(sql);
    const existing = await client.query("SELECT sha256 FROM schema_migrations WHERE name = $1", [name]);
    if (existing.rows.length) {
      if (!matchesMigration(sql,existing.rows[0].sha256)) throw new Error(`Applied migration changed: ${name}`);
      continue;
    }
    // RC 038 shipped identical SQL under an earlier filename. Only adopt
    // its schema when the database ledger proves it is the same migration.
    const rc = name === "040_research_lab.sql" && applied.includes("038_research_lab.sql");
    if (rc) {
      const prior = await client.query("SELECT sha256 FROM schema_migrations WHERE name='038_research_lab.sql'");
      if (!matchesMigration(sql, prior.rows[0].sha256)) throw Error("Unexpected RC 038 schema, review migration before upgrading");
    }
    await client.query("BEGIN");
    try {
      for (const statement of rc ? [] : sql.split(/;\s*(?:\r?\n|$)/).map((part) => part.trim()).filter(Boolean)) {
        await client.query(statement);
      }
      await client.query("INSERT INTO schema_migrations(name, sha256) VALUES ($1, $2)", [name, sha256]);
      await client.query("COMMIT");
      process.stdout.write(`Applied ${name}\n`);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  }
} finally {
  try { await client.query("SELECT pg_advisory_unlock(hashtext('chittat-maintenance-migrations'))"); } catch {}
  await client.end();
}
