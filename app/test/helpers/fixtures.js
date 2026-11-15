// Shared registry fixture: Acme with a 400-day phone, a 10-day planted phone and a verified IBAN.
// Payees are onboarded the production way: a dual-approved admin import (SPEC.md 7.3), Ngozi proposes
// and Amara approves.
import { proposeImport, approveImport } from '../../src/registry/import.js';
import { OWNER } from '../../src/registry/repo.js';
import { hashAccount, normalizeContact } from '../../src/crypto/hash.js';
import { openCase, CASE_TYPES, assignVerifier, recordCallback } from '../../src/cases/service.js';
import { PEOPLE, NOW, DAY } from './db.js';

export const ACME_OLD_IBAN = 'GB82 WEST 1234 5698 7654 32';
export const ACME_NEW_IBAN = 'GB33 BUKB 2020 1555 5555 55';

/** Build an import record. account: { scheme, account, bankCode, verifiedAt }; contacts: [{ kind, value, onFileSince, contactId? }] */
export function importRecord({ ownerType = OWNER.VENDOR, ownerId, legalName, country = 'GB', status = 'ACTIVE', account, contacts = [], accountId, displayName }) {
  const h = account ? hashAccount({ scheme: account.scheme, account: account.account, bankCode: account.bankCode }) : null;
  return {
    ownerType, ownerId, legalName, country, status, accountId, displayName, source: 'test fixture',
    account: h && { scheme: h.scheme, accountHash: h.accountHash, hashKeyVersion: h.hashKeyVersion, accountMasked: h.accountMasked, bankCode: h.bankCode, bankCountry: account.bankCountry ?? country, verifiedAt: account.verifiedAt },
    contacts: contacts.map((c) => ({ kind: c.kind, display: normalizeContact(c.kind, c.value), onFileSince: c.onFileSince, contactId: c.contactId, sourceCaseId: c.sourceCaseId }))
  };
}

export async function importPayees(db, records, { now = NOW } = {}) {
  const { importId } = await proposeImport(db, PEOPLE.ngozi, { records, source: 'test fixture' }, { now, isAdmin: true });
  await approveImport(db, PEOPLE.amara, importId, { now, isAdmin: true, reason: 'Checked against the contracts' });
  return importId;
}

export async function seedAcme(db) {
  await importPayees(db, [importRecord({
    ownerId: 'V-1001', legalName: 'Acme Supplies Ltd', account: { scheme: 'IBAN', account: ACME_OLD_IBAN, verifiedAt: NOW - 400 * DAY },
    contacts: [
      { kind: 'PHONE', value: '+44 20 7946 0000', onFileSince: NOW - 400 * DAY, contactId: 'contact-old' },
      // Planted contact (demo moment 1): a contact change released 10 days ago.
      { kind: 'PHONE', value: '+447700900123', onFileSince: NOW - 10 * DAY, contactId: 'contact-planted', sourceCaseId: 'case-earlier' }
    ]
  })], { now: NOW - 400 * DAY });
  return { oldContactId: 'contact-old', plantedContactId: 'contact-planted' };
}

export async function seedEmployee(db) {
  await importPayees(db, [importRecord({
    ownerType: OWNER.EMPLOYEE, ownerId: 'E-77', legalName: 'Efe Employee', country: 'NG', accountId: PEOPLE.employee.humanAccountId, displayName: 'Efe Employee',
    account: { scheme: 'NUBAN', account: '0123454321', bankCode: '058', verifiedAt: NOW - 300 * DAY },
    contacts: [{ kind: 'PHONE', value: '+234 803 000 0000', onFileSince: NOW - 300 * DAY, contactId: 'contact-emp' }]
  })], { now: NOW - 300 * DAY });
  return { contactId: 'contact-emp' };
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
