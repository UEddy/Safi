// The only module that writes to the ledger tables. ledger and anchor_log are insert-only;
// anchor_meta and case_heads are advanced only here. ledger-insert-only checks enforce this.
//
// Two layers:
//   1. Per-case chain (ledger): seq 1..n per case, each row hashing the previous row.
//   2. Global anchor (anchor_log + anchor_meta + case_heads): every appended row also gets the next
//      value of one monotonic counter across all cases, chained by anchor_hash. A deleted case
//      leaves a hole that verifyAnchor reports, because its anchor entries and head remain.
import { buildNextRow } from './chain.js';
import { latestRow } from './read.js';
import { canonicalJson, sha256Hex } from '../crypto/hash.js';
import { GENESIS_HASH } from './chain.js';

const INSERT_LEDGER = `INSERT INTO ledger (case_id, seq, ts, actor_kind, human_account_id, agent_id, display_name_at_time,
  action, field, old_value, new_value, reason, evidence_ref, meaning, record_hash, prev_hash, hash)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

// Review R8: ledger ids live in VARCHAR(64) columns (ledger, anchor_log, case_heads). TiDB refuses a longer
// value, so a longer id is refused here, with a clear code, before anything is written (fail closed).
export const MAX_LEDGER_ID = 64;
export function assertLedgerId(caseId) {
  if (typeof caseId !== 'string' || caseId.length === 0 || caseId.length > MAX_LEDGER_ID) {
    throw Object.assign(new Error(`Ledger id must be 1 to ${MAX_LEDGER_ID} characters; nothing was changed.`), { code: 'LEDGER_ID_TOO_LONG' });
  }
}

// A duplicate-key error, on Forge SQL (TiDB) or SQLite (tests). Browser session 2026-11-15: on Forge SQL the
// message is "Unknown SQL execution error", so the message alone never matched and the ledger retry never ran.
// @forge/sql 4.0.10 throws ForgeSQLAPIError { code, message, suggestion, context }, where context holds the rest of
// the response body (out/errors.js). The Forge SQL error handling page (VERIFIED 2026-11-15) says SQL_EXECUTION_ERROR
// carries details in `debug`, shaped { code, errno, sqlMessage, sqlState } (shown there for a parse error). So a
// duplicate is MySQL/TiDB errno 1062 (ER_DUP_ENTRY, SQLSTATE 23000 with "Duplicate entry"), read from
// context.debug, debug, or the error itself. Whether duplicate keys carry `debug` live is UNVERIFIED until the
// self-test passes on the demo site.
const DUP_ERRNO = 1062;
export function isDuplicate(e) {
  for (const d of [e?.context?.debug, e?.debug, e?.context, e]) {
    if (!d || typeof d !== 'object') continue;
    if (Number(d.errno) === DUP_ERRNO || d.code === 'ER_DUP_ENTRY') return true;
    if (typeof d.sqlMessage === 'string' && /duplicate entry/i.test(d.sqlMessage)) return true;
  }
  return /duplicate|unique/i.test(String(e?.message ?? e)); // SQLite in tests: "UNIQUE constraint failed"
}

/** What a database error says about itself, for the self-test: never values, only codes. */
export function describeDbError(e) {
  const d = e?.context?.debug ?? e?.debug ?? {};
  return [`code ${e?.code ?? 'none'}`, `errno ${d.errno ?? e?.errno ?? 'none'}`, `sqlState ${d.sqlState ?? 'none'}`, `debug ${e?.context?.debug ? 'in context' : e?.debug ? 'on error' : 'absent'}`, `context keys ${Object.keys(e?.context ?? {}).join('/') || 'none'}`].join(', ');
}

export const anchorHash = ({ counter, caseId, seq, rowHash, prevAnchorHash }) =>
  sha256Hex(canonicalJson({ counter: Number(counter), case_id: caseId, seq: Number(seq), row_hash: rowHash, prev_anchor_hash: prevAnchorHash }));

async function anchorRow(db, row, now, maxAttempts) {
  for (let attempt = 1; ; attempt++) {
    // The log, not anchor_meta, decides the next counter, so a crash between the two writes
    // cannot wedge later appends. anchor_meta only ever moves forward.
    const [last] = await db.query('SELECT counter, anchor_hash FROM anchor_log ORDER BY counter DESC LIMIT 1');
    const counter = Number(last?.counter ?? 0) + 1;
    const prevAnchorHash = last?.anchor_hash ?? GENESIS_HASH;
    const hash = anchorHash({ counter, caseId: row.case_id, seq: row.seq, rowHash: row.hash, prevAnchorHash });
    try {
      await db.exec('INSERT INTO anchor_log (counter, case_id, seq, row_hash, prev_anchor_hash, anchor_hash, ts) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [counter, row.case_id, row.seq, row.hash, prevAnchorHash, hash, now]);
    } catch (e) {
      if (!isDuplicate(e) || attempt >= maxAttempts) throw e;
      continue;
    }
    await db.exec('UPDATE anchor_meta SET counter = ?, head_hash = ? WHERE id = 1 AND counter < ?', [counter, hash, counter]);
    return counter;
  }
}

async function advanceHead(db, row, counter, maxAttempts) {
  for (let attempt = 1; ; attempt++) {
    const res = await db.exec('UPDATE case_heads SET head_seq = ?, head_hash = ?, last_counter = ? WHERE case_id = ? AND head_seq < ?',
      [row.seq, row.hash, counter, row.case_id, row.seq]);
    if (res.affectedRows === 1) return;
    const [head] = await db.query('SELECT head_seq FROM case_heads WHERE case_id = ?', [row.case_id]);
    if (head) return; // a later row already advanced the head
    try {
      await db.exec('INSERT INTO case_heads (case_id, head_seq, head_hash, first_counter, last_counter) VALUES (?, ?, ?, ?, ?)',
        [row.case_id, row.seq, row.hash, counter, counter]);
      return;
    } catch (e) {
      if (!isDuplicate(e) || attempt >= maxAttempts) throw e;
    }
  }
}

// entry: { actor, action, reason?, field?, oldValue?, newValue?, evidenceRef?, meaning?, recordHash? }
export async function appendLedger(db, caseId, entry, { now = Date.now(), maxAttempts = 8 } = {}) {
  assertLedgerId(caseId);
  let row;
  for (let attempt = 1; ; attempt++) {
    const prev = await latestRow(db, caseId);
    row = buildNextRow(prev, caseId, entry, now);
    try {
      await db.exec(INSERT_LEDGER, [
        row.case_id, row.seq, row.ts, row.actor_kind, row.human_account_id, row.agent_id, row.display_name_at_time,
        row.action, row.field, row.old_value, row.new_value, row.reason, row.evidence_ref, row.meaning,
        row.record_hash, row.prev_hash, row.hash
      ]);
      break;
    } catch (e) {
      // Another writer took this seq; re-read and chain onto its row.
      if (!isDuplicate(e) || attempt >= maxAttempts) throw e;
    }
  }
  const counter = await anchorRow(db, row, now, maxAttempts);
  await advanceHead(db, row, counter, maxAttempts);
  return { ...row, anchor_counter: counter };
}

// Backlog #6 (minimal): an intent row is written before any account, payee status, case state, role,
// approval or payment-run change. If it can't be written, the caller stops before changing anything.
// The completion row the caller writes afterwards closes it (SPEC.md 6.4, THREAT-MODEL.md H5).
export const INTENT_PREFIX = 'INTENT_';
export function appendIntent(db, caseId, actor, op, detail = {}, { now = Date.now() } = {}) {
  return appendLedger(db, caseId, { actor, action: `${INTENT_PREFIX}${op}`, reason: `Starting: ${op.toLowerCase().replaceAll('_', ' ')}`, evidenceRef: { op, ...detail } }, { now });
}
