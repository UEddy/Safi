// Hash chain for the attribution ledger (SPEC.md 5). Pure functions, no storage.
import { canonicalJson, sha256Hex } from '../crypto/hash.js';
import { KINDS } from '../actor/resolve.js';

export const GENESIS_HASH = '0'.repeat(64);

// Columns covered by the row hash, in a fixed order. `id` is storage-only.
export const HASHED_FIELDS = Object.freeze([
  'case_id', 'seq', 'ts', 'actor_kind', 'human_account_id', 'agent_id', 'display_name_at_time',
  'action', 'field', 'old_value', 'new_value', 'reason', 'evidence_ref', 'meaning', 'record_hash', 'prev_hash'
]);

const HUMAN_KINDS = new Set([KINDS.HUMAN, KINDS.AGENT_FOR, KINDS.DEMO_PERSON]);

export function normalizeRow(row) {
  const out = {};
  for (const f of HASHED_FIELDS) {
    const v = row[f];
    out[f] = v === undefined || v === null ? null : f === 'seq' || f === 'ts' ? Number(v) : String(v);
  }
  return out;
}

export const computeRowHash = (row) => sha256Hex(canonicalJson(normalizeRow(row)));

// Build the next row from the previous one (or null) and an entry.
export function buildNextRow(prev, caseId, entry, now) {
  if (!entry?.action) throw new Error('Ledger entry needs an action');
  const a = entry.actor;
  if (!a?.kind) throw new Error('Ledger entry needs a resolved actor');
  if (HUMAN_KINDS.has(a.kind) && !String(entry.reason ?? '').trim()) {
    throw new Error(`Ledger entry ${entry.action} by a human needs a reason`);
  }
  const row = {
    case_id: caseId,
    seq: prev ? Number(prev.seq) + 1 : 1,
    ts: now,
    actor_kind: a.kind,
    human_account_id: a.kind === KINDS.SYSTEM ? null : a.humanAccountId ?? null,
    agent_id: a.agentId ?? null,
    display_name_at_time: a.displayName ?? null,
    action: entry.action,
    field: entry.field ?? null,
    old_value: entry.oldValue ?? null,
    new_value: entry.newValue ?? null,
    reason: entry.reason ?? null,
    evidence_ref: entry.evidenceRef == null ? null : typeof entry.evidenceRef === 'string' ? entry.evidenceRef : canonicalJson(entry.evidenceRef),
    meaning: entry.meaning ?? null,
    record_hash: entry.recordHash ?? null,
    prev_hash: prev ? prev.hash : GENESIS_HASH
  };
  const normalized = normalizeRow(row);
  return { ...normalized, hash: computeRowHash(normalized) };
}

// Recompute every hash. Returns the first broken row, if any.
export function verifyChain(rows) {
  const sorted = [...rows].sort((x, y) => Number(x.seq) - Number(y.seq));
  let prevHash = GENESIS_HASH;
  for (let i = 0; i < sorted.length; i++) {
    const r = sorted[i];
    if (Number(r.seq) !== i + 1) return { ok: false, count: sorted.length, brokenSeq: i + 1, reason: 'missing or reordered row' };
    if (r.prev_hash !== prevHash) return { ok: false, count: sorted.length, brokenSeq: Number(r.seq), reason: 'prev_hash does not match the previous row' };
    if (computeRowHash(r) !== r.hash) return { ok: false, count: sorted.length, brokenSeq: Number(r.seq), reason: 'row content does not match its hash' };
    prevHash = r.hash;
  }
  return { ok: true, count: sorted.length, message: `Ledger intact (${sorted.length} entries)` };
}
