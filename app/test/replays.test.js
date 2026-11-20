// H3 replayed actions, H1 concurrent approvals, H6 the 14-day contact boundary (Eddy, 2026-11-20).
// H3: approve and record-callback sent twice count once, keyed on case, role and person (plant P236).
// H1: two approvals racing at service level never fill one slot twice (plant P237).
// H6: contact age is whole UTC days from epoch milliseconds: 13 d 23 h 59 m is refused, 14 d 0 m allowed (plant P238).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, NOW, DAY, PEOPLE } from './helpers/db.js';
import { seedAcme, openAcmeBankChange, verifyCall } from './helpers/fixtures.js';
import { approve, recordCallback, assignVerifier, getCase, APPROVAL_MEANING } from '../src/cases/service.js';
import { readLedger } from '../src/ledger/read.js';
import { STATES } from '../src/cases/stateMachine.js';
import { assertSelectableContact, callbackOptions } from '../src/gates/contacts.js';
import { insertContact, OWNER, CONTACT_STATUS } from '../src/registry/repo.js';

const ok = { reconfirm: true, meaning: APPROVAL_MEANING, reason: 'Matches callback' };
const confirmed = (contactId) => ({ contactId, outcome: 'CONFIRMED', durationS: 120, personReached: 'Jo at Acme AR', reason: 'Read back' });
const count = (db, sql, ...p) => Number(db.raw.prepare(sql).get(...p).n);
const actions = async (db, caseId, name) => (await readLedger(db, caseId)).filter((r) => r.action === name).length;

async function awaitingApproval() {
  const db = makeDb();
  const { oldContactId } = await seedAcme(db);
  const c = await openAcmeBankChange(db);
  await verifyCall(db, c.case_id, PEOPLE.tunde, confirmed(oldContactId), { now: NOW + 1 });
  return { db, c, oldContactId };
}

test('H3: the same approval sent twice in a row counts once and writes nothing the second time', async () => {
  const { db, c } = await awaitingApproval();
  await approve(db, c.case_id, PEOPLE.amara, ok, { now: NOW + 2 });
  const rows = (await readLedger(db, c.case_id)).length;
  const again = await approve(db, c.case_id, PEOPLE.amara, ok, { now: NOW + 3 });
  assert.equal(again.state, STATES.AWAITING_APPROVAL);
  assert.equal(count(db, 'SELECT COUNT(*) AS n FROM approvals WHERE case_id = ?', c.case_id), 1);
  assert.equal((await readLedger(db, c.case_id)).length, rows, 'the repeat writes no ledger row');
  assert.equal((await approve(db, c.case_id, PEOPLE.kemi, ok, { now: NOW + 4 })).state, STATES.RELEASED, 'the release still needs a second person');
  // The releasing approval sent again: the case is closed, nothing changes, no error.
  assert.equal((await approve(db, c.case_id, PEOPLE.kemi, ok, { now: NOW + 5 })).state, STATES.RELEASED);
  assert.equal(count(db, 'SELECT COUNT(*) AS n FROM approvals WHERE case_id = ?', c.case_id), 2);
  assert.equal(await actions(db, c.case_id, 'CASE_RELEASED'), 1);
});

test('H3: the same approval racing itself counts once', async () => {
  const { db, c } = await awaitingApproval();
  const r = await Promise.allSettled([approve(db, c.case_id, PEOPLE.amara, ok, { now: NOW + 2 }), approve(db, c.case_id, PEOPLE.amara, ok, { now: NOW + 2 })]);
  assert.deepEqual(r.map((x) => x.status), ['fulfilled', 'fulfilled'], JSON.stringify(r.map((x) => x.reason?.message)));
  assert.equal(count(db, 'SELECT COUNT(*) AS n FROM approvals WHERE case_id = ?', c.case_id), 1);
  assert.equal(await actions(db, c.case_id, 'APPROVED'), 1);
  assert.equal((await getCase(db, c.case_id)).state, STATES.AWAITING_APPROVAL);
});

