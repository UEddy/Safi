// is_safe_to_pay decision (SPEC.md 6.2). Pure and read-only: answers match / no match and
// never returns the verified account number.
import { CONFIG, DAY_MS } from '../config.js';

// accountHashes ({ version: hash }) matches each stored account under its own key version (SPEC.md 7).
export function isSafeToPay({ vendor, verifiedAccounts, accountHash, accountHashes = null, registryVersion, now, paidAccountHashes = new Set(), frozen = false }) {
  const base = { registry_version: registryVersion, checked_at: now };
  // Kill switch (SPEC.md 6.7): while releases are frozen, nothing is safe to pay.
  if (frozen) return { ...base, decision: 'DO_NOT_PAY', reason_code: 'FROZEN', verified_at: null, sentence: 'Safi has frozen all releases while an alarm is investigated. Do not pay.' };
  if (!vendor) return { ...base, decision: 'UNKNOWN_VENDOR', reason_code: 'UNKNOWN', verified_at: null, sentence: 'This vendor is not in the registry. Do not pay.' };
  if (vendor.status === 'HOLD') return { ...base, decision: 'DO_NOT_PAY', reason_code: 'ON_HOLD', verified_at: null, sentence: 'This payee is on hold while a change is verified. Do not pay.' };
  if (vendor.status === 'PENDING') return { ...base, decision: 'DO_NOT_PAY', reason_code: 'PENDING_VERIFICATION', verified_at: null, sentence: 'This payee is not verified yet. Do not pay.' };
  // B8 (THREAT-MODEL.md A14): never PAY a payee that is not ACTIVE, whatever the account.
  if (vendor.status !== 'ACTIVE') return { ...base, decision: 'DO_NOT_PAY', reason_code: 'NOT_ACTIVE', verified_at: null, sentence: `This payee is ${String(vendor.status).toLowerCase()}, not active. It needs a reactivation case before it can be paid.` };
  const hashOf = (a) => (accountHashes ? accountHashes[Number(a.hash_key_version ?? a.key_version ?? 0)] : accountHash);
  const match = verifiedAccounts.find((a) => Boolean(a.account_hash) && hashOf(a) === a.account_hash);
  if (!match) return { ...base, decision: 'DO_NOT_PAY', reason_code: 'ACCOUNT_MISMATCH', verified_at: null, sentence: 'This account does not match the verified record. Do not pay.' };
  const verifiedAt = Number(match.verified_at);
  const mine = accountHashes ? Object.values(accountHashes) : [accountHash];
  if (verifiedAt > now - CONFIG.firstPaymentWatchDays * DAY_MS && !mine.some((h) => paidAccountHashes.has(h))) {
    return { ...base, decision: 'DO_NOT_PAY', reason_code: 'FIRST_PAYMENT_WATCH', verified_at: verifiedAt, sentence: 'First payment to a newly verified account needs an extra confirmation in Safi.' };
  }
  return { ...base, decision: 'PAY', reason_code: 'VERIFIED_MATCH', verified_at: verifiedAt, sentence: 'The account matches the verified record.' };
}
