// Payment-run gate end to end (SPEC.md 2.3, gate rows 10 to 12, THREAT-MODEL.md B1, H2, H8, A14).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, NOW, DAY, PEOPLE } from './helpers/db.js';
import { seedAcme, importPayees, importRecord } from './helpers/fixtures.js';
import { parseRunCsv, ibanValid, abaValid, splitCsvLine } from '../src/payments/csv.js';
import { previewRun, approveRun, releaseRun, confirmFirstPayment, validateTransition, getRun, registerRun } from '../src/payments/service.js';
import { decideInCodeHold } from '../src/gates/inCodeHold.js';
import { hasAction, readLedger, verifyCaseChain } from '../src/ledger/read.js';
import { createVendor, seedInitialAccount } from '../src/registry/service.js';
import { OWNER } from '../src/registry/repo.js';
import { loadDemoData } from '../src/registry/demo.js';

const HEADER = 'payment_id,vendor_id,payee_name,account_scheme,account,bank_code,amount,currency,value_date';
const file = (...rows) => [HEADER, ...rows].join('\n');
const ACME_OK = 'P1,V-1001,Acme Supplies Ltd,IBAN,GB82 WEST 1234 5698 7654 32,,1250.00,GBP,2026-11-20';
const ACME_SWAPPED = 'P1,V-1001,Acme Supplies Ltd,IBAN,GB33 BUKB 2020 1555 5555 55,,1250.00,GBP,2026-11-20';
const creator = PEOPLE.ngozi.humanAccountId;

describe('CSV parser (SPEC.md 2.3)', () => {
  test('known valid IBANs and ABA routing numbers pass; one changed digit fails', () => {
    assert.equal(ibanValid('GB82 WEST 1234 5698 7654 32'), true);
    assert.equal(ibanValid('GB33BUKB20201555555555'), true);
    assert.equal(ibanValid('GB82 WEST 1234 5698 7654 33'), false);
    assert.equal(abaValid('021000021'), true);
    assert.equal(abaValid('021000022'), false);
  });
  test('quoted fields and commas inside quotes', () => assert.deepEqual(splitCsvLine('a,"b, c","d ""e"""'), ['a', 'b, c', 'd "e"']));
  test('every problem has a line and a column', () => {
    const r = parseRunCsv(file('P1,V-1001,Acme,IBAN,GB82WEST12345698765433,,12.5,gbp,2026-02-30', 'P2,,X,SWIFT,123,,-4,USD,2026-11-20'));
    const got = r.errors.map((e) => `${e.line}:${e.column}`);
    for (const want of ['2:account', '2:currency', '2:value_date', '3:vendor_id', '3:account_scheme', '3:amount']) assert.ok(got.includes(want), want);
  });
  test('missing columns are reported against the header; control totals per currency', () => {
    assert.match(parseRunCsv('payment_id,vendor_id\nP1,V-1').errors[0].message, /Missing columns: payee_name/);
    const r = parseRunCsv(file(ACME_OK, 'P2,V-1003,Northwind,US_ABA,000123456789,021000021,99.99,USD,2026-11-20', 'P3,V-1001,Acme,IBAN,GB82WEST12345698765432,,0.01,GBP,2026-11-20'));
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.totals, { GBP: '1250.01', USD: '99.99' });
  });
});

async function setup() {
  const db = makeDb();
  await seedAcme(db);
  return db;
}

