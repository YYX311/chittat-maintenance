import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { once } from 'node:events';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import test from 'node:test';

test('queued snapshot writes valid aggregate data and rolls back a failed job', async () => {
  const db = new PGlite();
  const server = new PGLiteSocketServer({ db, host: '127.0.0.1', port: 0 });
  try {
    for (const file of (await readdir('migrations')).filter(name => name.endsWith('.sql')).sort()) {
      await db.exec(await readFile('migrations/' + file, 'utf8'));
    }
    await db.exec(`
      INSERT INTO "user" (id, name, email) VALUES ('user-1', 'Fixture staff', 'fixture@staff.invalid');
      INSERT INTO employees (user_id, staff_code, role) VALUES ('user-1', 'fixture', 'manager');
      INSERT INTO cases (id, owner_user_id, source, status, data)
      VALUES ('accepted', 'user-1', 'worker', 'approved', '{}'),
             ('returned', 'user-1', 'worker', 'needsInfo', '{}'),
             ('pending', 'user-1', 'worker', 'submitted', '{}'),
             ('excluded', 'user-1', 'worker', 'approved', '{"customer":"[TEST]"}');
      INSERT INTO case_versions (id, case_id, kind, revision, snapshot, created_by, created_at)
      SELECT 'version-' || id, id, 'service', 0, '{}', 'user-1', '2026-12-02 03:00Z' FROM cases;
      INSERT INTO audit_events (case_id, actor_user_id, action, created_at)
      VALUES ('accepted', 'user-1', 'confirm', '2026-12-02 03:01Z'),
             ('returned', 'user-1', 'return', '2026-12-02 03:01Z'),
             ('excluded', 'user-1', 'confirm', '2026-12-02 03:01Z');
      INSERT INTO domain_events_outbox (id, event_type, case_id, actor_role, attributes, occurred_at)
      VALUES ('friction', 'telemetry.form.stepLeave', 'accepted', 'worker', '{}', '2026-12-02 02:59Z'),
             ('assignment', 'telemetry.check.assigned', 'returned', 'worker', '{"stepKey":"check"}', '2026-12-02 02:58Z'),
             ('answer', 'telemetry.survey.effort', 'returned', 'worker', '{"ratingValue":7}', '2026-12-02 03:00:30Z');
      INSERT INTO analytics_refresh_jobs (id, range_from, range_to, exclude_test, status, dispatch_mode, requested_by)
      VALUES ('first', '2026-12-02', '2026-12-02', true, 'queued', 'queuedForNextBatch', 'user-1');
    `);
    await server.start();
    async function run(...args) {
      const child = spawn(process.env.RESEARCH_PYTHON || (process.platform === 'win32' ? 'python' : 'python3'),
        ['scripts/compute-research-snapshot.py', '--allow-insecure-local', ...args], {
          env: { ...process.env, DATABASE_URL: 'postgresql://postgres:postgres@' + server.getServerConn() + '/postgres' },
          timeout: 12_000, stdio: ['ignore', 'pipe', 'pipe'],
        });
      let stderr = '';
      child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
      child.stdout.resume();
      const [exitCode] = await once(child, 'close');
      return { exitCode, stderr };
    }
    assert.deepEqual(await run('--drain'), { exitCode: 0, stderr: '' });
    const { rows: [snapshot] } = await db.query('SELECT algo_version, laboratory_payload AS payload FROM analytics_snapshots');
    assert.equal(snapshot.algo_version, 'beta-binomial-exploratory-v1');
    assert.equal(snapshot.payload.shadowRiskModel.evaluatedCaseCount, 2);
    assert.equal(snapshot.payload.shadowRiskModel.readyForMrtPromotion, false);
    assert.equal(snapshot.payload.hypotheses.find(h => h.hypothesisCode === 'H1').currentSampleSize, 1);
    assert.equal(snapshot.payload.hypotheses.find(h => h.hypothesisCode === 'H2').currentSampleSize, 1);
    assert.equal(snapshot.payload.mrtSummary.checkCardReturnRate, 1);
    assert.deepEqual((await db.query("SELECT status, error FROM analytics_refresh_jobs WHERE id = 'first'")).rows[0], {
      status: 'completed', error: null,
    });
    assert.equal((await run('--job-id', 'first')).exitCode, 1);

    assert.deepEqual(await run('--weekly'), { exitCode: 0, stderr: '' });
    const { rows: [weekly] } = await db.query(`
      SELECT range_to::text, range_to - range_from AS days, exclude_test FROM analytics_snapshots
      ORDER BY computed_at DESC LIMIT 1
    `);
    const todayHkt = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
    assert.deepEqual(weekly, { range_to: todayHkt, days: 29, exclude_test: true });
    assert.deepEqual(await run('--weekly'), { exitCode: 0, stderr: '' });
    assert.equal((await db.query('SELECT id FROM analytics_snapshots')).rows.length, 2);

    await db.exec(`
      INSERT INTO analytics_refresh_jobs (id, range_from, range_to, exclude_test, status, dispatch_mode, requested_by)
      VALUES ('failed', '2026-12-01', '2026-12-02', true, 'queued', 'queuedForNextBatch', 'user-1');
      ALTER TABLE analytics_snapshots ADD CONSTRAINT test_allowed_range CHECK (range_from <> '2026-12-01') NOT VALID;
    `);
    const failed = await run('--job-id', 'failed');
    assert.equal(failed.exitCode, 1);
    assert.match(failed.stderr, /CheckViolation/);
    assert.deepEqual((await db.query("SELECT status, error FROM analytics_refresh_jobs WHERE id = 'failed'")).rows[0], {
      status: 'failed', error: 'database:23514',
    });
    assert.equal((await db.query('SELECT id FROM analytics_snapshots')).rows.length, 2);
  } finally {
    await server.stop();
    await db.close();
  }
});
