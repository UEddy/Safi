// Read-only ledger queries.
import { verifyChain } from './chain.js';

const COLS = `id, case_id, seq, ts, actor_kind, human_account_id, agent_id, display_name_at_time, action, field,
  old_value, new_value, reason, evidence_ref, meaning, record_hash, prev_hash, hash`;

export async function latestRow(db, caseId) {
  const rows = await db.query(`SELECT ${COLS} FROM ledger WHERE case_id = ? ORDER BY seq DESC LIMIT 1`, [caseId]);
  return rows[0] ?? null;
}

// G3 (Eddy, 2026-11-20): the latest row of one action, by the (case_id, action) index, one row back. For screens that
// show only the latest entry. Verify ledger and the hourly check still read every row (readLedger, verifyCaseChain).
export async function latestOfAction(db, caseId, action) {
  const rows = await db.query(`SELECT ${COLS} FROM ledger WHERE case_id = ? AND action = ? ORDER BY seq DESC LIMIT 1`, [caseId, action]);
  return rows[0] ?? null;
}

export const readLedger = (db, caseId) =>
  db.query(`SELECT ${COLS} FROM ledger WHERE case_id = ? ORDER BY seq ASC`, [caseId]);

export async function hasAction(db, caseId, action) {
  const rows = await db.query('SELECT COUNT(*) AS n FROM ledger WHERE case_id = ? AND action = ?', [caseId, action]);
  return Number(rows[0]?.n ?? 0) > 0;
}

export async function verifyCaseChain(db, caseId) {
  return verifyChain(await readLedger(db, caseId));
}
