// Registry writes (SPEC.md 7.3, THREAT-MODEL.md A13, backlog #1). Pending-only onboarding:
//   - createVendor, createEmployeePayee, seedInitialAccount and seedInitialContact always write PENDING
//     records. One person can never make a payee payable, and never give a contact an earlier on-file date.
//   - A payee becomes ACTIVE, its account VERIFIED and its contacts ACTIVE only through
//     applyOnboardingRecord, which only two callers may use (test registry.test.js checks this):
//     the dual-approved admin import (registry/import.js) and the admin-only demo loader in demo mode
//     (registry/demo.js).
// Any later change to an account or contact goes through a case.
import { randomUUID } from 'node:crypto';
import { appendLedger, appendIntent } from '../ledger/append.js';
import { hashAccount, maskTail, saltedHash, normalizeContact, currentKeyVersion } from '../crypto/hash.js';
import { KINDS } from '../actor/resolve.js';
import { getControl } from '../controls/store.js';
import { MAX_PAYEE_ID, isValidPayeeId } from './ids.js';
import {
  OWNER, PAYEE_STATUS, ACCOUNT_STATUS, CONTACT_STATUS, getPayee, insertVendor, insertEmployeePayee, insertAccount,
  insertContact, verifiedAccounts, listContacts, bumpRegistryVersion
} from './repo.js';

const fail = (code, message) => Object.assign(new Error(message), { code });
export const registryCaseId = (ownerType, ownerId) => `${ownerType.toLowerCase()}:${ownerId}`;
export { MAX_PAYEE_ID, isValidPayeeId };

function requireHuman(actor) {
  if (actor?.kind !== KINDS.HUMAN) throw fail('NOT_HUMAN', 'Registry changes need a named human using Safi UI.');
}

export function validateVendorFields(v) {
  if (!isValidPayeeId(v.vendorId)) throw fail('BAD_VENDOR_ID', `vendor_id must be 1 to ${MAX_PAYEE_ID} letters, digits, _ or -`);
  if (!/^[A-Z]{2}$/.test(v.country ?? '')) throw fail('BAD_COUNTRY', 'country must be an ISO 3166 alpha-2 code');
  if (!String(v.legalName ?? '').trim()) throw fail('BAD_NAME', 'legal name is required');
}

/** A new vendor is always PENDING. */
export async function createVendor(db, actor, v, { now = Date.now() } = {}) {
  requireHuman(actor);
  validateVendorFields(v);
  if (await getPayee(db, OWNER.VENDOR, v.vendorId)) throw fail('EXISTS', `Vendor ${v.vendorId} already exists`);
  const caseId = registryCaseId(OWNER.VENDOR, v.vendorId);
  await appendIntent(db, caseId, actor, 'CREATE_VENDOR', { vendorId: v.vendorId }, { now });
  await insertVendor(db, { vendorId: v.vendorId, legalName: v.legalName, country: v.country, status: PAYEE_STATUS.PENDING, lastPaidAt: null, createdAt: now });
  await bumpRegistryVersion(db);
  await appendLedger(db, caseId, { actor, action: 'VENDOR_CREATED', newValue: PAYEE_STATUS.PENDING, reason: v.reason ?? 'Vendor created, pending onboarding' }, { now });
}

/** A new payroll payee is always PENDING. */
export async function createEmployeePayee(db, actor, p, { now = Date.now() } = {}) {
  requireHuman(actor);
  if (!isValidPayeeId(p.payeeId)) throw fail('BAD_PAYEE_ID', `payee id must be 1 to ${MAX_PAYEE_ID} letters, digits, _ or -`);
  if (await getPayee(db, OWNER.EMPLOYEE, p.payeeId)) throw fail('EXISTS', `Payee ${p.payeeId} already exists`);
  const caseId = registryCaseId(OWNER.EMPLOYEE, p.payeeId);
  await appendIntent(db, caseId, actor, 'CREATE_PAYEE', { payeeId: p.payeeId }, { now });
  await insertEmployeePayee(db, { payeeId: p.payeeId, accountId: p.accountId, displayName: p.displayName, status: PAYEE_STATUS.PENDING, createdAt: now });
  await bumpRegistryVersion(db);
  await appendLedger(db, caseId, { actor, action: 'PAYEE_CREATED', newValue: PAYEE_STATUS.PENDING, reason: p.reason ?? 'Payroll payee created, pending onboarding' }, { now });
}

/** A first account, stored PENDING. It becomes VERIFIED only through an approved import. */
export async function seedInitialAccount(db, actor, { ownerType, ownerId, scheme, account, bankCode, bankCountry, reason }, { now = Date.now() } = {}) {
  requireHuman(actor);
  if (!(await getPayee(db, ownerType, ownerId))) throw fail('NOT_FOUND', 'Payee not found');
  if ((await verifiedAccounts(db, ownerType, ownerId)).length > 0) throw fail('USE_A_CASE', 'This payee already has a verified account. Changes go through a bank-change case.');
  const h = hashAccount({ scheme, account, bankCode });
  const accountVersionId = randomUUID();
  const caseId = registryCaseId(ownerType, ownerId);
  await appendIntent(db, caseId, actor, 'ADD_PENDING_ACCOUNT', { accountVersionId }, { now });
  await insertAccount(db, {
    accountVersionId, ownerType, ownerId, scheme: h.scheme, accountHash: h.accountHash, hashKeyVersion: h.hashKeyVersion, accountMasked: h.accountMasked,
    bankCode: h.bankCode || null, bankCountry: bankCountry ?? null, status: ACCOUNT_STATUS.PENDING, verifiedCaseId: null, verifiedAt: null, createdAt: now
  });
  await appendLedger(db, caseId, { actor, action: 'ACCOUNT_ADDED_PENDING', field: 'account', newValue: h.accountMasked, reason: reason ?? 'Pending onboarding', evidenceRef: { accountVersionId } }, { now });
  return { accountVersionId, accountHash: h.accountHash };
}

