// Fraud review: a fraud hold lifts only after two approvers who are neither the requester nor the
// original verifier, each with a logged reason.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, NOW, PEOPLE, agentFor } from './helpers/db.js';
import { seedAcme, openAcmeBankChange, verifyCall } from './helpers/fixtures.js';
import { approveFraudReview, approve, reject, getCase, FRAUD_CLEAR_MEANING, APPROVAL_MEANING } from '../src/cases/service.js';
import { getPayee, OWNER } from '../src/registry/repo.js';
import { readLedger } from '../src/ledger/read.js';

const clear = (reason = 'Supplier confirmed by letter on file; no loss') => ({ reconfirm: true, meaning: FRAUD_CLEAR_MEANING, reason });
const status = async (db) => (await getPayee(db, OWNER.VENDOR, 'V-1001')).status;

async function deniedCase() {
  const db = makeDb();
  const ids = await seedAcme(db);
  const c = await openAcmeBankChange(db, { requester: PEOPLE.buyer });
  await verifyCall(db, c.case_id, PEOPLE.tunde, { contactId: ids.oldContactId, outcome: 'DENIED', reason: 'We never asked' }, { now: NOW });
  return { db, c, ...ids };
}

test('a denied callback leaves an open fraud review and the payee on HOLD', async () => {
  const { db, c } = await deniedCase();
  const after = await getCase(db, c.case_id);
  assert.equal(after.state, 'REJECTED');
  assert.equal(after.fraud_review_state, 'OPEN');
  assert.equal(await status(db), 'HOLD');
});

test('the requester, the original verifier, agents and customers cannot clear it', async () => {
  const { db, c } = await deniedCase();
  await assert.rejects(approveFraudReview(db, c.case_id, PEOPLE.buyer, clear(), { now: NOW }), { code: 'IS_REQUESTER' });
  await assert.rejects(approveFraudReview(db, c.case_id, PEOPLE.tunde, clear(), { now: NOW }), { code: 'IS_ORIGINAL_VERIFIER' });
  await assert.rejects(approveFraudReview(db, c.case_id, agentFor(PEOPLE.amara), clear(), { now: NOW }), { code: 'AGENT_CANNOT_ACT' });
  await assert.rejects(approveFraudReview(db, c.case_id, PEOPLE.supplier, clear(), { now: NOW }), { code: 'NOT_HUMAN' });
  assert.equal(await status(db), 'HOLD');
});

test('a reason and the exact re-confirmation are required', async () => {
  const { db, c } = await deniedCase();
  await assert.rejects(approveFraudReview(db, c.case_id, PEOPLE.amara, clear(' '), { now: NOW }), { code: 'REASON_REQUIRED' });
  await assert.rejects(approveFraudReview(db, c.case_id, PEOPLE.amara, { ...clear(), reconfirm: false }, { now: NOW }), { code: 'NOT_RECONFIRMED' });
  await assert.rejects(approveFraudReview(db, c.case_id, PEOPLE.amara, { ...clear(), meaning: 'ok' }, { now: NOW }), { code: 'NOT_RECONFIRMED' });
});

test('one reviewer cannot give both approvals; two distinct reviewers lift the hold with logged reasons', async () => {
  const { db, c } = await deniedCase();
  await approveFraudReview(db, c.case_id, PEOPLE.amara, clear('Checked with supplier MD by letter'), { now: NOW + 1 });
  assert.equal(await status(db), 'HOLD');
  await assert.rejects(approveFraudReview(db, c.case_id, PEOPLE.amara, clear(), { now: NOW + 2 }), { code: 'IS_OTHER_REVIEWER' });
  const done = await approveFraudReview(db, c.case_id, PEOPLE.kemi, clear('Security review closed: no compromise found'), { now: NOW + 3 });
  assert.equal(done.fraud_review_state, 'CLEARED');
  assert.equal(await status(db), 'ACTIVE');
  const rows = await readLedger(db, c.case_id);
  const reviews = rows.filter((r) => r.action === 'FRAUD_REVIEW_APPROVED');
  assert.deepEqual(reviews.map((r) => [r.human_account_id, r.reason, r.meaning]), [
    ['u-amara', 'Checked with supplier MD by letter', FRAUD_CLEAR_MEANING],
    ['u-kemi', 'Security review closed: no compromise found', FRAUD_CLEAR_MEANING]
  ]);
  assert.deepEqual(rows.map((r) => r.action).filter((a) => !a.startsWith('INTENT_')).slice(-2), ['FRAUD_HOLD_CLEARED', 'HOLD_LIFTED']);
  await assert.rejects(approveFraudReview(db, c.case_id, PEOPLE.ngozi, clear(), { now: NOW + 4 }), { code: 'NO_FRAUD_HOLD' });
});

test('an approver of the original case may review; the original verifier may not', async () => {
  const db = makeDb();
  const { oldContactId } = await seedAcme(db);
  const c = await openAcmeBankChange(db, { requester: PEOPLE.buyer });
  await verifyCall(db, c.case_id, PEOPLE.tunde, { contactId: oldContactId, outcome: 'CONFIRMED', reason: 'ok' }, { now: NOW });
  await approve(db, c.case_id, PEOPLE.amara, { reconfirm: true, meaning: APPROVAL_MEANING, reason: 'ok' }, { now: NOW });
  await reject(db, c.case_id, PEOPLE.kemi, { reason: 'Second approver saw a lookalike domain', fraudSuspected: true }, { now: NOW });
  await assert.rejects(approveFraudReview(db, c.case_id, PEOPLE.tunde, clear(), { now: NOW }), { code: 'IS_ORIGINAL_VERIFIER' });
  await approveFraudReview(db, c.case_id, PEOPLE.amara, clear(), { now: NOW + 1 });
  await approveFraudReview(db, c.case_id, PEOPLE.ngozi, clear(), { now: NOW + 2 });
  assert.equal(await status(db), 'ACTIVE');
});

test('an open fraud review keeps the payee held even when another case on it is released', async () => {
  const { db, oldContactId } = await deniedCase();
  const c2 = await openAcmeBankChange(db, { issueKey: 'AP-2', requester: PEOPLE.supplier });
  await verifyCall(db, c2.case_id, PEOPLE.ngozi, { contactId: oldContactId, outcome: 'CONFIRMED', reason: 'ok' }, { now: NOW + 5 });
  await approve(db, c2.case_id, PEOPLE.amara, { reconfirm: true, meaning: APPROVAL_MEANING, reason: 'ok' }, { now: NOW + 6 });
  const r = await approve(db, c2.case_id, PEOPLE.kemi, { reconfirm: true, meaning: APPROVAL_MEANING, reason: 'ok' }, { now: NOW + 7 });
  assert.equal(r.state, 'RELEASED');
  assert.equal(await status(db), 'HOLD');
  assert.equal((await readLedger(db, c2.case_id)).find((x) => x.action === 'HOLD_KEPT').reason, '1 other open case(s) on this payee');
});

test('a reject without fraud suspicion has no fraud review and lifts the hold', async () => {
  const db = makeDb();
  await seedAcme(db);
  const c = await openAcmeBankChange(db, { requester: PEOPLE.buyer });
  const r = await reject(db, c.case_id, PEOPLE.tunde, { reason: 'Duplicate request' }, { now: NOW });
  assert.equal(r.fraud_review_state, null);
  assert.equal(await status(db), 'ACTIVE');
  await assert.rejects(approveFraudReview(db, c.case_id, PEOPLE.amara, clear(), { now: NOW }), { code: 'NO_FRAUD_HOLD' });
});
