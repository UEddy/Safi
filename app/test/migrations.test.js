// Browser session 2026-11-15, fix 2: migrations are compared by name; names are append-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareMigrations, expectedMigrationNames, RETIRED_MIGRATIONS } from '../src/db/migrationCheck.js';
import { buildHealth } from '../src/health/report.js';

// Every name deployed to the demo site up to version 4.6.0. A new migration is appended after these; inserting
// one in the middle renames every later migration (v044_create_alarms, 2026-11-14) and re-runs them.
const DEPLOYED = [
  'v001_create_vendors',
  'v002_create_employees_payees',
  'v003_create_accounts',
  'v004_index_ix_accounts_owner',
  'v005_index_ix_accounts_hash',
  'v006_create_contacts',
  'v007_index_ix_contacts_owner',
  'v008_create_registry_meta',
  'v009_seed_registry_meta',
  'v010_create_cases',
  'v011_index_ux_cases_issue',
  'v012_index_ix_cases_owner_state',
  'v013_create_case_roles',
  'v014_create_callbacks',
  'v015_index_ix_callbacks_case',
  'v016_create_approvals',
  'v017_create_signals',
  'v018_create_payment_runs',
  'v019_index_ux_payment_runs_issue',
  'v020_create_payment_run_lines',
  'v021_create_invoice_scans',
  'v022_create_recovery_clocks',
  'v023_create_ledger',
  'v024_index_ux_ledger_case_seq',
  'v025_index_ix_ledger_case_action',
  'v026_cases_add_intake_source',
  'v027_cases_add_fraud_review_state',
  'v028_create_fraud_reviews',
  'v029_create_anchor_meta',
  'v030_seed_anchor_meta',
  'v031_create_anchor_log',
  'v032_index_ux_anchor_case_seq',
  'v033_create_case_heads',
  'v034_create_selftest_scratch',
  'v035_accounts_add_hash_key_version',
  'v036_contacts_add_hash_key_version',
  'v037_cases_add_requested_hash_key_version',
  'v038_payment_run_lines_add_hash_key_version',
  'v039_vendors_add_is_demo',
  'v040_create_controls',
  'v041_create_imports',
  'v042_create_break_glass',
  'v043_mark_existing_demo_vendors',
  'v044_cases_add_is_demo',
  'v045_create_alarms',
  'v046_create_settings_changes'
];

test('names are append-only: every deployed name keeps its place', () => {
  assert.deepEqual(expectedMigrationNames.slice(0, DEPLOYED.length), DEPLOYED);
});
test('the demo site case: 47 recorded, 46 expected, including the retired v044_create_alarms, is OK with a note', () => {
  const recorded = [...DEPLOYED, 'v044_create_alarms'].map((name, i) => ({ id: i + 1, name }));
  const c = compareMigrations(recorded, DEPLOYED);
  assert.equal(c.ok, true);
  assert.deepEqual(c.extra, ['v044_create_alarms']);
  assert.match(c.note, /v044_create_alarms \(renamed to v045_create_alarms/);
  assert.ok(RETIRED_MIGRATIONS.v044_create_alarms);
});
test('a missing expected name fails and is named; an unknown extra name is listed as unknown', () => {
  const c = compareMigrations(DEPLOYED.slice(1).concat('v099_mystery'), DEPLOYED);
  assert.equal(c.ok, false);
  assert.deepEqual(c.missing, [DEPLOYED[0]]);
  assert.match(c.note, /v099_mystery \(unknown\)/);
});
test('Health never says "47 of 46": names, not counts', () => {
  const base = { now: 0, hashKey: { ok: true, version: 1 }, ledgerCheck: null, frozen: false, openAlarms: 0, overdueRecoveries: 0, scopeProbes: [], validatorLastSeen: null, agentLastSeen: null, demo: { on: false } };
  const ok = buildHealth({ ...base, migrations: compareMigrations([...DEPLOYED, 'v044_create_alarms'], DEPLOYED) }).checks.find((x) => x.key === 'migrations');
  assert.equal(ok.status, 'OK');
  assert.match(ok.detail, /^All 46 migrations applied\. Also recorded from an earlier version: v044_create_alarms/);
  assert.doesNotMatch(ok.detail, /47/);
  const bad = buildHealth({ ...base, migrations: compareMigrations(DEPLOYED.slice(0, 45), DEPLOYED) }).checks.find((x) => x.key === 'migrations');
  assert.equal(bad.status, 'FAIL');
  assert.match(bad.detail, /45 of 46 migrations applied; missing: v046_create_settings_changes/);
});
