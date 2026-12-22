// Tamper drill (tamper drill design option B; Eddy GO 2026-11-16, built 2026-11-17). Demo mode only.
// A real admin presses "Run tamper drill": Safi copies one demo case's ledger into the drill tables with a fresh
// anchor, checks the copy (it must verify), edits one row of the copy, checks it again with the real verifyAnchor,
// and on failure takes Safi's real response (onIntegrityFailure: the LEDGER_INTEGRITY_FAILED alarm and the
// automatic freeze, both tagged as a drill). Safi's real ledger is only ever appended to; the copy is emptied in a
// finally block, so there is nothing to restore. Two admins unfreeze, as always (freeze.js demo admin rule).
// This file is the only one that writes the drill tables, and the only UPDATE in Safi's code (on drill_ledger).
import { randomUUID } from 'node:crypto';
import { appendLedger, appendIntent, anchorHash } from '../ledger/append.js';
import { readLedger } from '../ledger/read.js';
import { GENESIS_HASH } from '../ledger/chain.js';
import { verifyAnchor } from '../ledger/anchor.js';
import { KINDS } from '../actor/resolve.js';
import { CONTROLS_CASE, isFrozen, onIntegrityFailure } from './freeze.js';
import { getControl, setControl } from './store.js';
import { demoWindow } from './demoWindow.js';

const fail = (code, message) => Object.assign(new Error(message), { code });
export const DRILL_TABLES = Object.freeze({ ledger: 'drill_ledger', anchorLog: 'drill_anchor_log', anchorMeta: 'drill_anchor_meta', caseHeads: 'drill_case_heads' });
export const DRILL_MIN_GAP_MS = 10 * 60 * 1000;
export const DRILL_EDIT = 'Edited by the tamper drill';
const COLS = 'case_id, seq, ts, actor_kind, human_account_id, agent_id, display_name_at_time, action, field, old_value, new_value, reason, evidence_ref, meaning, record_hash, prev_hash, hash';

async function clearDrillTables(db) {
  for (const n of Object.values(DRILL_TABLES)) await db.exec(`DELETE FROM ${n}`);
}

/** The demo case to copy: the one with the most ledger rows (at least 3). Never a non-demo case. */
export async function pickSample(db) {
  const rows = await db.query('SELECT c.case_id AS case_id, COUNT(*) AS n FROM cases c JOIN ledger l ON l.case_id = c.case_id WHERE c.is_demo = 1 GROUP BY c.case_id ORDER BY n DESC, c.case_id ASC');
  const best = rows.find((r) => Number(r.n) >= 3);
  return best ? best.case_id : null;
}

