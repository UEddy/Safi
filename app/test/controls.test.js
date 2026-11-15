// Kill switch, break-glass and alarms (SPEC.md 6.7; THREAT-MODEL.md 6.1, 6.2, G4, F68, F71, F72; backlog #3, #7).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, NOW, DAY, PEOPLE } from './helpers/db.js';
import { seedAcme, openAcmeBankChange, verifyCall } from './helpers/fixtures.js';
import { approve, reject, getCase, APPROVAL_MEANING } from '../src/cases/service.js';
import { liftStrandedHolds } from '../src/cases/hold.js';
import { getPayee, OWNER } from '../src/registry/repo.js';
import { approveRun, releaseRun, validateTransition, getRun } from '../src/payments/service.js';
import { engageFreeze, approveFreezeLift, isFrozen, freezeStatus, hourlyIntegrityCheck } from '../src/controls/freeze.js';
import { requestBreakGlass, approveBreakGlass } from '../src/controls/breakGlass.js';
import { openAlarms, acknowledgeAlarm, raiseAlarm } from '../src/controls/alarms.js';
import { verifyAnchor } from '../src/ledger/anchor.js';
import { readLedger } from '../src/ledger/read.js';
import { isSafeToPay } from '../src/gates/safeToPay.js';

const admin = { now: NOW, isAdmin: true };
const ok = (reason) => ({ reconfirm: true, meaning: APPROVAL_MEANING, reason });
const FILE = 'payment_id,vendor_id,payee_name,account_scheme,account,bank_code,amount,currency,value_date\nP1,V-1001,Acme,IBAN,GB82WEST12345698765432,,10.00,GBP,2026-11-20';
const SWAPPED = 'payment_id,vendor_id,payee_name,account_scheme,account,bank_code,amount,currency,value_date\nP1,V-1001,Acme,IBAN,GB33BUKB20201555555555,,10.00,GBP,2026-11-20';
const creator = 'u-hr';

async function caseAwaitingSecondApproval({ withRun = false } = {}) {
  const db = makeDb();
  const { oldContactId } = await seedAcme(db);
  if (withRun) await approveRun(db, 'PAY-1', PEOPLE.amara, FILE, { creatorAccountId: creator, now: NOW }); // approved before Acme is held
  const c = await openAcmeBankChange(db);
  await verifyCall(db, c.case_id, PEOPLE.tunde, { contactId: oldContactId, outcome: 'CONFIRMED', reason: 'ok' }, { now: NOW });
  await approve(db, c.case_id, PEOPLE.ngozi, ok('one'), { now: NOW });
  return { db, caseId: c.case_id };
}

describe('kill switch: one admin turns it on, two turn it off (F71)', () => {
  test('only a Jira admin can freeze, with a reason; nothing else needed', async () => {
    const db = makeDb();
    await assert.rejects(engageFreeze(db, PEOPLE.tunde, { reason: 'x', now: NOW, isAdmin: false }), { code: 'ADMIN_ONLY' });
    await assert.rejects(engageFreeze(db, { kind: 'AGENT_FOR', humanAccountId: 'u-ngozi' }, { reason: 'x', ...admin }), { code: 'ADMIN_ONLY' });
    await assert.rejects(engageFreeze(db, PEOPLE.ngozi, { reason: ' ', ...admin }), { code: 'REASON_REQUIRED' });
    await engageFreeze(db, PEOPLE.ngozi, { reason: 'Suspicious change on AP-7', ...admin });
    assert.equal(await isFrozen(db), true);
    assert.deepEqual((await openAlarms(db)).map((a) => a.kind), ['FREEZE_ENGAGED']);
  });

  test('while frozen: no second approval, no case release, no payment run approved or released, the validator refuses, is_safe_to_pay says FROZEN', async () => {
    const { db, caseId } = await caseAwaitingSecondApproval({ withRun: true });
    await engageFreeze(db, PEOPLE.ngozi, { reason: 'Alarm under investigation', ...admin });
    await assert.rejects(approve(db, caseId, PEOPLE.amara, ok('two'), { now: NOW }), { code: 'FROZEN' });
    assert.equal(Number((await db.query(`SELECT COUNT(*) AS n FROM approvals WHERE case_id = '${caseId}'`))[0].n), 1);
    assert.equal((await getCase(db, caseId)).state, 'AWAITING_APPROVAL');
    await assert.rejects(releaseRun(db, 'PAY-1', PEOPLE.tunde, FILE, { now: NOW }), (e) => /FROZEN/.test(e.message));
    await assert.rejects(approveRun(db, 'PAY-2', PEOPLE.amara, FILE, { creatorAccountId: creator, now: NOW }), (e) => /FROZEN/.test(e.message));
    for (const to of ['Approved', 'Released']) assert.equal((await validateTransition(db, 'PAY-1', to, FILE, { now: NOW })).result, false, to);
    assert.equal(isSafeToPay({ vendor: { status: 'ACTIVE' }, verifiedAccounts: [], accountHash: 'x', registryVersion: 1, now: NOW, frozen: await isFrozen(db) }).reason_code, 'FROZEN');
  });

  test('holds are never lifted while frozen; once two admins lift the freeze, stranded holds are re-checked', async () => {
    const db = makeDb();
    await seedAcme(db);
    const c = await openAcmeBankChange(db);
    await engageFreeze(db, PEOPLE.ngozi, { reason: 'test', ...admin });
    await reject(db, c.case_id, PEOPLE.tunde, { reason: 'Supplier withdrew the request' }, { now: NOW });
    assert.equal((await getPayee(db, OWNER.VENDOR, 'V-1001')).status, 'HOLD', 'kept on hold during the freeze');
    await approveFreezeLift(db, PEOPLE.ngozi, { reason: 'Checked the ledger', ...admin, liftHeldPayees: liftStrandedHolds });
    assert.equal(await isFrozen(db), true, 'one admin is not enough');
    await assert.rejects(approveFreezeLift(db, PEOPLE.ngozi, { reason: 'again', ...admin }), { code: 'SAME_PERSON' });
    await assert.rejects(approveFreezeLift(db, PEOPLE.amara, { reason: 'x', now: NOW, isAdmin: false }), { code: 'ADMIN_ONLY' });
    const r = await approveFreezeLift(db, PEOPLE.amara, { reason: 'Second check', ...admin, liftHeldPayees: liftStrandedHolds });
    assert.equal(r.on, false);
    assert.equal(await isFrozen(db), false);
    assert.equal((await getPayee(db, OWNER.VENDOR, 'V-1001')).status, 'ACTIVE', 'the stranded hold was lifted after the freeze');
    assert.deepEqual((await freezeStatus(db)).liftApprovals, []);
  });
});

