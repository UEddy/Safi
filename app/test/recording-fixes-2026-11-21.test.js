// Three bugs found while recording (2026-11-21, production 2.18.0, AP-2 with the callback recorded):
// 1. the callback screen header said "Held" while the case was Awaiting approval (plant P262);
// 2. Safi Analyst said "Awaiting Verification... a verifier must call a contact": get-case-status led with a raw code
//    and "visited/current" steps; it now leads with the state, what is done and the next step in plain words (P263);
// 3. an alarm raised during a freeze kept saying "All releases are frozen." after two admins unfroze (P264).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDb, NOW, PEOPLE, GROUPS } from './helpers/db.js';
import { seedAcme, openAcmeBankChange, verifyCall } from './helpers/fixtures.js';
import { approve, APPROVAL_MEANING } from '../src/cases/service.js';
import { agentHandlers } from '../src/agent/handlers.js';
import { callbackHandlers } from '../src/handlers/callback.js';
import { SOURCES } from '../src/actor/resolve.js';
import { engageFreeze, approveFreezeLift } from '../src/controls/freeze.js';
import { openAlarms, raiseAlarm, UNFROZEN_SINCE, ALARM_TEXT, DRILL_ALARM_TEXT, DRILL_PREFIX } from '../src/controls/alarms.js';
import { CASE_STATE } from '../src/frontend/labels.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const users = { 'u-tunde': { accountType: 'atlassian', displayName: 'Tunde Bello' }, 'u-amara': { accountType: 'atlassian', displayName: 'Amara Okafor' }, 'u-kemi': { accountType: 'atlassian', displayName: 'Kemi Ade' } };
const lookupUser = async (id) => users[id] ?? { accountType: 'atlassian', displayName: id };
const ok = { reconfirm: true, meaning: APPROVAL_MEANING, reason: 'Matches' };

async function ap2({ called = true } = {}) {
  const db = makeDb();
  const { oldContactId } = await seedAcme(db);
  const c = await openAcmeBankChange(db, { issueKey: 'AP-2' });
  if (called) await verifyCall(db, c.case_id, PEOPLE.tunde, { contactId: oldContactId, outcome: 'CONFIRMED', reason: 'Read back', personReached: 'Jo' }, { now: NOW + 1 });
  return { db, c };
}
const ask = (db, accountId, via) => agentHandlers(db, { lookupUser, canBrowse: async () => true, now: NOW + 2, ...(via ? { via } : {}) }).getCaseStatus({ issueKey: 'AP-2' }, { principal: { accountId } });

test('P262: the callback screen shows the case\'s real state, not "Held", once the callback is recorded', async () => {
  const { db, c } = await ap2();
  const cb = callbackHandlers(db, { ...GROUPS, lookupUser, canBrowse: async () => true, now: NOW + 2 });
  const s = await cb.getCallbackScreen({ context: { accountId: 'u-tunde', moduleKey: 'safi-callback-screen', extension: { type: 'jira:globalPage' } }, payload: { caseId: c.case_id } });
  assert.equal(s.case.state, 'AWAITING_APPROVAL');
  assert.equal(CASE_STATE[s.case.state].label, 'Awaiting approval');
  const src = read('../src/frontend/callback.jsx');
  assert.doesNotMatch(src, />Held<\/Lozenge>/, 'no hard-coded Held');
  assert.match(src, /<Lozenge appearance=\{\(CASE_STATE\[c\.state\] \?\? CASE_STATE\.HELD\)\.lozenge\} isBold>\{statusLabel\(CASE_STATE, c\.state\)\}<\/Lozenge>/);
  assert.match(src, /c\.state !== 'HELD' && <SectionMessage[^]*CALLBACK_DONE_TEXT\[c\.state\]/);
});

