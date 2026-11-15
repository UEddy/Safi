import { currentKeyVersion } from '../crypto/hash.js';
// Vendor / payee registry storage (SPEC.md 7). Writes here are called only from Safi services.
export const OWNER = Object.freeze({ VENDOR: 'VENDOR', EMPLOYEE: 'EMPLOYEE' });
export const PAYEE_STATUS = Object.freeze({ ACTIVE: 'ACTIVE', HOLD: 'HOLD', DORMANT: 'DORMANT', PENDING: 'PENDING' });
export const ACCOUNT_STATUS = Object.freeze({ VERIFIED: 'VERIFIED', PENDING: 'PENDING', RETIRED: 'RETIRED' });
// REQUESTED: a value taken from a request. Stored for the decision, never offered for a callback.
export const CONTACT_STATUS = Object.freeze({ ACTIVE: 'ACTIVE', PENDING: 'PENDING', REQUESTED: 'REQUESTED', RETIRED: 'RETIRED' });

export async function getRegistryVersion(db) {
  const rows = await db.query('SELECT registry_version FROM registry_meta WHERE id = 1');
  return Number(rows[0]?.registry_version ?? 0);
}

export async function bumpRegistryVersion(db) {
  await db.exec('UPDATE registry_meta SET registry_version = registry_version + 1 WHERE id = 1');
  return getRegistryVersion(db);
}

export async function insertVendor(db, v) {
  await db.exec(
    'INSERT INTO vendors (vendor_id, legal_name, country, status, last_paid_at, created_at, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [v.vendorId, v.legalName, v.country, v.status, v.lastPaidAt ?? null, v.createdAt, v.isDemo ? 1 : 0]
  );
}

export async function insertEmployeePayee(db, p) {
  await db.exec(
    'INSERT INTO employees_payees (payee_id, account_id, display_name, status, created_at) VALUES (?, ?, ?, ?, ?)',
    [p.payeeId, p.accountId, p.displayName ?? null, p.status, p.createdAt]
  );
}

export async function getPayee(db, ownerType, ownerId) {
  if (ownerType === OWNER.VENDOR) {
    const rows = await db.query('SELECT vendor_id, legal_name, country, status, status_before_hold, last_paid_at, created_at, is_demo FROM vendors WHERE vendor_id = ?', [ownerId]);
    return rows[0] ? { ownerType, ownerId, ...rows[0] } : null;
  }
  if (ownerType === OWNER.EMPLOYEE) {
    const rows = await db.query('SELECT payee_id, account_id, display_name, status, status_before_hold, created_at FROM employees_payees WHERE payee_id = ?', [ownerId]);
    return rows[0] ? { ownerType, ownerId, ...rows[0] } : null;
  }
  return null;
}

export const listVendors = (db) =>
  db.query('SELECT vendor_id, legal_name, country, status, status_before_hold, last_paid_at, created_at, is_demo FROM vendors ORDER BY vendor_id');

const payeeTable = (ownerType) => {
  if (ownerType === OWNER.VENDOR) return { table: 'vendors', key: 'vendor_id' };
  if (ownerType === OWNER.EMPLOYEE) return { table: 'employees_payees', key: 'payee_id' };
  throw new Error(`Unknown owner type ${ownerType}`);
};

export async function setPayeeStatus(db, ownerType, ownerId, status, statusBeforeHold) {
  const { table, key } = payeeTable(ownerType);
  await db.exec(`UPDATE ${table} SET status = ?, status_before_hold = ? WHERE ${key} = ?`, [status, statusBeforeHold ?? null, ownerId]);
}

export async function insertAccount(db, a) {
  if (!Number.isInteger(a.hashKeyVersion)) throw new Error('insertAccount: hashKeyVersion is required');
  await db.exec(
    `INSERT INTO accounts (account_version_id, owner_type, owner_id, scheme, account_hash, account_masked, bank_code,
      bank_country, status, verified_case_id, verified_at, created_at, hash_key_version) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [a.accountVersionId, a.ownerType, a.ownerId, a.scheme, a.accountHash, a.accountMasked, a.bankCode ?? null,
      a.bankCountry ?? null, a.status, a.verifiedCaseId ?? null, a.verifiedAt ?? null, a.createdAt, a.hashKeyVersion]
  );
}

export const verifiedAccounts = (db, ownerType, ownerId) =>
  db.query(
    `SELECT account_version_id, owner_type, owner_id, scheme, account_hash, account_masked, bank_code, bank_country,
      status, verified_case_id, verified_at, hash_key_version FROM accounts WHERE owner_type = ? AND owner_id = ? AND status = ?`,
    [ownerType, ownerId, ACCOUNT_STATUS.VERIFIED]
  );

export const ownersOfAccountHash = (db, accountHash) =>
  db.query('SELECT DISTINCT owner_type, owner_id FROM accounts WHERE account_hash = ? AND status = ?', [accountHash, ACCOUNT_STATUS.VERIFIED]);

export async function retireVerifiedAccounts(db, ownerType, ownerId) {
  await db.exec('UPDATE accounts SET status = ? WHERE owner_type = ? AND owner_id = ? AND status = ?',
    [ACCOUNT_STATUS.RETIRED, ownerType, ownerId, ACCOUNT_STATUS.VERIFIED]);
}

export async function insertContact(db, c) {
  await db.exec(
    `INSERT INTO contacts (contact_id, owner_type, owner_id, kind, value_display, value_masked, value_hash, on_file_since,
      status, source_case_id, hash_key_version) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [c.contactId, c.ownerType, c.ownerId, c.kind, c.valueDisplay, c.valueMasked, c.valueHash, c.onFileSince, c.status, c.sourceCaseId ?? null, c.hashKeyVersion ?? currentKeyVersion()]
  );
}

// value_display is never selected here. The only reader is src/reveal/contactReveal.js
// (callback screen, assigned verifier, ledgered). contact-reveal.test.js enforces this.
const CONTACT_COLS = 'contact_id, owner_type, owner_id, kind, value_masked, value_hash, on_file_since, status, source_case_id';

export const listContacts = (db, ownerType, ownerId) =>
  db.query(`SELECT ${CONTACT_COLS} FROM contacts WHERE owner_type = ? AND owner_id = ? ORDER BY on_file_since ASC`, [ownerType, ownerId]);

export async function getContact(db, contactId) {
  const rows = await db.query(`SELECT ${CONTACT_COLS} FROM contacts WHERE contact_id = ?`, [contactId]);
  return rows[0] ?? null;
}

export const requestedContactsForCase = (db, caseId) =>
  db.query(`SELECT ${CONTACT_COLS} FROM contacts WHERE source_case_id = ? AND status = ?`, [caseId, CONTACT_STATUS.REQUESTED]);

export async function setContactStatus(db, contactId, from, to, onFileSince) {
  const res = onFileSince == null
    ? await db.exec('UPDATE contacts SET status = ? WHERE contact_id = ? AND status = ?', [to, contactId, from])
    : await db.exec('UPDATE contacts SET status = ?, on_file_since = ? WHERE contact_id = ? AND status = ?', [to, onFileSince, contactId, from]);
  return res.affectedRows;
}
