import { createHash, createHmac } from 'node:crypto';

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

// Keyed hashing with key versions (SPEC.md 7, THREAT-MODEL.md F3 and 6.4 option 1).
//   version 0: legacy SHA-256 of "salt:value" (rows written before HMAC; still matched, never written)
//   version 1: HMAC-SHA-256 keyed with SAFI_HASH_SALT
//   version n >= 2: HMAC-SHA-256 keyed with SAFI_HASH_KEY_<n>
// SAFI_HASH_KEY_VERSION picks the version new hashes use (default 1). Every stored hash keeps its version,
// so rotation never breaks matching: old rows match under their own key until they are re-verified.
export const LEGACY_KEY_VERSION = 0;

export function currentKeyVersion(env = process.env) {
  const v = Number(env.SAFI_HASH_KEY_VERSION ?? 1);
  if (!Number.isInteger(v) || v < 1) throw new Error('SAFI_HASH_KEY_VERSION must be a whole number of at least 1');
  return v;
}

function keyFor(version, env) {
  if (version === 0 || version === 1) return getSalt(env);
  const k = env[`SAFI_HASH_KEY_${version}`];
  if (!k || k.length < 32) throw new Error(`SAFI_HASH_KEY_${version} is not configured`);
  return k;
}

export function keyedHash(value, version = currentKeyVersion(), env = process.env) {
  const v = Number(version);
  if (v === LEGACY_KEY_VERSION) return sha256Hex(`${getSalt(env)}:${value}`);
  return createHmac('sha256', keyFor(v, env)).update(String(value), 'utf8').digest('hex');
}

/** Every version a stored row may use: 0, 1 and any configured later version up to the current one. */
export function keyVersionsInUse(env = process.env) {
  const cur = currentKeyVersion(env);
  const out = [0, 1];
  for (let v = 2; v <= cur; v++) if (env[`SAFI_HASH_KEY_${v}`]) out.push(v);
  return out;
}

export const hashUnderAllVersions = (value, env = process.env) => Object.fromEntries(keyVersionsInUse(env).map((v) => [v, keyedHash(value, v, env)]));

/** Does a stored hash (with its version; NULL means legacy) match a value hashed under every version? */
export const matchesStored = (hashes, storedHash, storedVersion) => Boolean(storedHash) && hashes?.[Number(storedVersion ?? LEGACY_KEY_VERSION)] === storedHash;

// Kept for callers that only need "the hash we write now": the current version.
export const saltedHash = (value) => keyedHash(value);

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

export function hashAccount(raw, env = process.env) {
  const n = normalizeAccount(raw);
  const version = currentKeyVersion(env);
  const accountHashes = hashUnderAllVersions(accountKey(n), env);
  return { ...n, accountHash: accountHashes[version], hashKeyVersion: version, accountHashes, accountMasked: maskTail(n.account) };
}

export const normalizeContact = (kind, value) =>
  kind === 'EMAIL' ? String(value).trim().toLowerCase() : String(value).replace(/[^\d+]/g, '');