describe('approve and release (gate rows 10 and 11)', () => {
  test('clean file: a human who is not the creator approves; release passes; both ledgered; validator agrees', async () => {
    const db = await setup();
    const f = file(ACME_OK);
    const pre = await previewRun(db, 'PAY-1', f, { now: NOW, creatorAccountId: creator });
    assert.equal(pre.ok, true);
    assert.equal(pre.lines[0].account_masked, '****5432');
    assert.equal(pre.lines[0].account_hash, undefined); // hashes never go to the browser
    assert.deepEqual(await validateTransition(db, 'PAY-1', 'Approved', f, { now: NOW }), { result: false, errorMessage: 'Safi: approve this payment run in the Safi panel first. Only Safi can approve a run.' });
    await approveRun(db, 'PAY-1', PEOPLE.amara, f, { creatorAccountId: creator, now: NOW });
    assert.equal((await validateTransition(db, 'PAY-1', 'Approved', f, { now: NOW })).result, true);
    assert.equal((await validateTransition(db, 'PAY-1', 'Released', f, { now: NOW })).result, false);
    await releaseRun(db, 'PAY-1', PEOPLE.tunde, f, { now: NOW });
    assert.equal((await validateTransition(db, 'PAY-1', 'Released', f, { now: NOW })).result, true);
    assert.equal((await getRun(db, 'PAY-1')).state, 'RELEASED');
    assert.equal(await hasAction(db, 'run:PAY-1', 'RUN_APPROVED'), true);
    assert.equal(await hasAction(db, 'run:PAY-1', 'RUN_RELEASED'), true);
    assert.equal((await verifyCaseChain(db, 'run:PAY-1')).ok, true);
    // The in-code hold now leaves the Jira status alone.
    assert.equal(decideInCodeHold({ issueTypeName: 'Payment run', change: { to: 'Released' }, ledger: { hasApproved: true, hasReleased: true } }).action, 'NONE');
  });

  test('the creator, an agent and a customer cannot approve; each refusal is ledgered', async () => {
    const db = await setup();
    const f = file(ACME_OK);
    await assert.rejects(approveRun(db, 'PAY-2', PEOPLE.ngozi, f, { creatorAccountId: creator, now: NOW }), { code: 'RUN_BLOCKED' });
    await assert.rejects(approveRun(db, 'PAY-2', { kind: 'AGENT_FOR', humanAccountId: 'u-amara', agentId: 'safi-analyst' }, f, { creatorAccountId: creator, now: NOW }), { code: 'AGENT_CANNOT_ACT' });
    await assert.rejects(approveRun(db, 'PAY-2', PEOPLE.supplier, f, { creatorAccountId: creator, now: NOW }), { code: 'NOT_HUMAN' });
    assert.equal(await getRun(db, 'PAY-2'), null);
    assert.equal((await readLedger(db, 'run:PAY-2')).filter((r) => r.action === 'RUN_BLOCKED').length, 3);
  });

  test('F20 change-and-revert: a line paying an account the registry never verified is blocked at approve (B3), and the validator refuses too', async () => {
    const db = await setup();
    const f = file(ACME_SWAPPED);
    const pre = await previewRun(db, 'PAY-3', f, { now: NOW, creatorAccountId: creator });
    assert.equal(pre.ok, false);
    assert.deepEqual(pre.lines[0].blocks.map((b) => b.code), ['B3_REGISTRY_MISMATCH']);
    await assert.rejects(approveRun(db, 'PAY-3', PEOPLE.amara, f, { creatorAccountId: creator, now: NOW }), (e) => e.code === 'RUN_BLOCKED' && /B3_REGISTRY_MISMATCH line P1/.test(e.message));
    assert.equal((await validateTransition(db, 'PAY-3', 'Approved', f, { now: NOW })).result, false);
  });

  test('F21 B1: the file is swapped after approval; release, preview and validator all block', async () => {
    const db = await setup();
    await approveRun(db, 'PAY-4', PEOPLE.amara, file(ACME_OK), { creatorAccountId: creator, now: NOW });
    const edited = file(ACME_SWAPPED);
    assert.ok((await previewRun(db, 'PAY-4', edited, { now: NOW })).runBlocks.some((b) => b.code === 'B1_FILE_CHANGED'));
    await assert.rejects(releaseRun(db, 'PAY-4', PEOPLE.tunde, edited, { now: NOW }), (e) => /B1_FILE_CHANGED/.test(e.message) && /B2_SNAPSHOT_MISMATCH/.test(e.message));
    assert.match((await validateTransition(db, 'PAY-4', 'Released', edited, { now: NOW })).errorMessage, /not the file that was approved \(B1\)/);
    assert.equal((await getRun(db, 'PAY-4')).state, 'APPROVED');
  });

  test('F08 B4: the payee goes on hold after approval; release is blocked', async () => {
    const db = await setup();
    const f = file(ACME_OK);
    await approveRun(db, 'PAY-5', PEOPLE.amara, f, { creatorAccountId: creator, now: NOW });
    await db.exec("UPDATE vendors SET status = 'HOLD' WHERE vendor_id = 'V-1001'");
    await assert.rejects(releaseRun(db, 'PAY-5', PEOPLE.tunde, f, { now: NOW }), (e) => /B4_PAYEE_ON_HOLD/.test(e.message));
  });

  test('F50 B8: a dormant vendor with a matching account is blocked', async () => {
    const db = await setup();
    await importPayees(db, [importRecord({ ownerId: 'V-2000', legalName: 'Dormant Co', status: 'DORMANT', account: { scheme: 'UK_SORT', account: '31926819', bankCode: '601613', verifiedAt: NOW - 400 * DAY } })]);
    const f = file('P1,V-2000,Dormant Co,UK_SORT,31926819,601613,10.00,GBP,2026-11-20');
    await assert.rejects(approveRun(db, 'PAY-6', PEOPLE.amara, f, { creatorAccountId: creator, now: NOW }), (e) => /B8_PAYEE_NOT_ACTIVE/.test(e.message));
  });

  test('F48 A13: a vendor created by one person is PENDING with a PENDING account, and can never be paid (B8, B3)', async () => {
    const db = await setup();
    await createVendor(db, PEOPLE.ngozi, { vendorId: 'V-4000', legalName: 'Shell Co', country: 'GB' }, { now: NOW });
    await seedInitialAccount(db, PEOPLE.ngozi, { ownerType: OWNER.VENDOR, ownerId: 'V-4000', scheme: 'IBAN', account: 'GB33BUKB20201555555555' }, { now: NOW });
    const f = file('P1,V-4000,Shell Co,IBAN,GB33BUKB20201555555555,,9000.00,GBP,2026-11-20');
    const codes = (await previewRun(db, 'PAY-S', f, { now: NOW, creatorAccountId: creator })).lines[0].blocks.map((b) => b.code);
    assert.deepEqual(codes.sort(), ['B3_REGISTRY_MISMATCH', 'B8_PAYEE_NOT_ACTIVE']);
  });
  test('B7: the first payment to a newly verified account needs a confirmation by someone other than the creator', async () => {
    const db = await setup();
    await importPayees(db, [importRecord({ ownerId: 'V-3000', legalName: 'New Co', country: 'US', account: { scheme: 'US_ABA', account: '000123456789', bankCode: '021000021', verifiedAt: NOW - 5 * DAY } })]);
    const f = file('P7,V-3000,New Co,US_ABA,000123456789,021000021,500.00,USD,2026-11-20');
    await approveRun(db, 'PAY-7', PEOPLE.amara, f, { creatorAccountId: creator, now: NOW });
    await assert.rejects(releaseRun(db, 'PAY-7', PEOPLE.tunde, f, { now: NOW }), (e) => /B7_FIRST_PAYMENT_UNCONFIRMED line P7/.test(e.message));
    await assert.rejects(confirmFirstPayment(db, 'PAY-7', PEOPLE.ngozi, 'P7', { creatorAccountId: creator, reason: 'x', now: NOW }), { code: 'SELF_CONFIRM' });
    await assert.rejects(confirmFirstPayment(db, 'PAY-7', PEOPLE.tunde, 'P7', { creatorAccountId: creator, reason: ' ', now: NOW }), { code: 'REASON_REQUIRED' });
    await confirmFirstPayment(db, 'PAY-7', PEOPLE.tunde, 'P7', { creatorAccountId: creator, reason: 'Called the on-file number again', now: NOW });
    await releaseRun(db, 'PAY-7', PEOPLE.tunde, f, { now: NOW });
    assert.equal((await getRun(db, 'PAY-7')).state, 'RELEASED');
  });

  test('a file with problems cannot be approved; a released run cannot be released again', async () => {
    const db = await setup();
    await assert.rejects(approveRun(db, 'PAY-8', PEOPLE.amara, file('P1,V-1001,Acme,IBAN,GB00BAD,,1,GBP,2026-11-20'), { creatorAccountId: creator, now: NOW }), { code: 'FILE_INVALID' });
    const f = file(ACME_OK);
    await approveRun(db, 'PAY-9', PEOPLE.amara, f, { creatorAccountId: creator, now: NOW });
    await assert.rejects(approveRun(db, 'PAY-9', PEOPLE.amara, f, { creatorAccountId: creator, now: NOW }), { code: 'ALREADY_APPROVED' });
    await releaseRun(db, 'PAY-9', PEOPLE.tunde, f, { now: NOW });
    await assert.rejects(releaseRun(db, 'PAY-9', PEOPLE.tunde, f, { now: NOW }), { code: 'NOT_APPROVED' });
  });

  test('the validator fails closed on an error and ignores other transitions', async () => {
    const db = await setup();
    const broken = { query: async () => { throw Object.assign(new Error('db down'), { code: 'ER_DOWN' }); }, exec: async () => { throw new Error('db down'); } };
    assert.equal((await validateTransition(broken, 'PAY-1', 'Released', file(ACME_OK), { now: NOW })).result, false);
    assert.equal((await validateTransition(db, 'PAY-1', 'In review', file(ACME_OK), { now: NOW })).result, true);
  });

  test('demo data: a run paying the demo vendors is clean (no first-payment block); the dormant demo vendor is blocked (B8)', async () => {
    const db = makeDb();
    await loadDemoData(db, PEOPLE.ngozi, { now: NOW, isAdmin: true });
    const clean = file('P1,V-1002,Lagos Freight Services,NUBAN,0123454321,058,480000.00,NGN,2026-11-20', 'P2,V-1003,Northwind Packaging,US_ABA,000123456789,021000021,2310.50,USD,2026-11-20');
    assert.equal((await previewRun(db, 'PAY-D', clean, { now: NOW, creatorAccountId: creator })).ok, true);
    const dormant = file('P3,V-1004,Dormant Paper Co,UK_SORT,31926819,601613,90.00,GBP,2026-11-20');
    assert.deepEqual((await previewRun(db, 'PAY-E', dormant, { now: NOW, creatorAccountId: creator })).lines[0].blocks.map((b) => b.code), ['B8_PAYEE_NOT_ACTIVE']);
  });
});

