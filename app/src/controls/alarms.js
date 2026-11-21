// Alarms (SPEC.md 6.7, THREAT-MODEL.md 6.2, backlog #7). Stored in Safi, shown as a banner on the admin
// page and every Safi panel until two different people acknowledge them. Raising and acknowledging are ledgered.
import { randomUUID } from 'node:crypto';
import { appendLedger } from '../ledger/append.js';
import { KINDS } from '../actor/resolve.js';
import { isIssuedDemoPerson, isDemoPersonId } from '../actor/demoPeople.js';
import { demoWindow, insideDemoWindow } from './demoWindow.js';
import { getControl } from './store.js';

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
  RUN_MOVED_BACK: 'A released payment run was moved back in Jira. Check it is not sent again with a different file.',
  CASE_FLOOD_SITE: 'More than 10 bank-change requests opened in one hour. Check they are real before anyone calls back or approves. Every one stays held.',
  CASE_FLOOD_PAYEE: 'More than 3 bank-change requests for one payee in 24 hours. Check with the payee on a number on file. Every one stays held.'
});

// A tamper drill's alarm (src/controls/drill.js): its detail starts with this. Only Safi writes alarm details.
export const DRILL_PREFIX = 'Drill: ';
export const isDrillAlarm = (a) => String(a?.detail ?? '').startsWith(DRILL_PREFIX);
// A drill's ledger alarm says it was the drill's check, not the hourly one (Claude in Chrome, 2026-11-17).
export const DRILL_ALARM_TEXT = 'The tamper drill\'s ledger check failed, as the drill intends. All releases are frozen until two admins unfreeze.';
// 2026-11-21 (recording): an alarm raised during a freeze kept saying "All releases are frozen." after two admins
// unfroze. The text now follows the freeze as it is now, not as it was when the alarm was raised.
export const UNFROZEN_SINCE = 'Releases were frozen; two admins have since lifted the freeze.';
const FROZEN_SENTENCE = /All releases are frozen(?: until two admins unfreeze)?\./;
export const alarmText = (kind, detail, frozen = true) => {
  const base = kind === 'LEDGER_INTEGRITY_FAILED' && isDrillAlarm({ detail }) ? DRILL_ALARM_TEXT : ALARM_TEXT[kind] ?? kind;
  return frozen ? base : base.replace(FROZEN_SENTENCE, UNFROZEN_SINCE);
};
const LEDGER_ALARMS = new Set(['LEDGER_INTEGRITY_FAILED', 'LEDGER_CHECK_BLIND']);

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
  const frozen = (await getControl(db, 'freeze'))?.value === 'ON';
  return rows.map((r) => ({ alarmId: r.alarm_id, kind: r.kind, text: alarmText(r.kind, r.detail, frozen), detail: r.detail, raisedAt: Number(r.raised_at), acknowledgedBy: r.ack1_by ?? null }));
}

/** Two different Jira admins acknowledge an alarm; the second closes it. */
/**
 * Demo admin (Eddy, 2026-11-15; THREAT-MODEL.md demo admin exception): while demo mode is on, a demo person gives
 * acknowledgement 1 of 2 on an alarm raised while demo mode was on, so a judge alone can close it with 2 of 2.
 * Never 2 of 2, never outside demo mode, never on an alarm raised before the demo window. Ledgered as demo.
 */
export async function acknowledgeAlarmAsDemoAdmin(db, demo, alarmId, { now = Date.now() } = {}) {
  if (!isIssuedDemoPerson(demo)) throw fail('NOT_DEMO_PERSON', 'Only an issued demo person can act as the demo admin.');
  const w = await demoWindow(db);
  if (!w.on) throw fail('DEMO_MODE_OFF', 'Demo people never act when demo mode is off.');
  const [a] = await db.query('SELECT * FROM alarms WHERE alarm_id = ?', [alarmId]);
  if (!a || a.state !== 'OPEN' || a.ack1_by) return { alarmId, skipped: true };
  if (!insideDemoWindow(w, a.raised_at)) throw fail('OUTSIDE_DEMO_WINDOW', 'This alarm was not raised while demo mode was on.');
  // A real ledger alarm always needs two real admins; only a tamper drill's ledger alarm gets the demo admin's 1 of 2.
  if (LEDGER_ALARMS.has(a.kind) && !isDrillAlarm(a)) return { alarmId, skipped: true, reason: 'A real ledger alarm needs two real admins' };
  const res = await db.exec("UPDATE alarms SET ack1_by = ? WHERE alarm_id = ? AND ack1_by IS NULL AND state = 'OPEN'", [demo.humanAccountId, alarmId]);
  if (res.affectedRows !== 1) return { alarmId, skipped: true };
  await appendLedger(db, ALARMS_CASE, { actor: demo, action: 'ALARM_ACKNOWLEDGED', reason: 'Demo admin: acknowledged so the judge can close it alone (demo mode only)', evidenceRef: { alarmId, slot: 1, demo: true } }, { now });
  return { alarmId, closed: false };
}

export async function acknowledgeAlarm(db, actor, alarmId, { now = Date.now(), isAdmin = false, note } = {}) {
  if (actor?.kind !== KINDS.HUMAN || !isAdmin) throw fail('ADMIN_ONLY', 'Only a Jira admin can acknowledge an alarm.');
  if (!String(note ?? '').trim()) throw fail('REASON_REQUIRED', 'Say what you checked.');
  const [a] = await db.query('SELECT * FROM alarms WHERE alarm_id = ?', [alarmId]);
  if (!a || a.state !== 'OPEN') throw fail('NOT_OPEN', 'This alarm is not open.');
  if (a.ack1_by === actor.humanAccountId) throw fail('SAME_PERSON', 'A second, different admin must acknowledge this alarm.');
  // A demo admin's acknowledgement counts only while demo mode is on (THREAT-MODEL.md demo admin exception).
  const staleDemo = a.ack1_by && isDemoPersonId(a.ack1_by) && !(await demoWindow(db)).on ? a.ack1_by : null;
  if (staleDemo) a.ack1_by = null;
  if (!a.ack1_by) {
    const res = staleDemo
      ? await db.exec("UPDATE alarms SET ack1_by = ? WHERE alarm_id = ? AND ack1_by = ? AND state = 'OPEN'", [actor.humanAccountId, alarmId, staleDemo])
      : await db.exec("UPDATE alarms SET ack1_by = ? WHERE alarm_id = ? AND ack1_by IS NULL AND state = 'OPEN'", [actor.humanAccountId, alarmId]);
    if (res.affectedRows !== 1) throw fail('CONCURRENT_UPDATE', 'The alarm changed while you were working on it.');
    await appendLedger(db, ALARMS_CASE, { actor, action: 'ALARM_ACKNOWLEDGED', reason: note, evidenceRef: { alarmId, slot: 1 } }, { now });
    return { alarmId, closed: false };
  }
  await db.exec("UPDATE alarms SET ack2_by = ?, state = 'CLOSED' WHERE alarm_id = ? AND state = 'OPEN'", [actor.humanAccountId, alarmId]);
  await appendLedger(db, ALARMS_CASE, { actor, action: 'ALARM_CLOSED', reason: note, evidenceRef: { alarmId, slot: 2 } }, { now });
  return { alarmId, closed: true };
}
