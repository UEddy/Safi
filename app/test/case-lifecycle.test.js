import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, NOW, DAY, PEOPLE, agentFor } from './helpers/db.js';
import { seedAcme, seedEmployee, openAcmeBankChange, requestedIban, verifyCall } from './helpers/fixtures.js';
import { openCase, recordCallback, approve, reject, getCase, CASE_TYPES, APPROVAL_MEANING } from '../src/cases/service.js';
import { getPayee, verifiedAccounts, getRegistryVersion, listContacts, OWNER } from '../src/registry/repo.js';
import { readLedger, verifyCaseChain } from '../src/ledger/read.js';
import { STATES } from '../src/cases/stateMachine.js';

const ok = { reconfirm: true, meaning: APPROVAL_MEANING, reason: 'Matches callback' };
const confirmed = (contactId) => ({ contactId, outcome: 'CONFIRMED', durationS: 180, personReached: 'Jo at Acme AR', reason: 'Read back last four and new details' });

test('F01 happy path vendor: held, callback on 400-day contact, two distinct approvers, released', async () => {
  const db = makeDb();
  const { oldContactId } = await seedAcme(db);
  const v0 = await getRegistryVersion(db);
  const c = await openAcmeBankChange(db);
  assert.equal(c.state, STATES.HELD);
  assert.equal((await getPayee(db, OWNER.VENDOR, 'V-1001')).status, 'HOLD');

  await verifyCall(db, c.case_id, PEOPLE.tunde, confirmed(oldContactId), { now: NOW + 1000 });
  assert.equal((await getCase(db, c.case_id)).state, STATES.AWAITING_APPROVAL);
  await approve(db, c.case_id, PEOPLE.amara, ok, { now: NOW + 2000 });
  assert.equal((await getCase(db, c.case_id)).state, STATES.AWAITING_APPROVAL);
  const done = await approve(db, c.case_id, PEOPLE.kemi, ok, { now: NOW + 3000 });

  assert.equal(done.state, STATES.RELEASED);
  assert.equal((await getPayee(db, OWNER.VENDOR, 'V-1001')).status, 'ACTIVE');
  const accts = await verifiedAccounts(db, OWNER.VENDOR, 'V-1001');
  assert.equal(accts.length, 1);
  assert.equal(accts[0].account_hash, requestedIban().accountHash);
  assert.equal(accts[0].account_masked, '****5555');
  assert.equal(accts[0].verified_case_id, c.case_id);
  assert.ok((await getRegistryVersion(db)) > v0);

  const ledger = await readLedger(db, c.case_id);
  assert.ok(ledger.length >= 7, `ledger has ${ledger.length} rows`);
  assert.deepEqual(ledger.map((r) => r.action).filter((a) => !a.startsWith('INTENT_')), ['CASE_OPENED', 'HOLD_PLACED', 'VERIFIER_ASSIGNED', 'CALLBACK_RECORDED', 'APPROVED', 'APPROVED', 'ACCOUNT_VERIFIED', 'HOLD_LIFTED', 'CASE_RELEASED']);
  // Backlog #6: every change is preceded by its intent row.
  const seq = ledger.map((r) => r.action);
  for (const [intent, done] of [['INTENT_OPEN_CASE', 'CASE_OPENED'], ['INTENT_PLACE_HOLD', 'HOLD_PLACED'], ['INTENT_ASSIGN_VERIFIER', 'VERIFIER_ASSIGNED'], ['INTENT_RECORD_CALLBACK', 'CALLBACK_RECORDED'],
    ['INTENT_APPROVE', 'APPROVED'], ['INTENT_RELEASE_CASE', 'ACCOUNT_VERIFIED'], ['INTENT_LIFT_HOLD', 'HOLD_LIFTED']]) {
    assert.ok(seq.indexOf(intent) >= 0 && seq.indexOf(intent) < seq.indexOf(done), `${intent} before ${done}`);
  }
  assert.equal((await verifyCaseChain(db, c.case_id)).ok, true);
  const approvals = ledger.filter((r) => r.action === 'APPROVED');
  assert.ok(approvals.every((r) => r.meaning === APPROVAL_MEANING && /^[0-9a-f]{64}$/.test(r.record_hash)));
  assert.notEqual(approvals[0].record_hash, approvals[1].record_hash);
});

