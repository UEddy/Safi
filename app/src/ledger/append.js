// The only module that writes to the ledger table, and it only inserts.
// ledger-insert-only.test.js enforces this.
import { buildNextRow } from './chain.js';
import { latestRow } from './read.js';

const INSERT_LEDGER = `INSERT INTO ledger (case_id, seq, ts, actor_kind, human_account_id, agent_id, display_name_at_time,
  action, field, old_value, new_value, reason, evidence_ref, meaning, record_hash, prev_hash, hash)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

const isDuplicate = (e) => /duplicate|unique/i.test(String(e?.message ?? e));

// entry: { actor, action, reason?, field?, oldValue?, newValue?, evidenceRef?, meaning?, recordHash? }
export async function appendLedger(db, caseId, entry, { now = Date.now(), maxAttempts = 5 } = {}) {
  for (let attempt = 1; ; attempt++) {
    const prev = await latestRow(db, caseId);
    const row = buildNextRow(prev, caseId, entry, now);
    try {
      await db.exec(INSERT_LEDGER, [
        row.case_id, row.seq, row.ts, row.actor_kind, row.human_account_id, row.agent_id, row.display_name_at_time,
        row.action, row.field, row.old_value, row.new_value, row.reason, row.evidence_ref, row.meaning,
        row.record_hash, row.prev_hash, row.hash
      ]);
      return row;
    } catch (e) {
      // Another writer took this seq; re-read and chain onto its row.
      if (!isDuplicate(e) || attempt >= maxAttempts) throw e;
    }
  }
}
