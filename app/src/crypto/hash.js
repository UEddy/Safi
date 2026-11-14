import { createHash } from 'node:crypto';

export const sha256Hex = (text) => createHash('sha256').update(String(text), 'utf8').digest('hex');

// Deterministic JSON: sorted keys, undefined becomes null. Used for every hash we persist.
export function canonicalJson(value) {
  if (value === undefined || value === null) return 'null';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('canonicalJson: non-finite number');
    return JSON.stringify(value);
  }
  if (typeof value === 'bigint') return JSON.stringify(value.toString());
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
}

// The salt is a Forge encrypted variable (SAFI_HASH_SALT). Fail closed if it is missing.
export function getSalt(env = process.env) {
  const salt = env.SAFI_HASH_SALT;
  if (!salt || salt.length < 32) throw new Error('SAFI_HASH_SALT is not configured');
  return salt;
}

export const saltedHash = (value, salt = getSalt()) => sha256Hex(`${salt}:${value}`);

export function maskTail(value, keep = 4) {
  const v = String(value ?? '');
  if (v.length <= keep) return '*'.repeat(v.length);
  return `****${v.slice(-keep)}`;
}

export const ACCOUNT_SCHEMES = Object.freeze(['IBAN', 'NUBAN', 'US_ABA', 'UK_SORT']);

// SPEC.md 2.3: uppercase, spaces and hyphens removed; bank code digits only.
// Checksum validation (IBAN mod-97, NUBAN check digit) is the Nov 22 parser milestone.
export function normalizeAccount({ scheme, account, bankCode }) {
  const s = String(scheme ?? '').trim().toUpperCase();
  if (!ACCOUNT_SCHEMES.includes(s)) throw new Error(`Unknown account scheme: ${scheme}`);
  const acct = String(account ?? '').toUpperCase().replace(/[\s-]/g, '');
  if (!acct) throw new Error('Account is empty');
  const code = bankCode == null ? '' : String(bankCode).replace(/\D/g, '');
  if (s !== 'IBAN' && !code) throw new Error(`${s} needs a bank code`);
  return { scheme: s, account: acct, bankCode: code };
}

export const accountKey = (n) => `${n.scheme}|${n.bankCode}|${n.account}`;

export function hashAccount(raw, salt = getSalt()) {
  const n = normalizeAccount(raw);
  return { ...n, accountHash: saltedHash(accountKey(n), salt), accountMasked: maskTail(n.account) };
}

export const normalizeContact = (kind, value) =>
  kind === 'EMAIL' ? String(value).trim().toLowerCase() : String(value).replace(/[^\d+]/g, '');
