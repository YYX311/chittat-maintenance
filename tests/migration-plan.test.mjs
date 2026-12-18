import test from 'node:test';
import assert from 'node:assert/strict';
import { selectMigrationPlan } from '../scripts/migration-plan.mjs';

const names = ['001_base.sql', '002_records.sql', '003_upgrade.sql'];
test('normal migration runs continue to verify every historical migration', () => {
  assert.deepEqual(selectMigrationPlan(names, names), names);
});
test('explicit upgrade range requires every preceding migration to be recorded', () => {
  assert.throws(() => selectMigrationPlan(names, ['001_base.sql'], '003_upgrade.sql'), /Earlier migrations/);
  assert.throws(() => selectMigrationPlan(names, names, 'missing.sql'), /Unknown starting/);
  assert.deepEqual(selectMigrationPlan(names, names.slice(0, 2), '003_upgrade.sql'), ['003_upgrade.sql']);
  assert.deepEqual(selectMigrationPlan(names, names, '002_records.sql'), names.slice(1));
});