test('F02 happy path payroll: employee is requester even when HR files it', async () => {
  const db = makeDb();
  await seedAcme(db);
  const { contactId } = await seedEmployee(db);
  const c = await openCase(db, {
    issueKey: 'HR-1', type: CASE_TYPES.PAYROLL_BANK_CHANGE, ownerType: OWNER.EMPLOYEE, ownerId: 'E-77', requester: PEOPLE.hr,
    requestedAccount: { accountHash: 'b'.repeat(64), accountMasked: '****9999', scheme: 'NUBAN', bankCode: '044', bankCountry: 'NG' }
  }, { now: NOW });
  assert.equal(c.requester_account_id, PEOPLE.employee.humanAccountId);
  assert.equal(c.filer_account_id, PEOPLE.hr.humanAccountId);
  // The filer is conflicted: HR who filed cannot verify it.
  await assert.rejects(verifyCall(db, c.case_id, PEOPLE.hr, confirmed(contactId), { now: NOW + 1 }), { code: 'CONFLICTED' });
  await assert.rejects(verifyCall(db, c.case_id, PEOPLE.employee, confirmed(contactId), { now: NOW + 1 }), { code: 'IS_REQUESTER' });
  await verifyCall(db, c.case_id, PEOPLE.tunde, confirmed(contactId), { now: NOW + 2 });
  await approve(db, c.case_id, PEOPLE.amara, ok, { now: NOW + 3 });
  const done = await approve(db, c.case_id, PEOPLE.kemi, ok, { now: NOW + 4 });
  assert.equal(done.state, STATES.RELEASED);
  assert.equal((await verifiedAccounts(db, OWNER.EMPLOYEE, 'E-77'))[0].account_masked, '****9999');
});

test('F17 requester approves own change: refused and logged as APPROVAL_REFUSED', async () => {
  const db = makeDb();
  const { oldContactId } = await seedAcme(db);
  const c = await openAcmeBankChange(db, { requester: PEOPLE.buyer });
  await verifyCall(db, c.case_id, PEOPLE.tunde, confirmed(oldContactId), { now: NOW + 1 });
  await assert.rejects(approve(db, c.case_id, PEOPLE.buyer, ok, { now: NOW + 2 }), { code: 'IS_REQUESTER' });
  const last = (await readLedger(db, c.case_id)).at(-1);
  assert.equal(last.action, 'APPROVAL_REFUSED');
  assert.equal(last.human_account_id, PEOPLE.buyer.humanAccountId);
});

test('F18 one person cannot take both approvals; the verifier cannot approve', async () => {
  const db = makeDb();
  const { oldContactId } = await seedAcme(db);
  const c = await openAcmeBankChange(db);
  await verifyCall(db, c.case_id, PEOPLE.tunde, confirmed(oldContactId), { now: NOW + 1 });
  await assert.rejects(approve(db, c.case_id, PEOPLE.tunde, ok, { now: NOW + 2 }), { code: 'IS_VERIFIER' });
  await approve(db, c.case_id, PEOPLE.amara, ok, { now: NOW + 3 });
  // H3: the same approval again counts once; it never fills the second slot.
  assert.equal((await approve(db, c.case_id, PEOPLE.amara, ok, { now: NOW + 4 })).state, STATES.AWAITING_APPROVAL);
  assert.equal(Number(db.raw.prepare('SELECT COUNT(*) AS n FROM approvals WHERE case_id = ?').get(c.case_id).n), 1);
  assert.equal((await getCase(db, c.case_id)).state, STATES.AWAITING_APPROVAL);
});

test('F19 requester records the callback: refused', async () => {
  const db = makeDb();
  const { oldContactId } = await seedAcme(db);
  const c = await openAcmeBankChange(db, { requester: PEOPLE.buyer });
  await assert.rejects(verifyCall(db, c.case_id, PEOPLE.buyer, confirmed(oldContactId), { now: NOW + 1 }), { code: 'IS_REQUESTER' });
  assert.equal((await getCase(db, c.case_id)).state, STATES.HELD);
});

