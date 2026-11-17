// Kill switch "Freeze all releases" (SPEC.md 6.7, THREAT-MODEL.md 6.1, backlog #3).
//   - One Jira admin turns it on with a reason, or Safi turns it on by itself when the hourly ledger check fails.
//   - While on: no case release, no hold lifted, no payment run approved or released, the validator refuses,
//     and is_safe_to_pay answers DO_NOT_PAY / FROZEN.
//   - Turning it off needs two distinct Jira admins, each with a reason. Holds that could not be lifted
//     during the freeze are re-checked once it is off.
// Every step is ledgered on controls:global, with an intent row before each change (backlog #6).
import { appendLedger, appendIntent } from '../ledger/append.js';
import { readLedger } from '../ledger/read.js';
import { KINDS } from '../actor/resolve.js';
import { getControl, setControl } from './store.js';
import { raiseAlarm, openAlarms, isDrillAlarm, DRILL_PREFIX } from './alarms.js';
import { verifyAnchor } from '../ledger/anchor.js';
import { isIssuedDemoPerson } from '../actor/demoPeople.js';
import { demoWindow, insideDemoWindow } from './demoWindow.js';

const fail = (code, message) => Object.assign(new Error(message), { code });
export const CONTROLS_CASE = 'controls:global';
const SAFI = Object.freeze({ kind: 'SYSTEM', via: 'system', displayName: 'Safi', humanAccountId: null, agentId: null });

export async function isFrozen(db) {
  return (await getControl(db, 'freeze'))?.value === 'ON';
}

const requireAdmin = (actor, isAdmin) => {
  if (actor?.kind !== KINDS.HUMAN || !actor.humanAccountId || !isAdmin) throw fail('ADMIN_ONLY', 'Only a Jira admin can do this.');
};

export async function freezeStatus(db) {
  const ctl = await getControl(db, 'freeze');
  const on = ctl?.value === 'ON';
  const rows = await readLedger(db, CONTROLS_CASE);
  const lastEngage = rows.map((r) => r.action).lastIndexOf('FREEZE_ENGAGED');
  const since = lastEngage >= 0 ? rows[lastEngage] : null;
  // A demo admin's approval counts only while demo mode is on (THREAT-MODEL.md demo admin exception).
  const demoOn = (await demoWindow(db)).on;
  const liftApprovals = on && since ? rows.slice(lastEngage + 1).filter((r) => r.action === 'FREEZE_LIFT_APPROVED' && (demoOn || r.actor_kind !== KINDS.DEMO_PERSON)).map((r) => r.human_account_id) : [];
  return { on, since: since ? Number(since.ts) : null, reason: on ? since?.reason ?? null : null, engagedBy: on ? (since?.human_account_id ?? 'Safi') : null, liftApprovals };
}

/** One admin (or Safi itself, auto) turns the freeze on. */
export async function engageFreeze(db, actor, { reason, now = Date.now(), isAdmin = false, auto = false, drillId = null } = {}) {
  const who = auto ? SAFI : actor;
  if (!auto) requireAdmin(actor, isAdmin);
  if (!String(reason ?? '').trim()) throw fail('REASON_REQUIRED', 'A reason is required to freeze releases.');
  if (await isFrozen(db)) return { on: true, already: true };
  await appendIntent(db, CONTROLS_CASE, who, 'ENGAGE_FREEZE', { auto }, { now });
  await setControl(db, 'freeze', 'ON', now);
  await appendLedger(db, CONTROLS_CASE, { actor: who, action: 'FREEZE_ENGAGED', newValue: 'ON', reason, evidenceRef: drillId ? { auto, drillId } : { auto } }, { now });
  await raiseAlarm(db, 'FREEZE_ENGAGED', reason, { now });
  return { on: true, already: false };
}

/**
 * Two distinct admins turn it off. The first call records an approval; the second, from a different
 * admin, lifts the freeze. liftHeldPayees(db, now) re-checks holds that couldn't be lifted meanwhile.
 */
