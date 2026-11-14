import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MIGRATIONS } from '../src/db/schema.js';
import { makeDb } from './helpers/db.js';

test('every migration is a single statement (Forge SQL: one query per statement)', () => {
  for (const m of MIGRATIONS) {
    const body = m.sql.trim().replace(/;$/, '');
    assert.equal(body.includes(';'), false, m.name);
  }
});

test('no foreign keys (not supported by Forge SQL)', () => {
  for (const m of MIGRATIONS) assert.doesNotMatch(m.sql, /FOREIGN\s+KEY|REFERENCES/i, m.name);
});

test('migration names are unique', () => {
  assert.equal(new Set(MIGRATIONS.map((m) => m.name)).size, MIGRATIONS.length);
});

test('all SPEC.md section 7 tables exist after migrating', async () => {
  const db = makeDb();
  const tables = (await db.query("SELECT name FROM sqlite_master WHERE type = 'table'")).map((r) => r.name);
  for (const t of ['vendors', 'employees_payees', 'accounts', 'contacts', 'registry_meta', 'cases', 'case_roles', 'callbacks',
    'approvals', 'signals', 'payment_runs', 'payment_run_lines', 'invoice_scans', 'recovery_clocks', 'ledger']) {
    assert.ok(tables.includes(t), t);
  }
  assert.equal((await db.query('SELECT registry_version FROM registry_meta WHERE id = 1'))[0].registry_version, 1);
});

test('ledger has every SPEC.md section 5 column and a unique (case_id, seq)', async () => {
  const db = makeDb();
  const cols = (await db.query('PRAGMA table_info(ledger)')).map((c) => c.name);
  for (const c of ['id', 'case_id', 'seq', 'ts', 'actor_kind', 'human_account_id', 'agent_id', 'display_name_at_time', 'action', 'field',
    'old_value', 'new_value', 'reason', 'evidence_ref', 'meaning', 'record_hash', 'prev_hash', 'hash']) assert.ok(cols.includes(c), c);
  const idx = await db.query("PRAGMA index_list('ledger')");
  assert.ok(idx.some((i) => i.name === 'ux_ledger_case_seq' && i.unique === 1));
});