test('H3: a confirmed callback sent twice in a row counts once', async () => {
  const db = makeDb();
  const { oldContactId } = await seedAcme(db);
  const c = await openAcmeBankChange(db);
  await verifyCall(db, c.case_id, PEOPLE.tunde, confirmed(oldContactId), { now: NOW + 1 });
  const rows = (await readLedger(db, c.case_id)).length;
  assert.equal((await recordCallback(db, c.case_id, PEOPLE.tunde, confirmed(oldContactId), { now: NOW + 2 })).state, STATES.AWAITING_APPROVAL);
  assert.equal(count(db, 'SELECT COUNT(*) AS n FROM callbacks WHERE case_id = ?', c.case_id), 1);
  assert.equal((await readLedger(db, c.case_id)).length, rows);
  // A different outcome is not a replay: it is refused as before.
  await assert.rejects(recordCallback(db, c.case_id, PEOPLE.tunde, { ...confirmed(oldContactId), outcome: 'DENIED' }, { now: NOW + 3 }), { code: 'WRONG_STATE' });
  // Someone else sending "the same" callback is not a replay of it.
  await assert.rejects(recordCallback(db, c.case_id, PEOPLE.amara, confirmed(oldContactId), { now: NOW + 4 }), { code: 'NOT_ASSIGNED_VERIFIER' });
});

test('H3: a confirmed callback racing itself writes one callback row and one ledger row', async () => {
  const db = makeDb();
  const { oldContactId } = await seedAcme(db);
  const c = await openAcmeBankChange(db);
  await assignVerifier(db, c.case_id, PEOPLE.tunde, PEOPLE.tunde, { now: NOW + 1 });
  const r = await Promise.allSettled([1, 2].map(() => recordCallback(db, c.case_id, PEOPLE.tunde, confirmed(oldContactId), { now: NOW + 2 })));
  assert.deepEqual(r.map((x) => x.status), ['fulfilled', 'fulfilled'], JSON.stringify(r.map((x) => x.reason?.message)));
  assert.equal(count(db, 'SELECT COUNT(*) AS n FROM callbacks WHERE case_id = ?', c.case_id), 1);
  assert.equal(await actions(db, c.case_id, 'CALLBACK_RECORDED'), 1);
  assert.equal((await getCase(db, c.case_id)).state, STATES.AWAITING_APPROVAL);
});

test('H3: a denied callback sent twice closes the case once', async () => {
  const db = makeDb();
  const { oldContactId } = await seedAcme(db);
  const c = await openAcmeBankChange(db);
  const denied = { ...confirmed(oldContactId), outcome: 'DENIED', reason: 'They did not ask for this' };
  await verifyCall(db, c.case_id, PEOPLE.tunde, denied, { now: NOW + 1 });
  assert.equal((await recordCallback(db, c.case_id, PEOPLE.tunde, denied, { now: NOW + 2 })).state, STATES.REJECTED);
  assert.equal(count(db, 'SELECT COUNT(*) AS n FROM callbacks WHERE case_id = ?', c.case_id), 1);
  assert.equal(await actions(db, c.case_id, 'CASE_REJECTED'), 1);
});

test('H3: an agent repeating a person\'s approval is still refused (only the same human, through Safi, is a replay)', async () => {
  const { db, c } = await awaitingApproval();
  await approve(db, c.case_id, PEOPLE.amara, ok, { now: NOW + 2 });
  const agent = { kind: 'AGENT_FOR', humanAccountId: PEOPLE.amara.humanAccountId, agentId: 'rovo-action', via: 'action', displayName: 'Amara Okafor' };
  await assert.rejects(approve(db, c.case_id, agent, ok, { now: NOW + 3 }));
});

test('H1: two different approvers racing for the first slot: one counts, the other is told to reload, never two in one slot', async () => {
  for (let k = 0; k < 5; k++) {
    const { db, c } = await awaitingApproval();
    const r = await Promise.allSettled([approve(db, c.case_id, PEOPLE.amara, ok, { now: NOW + 2 }), approve(db, c.case_id, PEOPLE.kemi, ok, { now: NOW + 2 })]);
    const won = r.filter((x) => x.status === 'fulfilled').length;
    assert.equal(won, 1, JSON.stringify(r.map((x) => x.reason?.message)));
    assert.equal(r.find((x) => x.status === 'rejected').reason.code, 'CONCURRENT_UPDATE');
    assert.equal(count(db, 'SELECT COUNT(*) AS n FROM approvals WHERE case_id = ?', c.case_id), 1);
    assert.equal((await getCase(db, c.case_id)).state, STATES.AWAITING_APPROVAL);
    // The loser approves again after a reload: that is the second approval, and the case releases once.
    const loser = r[0].status === 'rejected' ? PEOPLE.amara : PEOPLE.kemi;
    assert.equal((await approve(db, c.case_id, loser, ok, { now: NOW + 3 })).state, STATES.RELEASED);
    assert.equal(await actions(db, c.case_id, 'CASE_RELEASED'), 1);
  }
});