describe('automatic freeze on a failed hourly ledger check (F72)', () => {
  test('an intact ledger leaves releases alone', async () => {
    const db = makeDb();
    await seedAcme(db);
    const r = await hourlyIntegrityCheck(db, verifyAnchor, { now: NOW });
    assert.equal(r.ok, true);
    assert.equal(await isFrozen(db), false);
  });
  test('a deleted ledger row: alarm LEDGER_INTEGRITY_FAILED, releases frozen automatically by Safi; a check that crashes also freezes', async () => {
    const db = makeDb();
    await seedAcme(db);
    await openAcmeBankChange(db);
    const [row] = await db.query("SELECT id FROM ledger WHERE action = 'HOLD_PLACED'");
    await db.exec('DELETE FROM ledger WHERE id = ?', [row.id]);
    const r = await hourlyIntegrityCheck(db, verifyAnchor, { now: NOW });
    assert.equal(r.ok, false);
    assert.equal(await isFrozen(db), true);
    assert.equal((await freezeStatus(db)).engagedBy, 'Safi');
    assert.ok((await openAlarms(db)).some((a) => a.kind === 'LEDGER_INTEGRITY_FAILED'));
    const db2 = makeDb();
    await hourlyIntegrityCheck(db2, async () => { throw new Error('timeout'); }, { now: NOW });
    assert.equal(await isFrozen(db2), true);
  });
});

