// Shared registry fixture: Acme with a 400-day phone, a 10-day planted phone and a verified IBAN.
import { createVendor, createEmployeePayee, seedInitialAccount, seedInitialContact } from '../../src/registry/service.js';
import { insertContact, OWNER } from '../../src/registry/repo.js';
import { hashAccount, maskTail, saltedHash } from '../../src/crypto/hash.js';
import { openCase, CASE_TYPES, assignVerifier, recordCallback } from '../../src/cases/service.js';
import { PEOPLE, NOW, DAY } from './db.js';

export const ACME_OLD_IBAN = 'GB82 WEST 1234 5698 7654 32';
export const ACME_NEW_IBAN = 'GB33 BUKB 2020 1555 5555 55';

export async function seedAcme(db) {
  const a = PEOPLE.ngozi;
  await createVendor(db, a, { vendorId: 'V-1001', legalName: 'Acme Supplies Ltd', country: 'GB' }, { now: NOW - 500 * DAY });
  await seedInitialAccount(db, a, { ownerType: OWNER.VENDOR, ownerId: 'V-1001', scheme: 'IBAN', account: ACME_OLD_IBAN, bankCountry: 'GB' }, { now: NOW - 400 * DAY });
  const old = await seedInitialContact(db, a, { ownerType: OWNER.VENDOR, ownerId: 'V-1001', kind: 'PHONE', value: '+44 20 7946 0000', onFileSince: NOW - 400 * DAY }, { now: NOW - 400 * DAY });
  // Planted contact (demo moment 1): a contact change released 10 days ago.
  const plantedId = 'contact-planted';
  await insertContact(db, { contactId: plantedId, ownerType: OWNER.VENDOR, ownerId: 'V-1001', kind: 'PHONE', valueDisplay: '+447700900123',
    valueMasked: maskTail('+447700900123'), valueHash: saltedHash('PHONE|+447700900123'), onFileSince: NOW - 10 * DAY, status: 'ACTIVE', sourceCaseId: 'case-earlier' });
  return { oldContactId: old.contactId, plantedContactId: plantedId };
}

export async function seedEmployee(db) {
  await createEmployeePayee(db, PEOPLE.hr, { payeeId: 'E-77', accountId: PEOPLE.employee.humanAccountId, displayName: 'Efe Employee' }, { now: NOW - 300 * DAY });
  await seedInitialAccount(db, PEOPLE.hr, { ownerType: OWNER.EMPLOYEE, ownerId: 'E-77', scheme: 'NUBAN', account: '0123456789', bankCode: '058', bankCountry: 'NG' }, { now: NOW - 300 * DAY });
  const c = await seedInitialContact(db, PEOPLE.hr, { ownerType: OWNER.EMPLOYEE, ownerId: 'E-77', kind: 'PHONE', value: '+234 803 000 0000', onFileSince: NOW - 300 * DAY }, { now: NOW - 300 * DAY });
  return { contactId: c.contactId };
}

export const requestedIban = (iban = ACME_NEW_IBAN) => ({ ...hashAccount({ scheme: 'IBAN', account: iban }), bankCountry: 'GB' });

export const openAcmeBankChange = (db, { requester = PEOPLE.supplier, issueKey = 'AP-1', now = NOW } = {}) =>
  openCase(db, { issueKey, type: CASE_TYPES.VENDOR_BANK_CHANGE, ownerType: OWNER.VENDOR, ownerId: 'V-1001', requester, requestedAccount: requestedIban() }, { now });

// The assigned-verifier flow: the verifier assigns themselves, then records the callback.
// Refusals keep their codes: assignVerifier refuses requesters, agents and conflicted filers.
export async function verifyCall(db, caseId, verifier, input, opts) {
  await assignVerifier(db, caseId, verifier, verifier, opts);
  return recordCallback(db, caseId, verifier, input, opts);
}
