// Backlog #6 (minimal): the ledger intent row is written before any account or state change, and if it
// can't be written, nothing changes (SPEC.md 6.4, THREAT-MODEL.md H5, INV4 and INV5).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, NOW, PEOPLE } from './helpers/db.js';
import { seedAcme, openAcmeBankChange, verifyCall } from './helpers/fixtures.js';
import { approve, getCase, APPROVAL_MEANING } from '../src/cases/service.js';
import { approveRun } from '../src/payments/service.js';

// A db whose ledger refuses one intent: the INSERT for that intent row throws.
const refusing = (db, intent) => ({
  query: db.query.bind(db),
  exec: async (sql, params) => {
    if (/^INSERT INTO ledger/.test(sql.trim()) && params.includes(intent)) throw new Error('ledger unavailable');
    return db.exec(sql, params);
  }
});

const count = async (db, sql) => Number((await db.query(sql))[0].n);

describe('no intent row, no change', () => {
  test('approval: the approval row, the role and the release never happen', async () => {
    const db = makeDb();
    const { oldContactId } = await seedAcme(db);
    const c = await openAcmeBankChange(db);
    await verifyCall(db, c.case_id, PEOPLE.tunde, { contactId: oldContactId, outcome: 'CONFIRMED', reason: 'ok' }, { now: NOW });
    await approve(db, c.case_id, PEOPLE.ngozi, { reconfirm: true, meaning: APPROVAL_MEANING, reason: 'one' }, { now: NOW });
    const bad = refusing(db, 'INTENT_APPROVE');
    await assert.rejects(approve(bad, c.case_id, PEOPLE.amara, { reconfirm: true, meaning: APPROVAL_MEANING, reason: 'two' }, { now: NOW }), /ledger unavailable/);
    assert.equal(await count(db, `SELECT COUNT(*) AS n FROM approvals WHERE case_id = '${c.case_id}'`), 1);
    assert.equal((await getCase(db, c.case_id)).state, 'AWAITING_APPROVAL');
  });
  test('release: no VERIFIED account is written when the release intent fails', async () => {
    const db = makeDb();
    const { oldContactId } = await seedAcme(db);
    const c = await openAcmeBankChange(db);
    await verifyCall(db, c.case_id, PEOPLE.tunde, { contactId: oldContactId, outcome: 'CONFIRMED', reason: 'ok' }, { now: NOW });
    await approve(db, c.case_id, PEOPLE.ngozi, { reconfirm: true, meaning: APPROVAL_MEANING, reason: 'one' }, { now: NOW });
    await assert.rejects(approve(refusing(db, 'INTENT_RELEASE_CASE'), c.case_id, PEOPLE.amara, { reconfirm: true, meaning: APPROVAL_MEANING, reason: 'two' }, { now: NOW }), /ledger unavailable/);
    assert.equal(await count(db, "SELECT COUNT(*) AS n FROM accounts WHERE status = 'VERIFIED' AND account_masked = '****5555'"), 0);
    assert.equal(await count(db, "SELECT COUNT(*) AS n FROM vendors WHERE vendor_id = 'V-1001' AND status = 'HOLD'"), 1);
  });
  test('payment run: no run row when the approve intent fails', async () => {
    const db = makeDb();
    await seedAcme(db);
    const f = 'payment_id,vendor_id,payee_name,account_scheme,account,bank_code,amount,currency,value_date\nP1,V-1001,Acme,IBAN,GB82WEST12345698765432,,10.00,GBP,2026-11-20';
    await assert.rejects(approveRun(refusing(db, 'INTENT_APPROVE_RUN'), 'PAY-1', PEOPLE.amara, f, { creatorAccountId: 'u-ngozi', now: NOW }), /ledger unavailable/);
    assert.equal(await count(db, 'SELECT COUNT(*) AS n FROM payment_runs'), 0);
  });
});
