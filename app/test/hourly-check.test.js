// Browser session 2026-11-15: Health showed "Passed: Ledger intact: 0 entries across 0 ledgers" while the ledger
// held 82 entries. A scheduled check that verifies nothing on a non-empty ledger must fail, visibly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, NOW, PEOPLE } from './helpers/db.js';
import { appendLedger } from '../src/ledger/append.js';
import { verifyAnchor } from '../src/ledger/anchor.js';
import { hourlyIntegrityCheck, isFrozen } from '../src/controls/freeze.js';
import { getControl } from '../src/controls/store.js';
import { openAlarms } from '../src/controls/alarms.js';
import { buildHealth } from '../src/health/report.js';

const seed = async (db) => { for (const a of ['A', 'B', 'C']) await appendLedger(db, 'vendor:V-1', { actor: PEOPLE.ngozi, action: a, reason: 'r' }, { now: NOW }); };
// verifyAnchor's own reads come back empty, as on the demo site; the independent count still sees the rows.
const blindVerify = (db) => verifyAnchor({ ...db, query: async (sql, p) => (/COUNT\(\*\)/i.test(sql) ? db.query(sql, p) : []) });

test('zero entries verified on a non-empty ledger fails the check, raises LEDGER_CHECK_BLIND and shows FAIL in Health', async () => {
  const db = makeDb();
  await seed(db);
  const r = await hourlyIntegrityCheck(db, blindVerify, { now: NOW });
  assert.equal(r.ok, false);
  assert.equal(r.blind, true);
  assert.match(r.message, /read 0 entries, but the ledger holds 3 rows \(anchor counter 3\)/);
  assert.ok((await openAlarms(db)).some((a) => a.kind === 'LEDGER_CHECK_BLIND'));
  assert.equal(await isFrozen(db), false, 'a blind check is not tampering: no automatic freeze');
  const lc = JSON.parse((await getControl(db, 'ledger_check')).value);
  const h = buildHealth({ now: NOW + 1000, hashKey: { ok: true, version: 1 }, migrations: { ok: true, expected: 1, present: 1, missing: [], extra: [], note: '' }, ledgerCheck: lc, frozen: false, openAlarms: 1, overdueRecoveries: 0, scopeProbes: [], validatorLastSeen: null, agentLastSeen: null, demo: { on: false } }).checks.find((c) => c.key === 'ledger_check');
  assert.equal(h.status, 'FAIL');
  assert.match(h.detail, /^Blind less than an hour ago: The ledger check read 0 entries/);
});
test('a check that reads fewer entries than the anchor counter fails too; a count that cannot be read fails', async () => {
  const db = makeDb();
  await seed(db);
  const partial = async () => ({ ok: true, counter: 1, cases: 1, problems: [], message: 'Ledger intact: 1 entries across 1 ledgers' });
  assert.equal((await hourlyIntegrityCheck(db, partial, { now: NOW })).blind, true);
  const noCount = { ...db, query: async (sql, p) => (/COUNT\(\*\)/i.test(sql) ? [] : db.query(sql, p)) };
  assert.equal((await hourlyIntegrityCheck(noCount, verifyAnchor, { now: NOW })).blind, true);
});
test('controls: a real check passes on a full ledger and on a truly empty one; real tampering still freezes', async () => {
  const db = makeDb();
  assert.equal((await hourlyIntegrityCheck(db, verifyAnchor, { now: NOW })).ok, true, 'empty ledger, nothing to verify');
  await seed(db);
  const r = await hourlyIntegrityCheck(db, verifyAnchor, { now: NOW });
  assert.equal(r.ok, true);
  assert.match(r.message, /Ledger intact: 3 entries/);
  await db.exec("UPDATE ledger SET reason = 'edited' WHERE seq = 2");
  assert.equal((await hourlyIntegrityCheck(db, verifyAnchor, { now: NOW })).frozen, true);
});