export async function approveFreezeLift(db, actor, { reason, now = Date.now(), isAdmin = false, liftHeldPayees = null } = {}) {
  requireAdmin(actor, isAdmin);
  if (!String(reason ?? '').trim()) throw fail('REASON_REQUIRED', 'Say what you checked before unfreezing.');
  const st = await freezeStatus(db);
  if (!st.on) throw fail('NOT_FROZEN', 'Releases are not frozen.');
  if (st.liftApprovals.includes(actor.humanAccountId)) throw fail('SAME_PERSON', 'A second, different admin must approve unfreezing.');
  await appendLedger(db, CONTROLS_CASE, { actor, action: 'FREEZE_LIFT_APPROVED', meaning: 'Approved unfreezing releases', reason, evidenceRef: { slot: st.liftApprovals.length + 1 } }, { now });
  if (st.liftApprovals.length === 0) return { on: true, approvals: 1 };
  await appendIntent(db, CONTROLS_CASE, actor, 'LIFT_FREEZE', {}, { now });
  await setControl(db, 'freeze', 'OFF', now);
  await appendLedger(db, CONTROLS_CASE, { actor, action: 'FREEZE_LIFTED', newValue: 'OFF', reason: 'Two admins approved unfreezing releases', evidenceRef: { approvers: [...st.liftApprovals, actor.humanAccountId] } }, { now });
  await raiseAlarm(db, 'FREEZE_LIFTED', `Unfrozen by two admins`, { now });
  if (liftHeldPayees) await liftHeldPayees(db, now);
  return { on: false, approvals: 2 };
}

/**
 * Demo admin (Eddy, 2026-11-15; THREAT-MODEL.md demo admin exception): while demo mode is on, after a real admin
 * froze releases inside the demo window, a demo person gives unfreeze approval 1 of 2, so a judge alone can give
 * 2 of 2. Never the second approval, never outside demo mode, never on an automatic freeze. Ledgered as demo.
 */
const evidence = (r) => { try { return JSON.parse(r?.evidence_ref ?? '{}') ?? {}; } catch { return {}; } };

/** Conditions (a) to (d) of TAMPER-DRILL.md section 2 step 9, for an automatic freeze. */
async function drillFreezeQualifies(db, engaged, rows, w, verify) {
  const drillId = evidence(engaged).drillId;
  if (!drillId) return { ok: false, reason: 'An automatic freeze from a real ledger check needs two real admins' };
  const started = rows.find((r) => r.action === 'DRILL_STARTED' && evidence(r).drillId === drillId);
  if (!started || started.actor_kind !== KINDS.HUMAN || !insideDemoWindow(w, started.ts)) return { ok: false, reason: 'No drill by a real admin in demo mode' };
  const real = await verify(db).catch(() => ({ ok: false }));
  if (!real.ok) return { ok: false, reason: 'The real ledger does not verify' };
  const realAlarms = (await openAlarms(db)).filter((a) => (a.kind === 'LEDGER_INTEGRITY_FAILED' || a.kind === 'LEDGER_CHECK_BLIND') && !isDrillAlarm(a));
  if (realAlarms.length) return { ok: false, reason: 'A real ledger alarm is open' };
  return { ok: true };
}

export async function approveFreezeLiftAsDemoAdmin(db, demo, { now = Date.now(), verify = verifyAnchor } = {}) {
  if (!isIssuedDemoPerson(demo)) throw fail('NOT_DEMO_PERSON', 'Only an issued demo person can act as the demo admin.');
  const w = await demoWindow(db);
  if (!w.on) throw fail('DEMO_MODE_OFF', 'Demo people never act when demo mode is off.');
  const st = await freezeStatus(db);
  if (!st.on || st.liftApprovals.length > 0) return { skipped: true };
  const rows = await readLedger(db, CONTROLS_CASE);
  const engaged = rows[rows.map((r) => r.action).lastIndexOf('FREEZE_ENGAGED')];
  if (!engaged) return { skipped: true };
  if (engaged.actor_kind === KINDS.SYSTEM) {
    // Tamper drill (TAMPER-DRILL.md, Eddy 2026-11-17): an automatic freeze qualifies only if it came from a drill
    // a real admin started in demo mode, and only while the real ledger verifies and no real ledger alarm is open.
    const ok = await drillFreezeQualifies(db, engaged, rows, w, verify);
    if (!ok.ok) return { skipped: true, reason: ok.reason };
  } else if (engaged.actor_kind !== KINDS.HUMAN) return { skipped: true, reason: 'Only a freeze a real admin engaged, or a tamper drill' };
  if (!insideDemoWindow(w, engaged.ts)) throw fail('OUTSIDE_DEMO_WINDOW', 'This freeze was not engaged while demo mode was on.');
  await appendLedger(db, CONTROLS_CASE, { actor: demo, action: 'FREEZE_LIFT_APPROVED', meaning: 'Approved unfreezing releases', reason: 'Demo admin: approval 1 of 2 so the judge can unfreeze alone (demo mode only)', evidenceRef: { slot: 1, demo: true } }, { now });
  return { on: true, approvals: 1 };
}

