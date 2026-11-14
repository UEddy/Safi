// is_safe_to_pay decision (SPEC.md 6.2). Pure and read-only: answers match / no match and
// never returns the verified account number.
import { CONFIG, DAY_MS } from '../config.js';

export function isSafeToPay({ vendor, verifiedAccounts, accountHash, registryVersion, now, paidAccountHashes = new Set() }) {
  const base = { registry_version: registryVersion, checked_at: now };
  if (!vendor) return { ...base, decision: 'UNKNOWN_VENDOR', reason_code: 'UNKNOWN', verified_at: null, sentence: 'This vendor is not in the registry. Do not pay.' };
  if (vendor.status === 'HOLD') return { ...base, decision: 'DO_NOT_PAY', reason_code: 'ON_HOLD', verified_at: null, sentence: 'This payee is on hold while a change is verified. Do not pay.' };
  if (vendor.status === 'PENDING') return { ...base, decision: 'DO_NOT_PAY', reason_code: 'PENDING_VERIFICATION', verified_at: null, sentence: 'This payee is not verified yet. Do not pay.' };
  const match = verifiedAccounts.find((a) => a.account_hash === accountHash);
  if (!match) return { ...base, decision: 'DO_NOT_PAY', reason_code: 'ACCOUNT_MISMATCH', verified_at: null, sentence: 'This account does not match the verified record. Do not pay.' };
  const verifiedAt = Number(match.verified_at);
  if (verifiedAt > now - CONFIG.firstPaymentWatchDays * DAY_MS && !paidAccountHashes.has(accountHash)) {
    return { ...base, decision: 'DO_NOT_PAY', reason_code: 'FIRST_PAYMENT_WATCH', verified_at: verifiedAt, sentence: 'First payment to a newly verified account needs an extra confirmation in Safi.' };
  }
  return { ...base, decision: 'PAY', reason_code: 'VERIFIED_MATCH', verified_at: verifiedAt, sentence: 'The account matches the verified record.' };
}
