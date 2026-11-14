// Registry writes that a human starts from Safi UI (SPEC.md build plan: "Registry CRUD via
// resolvers only"). Onboarding can seed a payee's FIRST verified account; any later change to
// an account or contact must go through a case.
import { randomUUID } from 'node:crypto';
import { appendLedger } from '../ledger/append.js';
import { hashAccount, maskTail, saltedHash, normalizeContact } from '../crypto/hash.js';
import { KINDS } from '../actor/resolve.js';
import {
  OWNER, PAYEE_STATUS, ACCOUNT_STATUS, CONTACT_STATUS, getPayee, insertVendor, insertEmployeePayee, insertAccount,
  insertContact, verifiedAccounts, listContacts, bumpRegistryVersion
} from './repo.js';

const fail = (code, message) => Object.assign(new Error(message), { code });
export const registryCaseId = (ownerType, ownerId) => `${ownerType.toLowerCase()}:${ownerId}`;

function requireHuman(actor) {
  if (actor?.kind !== KINDS.HUMAN) throw fail('NOT_HUMAN', 'Registry changes need a named human using Safi UI.');
}

export async function createVendor(db, actor, v, { now = Date.now() } = {}) {
  requireHuman(actor);
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(v.vendorId ?? '')) throw fail('BAD_VENDOR_ID', 'vendor_id must be 1 to 64 letters, digits, _ or -');
  if (!/^[A-Z]{2}$/.test(v.country ?? '')) throw fail('BAD_COUNTRY', 'country must be an ISO 3166 alpha-2 code');
  if (await getPayee(db, OWNER.VENDOR, v.vendorId)) throw fail('EXISTS', `Vendor ${v.vendorId} already exists`);
  const status = v.dormant ? PAYEE_STATUS.DORMANT : PAYEE_STATUS.ACTIVE;
  await insertVendor(db, { vendorId: v.vendorId, legalName: v.legalName, country: v.country, status, lastPaidAt: v.lastPaidAt ?? null, createdAt: now });
  await bumpRegistryVersion(db);
  await appendLedger(db, registryCaseId(OWNER.VENDOR, v.vendorId), {
    actor, action: 'VENDOR_CREATED', newValue: status, reason: v.reason ?? 'Vendor onboarded'
  }, { now });
}

export async function createEmployeePayee(db, actor, p, { now = Date.now() } = {}) {
  requireHuman(actor);
  if (await getPayee(db, OWNER.EMPLOYEE, p.payeeId)) throw fail('EXISTS', `Payee ${p.payeeId} already exists`);
  await insertEmployeePayee(db, { payeeId: p.payeeId, accountId: p.accountId, displayName: p.displayName, status: PAYEE_STATUS.ACTIVE, createdAt: now });
  await bumpRegistryVersion(db);
  await appendLedger(db, registryCaseId(OWNER.EMPLOYEE, p.payeeId), { actor, action: 'PAYEE_CREATED', reason: p.reason ?? 'Payroll payee onboarded' }, { now });
}

// First verified account only. Afterwards: open a bank-change case.
// verifiedAt (optional) is passed only by the admin-only demo loader, so demo payees have a payment history;
// it is ledgered. Real onboarding with history needs the dual-approved import (THREAT-MODEL.md A13, not built).
export async function seedInitialAccount(db, actor, { ownerType, ownerId, scheme, account, bankCode, bankCountry, reason, verifiedAt }, { now = Date.now() } = {}) {
  requireHuman(actor);
  if (!(await getPayee(db, ownerType, ownerId))) throw fail('NOT_FOUND', 'Payee not found');
  if ((await verifiedAccounts(db, ownerType, ownerId)).length > 0) {
    throw fail('USE_A_CASE', 'This payee already has a verified account. Changes go through a bank-change case.');
  }
  const h = hashAccount({ scheme, account, bankCode });
  const accountVersionId = randomUUID();
  await insertAccount(db, {
    accountVersionId, ownerType, ownerId, scheme: h.scheme, accountHash: h.accountHash, accountMasked: h.accountMasked,
    bankCode: h.bankCode || null, bankCountry: bankCountry ?? null, status: ACCOUNT_STATUS.VERIFIED, verifiedCaseId: null, verifiedAt: verifiedAt ?? now, createdAt: now
  });
  const version = await bumpRegistryVersion(db);
  await appendLedger(db, registryCaseId(ownerType, ownerId), {
    actor, action: 'ACCOUNT_SEEDED', field: 'verified_account', newValue: h.accountMasked, reason: reason ?? 'Onboarding import',
    evidenceRef: { accountVersionId, registryVersion: version, verifiedAt: verifiedAt ?? now }
  }, { now });
  return { accountVersionId, accountHash: h.accountHash };
}

// First contacts only (onboarding). `onFileSince` may be in the past for imported records.
export async function seedInitialContact(db, actor, { ownerType, ownerId, kind, value, onFileSince, reason }, { now = Date.now() } = {}) {
  requireHuman(actor);
  if (!['PHONE', 'EMAIL'].includes(kind)) throw fail('BAD_KIND', 'kind must be PHONE or EMAIL');
  if (!(await getPayee(db, ownerType, ownerId))) throw fail('NOT_FOUND', 'Payee not found');
  const existing = await listContacts(db, ownerType, ownerId);
  if (existing.some((c) => c.source_case_id === null && c.status === CONTACT_STATUS.ACTIVE && c.kind === kind)) {
    throw fail('USE_A_CASE', `This payee already has a ${kind.toLowerCase()} contact. Changes go through a contact-change case.`);
  }
  const display = normalizeContact(kind, value);
  const contactId = randomUUID();
  await insertContact(db, {
    contactId, ownerType, ownerId, kind, valueDisplay: display, valueMasked: maskTail(display), valueHash: saltedHash(`${kind}|${display}`),
    onFileSince: onFileSince ?? now, status: CONTACT_STATUS.ACTIVE, sourceCaseId: null
  });
  await appendLedger(db, registryCaseId(ownerType, ownerId), {
    actor, action: 'CONTACT_SEEDED', field: 'contact', newValue: maskTail(display), reason: reason ?? 'Onboarding import', evidenceRef: { contactId }
  }, { now });
  return { contactId };
}
