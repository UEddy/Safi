// G1 request floods (Eddy, 2026-11-20): more than 10 new bank-change cases in 1 hour on a site, or more than 3 for
// one vendor in 24 hours, raises an alarm that is ledgered. It never approves, releases, lifts a hold or freezes.
// Demo seeding never triggers it. Planted bugs: P245 the limit counts "10 or more"; P246 demo cases are counted;
// P247 real cases (is_demo NULL) are not counted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, NOW, PEOPLE } from './helpers/db.js';
import { seedAcme, requestedIban } from './helpers/fixtures.js';
import { openCase, getCaseByIssue, CASE_TYPES } from '../src/cases/service.js';
import { openAlarms } from '../src/controls/alarms.js';
import { isFrozen } from '../src/controls/freeze.js';
import { checkCaseFlood } from '../src/controls/flood.js';
import { readLedger } from '../src/ledger/read.js';
import { getPayee, OWNER } from '../src/registry/repo.js';
import { STATES } from '../src/cases/stateMachine.js';
import { CONFIG } from '../src/config.js';

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const open = (db, key, ownerId, now, type = CASE_TYPES.VENDOR_BANK_CHANGE) =>
  openCase(db, { issueKey: key, type, ownerType: OWNER.VENDOR, ownerId, requester: PEOPLE.supplier, requestedAccount: requestedIban() }, { now });
const floods = async (db, kind) => (await openAlarms(db)).filter((a) => a.kind === kind);

test('G1: the limits are the decided ones', () => {
  assert.deepEqual({ ...CONFIG.caseFlood }, { siteMax: 10, siteWindowMs: HOUR, payeeMax: 3, payeeWindowMs: 24 * HOUR });
});

test('G1 site: 10 bank-change requests in an hour raise nothing; the 11th raises one alarm, ledgered; the 12th adds none', async () => {
  const db = makeDb();
  for (let i = 1; i <= 10; i++) await open(db, `AP-${i}`, `V-X${i}`, NOW + i * MIN);
  assert.equal((await floods(db, 'CASE_FLOOD_SITE')).length, 0, '10 is not more than 10');
  await open(db, 'AP-11', 'V-X11', NOW + 11 * MIN);
  const [a] = await floods(db, 'CASE_FLOOD_SITE');
  assert.ok(a, 'the 11th raises the alarm');
  assert.match(a.text, /More than 10 bank-change requests opened in one hour/);
  assert.equal(a.detail, 'Site: more than 10 bank-change requests opened in one hour.');
  const raised = (await readLedger(db, 'controls:alarms')).filter((r) => r.action === 'ALARM_RAISED' && r.new_value === 'CASE_FLOOD_SITE');
  assert.equal(raised.length, 1, 'ledgered once');
  await open(db, 'AP-12', 'V-X12', NOW + 12 * MIN);
  assert.equal((await floods(db, 'CASE_FLOOD_SITE')).length, 1, 'a running flood stays one banner');
});

test('G1 site: the hour is a sliding window; a request exactly an hour old is outside it', async () => {
  const db = makeDb();
  // 11 requests over 70 minutes, 7 minutes apart: no hour holds more than 9.
  for (let i = 0; i < 11; i++) await open(db, `AP-${i + 1}`, `V-X${i}`, NOW + i * 7 * MIN);
  assert.equal((await floods(db, 'CASE_FLOOD_SITE')).length, 0);
  // Boundary: 10 requests at NOW, then one at NOW + 1 hour: the first ten are exactly an hour old, so not counted.
  const db2 = makeDb();
  for (let i = 1; i <= 10; i++) await open(db2, `AP-${i}`, `V-Y${i}`, NOW);
  await open(db2, 'AP-11', 'V-Y11', NOW + HOUR);
  assert.equal((await floods(db2, 'CASE_FLOOD_SITE')).length, 0);
  await open(db2, 'AP-12', 'V-Y12', NOW + HOUR - 1);
  assert.equal((await floods(db2, 'CASE_FLOOD_SITE')).length, 1, 'one millisecond inside the hour counts');
});

test('G1 vendor: 3 requests for one vendor in 24 hours raise nothing; the 4th raises an alarm naming the vendor', async () => {
  const db = makeDb();
  await seedAcme(db);
  for (let i = 1; i <= 3; i++) await open(db, `AP-${i}`, 'V-1001', NOW + i * 6 * HOUR);
  assert.equal((await floods(db, 'CASE_FLOOD_PAYEE')).length, 0);
  await open(db, 'AP-4', 'V-1001', NOW + 23 * HOUR);
  const [a] = await floods(db, 'CASE_FLOOD_PAYEE');
  assert.equal(a.detail, 'Vendor V-1001: more than 3 bank-change requests in 24 hours.');
  assert.doesNotMatch(JSON.stringify(await openAlarms(db)), /GB33|5555|[0-9a-f]{64}/, 'no account, no hash in the alarm');
  assert.equal((await floods(db, 'CASE_FLOOD_SITE')).length, 0);
});

