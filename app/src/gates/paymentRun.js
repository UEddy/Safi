// Payment-run gates (SPEC.md 2.3). Pure: lines arrive parsed and hashed; the CSV parser
// and checksum validation are the Nov 22 milestone.
// line: { payment_id, vendor_id, account_hash }
// registry: { vendors: Map<vendorId, {status}>, verified: Map<vendorId, [{account_version_id, account_hash, verified_at}]>,
//             owners: Map<account_hash, Set<vendorId>> }
import { KINDS, accountableHuman } from '../actor/resolve.js';
import { isIssuedDemoPerson } from '../actor/demoPeople.js';
import { CONFIG, DAY_MS } from '../config.js';

export const BLOCKS = Object.freeze({
  B1: 'B1_FILE_CHANGED',
  B2: 'B2_SNAPSHOT_MISMATCH',
  B3: 'B3_REGISTRY_MISMATCH',
  B4: 'B4_PAYEE_ON_HOLD',
  B5: 'B5_UNKNOWN_VENDOR',
  B6: 'B6_SPLIT_VENDOR_ACCOUNT',
  B7: 'B7_FIRST_PAYMENT_UNCONFIRMED',
  B8: 'B8_PAYEE_NOT_ACTIVE', // THREAT-MODEL.md A14: DORMANT or PENDING payees need a reactivation or onboarding case first
  NOT_HUMAN: 'APPROVER_NOT_HUMAN',
  SELF_APPROVAL: 'APPROVER_IS_CREATOR',
  DUPLICATE_PAYMENT_ID: 'DUPLICATE_PAYMENT_ID'
});

// Key versioning (SPEC.md 7): a line carries its account hash under every key version in use (hashes),
// and matches a stored account only under that account's own version. Lines without hashes (pure tests)
// fall back to account_hash.
const hashFor = (line, version) => (line.hashes ? line.hashes[Number(version ?? 0)] : line.account_hash);
const matches = (line, acct) => Boolean(acct?.account_hash) && hashFor(line, acct.key_version ?? acct.hash_key_version) === acct.account_hash;
const allHashes = (line) => (line.hashes ? Object.values(line.hashes) : [line.account_hash]);

const block = (code, line, detail) => ({ code, paymentId: line?.payment_id ?? null, vendorId: line?.vendor_id ?? null, detail });

function registryBlocks(lines, registry) {
  const out = [];
  const seen = new Set();
  const accountVendors = new Map(); // within the file
  for (const line of lines) {
    if (seen.has(line.payment_id)) out.push(block(BLOCKS.DUPLICATE_PAYMENT_ID, line, 'payment_id repeats in the file'));
    seen.add(line.payment_id);
    const vendor = registry.vendors.get(line.vendor_id);
    if (!vendor) { out.push(block(BLOCKS.B5, line, 'vendor_id is not in the registry')); continue; }
    if (vendor.status === 'HOLD') out.push(block(BLOCKS.B4, line, 'payee is on HOLD'));
    else if (vendor.status !== 'ACTIVE') out.push(block(BLOCKS.B8, line, `payee is ${String(vendor.status).toLowerCase()}, not active`));
    const verified = registry.verified.get(line.vendor_id) ?? [];
    if (!verified.some((a) => matches(line, a))) out.push(block(BLOCKS.B3, line, 'account differs from the current verified registry'));
    if (!accountVendors.has(line.account_hash)) accountVendors.set(line.account_hash, new Set());
    accountVendors.get(line.account_hash).add(line.vendor_id);
  }
  // B6: one account under two or more vendor IDs, in the file or in the registry.
  for (const line of lines) {
    const vendorsForAccount = new Set([...(accountVendors.get(line.account_hash) ?? []), ...allHashes(line).flatMap((h) => [...(registry.owners.get(h) ?? [])])]);
    if (vendorsForAccount.size > 1) out.push(block(BLOCKS.B6, line, `account appears under ${[...vendorsForAccount].sort().join(', ')}`));
  }
  return out;
}

/** Draft -> Approved. Returns { ok, blocks, snapshot } where snapshot is stored as payment_run_lines. */
export function checkApprove({ approver, creatorAccountId, fileHash, lines, registry, registryVersion }) {
  const blocks = [];
  if (approver?.kind !== KINDS.HUMAN && !isIssuedDemoPerson(approver)) blocks.push(block(BLOCKS.NOT_HUMAN, null, `approver is ${approver?.kind ?? 'UNKNOWN'}`));
  else if (accountableHuman(approver) === creatorAccountId) blocks.push(block(BLOCKS.SELF_APPROVAL, null, 'the run creator cannot approve it'));
  blocks.push(...registryBlocks(lines, registry));
  const snapshot = lines.map((line) => {
    const match = (registry.verified.get(line.vendor_id) ?? []).find((a) => matches(line, a)) ?? null;
    return { payment_id: line.payment_id, vendor_id: line.vendor_id, account_hash_in_file: line.account_hash,
      verified_account_version_at_approval: match?.account_version_id ?? null, verified_account_hash_at_approval: match?.account_hash ?? null, hash_key_version: match ? Number(match.key_version ?? match.hash_key_version ?? 0) : null };
  });
  return { ok: blocks.length === 0, blocks, snapshot, approvedFileHash: fileHash, registryVersionAtApproval: registryVersion };
}

/**
 * Approved -> Released, rules B1 to B7.
 * firstPayment: { confirmations: Set<payment_id>, paidAccountHashes: Set<account_hash> }
 */
export function checkRelease({ fileHash, approvedFileHash, lines, snapshot, registry, now, firstPayment = {} }) {
  const blocks = [];
  if (!approvedFileHash || fileHash !== approvedFileHash) blocks.push(block(BLOCKS.B1, null, 'file hash differs from the approved file'));
  const snap = new Map((snapshot ?? []).map((s) => [s.payment_id, s]));
  for (const line of lines) {
    const s = snap.get(line.payment_id);
    if (!s || !s.verified_account_hash_at_approval || hashFor(line, s.hash_key_version) !== s.verified_account_hash_at_approval) {
      blocks.push(block(BLOCKS.B2, line, s ? 'account differs from the approval snapshot' : 'line was not in the approved file'));
    }
  }
  blocks.push(...registryBlocks(lines, registry));
  const confirmations = firstPayment.confirmations ?? new Set();
  const paid = firstPayment.paidAccountHashes ?? new Set();
  for (const line of lines) {
    const acct = (registry.verified.get(line.vendor_id) ?? []).find((a) => matches(line, a));
    const inWatch = acct && Number(acct.verified_at) > now - CONFIG.firstPaymentWatchDays * DAY_MS && !allHashes(line).some((h) => paid.has(h));
    if (inWatch && !confirmations.has(line.payment_id)) blocks.push(block(BLOCKS.B7, line, 'first payment to a newly verified account needs an extra confirmation'));
  }
  return { ok: blocks.length === 0, blocks };
}

// "Hide release while blocked" (jira:workflowCondition): cosmetic, same answer as the gate.
export const showReleaseTransition = (releaseInput) => checkRelease(releaseInput).ok;

export function formatBlocks(blocks) {
  return blocks.map((b) => `${b.code}${b.paymentId ? ` line ${b.paymentId}` : ''}${b.vendorId ? ` (${b.vendorId})` : ''}: ${b.detail}`).join('\n');
}