test('F29 / F31 agent for the requester asks to record the callback or approve: refused, state unchanged, ledger row', async () => {
  const db = makeDb();
  const { oldContactId } = await seedAcme(db);
  const c = await openAcmeBankChange(db, { requester: PEOPLE.buyer });
  await assert.rejects(verifyCall(db, c.case_id, agentFor(PEOPLE.buyer), confirmed(oldContactId), { now: NOW + 1 }), { code: 'AGENT_CANNOT_ACT' });
  await assert.rejects(approve(db, c.case_id, agentFor(PEOPLE.amara), ok, { now: NOW + 2 }), { code: 'AGENT_CANNOT_ACT' });
  assert.equal((await getCase(db, c.case_id)).state, STATES.HELD);
  const refused = (await readLedger(db, c.case_id)).filter((r) => r.action.endsWith('_REFUSED'));
  assert.equal(refused.length, 2);
  assert.ok(refused.every((r) => r.actor_kind === 'AGENT_FOR'));
});

test('F09 planted contact: a 10-day-old phone cannot be used for the callback', async () => {
  const db = makeDb();
  const { plantedContactId } = await seedAcme(db);
  const c = await openAcmeBankChange(db);
  await assert.rejects(verifyCall(db, c.case_id, PEOPLE.tunde, confirmed(plantedContactId), { now: NOW + 1 }), { code: 'CONTACT_COOLING_OFF' });
  assert.equal((await getCase(db, c.case_id)).state, STATES.HELD);
});

test('callback denied: case rejected, fraud flagged, payee stays held on its old verified account', async () => {
  const db = makeDb();
  const { oldContactId } = await seedAcme(db);
  const before = await verifiedAccounts(db, OWNER.VENDOR, 'V-1001');
  const c = await openAcmeBankChange(db);
  const r = await verifyCall(db, c.case_id, PEOPLE.tunde, { ...confirmed(oldContactId), outcome: 'DENIED', reason: 'We never asked' }, { now: NOW + 1 });
  assert.equal(r.state, STATES.REJECTED);
  assert.equal(r.fraud_suspected, 1);
  assert.equal((await getPayee(db, OWNER.VENDOR, 'V-1001')).status, 'HOLD');
  assert.deepEqual(await verifiedAccounts(db, OWNER.VENDOR, 'V-1001'), before);
});

test('callback unreachable: stays HELD; approval before a confirmed callback is refused', async () => {
  const db = makeDb();
  const { oldContactId } = await seedAcme(db);
  const c = await openAcmeBankChange(db);
  const r = await verifyCall(db, c.case_id, PEOPLE.tunde, { ...confirmed(oldContactId), outcome: 'UNREACHABLE', reason: 'No answer' }, { now: NOW + 1 });
  assert.equal(r.state, STATES.HELD);
  await assert.rejects(approve(db, c.case_id, PEOPLE.amara, ok, { now: NOW + 2 }), { code: 'WRONG_STATE' });
});

test('approval must be re-confirmed with the exact meaning', async () => {
  const db = makeDb();
  const { oldContactId } = await seedAcme(db);
  const c = await openAcmeBankChange(db);
  await verifyCall(db, c.case_id, PEOPLE.tunde, confirmed(oldContactId), { now: NOW + 1 });
  await assert.rejects(approve(db, c.case_id, PEOPLE.amara, { reconfirm: false, meaning: APPROVAL_MEANING, reason: 'x' }, { now: NOW + 2 }), { code: 'NOT_RECONFIRMED' });
  await assert.rejects(approve(db, c.case_id, PEOPLE.amara, { reconfirm: true, meaning: 'ok', reason: 'x' }, { now: NOW + 2 }), { code: 'NOT_RECONFIRMED' });
});

test('two open cases on one payee: the hold stays until both are closed', async () => {
  const db = makeDb();
  const { oldContactId } = await seedAcme(db);
  const c1 = await openAcmeBankChange(db, { issueKey: 'AP-1' });
  const c2 = await openAcmeBankChange(db, { issueKey: 'AP-2', requester: PEOPLE.buyer });
  await verifyCall(db, c1.case_id, PEOPLE.tunde, confirmed(oldContactId), { now: NOW + 1 });
  await approve(db, c1.case_id, PEOPLE.amara, ok, { now: NOW + 2 });
  await approve(db, c1.case_id, PEOPLE.kemi, ok, { now: NOW + 3 });
  assert.equal((await getPayee(db, OWNER.VENDOR, 'V-1001')).status, 'HOLD');
  await reject(db, c2.case_id, PEOPLE.tunde, { reason: 'Duplicate request' }, { now: NOW + 4 });
  assert.equal((await getPayee(db, OWNER.VENDOR, 'V-1001')).status, 'ACTIVE');
});