test('H1: two different approvers racing for the second slot release the case once', async () => {
  const { db, c } = await awaitingApproval();
  await approve(db, c.case_id, PEOPLE.amara, ok, { now: NOW + 2 });
  const r = await Promise.allSettled([approve(db, c.case_id, PEOPLE.kemi, ok, { now: NOW + 3 }), approve(db, c.case_id, PEOPLE.ngozi, ok, { now: NOW + 3 })]);
  assert.equal(r.filter((x) => x.status === 'fulfilled').length, 1, JSON.stringify(r.map((x) => x.reason?.message)));
  assert.equal(count(db, 'SELECT COUNT(*) AS n FROM approvals WHERE case_id = ?', c.case_id), 2);
  assert.equal(await actions(db, c.case_id, 'CASE_RELEASED'), 1);
  assert.equal(await actions(db, c.case_id, 'ACCOUNT_VERIFIED'), 1);
});

// H6: contacts placed just either side of the 14-day boundary, measured in UTC epoch milliseconds.
const MIN = 60 * 1000;
const at = (onFileSince, id) => ({ contact_id: id, owner_type: OWNER.VENDOR, owner_id: 'V-1001', kind: 'PHONE', status: 'ACTIVE', on_file_since: onFileSince });
const where = { ownerType: OWNER.VENDOR, ownerId: 'V-1001' };

test('H6: a contact on file 13 days 23 hours 59 minutes is refused; exactly 14 days 0 minutes is allowed', () => {
  const now = Date.UTC(2026, 10, 20, 7, 0, 0);
  const short = assertSelectableContact(at(now - (14 * DAY - MIN), 'c-short'), where, now);
  assert.equal(short.ok, false);
  assert.equal(short.code, 'CONTACT_COOLING_OFF');
  assert.match(short.detail, /on file 13 days, cooling off/);
  assert.deepEqual(assertSelectableContact(at(now - 14 * DAY, 'c-14'), where, now), { ok: true, ageDays: 14 });
  assert.equal(assertSelectableContact(at(now - 14 * DAY + 1, 'c-14-less-1ms'), where, now).ok, false, 'one millisecond short is still short');
});

test('H6: the boundary does not move across a daylight saving change (UK clocks went back 25 Oct 2026, US 1 Nov 2026)', () => {
  for (const now of [Date.UTC(2026, 10, 2, 1, 30), Date.UTC(2026, 10, 8, 6, 0), Date.UTC(2026, 9, 26, 0, 0)]) {
    const [short, exact] = callbackOptions([at(now - (14 * DAY - MIN), 'a'), at(now - 14 * DAY, 'b')], now);
    assert.equal(short.selectable, false, new Date(now).toISOString());
    assert.equal(exact.selectable, true, new Date(now).toISOString());
  }
});

test('H6: the same boundary holds end to end: recordCallback refuses the 13 d 23 h 59 m contact and accepts the 14 d one', async () => {
  const db = makeDb();
  await seedAcme(db);
  const c = await openAcmeBankChange(db);
  const now = NOW + DAY;
  for (const [id, since] of [['c-short', now - (14 * DAY - MIN)], ['c-14', now - 14 * DAY]]) {
    await insertContact(db, { contactId: id, ownerType: OWNER.VENDOR, ownerId: 'V-1001', kind: 'PHONE', valueDisplay: `+4420794600${id.length}`, valueMasked: '****', valueHash: id.padEnd(64, '0'), onFileSince: since, status: CONTACT_STATUS.ACTIVE });
  }
  await assignVerifier(db, c.case_id, PEOPLE.tunde, PEOPLE.tunde, { now });
  await assert.rejects(recordCallback(db, c.case_id, PEOPLE.tunde, confirmed('c-short'), { now }), { code: 'CONTACT_COOLING_OFF' });
  assert.equal((await recordCallback(db, c.case_id, PEOPLE.tunde, confirmed('c-14'), { now })).state, STATES.AWAITING_APPROVAL);
});