/** A first contact, stored PENDING with today's on-file date. Earlier dates only through an approved import. */
export async function seedInitialContact(db, actor, { ownerType, ownerId, kind, value, reason }, { now = Date.now() } = {}) {
  requireHuman(actor);
  if (!['PHONE', 'EMAIL'].includes(kind)) throw fail('BAD_KIND', 'kind must be PHONE or EMAIL');
  if (!(await getPayee(db, ownerType, ownerId))) throw fail('NOT_FOUND', 'Payee not found');
  const display = normalizeContact(kind, value);
  const contactId = randomUUID();
  const caseId = registryCaseId(ownerType, ownerId);
  await appendIntent(db, caseId, actor, 'ADD_PENDING_CONTACT', { contactId }, { now });
  await insertContact(db, {
    contactId, ownerType, ownerId, kind, valueDisplay: display, valueMasked: maskTail(display), valueHash: saltedHash(`${kind}|${display}`),
    onFileSince: now, status: CONTACT_STATUS.PENDING, sourceCaseId: null
  });
  await appendLedger(db, caseId, { actor, action: 'CONTACT_ADDED_PENDING', field: 'contact', newValue: maskTail(display), reason: reason ?? 'Pending onboarding', evidenceRef: { contactId } }, { now });
  return { contactId };
}

/**
 * The only path that writes a payable payee: ACTIVE (or DORMANT) payee, VERIFIED account with its
 * verified date, ACTIVE contacts with their on-file dates. Callers: registry/import.js (after two
 * distinct admins) and registry/demo.js (one admin, demo mode only). `authority` names which.
 * rec: { ownerType, ownerId, legalName, country, accountId, displayName, status, lastPaidAt,
 *        account: { scheme, accountHash, hashKeyVersion, accountMasked, bankCode, bankCountry, verifiedAt },
 *        contacts: [{ kind, display, onFileSince, contactId? }], source, isDemo }
 */
export async function applyOnboardingRecord(db, actor, rec, authority, { now = Date.now() } = {}) {
  if (!authority || !['IMPORT', 'DEMO'].includes(authority.via)) throw fail('NO_AUTHORITY', 'Only an approved import or demo mode may onboard a payable payee.');
  // Demo history (backdated dates without two admins) exists only while demo mode is on (Eddy's decision, 2026-11-14).
  if (authority.via === 'DEMO' && (await getControl(db, 'demo_mode'))?.value !== 'ON') throw fail('DEMO_MODE_OFF', 'Demo data can only be written while demo mode is on.');
  const caseId = registryCaseId(rec.ownerType, rec.ownerId);
  const evidence = { via: authority.via, importId: authority.importId ?? null, source: rec.source ?? null };
  await appendIntent(db, caseId, actor, 'ONBOARD_PAYEE', evidence, { now });
  const status = rec.status === PAYEE_STATUS.DORMANT ? PAYEE_STATUS.DORMANT : PAYEE_STATUS.ACTIVE;
  if (rec.ownerType === OWNER.VENDOR) {
    await insertVendor(db, { vendorId: rec.ownerId, legalName: rec.legalName, country: rec.country, status, lastPaidAt: rec.lastPaidAt ?? null, createdAt: now, isDemo: rec.isDemo });
  } else {
    await insertEmployeePayee(db, { payeeId: rec.ownerId, accountId: rec.accountId, displayName: rec.displayName, status, createdAt: now });
  }
  if (rec.account) {
    const a = rec.account;
    await insertAccount(db, {
      accountVersionId: randomUUID(), ownerType: rec.ownerType, ownerId: rec.ownerId, scheme: a.scheme, accountHash: a.accountHash, hashKeyVersion: a.hashKeyVersion ?? currentKeyVersion(),
      accountMasked: a.accountMasked, bankCode: a.bankCode || null, bankCountry: a.bankCountry ?? null, status: ACCOUNT_STATUS.VERIFIED,
      // Who verified it: the import (both its admins are excluded from confirming its first payment) or demo data.
      verifiedCaseId: authority.via === 'IMPORT' ? `import:${authority.importId}` : 'demo', verifiedAt: a.verifiedAt ?? now, createdAt: now
    });
  }
  const contactIds = [];
  for (const c of rec.contacts ?? []) {
    const contactId = c.contactId ?? randomUUID();
    await insertContact(db, {
      contactId, ownerType: rec.ownerType, ownerId: rec.ownerId, kind: c.kind, valueDisplay: c.display, valueMasked: maskTail(c.display), valueHash: saltedHash(`${c.kind}|${c.display}`),
      onFileSince: c.onFileSince ?? now, status: CONTACT_STATUS.ACTIVE, sourceCaseId: c.sourceCaseId ?? null
    });
    contactIds.push(contactId);
  }
  const version = await bumpRegistryVersion(db);
  await appendLedger(db, caseId, {
    actor, action: authority.via === 'DEMO' ? 'DEMO_IMPORT' : 'IMPORT_APPLIED', newValue: status,
    reason: `${authority.via === 'DEMO' ? 'Demo data' : 'Approved import'}: ${rec.source ?? 'no source given'}`,
    evidenceRef: { ...evidence, account: rec.account?.accountMasked ?? null, accountVerifiedAt: rec.account?.verifiedAt ?? null, contacts: (rec.contacts ?? []).map((c) => ({ kind: c.kind, onFileSince: c.onFileSince ?? now })), registryVersion: version }
  }, { now });
  return { contactIds };
}