/** The hourly ledger check (backlog #7): a failure raises an alarm and freezes releases automatically. */
/** Row counts read independently of verifyAnchor. A read that returns no rows at all throws (fail closed). */
export async function independentCounts(db) {
  const [l] = await db.query('SELECT COUNT(*) AS n FROM ledger');
  const [m] = await db.query('SELECT counter FROM anchor_meta WHERE id = 1');
  if (!l || l.n === undefined) throw new Error('COUNT returned no row');
  return { ledgerRows: Number(l.n), anchorCounter: Number(m?.counter ?? 0) };
}

export async function hourlyIntegrityCheck(db, verifyAnchor, { now = Date.now() } = {}) {
  let result;
  try {
    result = await verifyAnchor(db);
  } catch (e) {
    result = { ok: false, problems: [{ code: 'CHECK_ERROR' }], message: `The ledger check could not run: ${e?.message ?? 'error'}` };
  }
  // Browser session 2026-11-15: the scheduled check reported "0 entries across 0 ledgers" on a ledger the admin
  // page verified at 82. A check that sees nothing proves nothing, so it is compared with an independent count.
  // A mismatch is a blind check, not tampering (deletions show as ANCHOR_TAIL_DELETED and freeze): it fails the
  // check and raises an alarm, without the automatic freeze.
  if (result.ok) {
    const counted = await independentCounts(db).catch((e) => ({ error: String(e?.message ?? e).slice(0, 80) }));
    if (counted.error || counted.ledgerRows > 0 && Number(result.counter ?? 0) === 0 || counted.anchorCounter > Number(result.counter ?? 0)) {
      const message = counted.error ? `The ledger check could not confirm what it read: ${counted.error}` : `The ledger check read ${Number(result.counter ?? 0)} entries, but the ledger holds ${counted.ledgerRows} rows (anchor counter ${counted.anchorCounter}). Nothing was verified.`;
      await setControl(db, 'ledger_check', JSON.stringify({ ok: false, blind: true, at: now, message }), now);
      await raiseAlarm(db, 'LEDGER_CHECK_BLIND', message, { now });
      return { ok: false, blind: true, message, frozen: await isFrozen(db) };
    }
  }
  // The health check shows the last result (admin page, Health tab).
  await setControl(db, 'ledger_check', JSON.stringify({ ok: Boolean(result.ok), at: now, message: result.message }), now);
  if (result.ok) return { ok: true, message: result.message, frozen: await isFrozen(db) };
  await onIntegrityFailure(db, result.message, { now });
  return { ok: false, message: result.message, frozen: true };
}

/**
 * What Safi does when its ledger check fails: raise LEDGER_INTEGRITY_FAILED and freeze every release by itself.
 * The hourly check and the tamper drill (src/controls/drill.js) both come here, so a drill runs the real response.
 * A drill's alarm detail starts with DRILL_PREFIX and its freeze carries the drillId.
 */
export async function onIntegrityFailure(db, detail, { now = Date.now(), drillId = null } = {}) {
  const text = drillId ? `${DRILL_PREFIX}${detail}` : detail;
  await raiseAlarm(db, 'LEDGER_INTEGRITY_FAILED', text, { now });
  return engageFreeze(db, null, { reason: `Automatic: ${text}`, now, auto: true, drillId });
}
