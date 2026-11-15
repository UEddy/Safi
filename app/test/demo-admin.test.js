// Demo admin for the freeze and alarms (Eddy, 2026-11-15; THREAT-MODEL.md demo admin exception). A judge is the
// only real admin on their site; in demo mode a demo admin gives 1 of 2 so the judge can give 2 of 2.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, NOW, PEOPLE } from './helpers/db.js';
import { loadDemoData } from '../src/registry/demo.js';
import { engageFreeze, approveFreezeLift, freezeStatus, isFrozen, approveFreezeLiftAsDemoAdmin, CONTROLS_CASE } from '../src/controls/freeze.js';
import { openAlarms, acknowledgeAlarm, acknowledgeAlarmAsDemoAdmin, raiseAlarm, ALARMS_CASE } from '../src/controls/alarms.js';
import { demoAdminAssist, FREEZE_STEP } from '../src/judge/seed.js';
import { issueDemoPerson } from '../src/actor/demoPeople.js';
import { readLedger } from '../src/ledger/read.js';
import { setControl } from '../src/controls/store.js';
import { adminHandlers } from '../src/handlers/admin.js';

const admin = { isAdmin: true };
const demoOn = async (db, now = NOW) => loadDemoData(db, PEOPLE.ngozi, { now, isAdmin: true });
const endDemo = (db, now) => setControl(db, 'demo_mode', 'ENDED', now);

describe('the judge alone can unfreeze and close alarms in demo mode', () => {
  test('after a real freeze the demo admin gives 1 of 2 on the freeze and the alarm; the judge gives 2 of 2; all ledgered as demo', async () => {
    const db = makeDb();
    await demoOn(db);
    await engageFreeze(db, PEOPLE.ngozi, { reason: 'judge path step 7', now: NOW + 1000, ...admin });
    const r = await demoAdminAssist(db, { now: NOW + 2000 });
    assert.deepEqual([r.freeze, r.alarms], [true, 1]);
    assert.deepEqual((await freezeStatus(db)).liftApprovals, ['demo-person:admin']);
    await approveFreezeLift(db, PEOPLE.ngozi, { reason: 'judge: checked', now: NOW + 3000, ...admin });
    assert.equal(await isFrozen(db), false, 'the judge alone unfroze with 2 of 2');
    await demoAdminAssist(db, { now: NOW + 4000 }); // the FREEZE_LIFTED alarm raised by the judge's unfreeze
    for (const a of await openAlarms(db)) await acknowledgeAlarm(db, PEOPLE.ngozi, a.alarmId, { note: 'judge: checked', now: NOW + 5000, ...admin });
    assert.equal((await openAlarms(db)).length, 0, 'every alarm closed by the judge with 2 of 2');
    const demoRows = [...await readLedger(db, CONTROLS_CASE), ...await readLedger(db, ALARMS_CASE)].filter((x) => x.actor_kind === 'DEMO_PERSON');
    assert.equal(demoRows.length, 3);
    for (const row of demoRows) {
      assert.equal(row.human_account_id, 'demo-person:admin');
      assert.equal(JSON.parse(row.evidence_ref).demo, true);
      assert.match(row.reason, /^Demo admin: .*\(demo mode only\)$/);
    }
  });
  test('through the admin page: freezing triggers the demo admin; the checklist has an 8th line; names carry the demo flag', async () => {
    const db = makeDb();
    await demoOn(db);
    await setControl(db, 'judge_demo', JSON.stringify({ projectKey: 'MC', items: [{ n: 1, key: 'MC-1', title: 't', does: 'd' }] }), NOW);
    const ctx = { context: { accountId: 'u-ngozi', extension: { type: 'jira:adminPage' } } };
    const h = adminHandlers(db, { lookupUser: async () => ({ accountType: 'atlassian', displayName: 'Ngozi' }), isJiraAdmin: async () => true, now: NOW + 1000 });
    await h.engageFreeze({ ...ctx, payload: { reason: 'judge path' } });
    const c = await h.getControls(ctx);
    assert.equal(c.freeze.liftApprovals, 1);
    assert.deepEqual(c.freeze.liftApprovers, [{ name: 'Bisi Lawal, Jira admin (demo person)', demo: true }]);
    assert.ok(c.alarms.every((a) => a.acknowledgedByDemo && !a.mine));
    assert.deepEqual(c.judgeDemo.items.at(-1), FREEZE_STEP);
    assert.equal(FREEZE_STEP.does, 'Freeze all releases, then unfreeze it: a demo admin has given 1 of 2.');
  });
});

