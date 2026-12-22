// Tamper drill (tamper drill design option B, tests T1 to T11; T12 is the rest of the suite; T13 is the self-test check
// "tamper drill tables and sample query" plus the live run on the demo site). Planted bugs P179 to P189.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { makeDb, NOW } from './helpers/db.js';
import { setUpJudgeDemo, demoAdminAssist } from '../src/judge/seed.js';
import { loadDemoData } from '../src/registry/demo.js';
import { runTamperDrill, DRILL_TABLES, DRILL_EDIT, pickSample } from '../src/controls/drill.js';
import { freezeStatus, isFrozen, onIntegrityFailure, approveFreezeLift, CONTROLS_CASE } from '../src/controls/freeze.js';
import { openAlarms, raiseAlarm, DRILL_PREFIX } from '../src/controls/alarms.js';
import { verifyAnchor } from '../src/ledger/anchor.js';
import { readLedger } from '../src/ledger/read.js';
import { issueDemoPerson } from '../src/actor/demoPeople.js';
import { handleIssueCreated } from '../src/handlers/issueCreated.js';

const judge = Object.freeze({ kind: 'HUMAN', humanAccountId: 'u-judge', displayName: 'Jules Judge', via: 'ui' });
const judge2 = Object.freeze({ kind: 'HUMAN', humanAccountId: 'u-judge-2', displayName: 'Second Admin', via: 'ui' });
const DRILL = { reason: 'Judge demo', isAdmin: true, now: NOW + 60000, newId: () => 'drill-1' };
const jira = () => {
  const created = [];
  return { isAdmin: true, now: NOW, getProjectIssueTypes: async () => [{ id: '10001', name: 'Task', subtask: false }],
    createWorkItem: async (w) => { created.push(w); return { key: `MC-${created.length}`, creatorAccountId: 'app-safi' }; }, addAttachment: async () => true };
};
async function demoSite() {
  const db = makeDb();
  await setUpJudgeDemo(db, judge, { projectKey: 'MC' }, jira());
  return db;
}
const snapshot = async (db) => ({
  ledger: await db.query('SELECT id, case_id, seq, reason, hash FROM ledger ORDER BY id'),
  anchor: await db.query('SELECT counter, anchor_hash FROM anchor_log ORDER BY counter'),
  heads: await db.query("SELECT case_id, head_seq, head_hash FROM case_heads WHERE case_id <> ? ORDER BY case_id", [CONTROLS_CASE])
});
const drillRowCount = async (db) => { let n = 0; for (const t of Object.values(DRILL_TABLES)) n += Number((await db.query(`SELECT COUNT(*) AS n FROM ${t}`))[0].n); return n; };