test('G1 vendor: 4 requests spread over more than 24 hours raise nothing', async () => {
  const db = makeDb();
  await seedAcme(db);
  for (let i = 0; i < 4; i++) await open(db, `AP-${i + 1}`, 'V-1001', NOW + i * 9 * HOUR);
  assert.equal((await floods(db, 'CASE_FLOOD_PAYEE')).length, 0);
});

test('G1: other case types are not bank changes and are not counted', async () => {
  const db = makeDb();
  for (let i = 1; i <= 12; i++) await open(db, `AP-${i}`, `V-X${i}`, NOW + i, CASE_TYPES.VENDOR_CONTACT_CHANGE);
  assert.equal((await floods(db, 'CASE_FLOOD_SITE')).length, 0);
});

test('G1: the alarm never approves, releases, lifts a hold or freezes: every case in the flood stays held', async () => {
  const db = makeDb();
  await seedAcme(db);
  for (let i = 1; i <= 11; i++) await open(db, `AP-${i}`, i <= 5 ? 'V-1001' : `V-X${i}`, NOW + i * MIN);
  assert.equal((await floods(db, 'CASE_FLOOD_SITE')).length, 1);
  assert.equal((await floods(db, 'CASE_FLOOD_PAYEE')).length, 1);
  assert.equal(await isFrozen(db), false, 'not a freeze');
  assert.equal((await getPayee(db, OWNER.VENDOR, 'V-1001')).status, 'HOLD');
  for (let i = 1; i <= 11; i++) {
    const c = await getCaseByIssue(db, `AP-${i}`);
    assert.equal(c.state, i <= 5 ? STATES.HELD : STATES.NEEDS_TRIAGE);
    assert.ok((await readLedger(db, c.case_id)).every((r) => !['APPROVED', 'CASE_RELEASED', 'HOLD_LIFTED', 'ACCOUNT_VERIFIED', 'CASE_REJECTED'].includes(r.action)));
  }
});

test('G1: setting up the judge demo, and adding new demo items, never triggers it and is not counted', async () => {
  const { setUpJudgeDemo } = await import('../src/judge/seed.js');
  const db = makeDb();
  const created = [];
  const deps = { isAdmin: true, now: NOW, getProjectIssueTypes: async () => [{ id: '1', name: 'Task', subtask: false }], createWorkItem: async (w) => { created.push(w); return { key: `MC-${created.length}`, creatorAccountId: 'app' }; }, addAttachment: async () => true };
  await setUpJudgeDemo(db, { kind: 'HUMAN', humanAccountId: 'u-judge', displayName: 'J', via: 'ui' }, { projectKey: 'MC' }, deps);
  assert.equal((await openAlarms(db)).filter((a) => /^CASE_FLOOD/.test(a.kind)).length, 0);
  // Add new demo items (item 8 missing from the checklist) also writes a demo case.
  const { setControl } = await import('../src/controls/store.js');
  const { judgeDemoChecklist, addMissingJudgeItems } = await import('../src/judge/seed.js');
  const ctl = await judgeDemoChecklist(db);
  await setControl(db, 'judge_demo', JSON.stringify({ ...ctl, items: ctl.items.filter((i) => i.n !== 8) }), NOW);
  assert.equal((await addMissingJudgeItems(db, { kind: 'HUMAN', humanAccountId: 'u-judge', displayName: 'J', via: 'ui' }, deps)).added, 1);
  assert.equal(Number((await getCaseByIssue(db, created.at(-1) && `MC-${created.length}`)).is_demo), 1);
  assert.equal((await openAlarms(db)).filter((a) => /^CASE_FLOOD/.test(a.kind)).length, 0);
  const demoCases = db.raw.prepare("SELECT COUNT(*) AS n FROM cases WHERE is_demo = 1 AND type = 'VENDOR_BANK_CHANGE'").get().n;
  assert.ok(demoCases >= 5, `${demoCases} demo bank-change cases`);
  // A real request after seeding: the count holds only real cases, even with the limits at zero.
  const real = await open(db, 'AP-1', 'V-X1', NOW + 1);
  const r = await checkCaseFlood(db, real, { now: NOW + 1, limits: { siteMax: 0, siteWindowMs: HOUR, payeeMax: 0, payeeWindowMs: 24 * HOUR } });
  assert.equal(r.site, 1);
});

test('G1: a failed flood count is ledgered and never stops the case opening or the hold', async () => {
  const db = makeDb();
  await seedAcme(db);
  const q = db.query;
  db.query = async (sql, p) => { if (/COUNT\(\*\) AS n FROM cases/.test(sql)) throw Object.assign(new Error('boom'), { code: 'TIMEOUT' }); return q.call(db, sql, p); };
  const c = await open(db, 'AP-1', 'V-1001', NOW);
  db.query = q;
  assert.equal(c.state, STATES.HELD);
  assert.equal((await getPayee(db, OWNER.VENDOR, 'V-1001')).status, 'HOLD');
  assert.ok((await readLedger(db, c.case_id)).some((r) => r.action === 'FLOOD_CHECK_FAILED'));
});
