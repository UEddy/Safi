// Review R8: ledger ids always fit their 64-character column; an import is APPLIED only after it applied, and
// its contact values are masked after apply, failure or reject.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, NOW, PEOPLE } from './helpers/db.js';
import { appendLedger } from '../src/ledger/append.js';
import { createVendor, createEmployeePayee } from '../src/registry/service.js';
import { proposeImport, approveImport, rejectImport } from '../src/registry/import.js';
import { getPayee, OWNER } from '../src/registry/repo.js';
import { readLedger } from '../src/ledger/read.js';
import { getControl } from '../src/controls/store.js';
import { loadDemoData } from '../src/registry/demo.js';
import { agentHandlers } from '../src/agent/handlers.js';

const HEADER = 'vendor_id,legal_name,country,status,account_scheme,account,bank_code,account_verified_on,phone,phone_on_file_since,email,email_on_file_since,source';
const row = (id, iban, phone) => `${id},Co ${id},GB,active,IBAN,${iban},,2025-01-10,${phone},2025-01-10,ap@${id.toLowerCase()}.example,2025-06-01,Contract`;
const csv = (...rows) => [HEADER, ...rows].join('\n');
const admin = { now: NOW, isAdmin: true };
const CLEAR = /\+44 ?20 ?7946|79460001|79460002|ap@v-/;

describe('R8: ledger ids', () => {
  test('a ledger id over 64 characters is refused before anything is written', async () => {
    const db = makeDb();
    await assert.rejects(appendLedger(db, 'x'.repeat(65), { actor: PEOPLE.ngozi, action: 'X', reason: 'r' }, { now: NOW }), { code: 'LEDGER_ID_TOO_LONG' });
    assert.equal((await db.query('SELECT COUNT(*) AS n FROM ledger'))[0].n, 0);
    await appendLedger(db, 'x'.repeat(64), { actor: PEOPLE.ngozi, action: 'X', reason: 'r' }, { now: NOW });
  });
  test('payee ids are at most 55 characters, so "employee:" plus the id fits; the longest id works end to end on the strict test database', async () => {
    const db = makeDb();
    await assert.rejects(createVendor(db, PEOPLE.ngozi, { vendorId: 'V'.repeat(56), legalName: 'Long', country: 'GB' }, { now: NOW }), { code: 'BAD_VENDOR_ID' });
    await assert.rejects(createEmployeePayee(db, PEOPLE.hr, { payeeId: 'E'.repeat(56), accountId: 'u-e', displayName: 'E' }, { now: NOW }), { code: 'BAD_PAYEE_ID' });
    await createVendor(db, PEOPLE.ngozi, { vendorId: 'V'.repeat(55), legalName: 'Long', country: 'GB' }, { now: NOW });
    await createEmployeePayee(db, PEOPLE.hr, { payeeId: 'E'.repeat(55), accountId: 'u-e', displayName: 'E' }, { now: NOW });
    assert.equal((await readLedger(db, `employee:${'E'.repeat(55)}`)).at(-1).action, 'PAYEE_CREATED');
  });
  test('is-safe-to-pay with a vendor id too long for a ledger id is still answered and ledgered (on vendor:unknown)', async () => {
    const db = makeDb();
    await loadDemoData(db, PEOPLE.ngozi, { now: NOW, isAdmin: true });
    const h = agentHandlers(db, { lookupUser: async () => ({ accountType: 'atlassian', displayName: 'Ngozi' }), canBrowse: async () => true, now: NOW });
    const r = await h.isSafeToPay({ vendorId: 'V'.repeat(200), accountScheme: 'US_ABA', account: '000987654321', bankCode: '021000021' }, { principal: { accountId: 'u-ngozi' } });
    assert.notEqual(r.decision, 'PAY');
    assert.equal((await readLedger(db, 'vendor:unknown')).at(-1).action, 'SAFE_TO_PAY_CHECKED');
  });
});

describe('R8: approveImport', () => {
  const propose = async (db, rows) => (await proposeImport(db, PEOPLE.ngozi, { text: csv(...rows) }, admin)).importId;
  const payload = async (db, id) => (await db.query('SELECT state, payload FROM imports WHERE import_id = ?', [id]))[0];
  test('a record that fails the pre-check changes nothing; the import stays PROPOSED and can be rejected', async () => {
    const db = makeDb();
    const id = await propose(db, [row('V-1', 'GB82WEST12345698765432', '+44 20 7946 0001'), row('V-2', 'GB33BUKB20201555555555', '+44 20 7946 0002')]);
    await createVendor(db, PEOPLE.tunde, { vendorId: 'V-2', legalName: 'Sneaked in', country: 'GB' }, { now: NOW });
    await assert.rejects(approveImport(db, PEOPLE.amara, id, { ...admin, reason: 'checked' }), { code: 'EXISTS' });
    assert.equal(await getPayee(db, OWNER.VENDOR, 'V-1'), null, 'nothing applied');
    assert.equal((await payload(db, id)).state, 'PROPOSED');
    await rejectImport(db, PEOPLE.amara, id, { ...admin, reason: 'V-2 exists' });
    const p = await payload(db, id);
    assert.equal(p.state, 'REJECTED');
    assert.doesNotMatch(p.payload, CLEAR, 'rejected: contact values masked');
  });
  test('a failure part way: FAILED (never APPLIED), the failure ledgered with what applied, contacts masked, demo mode ended', async () => {
    const db = makeDb();
    const id = await propose(db, [row('V-1', 'GB82WEST12345698765432', '+44 20 7946 0001'), row('V-2', 'GB33BUKB20201555555555', '+44 20 7946 0002')]);
    const exec = db.exec.bind(db);
    let vendors = 0;
    db.exec = async (sql, params = []) => {
      if (/INSERT INTO vendors/i.test(sql) && ++vendors === 2) throw new Error('simulated TiDB error');
      return exec(sql, params);
    };
    await assert.rejects(approveImport(db, PEOPLE.amara, id, { ...admin, reason: 'checked' }), { code: 'IMPORT_FAILED' });
    db.exec = exec;
    const p = await payload(db, id);
    assert.equal(p.state, 'FAILED');
    assert.doesNotMatch(p.payload, CLEAR, 'failed: contact values masked');
    const fail = (await readLedger(db, `import:${id}`)).find((r) => r.action === 'IMPORT_FAILED');
    assert.deepEqual(JSON.parse(fail.evidence_ref).applied, ['V-1']);
    assert.equal((await getControl(db, 'demo_mode'))?.value, 'ENDED');
    await assert.rejects(approveImport(db, PEOPLE.amara, id, { ...admin, reason: 'again' }), { code: 'NOT_PROPOSED' });
  });
  test('success: APPLIED and masked', async () => {
    const db = makeDb();
    const id = await propose(db, [row('V-1', 'GB82WEST12345698765432', '+44 20 7946 0001')]);
    await approveImport(db, PEOPLE.amara, id, { ...admin, reason: 'checked' });
    const p = await payload(db, id);
    assert.equal(p.state, 'APPLIED');
    assert.doesNotMatch(p.payload, CLEAR);
  });
});