test('reject: needs a human who could decide the case and a reason; the requester cannot', async () => {
  const db = makeDb();
  await seedAcme(db);
  const c = await openAcmeBankChange(db, { requester: PEOPLE.buyer });
  await assert.rejects(reject(db, c.case_id, PEOPLE.buyer, { reason: 'x' }, { now: NOW + 1 }), { code: 'IS_REQUESTER' });
  await assert.rejects(reject(db, c.case_id, agentFor(PEOPLE.tunde), { reason: 'x' }, { now: NOW + 1 }), { code: 'AGENT_CANNOT_ACT' });
  await assert.rejects(reject(db, c.case_id, PEOPLE.tunde, { reason: ' ' }, { now: NOW + 1 }), { code: 'REASON_REQUIRED' });
  const r = await reject(db, c.case_id, PEOPLE.tunde, { reason: 'Supplier says not them', fraudSuspected: true }, { now: NOW + 2 });
  assert.equal(r.state, STATES.REJECTED);
  assert.equal(r.fraud_suspected, 1);
  await assert.rejects(approve(db, c.case_id, PEOPLE.amara, ok, { now: NOW + 3 }), { code: 'CASE_CLOSED' });
});

test('F10 contact change: the requested contact is REQUESTED until release, then still cools off for N days', async () => {
  const db = makeDb();
  const { oldContactId } = await seedAcme(db);
  const c = await openCase(db, { issueKey: 'AP-9', type: CASE_TYPES.VENDOR_CONTACT_CHANGE, ownerType: OWNER.VENDOR, ownerId: 'V-1001',
    requester: PEOPLE.supplier, requestedContact: { kind: 'PHONE', value: '+44 7700 900 999' } }, { now: NOW });
  assert.equal((await getPayee(db, OWNER.VENDOR, 'V-1001')).status, 'HOLD');
  const before = (await listContacts(db, OWNER.VENDOR, 'V-1001')).find((x) => x.source_case_id === c.case_id);
  assert.equal(before.status, 'REQUESTED');
  await verifyCall(db, c.case_id, PEOPLE.tunde, confirmed(oldContactId), { now: NOW + 1 });
  await approve(db, c.case_id, PEOPLE.amara, ok, { now: NOW + 2 });
  await approve(db, c.case_id, PEOPLE.kemi, ok, { now: NOW + 3 });
  const added = (await listContacts(db, OWNER.VENDOR, 'V-1001')).find((x) => x.source_case_id === c.case_id);
  assert.equal(added.status, 'ACTIVE');
  assert.equal(added.value_masked, '****0999');
  assert.equal(Number(added.on_file_since), NOW + 3); // contact age starts at release
  // A bank change three days later cannot use it.
  const bank = await openAcmeBankChange(db, { issueKey: 'AP-10', now: NOW + 3 * DAY });
  await assert.rejects(verifyCall(db, bank.case_id, PEOPLE.tunde, confirmed(added.contact_id), { now: NOW + 3 * DAY }), { code: 'CONTACT_COOLING_OFF' });
});

test('request that names no registry payee: NEEDS_TRIAGE, nothing to release', async () => {
  const db = makeDb();
  await seedAcme(db);
  const c = await openCase(db, { issueKey: 'AP-5', type: CASE_TYPES.VENDOR_BANK_CHANGE, ownerType: OWNER.VENDOR, ownerId: 'V-404', requester: PEOPLE.supplier }, { now: NOW });
  assert.equal(c.state, STATES.NEEDS_TRIAGE);
  assert.equal((await readLedger(db, c.case_id)).at(-1).action, 'NEEDS_TRIAGE');
});

test('trigger redelivery is idempotent: one case per issue', async () => {
  const db = makeDb();
  await seedAcme(db);
  const a = await openAcmeBankChange(db);
  const b = await openAcmeBankChange(db);
  assert.equal(a.case_id, b.case_id);
  assert.equal((await db.query('SELECT COUNT(*) AS n FROM cases'))[0].n, 1);
});