// Eddy's decisions (2026-11-14): initiator, approver and releaser are three different people; a first
// payment is confirmed by anyone except the run's creator and whoever verified the payee's account
// (the case verifier, or both admins of the import).
import { openAcmeBankChange, verifyCall } from './helpers/fixtures.js';
import { approve as approveCase, APPROVAL_MEANING } from '../src/cases/service.js';

describe('payment-run separation of duties', () => {
  test('the creator and the approver cannot release; a third person can; refusals are ledgered', async () => {
    const db = await setup();
    const f = file(ACME_OK);
    await approveRun(db, 'PAY-SOD', PEOPLE.amara, f, { creatorAccountId: creator, now: NOW });
    await assert.rejects(releaseRun(db, 'PAY-SOD', PEOPLE.ngozi, f, { now: NOW }), { code: 'RELEASER_IS_CREATOR' });
    await assert.rejects(releaseRun(db, 'PAY-SOD', PEOPLE.amara, f, { now: NOW }), { code: 'RELEASER_IS_APPROVER' });
    assert.equal((await getRun(db, 'PAY-SOD')).state, 'APPROVED');
    const refused = (await readLedger(db, 'run:PAY-SOD')).filter((r) => r.action === 'RUN_BLOCKED').map((r) => JSON.parse(r.evidence_ref).codes[0]);
    assert.deepEqual(refused, ['RELEASER_IS_CREATOR', 'RELEASER_IS_APPROVER']);
    await releaseRun(db, 'PAY-SOD', PEOPLE.tunde, f, { now: NOW });
    assert.equal((await getRun(db, 'PAY-SOD')).released_by, 'u-tunde');
  });
  test('a run whose creator is unknown cannot be approved (fail closed)', async () => {
    const db = await setup();
    await assert.rejects(approveRun(db, 'PAY-NC', PEOPLE.amara, file(ACME_OK), { creatorAccountId: null, now: NOW }), { code: 'CREATOR_UNKNOWN' });
  });
});

