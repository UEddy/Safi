// Whole-ledger verification against the global anchor. Read-only.
import { verifyChain, GENESIS_HASH } from './chain.js';
import { anchorHash } from './append.js';

const isCaseRecordId = (id) => /^[0-9a-f-]{36}$/.test(id); // case ledgers use the case UUID; others are prefixed

// The real ledger tables. The tamper drill passes its copies (src/controls/drill.js DRILL_TABLES); nothing else does.
export const LEDGER_TABLES = Object.freeze({ ledger: 'ledger', anchorLog: 'anchor_log', anchorMeta: 'anchor_meta', caseHeads: 'case_heads' });
const TABLE_NAME = /^(drill_)?(ledger|anchor_log|anchor_meta|case_heads)$/;

export async function verifyAnchor(db, tables = LEDGER_TABLES) {
  const T = { ...LEDGER_TABLES, ...tables };
  for (const n of Object.values(T)) if (!TABLE_NAME.test(n)) throw new Error(`Not a ledger table: ${n}`);
  const problems = [];
  const add = (code, caseId, seq, detail) => problems.push({ code, caseId: caseId ?? null, seq: seq ?? null, detail });

  const log = (await db.query(`SELECT counter, case_id, seq, row_hash, prev_anchor_hash, anchor_hash FROM ${T.anchorLog} ORDER BY counter ASC`))
    .map((r) => ({ ...r, counter: Number(r.counter), seq: Number(r.seq) }));
  const [meta] = await db.query(`SELECT counter, head_hash FROM ${T.anchorMeta} WHERE id = 1`);
  const metaCounter = Number(meta?.counter ?? 0);

  // 1. The anchor log is contiguous and chained.
  let prev = GENESIS_HASH;
  log.forEach((r, i) => {
    if (r.counter !== i + 1) add('ANCHOR_GAP', r.case_id, r.seq, `expected counter ${i + 1}, found ${r.counter}`);
    if (r.prev_anchor_hash !== prev) add('ANCHOR_CHAIN_BROKEN', r.case_id, r.seq, `at counter ${r.counter}`);
    if (anchorHash({ counter: r.counter, caseId: r.case_id, seq: r.seq, rowHash: r.row_hash, prevAnchorHash: r.prev_anchor_hash }) !== r.anchor_hash) {
      add('ANCHOR_ROW_CHANGED', r.case_id, r.seq, `at counter ${r.counter}`);
    }
    prev = r.anchor_hash;
  });
  const lastCounter = log.at(-1)?.counter ?? 0;
  // 2. The monotonic counter never goes back, so removing the newest anchor rows shows here.
  if (metaCounter > lastCounter) add('ANCHOR_TAIL_DELETED', null, null, `counter is ${metaCounter} but the log ends at ${lastCounter}`);
  else if (metaCounter === lastCounter && lastCounter > 0 && meta.head_hash !== prev) add('ANCHOR_HEAD_MISMATCH', null, null, 'anchor_meta head hash differs from the log');

  // 3. Every anchored row still exists unchanged, every ledger row is anchored, every chain verifies.
  const byCase = new Map();
  for (const r of log) {
    if (!byCase.has(r.case_id)) byCase.set(r.case_id, []);
    byCase.get(r.case_id).push(r);
  }
  const ledgerCases = (await db.query(`SELECT DISTINCT case_id FROM ${T.ledger}`)).map((r) => r.case_id);
  const heads = new Map((await db.query(`SELECT case_id, head_seq, head_hash FROM ${T.caseHeads}`)).map((h) => [h.case_id, h]));
  const allCases = new Set([...byCase.keys(), ...ledgerCases, ...heads.keys()]);

  for (const caseId of allCases) {
    const rows = await db.query(`SELECT case_id, seq, ts, actor_kind, human_account_id, agent_id, display_name_at_time, action, field, old_value, new_value, reason, evidence_ref, meaning, record_hash, prev_hash, hash FROM ${T.ledger} WHERE case_id = ? ORDER BY seq ASC`, [caseId]);
    const bySeq = new Map(rows.map((r) => [Number(r.seq), r]));
    const anchored = byCase.get(caseId) ?? [];
    if (rows.length === 0 && anchored.length > 0) add('CASE_LEDGER_DELETED', caseId, null, `${anchored.length} anchored rows have no ledger rows`);
    for (const a of anchored) {
      const r = bySeq.get(a.seq);
      if (!r) { if (rows.length > 0) add('LEDGER_ROW_DELETED', caseId, a.seq, 'anchored row is missing'); }
      else if (r.hash !== a.row_hash) add('LEDGER_ROW_REPLACED', caseId, a.seq, 'row hash differs from its anchor');
    }
    const anchoredSeqs = new Set(anchored.map((a) => a.seq));
    for (const r of rows) if (!anchoredSeqs.has(Number(r.seq))) add('UNANCHORED_ROW', caseId, Number(r.seq), 'ledger row has no anchor entry');
    if (rows.length > 0) {
      const v = verifyChain(rows);
      if (!v.ok) add('CASE_CHAIN_BROKEN', caseId, v.brokenSeq, v.reason);
    }
    const head = heads.get(caseId);
    // Review R6: two writers on one case can be anchored out of seq order, so the head is compared with the
    // anchored row of the highest seq, not the highest counter. Deletions still show as LEDGER_ROW_DELETED.
    const lastAnchored = anchored.reduce((m, r) => (!m || r.seq > m.seq ? r : m), null);
    if (!head && anchored.length > 0) add('CASE_HEAD_DELETED', caseId, null, 'case has anchored rows but no head');
    if (head && !lastAnchored) add('HEAD_WITHOUT_ANCHOR', caseId, Number(head.head_seq), 'head exists but nothing is anchored');
    if (head && lastAnchored && (Number(head.head_seq) !== lastAnchored.seq || head.head_hash !== lastAnchored.row_hash)) {
      add('CASE_HEAD_MISMATCH', caseId, Number(head.head_seq), `head says seq ${head.head_seq}, anchor says ${lastAnchored.seq}`);
    }
  }

  // 4. A case record that was deleted while its ledger survives.
  const caseIds = [...allCases].filter(isCaseRecordId);
  for (const caseId of caseIds) {
    const [c] = await db.query('SELECT case_id FROM cases WHERE case_id = ?', [caseId]);
    if (!c) add('CASE_RECORD_DELETED', caseId, null, 'ledger exists but the case row is gone');
  }

  return {
    ok: problems.length === 0,
    counter: lastCounter,
    cases: allCases.size,
    problems,
    message: problems.length === 0 ? `Ledger intact: ${lastCounter} entries across ${allCases.size} ledgers` : `${problems.length} problem(s) found; first: ${problems[0].code}`
  };
}