describe('break-glass for one payment run (G4, F68)', () => {
  async function heldAfterApproval() {
    const db = makeDb();
    await seedAcme(db);
    await approveRun(db, 'PAY-9', PEOPLE.amara, FILE, { creatorAccountId: creator, now: NOW });
    await openAcmeBankChange(db); // Acme goes on HOLD after the run was approved: B4 at release
    await assert.rejects(releaseRun(db, 'PAY-9', PEOPLE.tunde, FILE, { now: NOW }), (e) => /B4_PAYEE_ON_HOLD/.test(e.message));
    return db;
  }
  test('two distinct admins, neither the creator, each with a reason; then B4 is overridden, the use is ledgered and raises an alarm', async () => {
    const db = await heldAfterApproval();
    await assert.rejects(requestBreakGlass(db, PEOPLE.hr, 'PAY-9', { reason: 'payroll', creatorAccountId: creator, ...admin }), { code: 'IS_CREATOR' });
    const { bgId } = await requestBreakGlass(db, PEOPLE.ngozi, 'PAY-9', { reason: 'Payroll due today; payee held on an unrelated request', creatorAccountId: creator, ...admin });
    await assert.rejects(approveBreakGlass(db, PEOPLE.ngozi, bgId, { reason: 'me again', creatorAccountId: creator, ...admin }), { code: 'SAME_PERSON' });
    await assert.rejects(releaseRun(db, 'PAY-9', PEOPLE.tunde, FILE, { now: NOW }), (e) => /B4_PAYEE_ON_HOLD/.test(e.message), 'one admin is not enough');
    await approveBreakGlass(db, PEOPLE.amara, bgId, { reason: 'Checked: same verified account as last month', creatorAccountId: creator, ...admin });
    await releaseRun(db, 'PAY-9', PEOPLE.tunde, FILE, { now: NOW });
    assert.equal((await getRun(db, 'PAY-9')).state, 'RELEASED');
    assert.equal((await validateTransition(db, 'PAY-9', 'Released', FILE, { now: NOW })).result, true);
    assert.ok((await openAlarms(db)).some((a) => a.kind === 'BREAK_GLASS_USED'));
  });
  test('it never overrides a changed file or an unverified account (B1, B2, B3), never the freeze, and expires after 24 hours', async () => {
    const db = await heldAfterApproval();
    const { bgId } = await requestBreakGlass(db, PEOPLE.ngozi, 'PAY-9', { reason: 'urgent', creatorAccountId: creator, ...admin });
    await approveBreakGlass(db, PEOPLE.amara, bgId, { reason: 'ok', creatorAccountId: creator, ...admin });
    await assert.rejects(releaseRun(db, 'PAY-9', PEOPLE.tunde, SWAPPED, { now: NOW }), (e) => /B1_FILE_CHANGED/.test(e.message) && /B3_REGISTRY_MISMATCH/.test(e.message));
    await assert.rejects(releaseRun(db, 'PAY-9', PEOPLE.tunde, FILE, { now: NOW + 25 * 3600 * 1000 }), (e) => /B4_PAYEE_ON_HOLD/.test(e.message), 'expired');
    await engageFreeze(db, PEOPLE.ngozi, { reason: 'alarm', ...admin });
    await assert.rejects(releaseRun(db, 'PAY-9', PEOPLE.tunde, FILE, { now: NOW }), (e) => /FROZEN/.test(e.message));
    assert.equal((await getRun(db, 'PAY-9')).state, 'APPROVED');
  });
});

describe('alarms close only after two different admins acknowledge them (6.2)', () => {
  test('first acknowledgement keeps it open, the same person cannot close it, a second admin closes it', async () => {
    const db = makeDb();
    const { alarmId } = await raiseAlarm(db, 'INCODE_HOLD_REVERT_FAILED', 'PAY-1', { now: NOW });
    assert.equal((await raiseAlarm(db, 'INCODE_HOLD_REVERT_FAILED', 'PAY-1', { now: NOW })).duplicate, true);
    await assert.rejects(acknowledgeAlarm(db, PEOPLE.tunde, alarmId, { now: NOW, isAdmin: false, note: 'x' }), { code: 'ADMIN_ONLY' });
    await acknowledgeAlarm(db, PEOPLE.ngozi, alarmId, { ...admin, note: 'Moved the run back by hand' });
    await assert.rejects(acknowledgeAlarm(db, PEOPLE.ngozi, alarmId, { ...admin, note: 'again' }), { code: 'SAME_PERSON' });
    assert.equal((await openAlarms(db)).length, 1);
    await acknowledgeAlarm(db, PEOPLE.amara, alarmId, { ...admin, note: 'Confirmed nothing was sent' });
    assert.equal((await openAlarms(db)).length, 0);
  });
});

describe('R10: break-glass refuses when the run creator cannot be read', () => {
  test('request and approve both refuse with CREATOR_UNKNOWN; the refusal is ledgered; nothing becomes active', async () => {
    const db = makeDb();
    const admin = { isAdmin: true, now: NOW };
    for (const creatorAccountId of [null, undefined, '']) {
      await assert.rejects(requestBreakGlass(db, PEOPLE.ngozi, 'PAY-9', { reason: 'urgent', creatorAccountId, ...admin }), { code: 'CREATOR_UNKNOWN' });
    }
    const { bgId } = await requestBreakGlass(db, PEOPLE.ngozi, 'PAY-9', { reason: 'urgent', creatorAccountId: 'u-hr', ...admin });
    await assert.rejects(approveBreakGlass(db, PEOPLE.amara, bgId, { reason: 'ok', creatorAccountId: null, ...admin }), { code: 'CREATOR_UNKNOWN' });
    const [bg] = await db.query('SELECT state FROM break_glass WHERE bg_id = ?', [bgId]);
    assert.equal(bg.state, 'REQUESTED');
    const rows = await readLedger(db, 'run:PAY-9');
    assert.equal(rows.filter((r) => r.action === 'BREAK_GLASS_REFUSED').length, 4);
  });
});