describe('first-payment confirmation exclusions', () => {
  test('imported account: the creator and both import admins are refused; anyone else may confirm', async () => {
    const db = await setup();
    // Ngozi proposed and Amara approved the import (helpers/fixtures.js importPayees).
    await importPayees(db, [importRecord({ ownerId: 'V-5000', legalName: 'Fresh Co', country: 'US', account: { scheme: 'US_ABA', account: '000123456789', bankCode: '021000021', verifiedAt: NOW - 3 * DAY } })]);
    const f = file('P5,V-5000,Fresh Co,US_ABA,000123456789,021000021,100.00,USD,2026-11-20');
    await approveRun(db, 'PAY-FP', PEOPLE.tunde, f, { creatorAccountId: 'u-hr', now: NOW });
    for (const who of [PEOPLE.hr, PEOPLE.ngozi, PEOPLE.amara]) {
      await assert.rejects(confirmFirstPayment(db, 'PAY-FP', who, 'P5', { creatorAccountId: 'u-hr', reason: 'x', now: NOW }), { code: 'SELF_CONFIRM' }, who.humanAccountId);
    }
    assert.equal((await readLedger(db, 'run:PAY-FP')).filter((r) => r.action === 'FIRST_PAYMENT_REFUSED').length, 3);
    await confirmFirstPayment(db, 'PAY-FP', PEOPLE.employee, 'P5', { creatorAccountId: 'u-hr', reason: 'Called the supplier on the contract number', now: NOW });
    await releaseRun(db, 'PAY-FP', PEOPLE.ngozi, f, { now: NOW });
    assert.equal((await getRun(db, 'PAY-FP')).state, 'RELEASED');
  });
  test("account verified through a bank-change case: that case's verifier is refused; the case's approver may confirm", async () => {
    const db = await setup();
    // setup() already imported Acme with its 400-day contact 'contact-old'.
    const c = await openAcmeBankChange(db);
    await verifyCall(db, c.case_id, PEOPLE.tunde, { contactId: 'contact-old', outcome: 'CONFIRMED', reason: 'ok' }, { now: NOW });
    await approveCase(db, c.case_id, PEOPLE.ngozi, { reconfirm: true, meaning: APPROVAL_MEANING, reason: 'one' }, { now: NOW });
    await approveCase(db, c.case_id, PEOPLE.amara, { reconfirm: true, meaning: APPROVAL_MEANING, reason: 'two' }, { now: NOW });
    const f = file('P6,V-1001,Acme Supplies Ltd,IBAN,GB33 BUKB 2020 1555 5555 55,,1250.00,GBP,2026-11-20');
    await approveRun(db, 'PAY-CV', PEOPLE.employee, f, { creatorAccountId: 'u-hr', now: NOW });
    await assert.rejects(releaseRun(db, 'PAY-CV', PEOPLE.ngozi, f, { now: NOW }), (e) => /B7_FIRST_PAYMENT_UNCONFIRMED/.test(e.message));
    await assert.rejects(confirmFirstPayment(db, 'PAY-CV', PEOPLE.tunde, 'P6', { creatorAccountId: 'u-hr', reason: 'x', now: NOW }), { code: 'SELF_CONFIRM' });
    await confirmFirstPayment(db, 'PAY-CV', PEOPLE.ngozi, 'P6', { creatorAccountId: 'u-hr', reason: 'Matches the verified callback', now: NOW });
    await releaseRun(db, 'PAY-CV', PEOPLE.amara, f, { now: NOW });
    assert.equal((await getRun(db, 'PAY-CV')).state, 'RELEASED');
  });
  test('a first payment cannot be confirmed before the run is approved', async () => {
    const db = await setup();
    await assert.rejects(confirmFirstPayment(db, 'PAY-NONE', PEOPLE.tunde, 'P1', { creatorAccountId: 'u-hr', reason: 'x', now: NOW }), { code: 'NOT_APPROVED' });
  });
});

describe('validator: no work-type check (decision 6)', () => {
  test('a registered DRAFT record is not an approval: the validator refuses Approved and Released until Safi approves', async () => {
    const db = await setup();
    await registerRun(db, 'MC-20', { now: NOW });
    for (const to of ['Approved', 'Released']) assert.equal((await validateTransition(db, 'MC-20', to, file(ACME_OK), { now: NOW })).result, false, to);
    assert.equal((await previewRun(db, 'MC-20', file(ACME_OK), { now: NOW, creatorAccountId: creator })).stage, 'DRAFT');
    await approveRun(db, 'MC-20', PEOPLE.amara, file(ACME_OK), { creatorAccountId: creator, now: NOW });
    assert.equal((await getRun(db, 'MC-20')).state, 'APPROVED');
    assert.equal((await validateTransition(db, 'MC-20', 'Approved', file(ACME_OK), { now: NOW })).result, true);
  });
});