test('P263: AP-2 after the callback: the agent action says Awaiting approval, the callback is done, and the next step is approval 1 of 2', async () => {
  const { db } = await ap2();
  for (const via of [undefined, SOURCES.MCP]) {
    for (const who of ['u-tunde', 'u-amara']) {
      const r = await ask(db, who, via);
      const lead = Object.keys(r).slice(2, 5);
      assert.deepEqual(lead, ['status', 'whereItStands', 'nextStep'], 'the plain words come first');
      assert.equal(r.status, 'Awaiting approval: the callback is done; 0 of 2 approvals given.');
      assert.match(r.whereItStands, /^The callback is done: Tunde Bello recorded it as confirmed\. No callback is needed now\./);
      assert.equal(r.nextStep, 'Approval 1 of 2, in the Safi panel, by someone who is not the requester or the verifier.');
      assert.doesNotMatch(`${r.status} ${r.whereItStands} ${r.nextStep}`, /verification|must call|call a contact/i);
      assert.deepEqual(r.steps, ['Requested: done', 'Held: done', 'Called back: done', 'Approved 0 of 2: now', 'Released: not yet']);
      assert.equal(r.state, 'AWAITING_APPROVAL');
    }
  }
});

test('the plain words follow every state: held (with and without a verifier), one approval given, released', async () => {
  const { db: held } = await ap2({ called: false });
  const h = await ask(held, 'u-amara');
  assert.equal(h.status, 'Held: waiting for the callback.');
  assert.equal(h.whereItStands, 'No verifier is assigned yet.');
  const { db, c } = await ap2();
  await approve(db, c.case_id, PEOPLE.amara, ok, { now: NOW + 3 });
  const one = await ask(db, 'u-kemi');
  assert.equal(one.status, 'Awaiting approval: the callback is done; 1 of 2 approvals given.');
  assert.equal(one.nextStep, 'Approval 2 of 2, in the Safi panel, by someone who is not the requester, the verifier or the first approver.');
  await approve(db, c.case_id, PEOPLE.kemi, ok, { now: NOW + 4 });
  const done = await ask(db, 'u-kemi');
  assert.equal(done.status, 'Released.');
  assert.equal(done.nextStep, 'Nothing; the case is closed.');
});

test('the agent prompt tells Safi Analyst to use those fields, never to work the state out from the steps', () => {
  assert.match(read('../resources/agent/safi-analyst-prompt.txt'), /use get-case-status's status, whereItStands and nextStep exactly as returned; never work the state out from the steps list/);
});

test('P264: alarms raised during a freeze stop saying "All releases are frozen." once two admins unfreeze', async () => {
  const db = makeDb();
  const admin = { now: NOW, isAdmin: true };
  await engageFreeze(db, PEOPLE.ngozi, { reason: 'Drill', ...admin });
  await raiseAlarm(db, 'LEDGER_INTEGRITY_FAILED', `${DRILL_PREFIX}caught`, { now: NOW });
  const during = await openAlarms(db);
  assert.ok(during.some((a) => a.text === ALARM_TEXT.FREEZE_ENGAGED));
  assert.ok(during.some((a) => a.text === DRILL_ALARM_TEXT));
  await approveFreezeLift(db, PEOPLE.ngozi, { reason: 'Checked', ...admin });
  await approveFreezeLift(db, PEOPLE.amara, { reason: 'Checked too', ...admin });
  const after = await openAlarms(db);
  assert.ok(after.length >= 2, 'the alarms stay open until acknowledged');
  for (const a of after) assert.doesNotMatch(a.text, /All releases are frozen/, `${a.kind}: ${a.text}`);
  assert.equal(after.find((a) => a.kind === 'FREEZE_ENGAGED').text, UNFROZEN_SINCE);
  assert.equal(after.find((a) => a.kind === 'LEDGER_INTEGRITY_FAILED').text, `The tamper drill's ledger check failed, as the drill intends. ${UNFROZEN_SINCE}`);
  // The panel's alarm box uses the same texts.
  assert.match(read('../src/handlers/panel.js'), /alarms: \(await openAlarms\(db\)\)\.map\(\(a\) => a\.text\)/);
});
