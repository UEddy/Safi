// Review R7: opening a case always leaves the payee held, even after a crash part way, and a value too long
// for its column (TiDB strict mode; the test database enforces lengths too) never stops the hold.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, NOW, PEOPLE } from './helpers/db.js';
import { seedAcme, openAcmeBankChange, requestedIban, verifyCall } from './helpers/fixtures.js';
import { openCase, getCase, getRoles, approve, CASE_TYPES, APPROVAL_MEANING } from '../src/cases/service.js';
import { getPayee, listContacts, OWNER } from '../src/registry/repo.js';
import { readLedger } from '../src/ledger/read.js';

const failOnce = (db, pattern) => {
  const exec = db.exec.bind(db);
  let done = false;
  db.exec = async (sql, params = []) => {
    if (!done && pattern.test(sql)) { done = true; throw new Error('simulated crash'); }
    return exec(sql, params);
  };
  return () => { db.exec = exec; };
};

describe('R7: a half-open case is repaired on the next delivery', () => {
  for (const [what, pattern] of [['the requester role', /INSERT INTO case_roles/i], ['the hold', /UPDATE vendors SET status/i]]) {
    test(`a crash writing ${what}: the retry puts the payee on hold and restores the requester`, async () => {
      const db = makeDb();
      await seedAcme(db);
      const restore = failOnce(db, pattern);
      await assert.rejects(openAcmeBankChange(db), /simulated crash/);
      restore();
      const c = await openAcmeBankChange(db, { now: NOW + 60000 });
      assert.equal((await getPayee(db, OWNER.VENDOR, 'V-1001')).status, 'HOLD');
      assert.ok((await getRoles(db, c)).REQUESTER, 'requester role present');
      assert.equal((await db.query("SELECT COUNT(*) AS n FROM case_roles WHERE case_id = ? AND role = 'REQUESTER'", [c.case_id]))[0].n, 1, 'the role row itself is restored');
      const again = await openAcmeBankChange(db, { now: NOW + 120000 });
      assert.equal(again.case_id, c.case_id, 'still one case');
    });
  }
});

describe('R7: values too long for their columns', () => {
  test('a requested contact longer than 255 characters: the case opens, the payee is held, nothing is stored, it cannot be released', async () => {
    const db = makeDb();
    await seedAcme(db);
    const before = (await listContacts(db, OWNER.VENDOR, 'V-1001')).length;
    const c = await openCase(db, { issueKey: 'AP-31', type: CASE_TYPES.VENDOR_CONTACT_CHANGE, ownerType: OWNER.VENDOR, ownerId: 'V-1001',
      requester: PEOPLE.supplier, requestedContact: { kind: 'EMAIL', value: `${'a'.repeat(300)}@example.com` } }, { now: NOW });
    assert.equal(c.state, 'HELD');
    assert.equal((await getPayee(db, OWNER.VENDOR, 'V-1001')).status, 'HOLD');
    assert.equal((await listContacts(db, OWNER.VENDOR, 'V-1001')).length, before);
    assert.ok((await readLedger(db, c.case_id)).some((r) => r.action === 'REQUEST_VALUE_UNREADABLE'));
  });
  test('a bank code longer than 32 characters: held, no requested account, and release is blocked', async () => {
    const db = makeDb();
    const { oldContactId } = await seedAcme(db);
    const c = await openCase(db, { issueKey: 'AP-32', type: CASE_TYPES.VENDOR_BANK_CHANGE, ownerType: OWNER.VENDOR, ownerId: 'V-1001',
      requester: PEOPLE.supplier, requestedAccount: { ...requestedIban(), bankCode: '9'.repeat(40) } }, { now: NOW });
    assert.equal((await getPayee(db, OWNER.VENDOR, 'V-1001')).status, 'HOLD');
    assert.equal((await getCase(db, c.case_id)).requested_account_hash, null);
    const ok = { reconfirm: true, meaning: APPROVAL_MEANING, reason: 'x' };
    await verifyCall(db, c.case_id, PEOPLE.tunde, { contactId: oldContactId, outcome: 'CONFIRMED', durationS: 60, personReached: 'Jo', reason: 'ok' }, { now: NOW + 1 });
    await approve(db, c.case_id, PEOPLE.amara, ok, { now: NOW + 2 });
    await assert.rejects(approve(db, c.case_id, PEOPLE.kemi, ok, { now: NOW + 3 }), { code: 'RELEASE_BLOCKED' });
    assert.equal((await getPayee(db, OWNER.VENDOR, 'V-1001')).status, 'HOLD');
  });
});

test('the test database refuses strings longer than their column, as TiDB strict mode does', async () => {
  const db = makeDb();
  await assert.rejects(db.exec('INSERT INTO case_heads (case_id, head_seq, head_hash, first_counter, last_counter) VALUES (?, 1, ?, 1, 1)', ['x'.repeat(65), 'h']), /CHECK constraint/);
});