describe('guards', () => {
  test('demo mode off: the demo admin never acts', async () => {
    const db = makeDb();
    await engageFreeze(db, PEOPLE.ngozi, { reason: 'real', now: NOW, ...admin });
    assert.equal((await demoAdminAssist(db, { now: NOW })).acted, false);
    await assert.rejects(approveFreezeLiftAsDemoAdmin(db, issueDemoPerson('admin'), { now: NOW }), { code: 'DEMO_MODE_OFF' });
    const [a] = await openAlarms(db);
    await assert.rejects(acknowledgeAlarmAsDemoAdmin(db, issueDemoPerson('admin'), a.alarmId, { now: NOW }), { code: 'DEMO_MODE_OFF' });
    assert.deepEqual((await freezeStatus(db)).liftApprovals, []);
  });
  test('after demo mode ends: nothing on a new freeze or alarm, and a pending demo 1 of 2 no longer counts', async () => {
    const db = makeDb();
    await demoOn(db);
    await engageFreeze(db, PEOPLE.ngozi, { reason: 'in demo', now: NOW + 1000, ...admin });
    await demoAdminAssist(db, { now: NOW + 2000 });
    await endDemo(db, NOW + 3000);
    await raiseAlarm(db, 'BREAK_GLASS_USED', 'after demo', { now: NOW + 4000 });
    assert.equal((await demoAdminAssist(db, { now: NOW + 5000 })).acted, false);
    assert.deepEqual((await freezeStatus(db)).liftApprovals, [], 'the demo approval stopped counting');
    await approveFreezeLift(db, PEOPLE.ngozi, { reason: 'one real admin', now: NOW + 6000, ...admin });
    assert.equal(await isFrozen(db), true, 'one real admin alone cannot unfreeze once demo mode has ended');
    const freezeAlarm = (await openAlarms(db)).find((a) => a.kind === 'FREEZE_ENGAGED');
    assert.equal(freezeAlarm.acknowledgedBy, 'demo-person:admin');
    const r = await acknowledgeAlarm(db, PEOPLE.ngozi, freezeAlarm.alarmId, { note: 'real', now: NOW + 7000, ...admin });
    assert.equal(r.closed, false, 'one real admin alone cannot close an alarm once demo mode has ended');
    assert.equal((await openAlarms(db)).find((a) => a.kind === 'BREAK_GLASS_USED').acknowledgedBy, null);
  });
  test('a freeze or alarm from before the demo window is never touched', async () => {
    const db = makeDb();
    await raiseAlarm(db, 'BREAK_GLASS_USED', 'before demo', { now: NOW - 5000 });
    await engageFreeze(db, PEOPLE.ngozi, { reason: 'before demo', now: NOW - 4000, ...admin });
    await demoOn(db, NOW);
    assert.equal((await demoAdminAssist(db, { now: NOW + 1000 })).acted, false);
    await assert.rejects(approveFreezeLiftAsDemoAdmin(db, issueDemoPerson('admin'), { now: NOW + 1000 }), { code: 'OUTSIDE_DEMO_WINDOW' });
    const [a] = await openAlarms(db);
    await assert.rejects(acknowledgeAlarmAsDemoAdmin(db, issueDemoPerson('admin'), a.alarmId, { now: NOW + 1000 }), { code: 'OUTSIDE_DEMO_WINDOW' });
  });
  test('reloading demo data never moves the demo window', async () => {
    const db = makeDb();
    await demoOn(db, NOW);
    await raiseAlarm(db, 'BREAK_GLASS_USED', 'in window', { now: NOW + 10 });
    await demoOn(db, NOW + 9999);
    assert.equal((await demoAdminAssist(db, { now: NOW + 10000 })).alarms, 1);
  });
  test('never on an automatic freeze, never a second approval, never a lookalike demo person', async () => {
    const db = makeDb();
    await demoOn(db);
    await engageFreeze(db, null, { reason: 'Automatic: ledger check failed', now: NOW + 1, auto: true });
    assert.equal((await demoAdminAssist(db, { now: NOW + 2 })).freeze, false, 'Safi froze it: the demo admin does not help unfreeze');
    const db2 = makeDb();
    await demoOn(db2);
    await engageFreeze(db2, PEOPLE.ngozi, { reason: 'x', now: NOW + 1, ...admin });
    await approveFreezeLift(db2, PEOPLE.amara, { reason: 'real 1 of 2', now: NOW + 2, ...admin });
    assert.equal((await demoAdminAssist(db2, { now: NOW + 3 })).freeze, false, 'a real approval already exists: no demo 2 of 2');
    assert.equal(await isFrozen(db2), true);
    const lookalike = Object.freeze({ ...issueDemoPerson('admin') });
    await assert.rejects(approveFreezeLiftAsDemoAdmin(db2, lookalike, { now: NOW + 4 }), { code: 'NOT_DEMO_PERSON' });
    const [al] = await openAlarms(db2);
    await assert.rejects(acknowledgeAlarmAsDemoAdmin(db2, lookalike, al.alarmId, { now: NOW + 4 }), { code: 'NOT_DEMO_PERSON' });
    await assert.rejects(acknowledgeAlarmAsDemoAdmin(db2, PEOPLE.ngozi, al.alarmId, { now: NOW + 4 }), { code: 'NOT_DEMO_PERSON' }, 'a real person is not the demo admin either');
  });
});
