// Alarms (SPEC.md 6.7, THREAT-MODEL.md 6.2, backlog #7). Stored in Safi, shown as a banner on the admin
// page and every Safi panel until two different people acknowledge them. Raising and acknowledging are ledgered.
import { randomUUID } from 'node:crypto';
import { appendLedger } from '../ledger/append.js';
import { KINDS } from '../actor/resolve.js';

const fail = (code, message) => Object.assign(new Error(message), { code });
export const ALARMS_CASE = 'controls:alarms';
const SAFI = Object.freeze({ kind: 'SYSTEM', via: 'system', displayName: 'Safi', humanAccountId: null, agentId: null });

export const ALARM_TEXT = Object.freeze({
  LEDGER_INTEGRITY_FAILED: 'The hourly ledger check failed. All releases are frozen.',
  FREEZE_ENGAGED: 'All releases are frozen.',
  FREEZE_LIFTED: 'Releases were unfrozen by two admins.',
  BREAK_GLASS_USED: 'Break-glass was used to release a payment run.',
  INCODE_HOLD_REVERT_FAILED: 'Safi could not move a payment run back. Do not send it to the bank.',
  PAYMENT_SENT_TO_WRONG_ACCOUNT: 'A payment was reported as sent to a wrong account. The 72-hour recovery clock is running.',
  RECOVERY_CLOCK_OVERDUE: 'A recovery deadline passed with steps still open.',
  LEDGER_CHECK_BLIND: 'The hourly ledger check could not see the ledger, so tampering would go unnoticed. Run Verify whole ledger now and tell your Safi developer.',
  RUN_MOVED_BACK: 'A released payment run was moved back in Jira. Check it is not sent again with a different file.'
});

/** Raise an alarm, unless the same kind and detail is already open. */
export async function raiseAlarm(db, kind, detail, { now = Date.now() } = {}) {
  const open = await db.query("SELECT alarm_id FROM alarms WHERE kind = ? AND detail = ? AND state = 'OPEN'", [kind, detail ?? '']);
  if (open.length) return { alarmId: open[0].alarm_id, duplicate: true };
  const alarmId = randomUUID();
  await db.exec('INSERT INTO alarms (alarm_id, kind, detail, raised_at, ack1_by, ack2_by, state) VALUES (?, ?, ?, ?, NULL, NULL, ?)', [alarmId, kind, detail ?? '', now, 'OPEN']);
  await appendLedger(db, ALARMS_CASE, { actor: SAFI, action: 'ALARM_RAISED', newValue: kind, reason: detail || ALARM_TEXT[kind] || kind, evidenceRef: { alarmId, kind } }, { now });
  return { alarmId, duplicate: false };
}

export async function openAlarms(db) {
  const rows = await db.query("SELECT alarm_id, kind, detail, raised_at, ack1_by FROM alarms WHERE state = 'OPEN' ORDER BY raised_at DESC");
  return rows.map((r) => ({ alarmId: r.alarm_id, kind: r.kind, text: ALARM_TEXT[r.kind] ?? r.kind, detail: r.detail, raisedAt: Number(r.raised_at), acknowledgedBy: r.ack1_by ?? null }));
}

/** Two different Jira admins acknowledge an alarm; the second closes it. */
export async function acknowledgeAlarm(db, actor, alarmId, { now = Date.now(), isAdmin = false, note } = {}) {
  if (actor?.kind !== KINDS.HUMAN || !isAdmin) throw fail('ADMIN_ONLY', 'Only a Jira admin can acknowledge an alarm.');
  if (!String(note ?? '').trim()) throw fail('REASON_REQUIRED', 'Say what you checked.');
  const [a] = await db.query('SELECT * FROM alarms WHERE alarm_id = ?', [alarmId]);
  if (!a || a.state !== 'OPEN') throw fail('NOT_OPEN', 'This alarm is not open.');
  if (a.ack1_by === actor.humanAccountId) throw fail('SAME_PERSON', 'A second, different admin must acknowledge this alarm.');
  if (!a.ack1_by) {
    await db.exec("UPDATE alarms SET ack1_by = ? WHERE alarm_id = ? AND ack1_by IS NULL", [actor.humanAccountId, alarmId]);
    await appendLedger(db, ALARMS_CASE, { actor, action: 'ALARM_ACKNOWLEDGED', reason: note, evidenceRef: { alarmId, slot: 1 } }, { now });
    return { alarmId, closed: false };
  }
  await db.exec("UPDATE alarms SET ack2_by = ?, state = 'CLOSED' WHERE alarm_id = ? AND state = 'OPEN'", [actor.humanAccountId, alarmId]);
  await appendLedger(db, ALARMS_CASE, { actor, action: 'ALARM_CLOSED', reason: note, evidenceRef: { alarmId, slot: 2 } }, { now });
  return { alarmId, closed: true };
}