async function copySample(db, caseId) {
  const rows = await db.query(`SELECT ${COLS} FROM ledger WHERE case_id = ? ORDER BY seq ASC`, [caseId]);
  let prev = GENESIS_HASH;
  let counter = 0;
  for (const r of rows) {
    await db.exec(`INSERT INTO drill_ledger (${COLS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [r.case_id, r.seq, r.ts, r.actor_kind, r.human_account_id, r.agent_id, r.display_name_at_time, r.action, r.field, r.old_value, r.new_value, r.reason, r.evidence_ref, r.meaning, r.record_hash, r.prev_hash, r.hash]);
    counter += 1;
    const a = anchorHash({ counter, caseId: r.case_id, seq: Number(r.seq), rowHash: r.hash, prevAnchorHash: prev });
    await db.exec('INSERT INTO drill_anchor_log (counter, case_id, seq, row_hash, prev_anchor_hash, anchor_hash, ts) VALUES (?, ?, ?, ?, ?, ?, ?)', [counter, r.case_id, r.seq, r.hash, prev, a, r.ts]);
    prev = a;
  }
  const last = rows.at(-1);
  await db.exec('INSERT INTO drill_anchor_meta (id, counter, head_hash) VALUES (1, ?, ?)', [counter, prev]);
  await db.exec('INSERT INTO drill_case_heads (case_id, head_seq, head_hash, first_counter, last_counter) VALUES (?, ?, ?, ?, ?)', [caseId, last.seq, last.hash, 1, counter]);
  return rows;
}

/**
 * Run the drill. actor: a real Jira admin (isAdmin). Returns { drillId, sampleCaseId, editedSeq, problems, frozen }.
 * Refusals: ADMIN_ONLY, REASON_REQUIRED, DEMO_MODE_OFF, ALREADY_FROZEN, NO_SAMPLE, DRILL_TOO_SOON, DRILL_BASELINE_FAILED.
 */
export async function runTamperDrill(db, actor, { reason, now = Date.now(), isAdmin = false, newId = randomUUID } = {}) {
  if (actor?.kind !== KINDS.HUMAN || !actor.humanAccountId || !isAdmin) throw fail('ADMIN_ONLY', 'Only a Jira admin can run the tamper drill.');
  if (!String(reason ?? '').trim()) throw fail('REASON_REQUIRED', 'Say why you are running the drill.');
  if (!(await demoWindow(db)).on) throw fail('DEMO_MODE_OFF', 'The tamper drill runs only in demo mode, never on real data.');
  if (await isFrozen(db)) throw fail('ALREADY_FROZEN', 'Releases are already frozen. Unfreeze first, then run the drill.');
  const lastAt = Number((await getControl(db, 'tamper_drill_last'))?.value ?? 0);
  if (lastAt && now - lastAt < DRILL_MIN_GAP_MS) throw fail('DRILL_TOO_SOON', 'One tamper drill every 10 minutes.');
  const sampleCaseId = await pickSample(db);
  if (!sampleCaseId) throw fail('NO_SAMPLE', 'No demo case to copy. Set up the judge demo first.');

  const drillId = newId();
  await appendIntent(db, CONTROLS_CASE, actor, 'RUN_TAMPER_DRILL', { drillId }, { now });
  await appendLedger(db, CONTROLS_CASE, { actor, action: 'DRILL_STARTED', reason, evidenceRef: { drillId, sampleCaseId, tables: 'drill_*' } }, { now });
  await setControl(db, 'tamper_drill_last', String(now), now);
  try {
    await clearDrillTables(db);
    const rows = await copySample(db, sampleCaseId);
    const baseline = await verifyAnchor(db, DRILL_TABLES);
    if (!baseline.ok) {
      await appendLedger(db, CONTROLS_CASE, { actor, action: 'DRILL_BASELINE_FAILED', reason: baseline.message, evidenceRef: { drillId } }, { now });
      throw fail('DRILL_BASELINE_FAILED', 'The copy did not verify before the edit, so the drill stopped and froze nothing.');
    }
    const edited = rows[Math.floor(rows.length / 2)];
    await db.exec('UPDATE drill_ledger SET reason = ? WHERE case_id = ? AND seq = ?', [DRILL_EDIT, sampleCaseId, edited.seq]);
    await appendLedger(db, CONTROLS_CASE, { actor, action: 'DRILL_TAMPERED', reason: `Changed the reason of entry ${edited.seq} in the drill copy of a demo case`, evidenceRef: { drillId, seq: Number(edited.seq), field: 'reason' } }, { now });
    const check = await verifyAnchor(db, DRILL_TABLES);
    const codes = [...new Set(check.problems.map((p) => p.code))];
    if (check.ok) {
      await appendLedger(db, CONTROLS_CASE, { actor, action: 'DRILL_CHECK_PASSED', reason: 'The check did not catch the edit', evidenceRef: { drillId } }, { now });
      return { drillId, sampleCaseId, editedSeq: Number(edited.seq), problems: [], frozen: await isFrozen(db) };
    }
    await appendLedger(db, CONTROLS_CASE, { actor, action: 'DRILL_CHECK_FAILED', reason: check.message, evidenceRef: { drillId, codes } }, { now });
    await onIntegrityFailure(db, `the ledger check caught an edited entry in the drill copy (${codes.join(', ')}). Safi's real ledger was not changed.`, { now, drillId });
    return { drillId, sampleCaseId, editedSeq: Number(edited.seq), problems: codes, frozen: true };
  } finally {
    await clearDrillTables(db);
    await appendLedger(db, CONTROLS_CASE, { actor, action: 'DRILL_FINISHED', reason: 'Drill copy emptied', evidenceRef: { drillId } }, { now });
  }
}

/** For the admin page: the last drill, from the controls ledger. */
export async function lastDrill(db) {
  const rows = await readLedger(db, CONTROLS_CASE);
  const s = rows.filter((r) => r.action === 'DRILL_STARTED').at(-1);
  if (!s) return null;
  const id = JSON.parse(s.evidence_ref ?? '{}').drillId;
  const mine = rows.filter((r) => { try { return JSON.parse(r.evidence_ref ?? '{}').drillId === id; } catch { return false; } });
  return { drillId: id, at: Number(s.ts), caught: mine.some((r) => r.action === 'DRILL_CHECK_FAILED'), froze: mine.some((r) => r.action === 'FREEZE_ENGAGED') };
}