describe('guards', () => {
  test('T1: refused outside demo mode', async () => {
    const db = makeDb();
    await assert.rejects(runTamperDrill(db, judge, DRILL), { code: 'DEMO_MODE_OFF' });
    assert.equal(await isFrozen(db), false);
  });
  test('T2: refused for a non-admin, an agent and a demo person; a reason is required', async () => {
    const db = await demoSite();
    await assert.rejects(runTamperDrill(db, judge, { ...DRILL, isAdmin: false }), { code: 'ADMIN_ONLY' });
    await assert.rejects(runTamperDrill(db, { ...judge, kind: 'AGENT_FOR' }, DRILL), { code: 'ADMIN_ONLY' });
    await assert.rejects(runTamperDrill(db, issueDemoPerson('admin'), DRILL), { code: 'ADMIN_ONLY' });
    await assert.rejects(runTamperDrill(db, judge, { ...DRILL, reason: ' ' }), { code: 'REASON_REQUIRED' });
  });
  test('T3: with only non-demo cases there is no sample; a non-demo case is never copied', async () => {
    const db = makeDb();
    await loadDemoData(db, judge, { now: NOW, isAdmin: true });
    const adf = { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Vendor ID: V-1001' }, { type: 'text', text: '' }] }] };
    await handleIssueCreated(db, { issue: { key: 'AP-1' } }, { getIssue: async () => ({ key: 'AP-1', fields: { summary: 'x', issuetype: { name: 'Service request' }, reporter: { accountId: 'u-judge' }, customfield_10010: { requestType: { name: 'Change supplier bank details' } }, description: adf } }), getRequestFields: async () => [{ fieldId: 'f1', label: 'Vendor ID', value: 'V-1001' }, { fieldId: 'f2', label: 'New account number', value: 'GB33 BUKB 2020 1555 5555 55' }], lookupUser: async () => ({ accountType: 'atlassian', displayName: 'Jules Judge' }), now: NOW });
    assert.equal((await db.query('SELECT COUNT(*) AS n FROM cases'))[0].n, 1);
    assert.equal(await pickSample(db), null);
    await assert.rejects(runTamperDrill(db, judge, DRILL), { code: 'NO_SAMPLE' });
  });
  test('one drill every 10 minutes, and never while frozen', async () => {
    const db = await demoSite();
    await runTamperDrill(db, judge, DRILL);
    await assert.rejects(runTamperDrill(db, judge, { ...DRILL, now: DRILL.now + 1000 }), { code: 'ALREADY_FROZEN' });
  });
});

describe('the drill', () => {
  test('T4: the real ledger, anchor and heads hold the same rows before and after, apart from appended rows', async () => {
    const db = await demoSite();
    const before = await snapshot(db);
    await runTamperDrill(db, judge, DRILL);
    const after = await snapshot(db);
    assert.deepEqual(after.ledger.slice(0, before.ledger.length), before.ledger, 'no existing ledger row changed');
    assert.deepEqual(after.anchor.slice(0, before.anchor.length), before.anchor);
    assert.deepEqual(after.heads.filter((h) => before.heads.some((b) => b.case_id === h.case_id) && !h.case_id.startsWith('controls:')), before.heads.filter((h) => !h.case_id.startsWith('controls:')));
    assert.equal((await db.query('SELECT COUNT(*) AS n FROM ledger WHERE reason = ?', [DRILL_EDIT]))[0].n, 0, 'the edit never reached the real ledger');
    assert.equal((await verifyAnchor(db)).ok, true, 'the real ledger still verifies');
  });
  test('T5: the copy verifies before the edit, and the check after the edit reports the broken chain', async () => {
    const db = await demoSite();
    const r = await runTamperDrill(db, judge, DRILL);
    assert.deepEqual(r.problems, ['CASE_CHAIN_BROKEN'], 'an edited field breaks the case chain (the stored row hash still matches its anchor)');
    const rows = await readLedger(db, CONTROLS_CASE);
    assert.ok(!rows.some((x) => x.action === 'DRILL_BASELINE_FAILED'), 'the baseline passed');
    assert.ok(rows.some((x) => x.action === 'DRILL_CHECK_FAILED'));
  });
  test('T6: Safi freezes by itself, tagged with the drill, and raises Ledger check failed as a drill alarm', async () => {
    const db = await demoSite();
    await runTamperDrill(db, judge, DRILL);
    const rows = await readLedger(db, CONTROLS_CASE);
    const engaged = rows.filter((x) => x.action === 'FREEZE_ENGAGED').at(-1);
    assert.equal(engaged.actor_kind, 'SYSTEM');
    assert.deepEqual(JSON.parse(engaged.evidence_ref), { auto: true, drillId: 'drill-1' });
    const st = await freezeStatus(db);
    assert.equal(st.on, true);
    assert.equal(st.engagedBy, 'Safi');
    const alarm = (await openAlarms(db)).find((a) => a.kind === 'LEDGER_INTEGRITY_FAILED');
    assert.ok(alarm.detail.startsWith(DRILL_PREFIX), alarm.detail);
  });
});

describe('unfreezing after a drill', () => {
  test('T7: the demo admin gives 1 of 2 on a drill freeze, and the judge unfreezes with 2 of 2; never on a plain automatic freeze', async () => {
    const db = await demoSite();
    await runTamperDrill(db, judge, DRILL);
    await demoAdminAssist(db, { now: DRILL.now + 1 });
    assert.equal((await freezeStatus(db)).liftApprovals.length, 1);
    const r = await approveFreezeLift(db, judge, { reason: 'Drill checked', isAdmin: true, now: DRILL.now + 2 });
    assert.equal(r.on, false);
    const plain = await demoSite();
    await onIntegrityFailure(plain, 'a real failure', { now: NOW + 5 });
    await demoAdminAssist(plain, { now: NOW + 6 });
    assert.equal((await freezeStatus(plain)).liftApprovals.length, 0, 'a real automatic freeze needs two real admins');
    const alarm = (await openAlarms(plain)).find((a) => a.kind === 'LEDGER_INTEGRITY_FAILED');
    assert.equal(alarm.acknowledgedBy, null, 'and so does its alarm');
  });
  test('T8: the demo admin refuses while the real ledger fails, or a real ledger alarm is open, during a drill freeze', async () => {
    const broken = await demoSite();
    await runTamperDrill(broken, judge, DRILL);
    await broken.exec("UPDATE ledger SET reason = 'edited' WHERE id = 3"); // simulating an out-of-band edit of the real ledger
    await demoAdminAssist(broken, { now: DRILL.now + 1 });
    assert.equal((await freezeStatus(broken)).liftApprovals.length, 0);
    const alarmed = await demoSite();
    await runTamperDrill(alarmed, judge, DRILL);
    await raiseAlarm(alarmed, 'LEDGER_INTEGRITY_FAILED', 'a real failure', { now: DRILL.now + 1 });
    await demoAdminAssist(alarmed, { now: DRILL.now + 2 });
    assert.equal((await freezeStatus(alarmed)).liftApprovals.length, 0);
    await approveFreezeLift(alarmed, judge, { reason: 'checked', isAdmin: true, now: DRILL.now + 3 });
    assert.equal((await approveFreezeLift(alarmed, judge2, { reason: 'checked', isAdmin: true, now: DRILL.now + 4 })).on, false, 'two real admins still can');
  });
});

describe('structure', () => {
  const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
  const srcDir = new URL('../src/', import.meta.url).pathname;
  test('T9: the only UPDATE of a ledger-like table is UPDATE drill_ledger in drill.js; no gate names a drill table', () => {
    for (const f of walk(srcDir).filter((x) => /\.jsx?$/.test(x))) {
      const code = readFileSync(f, 'utf8').replace(/\/\/[^\n]*/g, '');
      const rel = f.slice(srcDir.length);
      const drillUpdates = code.match(/\bUPDATE\s+`?drill_\w+/gi) ?? [];
      if (rel === 'controls/drill.js') assert.deepEqual(drillUpdates.map((s) => s.replace(/\s+/g, ' ')), ['UPDATE drill_ledger']);
      else assert.deepEqual(drillUpdates, [], `${rel} updates a drill table`);
      // platform/diag.js names the drill tables only as log step names, never in a query.
      if (!['controls/drill.js', 'db/schema.js', 'ledger/anchor.js', 'platform/diag.js'].includes(rel)) assert.doesNotMatch(code, /\bdrill_(ledger|anchor_log|anchor_meta|case_heads)\b/, `${rel} names a drill table`);
    }
  });
  test('T10: the drill tables are empty afterwards, also when the drill fails midway', async () => {
    const db = await demoSite();
    await runTamperDrill(db, judge, DRILL);
    assert.equal(await drillRowCount(db), 0);
    const db2 = await demoSite();
    const failing = { ...db2, query: db2.query.bind(db2), exec: async (sql, p) => { if (/^UPDATE drill_ledger/.test(sql)) throw new Error('boom'); return db2.exec(sql, p); } };
    await assert.rejects(runTamperDrill(failing, judge, DRILL), /boom/);
    assert.equal(await drillRowCount(db2), 0);
    assert.equal(await isFrozen(db2), false, 'a drill that fails freezes nothing');
  });
  test('T11: DRILL_STARTED is in the ledger before the first drill table write', async () => {
    const db = await demoSite();
    let startedFirst = null;
    const spy = { ...db, query: db.query.bind(db), exec: async (sql, p) => {
      if (startedFirst === null && /^INSERT INTO drill_/.test(sql)) startedFirst = (await readLedger(db, CONTROLS_CASE)).some((r) => r.action === 'DRILL_STARTED');
      return db.exec(sql, p);
    } };
    await runTamperDrill(spy, judge, DRILL);
    assert.equal(startedFirst, true);
  });
});
