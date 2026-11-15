// Recovery clock (SPEC.md 2.4, gate rows 15 and 16; THREAT-MODEL.md F42). When a payment is reported as
// already sent to a wrong account, a named person (Jira admin, or in a configured approver or AP group) starts a 72-hour countdown and Safi drafts the bank-recall
// request, the IC3 complaint checklist and an internal notice. Safi sends nothing (no egress): a human sends
// every message outside the app and marks each step done here. Every step is ledgered.
//
// Guidance quoted below is from the FBI IC3 brochures, read 2026-11-14:
//   https://www.ic3.gov/Outreach/Brochures/IC3-FFKC_Domestic.pdf
//   https://www.ic3.gov/Outreach/Brochures/IC3-FFKC_International.pdf
// The 72 hours is Safi's internal urgency deadline, not an IC3 rule. IC3's Recovery Asset Team works on
// complaints that meet "established thresholds"; the thresholds are not published (UNVERIFIED).
import { randomUUID } from 'node:crypto';
import { authorize } from '../gates/policy.js';
import { appendLedger, appendIntent } from '../ledger/append.js';
import { accountableHuman } from '../actor/resolve.js';
import { raiseAlarm } from '../controls/alarms.js';
import { CONFIG, HOUR_MS } from '../config.js';
import { formatWhen } from '../cases/view.js';

const fail = (code, message) => Object.assign(new Error(message), { code });
export const RECOVERY_STEPS = Object.freeze(['BANK_RECALL', 'IC3_COMPLAINT', 'INTERNAL_NOTICE']);
const STEP_LABEL = { BANK_RECALL: 'Recall requested from your bank', IC3_COMPLAINT: 'Complaint filed at ic3.gov', INTERNAL_NOTICE: 'Finance lead and security told' };

/** The three texts a human sends. Only the last four digits of the wrong account ever appear. */
export function recoveryDrafts(d) {
  const amount = `${d.currency} ${d.amount}`;
  const acct = d.wrongAccountLast4 ? `the account ending ${d.wrongAccountLast4}` : 'the beneficiary account';
  return {
    BANK_RECALL: [
      'To: your bank\'s fraud or wire operations team (use the number on your banking agreement, not one from any email)',
      `Subject: Urgent recall request, payment sent after business email compromise (ref ${d.reference})`,
      '',
      `We ask you to recall or reverse the payment of ${amount} sent on ${d.sentOn} to ${acct}${d.payeeName ? `, intended for ${d.payeeName}` : ''}. We now believe the account is controlled by a fraudster.`,
      'As the FBI IC3 guidance advises, please also issue a Hold Harmless Letter or Letter of Indemnity, and confirm in writing what you have done and the transaction reference.',
      'Contact: [your name, role and phone number]'
    ].join('\n'),
    IC3_COMPLAINT: [
      'File at https://www.ic3.gov as soon as the fraud is discovered. Have this ready; IC3 asks for "all required data in provided fields, including banking information":',
      `- Amount and date: ${amount}, sent ${d.sentOn}`,
      `- Beneficiary: ${acct}, and the beneficiary bank's name, from your bank's payment record`,
      '- Your originating bank and account, and the transaction reference from your bank (for example the SWIFT or ACH reference)',
      '- The fraudulent request: the email with full headers, and any invoice or attachment',
      `- Safi's record: work item ${d.reference} and its ledger (Verify ledger, then a screenshot or export)`,
      'IC3 forwards complaints that are complete and meet its "established thresholds" to its Recovery Asset Team; the thresholds are not published.'
    ].join('\n'),
    INTERNAL_NOTICE: [
      `Payment ${d.reference}: ${amount} sent on ${d.sentOn} to ${acct} is believed fraudulent. Recovery clock started; deadline ${d.deadlineText}.`,
      'Do now: freeze further payments to this payee; call the payee on the contact that was on file before the change (Safi callback screen); check for other payments to the same account.'
    ].join('\n')
  };
}

const SAFI = Object.freeze({ kind: 'SYSTEM', via: 'system', displayName: 'Safi', humanAccountId: null, agentId: null });
export const RECOVERY_ACCESS_ID = 'recovery:access';

/**
 * Who may start and work a recovery clock (SPEC.md 2.4, Eddy 2026-11-14): a named human who is a Jira admin
 * or a member of a configured approver or AP group. Agents, customers, demo people and Safi code never pass.
 * Fails closed: missing deps, an admin check that throws, or a group lookup that fails all refuse.
 * access: { isJiraAdmin(): boolean, getUserGroups(accountId): string[], groups: { approver: [], ap: [] } }
 */
export async function recoveryAccess(db, actor, access, { now = Date.now() } = {}) {
  const auth = authorize('START_RECOVERY_CLOCK', actor);
  if (!auth.ok) throw fail(auth.code, auth.message);
  if (actor.kind !== 'HUMAN' || !actor.humanAccountId) throw fail('NOT_HUMAN', 'A recovery clock needs a named person.');
  if (!access || typeof access.isJiraAdmin !== 'function') throw fail('NOT_RECOVERY_ROLE', 'Safi could not check who you are allowed to act as. Nothing was changed.');
  if ((await access.isJiraAdmin().catch(() => false)) === true) return { basis: 'JIRA_ADMIN' };
  const configured = [...(access.groups?.approver ?? []), ...(access.groups?.ap ?? [])];
  const denied = fail('NOT_RECOVERY_ROLE', 'Only Jira admins and members of the approver or accounts payable groups set in Safi can start or work a recovery clock. Nothing was changed.');
  if (configured.length === 0 || typeof access.getUserGroups !== 'function') throw denied;
  let mine;
  try {
    mine = await access.getUserGroups(actor.humanAccountId);
    if (!Array.isArray(mine)) throw new Error('unreadable');
  } catch (e) {
    await appendLedger(db, RECOVERY_ACCESS_ID, { actor: SAFI, action: 'GROUP_LOOKUP_FAILED', newValue: actor.humanAccountId, evidenceRef: { role: 'RECOVERY', error: String(e?.message ?? 'error').slice(0, 80) } }, { now }).catch(() => {});
    throw fail('GROUP_LOOKUP_FAILED', `Safi couldn't check group membership for ${actor.displayName ?? 'you'}, so they can't start or work a recovery clock right now. Nothing was changed. Try again, or ask a Jira admin to check Safi's Health check.`);
  }
  const hit = configured.find((g) => mine.includes(g));
  if (!hit) throw denied;
  return { basis: 'GROUP', group: hit };
}

const load = async (db, id) => {
  const [r] = await db.query('SELECT case_id, started_at, started_by, deadline, steps_done FROM recovery_clocks WHERE case_id = ?', [id]);
  return r ? { id: r.case_id, startedAt: Number(r.started_at), startedBy: r.started_by, deadline: Number(r.deadline), ...JSON.parse(r.steps_done ?? '{}') } : null;
};

/** Gate row 15: a named person starts the clock. Agents, customers and Safi code cannot. */
export async function startRecovery(db, actor, input, { now = Date.now(), access } = {}) {
  const auth = authorize('START_RECOVERY_CLOCK', actor);
  if (!auth.ok) throw fail(auth.code, auth.message);
  const reference = String(input?.reference ?? '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]*-\d+$/.test(reference)) throw fail('BAD_REFERENCE', 'Give the work item key of the payment or payment run, for example MC-42.');
  if (!/^\d+(\.\d{1,2})?$/.test(String(input?.amount ?? ''))) throw fail('BAD_AMOUNT', 'Amount must be a number with at most 2 decimals.');
  if (!/^[A-Z]{3}$/.test(String(input?.currency ?? ''))) throw fail('BAD_CURRENCY', 'Currency must be a 3-letter ISO 4217 code.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(input?.sentOn ?? ''))) throw fail('BAD_DATE', 'Give the date the payment was sent (YYYY-MM-DD).');
  const last4 = input?.wrongAccountLast4 ? String(input.wrongAccountLast4).replace(/\D/g, '') : null;
  if (last4 !== null && !/^\d{4}$/.test(last4)) throw fail('LAST4_ONLY', 'Give only the last four digits of the wrong account; Safi never stores more.');
  if (!String(input?.reason ?? '').trim()) throw fail('REASON_REQUIRED', 'Say how the wrong payment was found.');
  const basis = await recoveryAccess(db, actor, access, { now });
  const id = `recovery:${randomUUID()}`;
  const deadline = now + CONFIG.recoveryClockHours * HOUR_MS;
  const details = { reference, amount: input.amount, currency: input.currency, sentOn: input.sentOn, wrongAccountLast4: last4, payeeName: input.payeeName ? String(input.payeeName).slice(0, 120) : null };
  await appendIntent(db, id, actor, 'START_RECOVERY', { reference }, { now });
  await db.exec('INSERT INTO recovery_clocks (case_id, started_at, started_by, deadline, steps_done) VALUES (?, ?, ?, ?, ?)',
    [id, now, accountableHuman(actor), deadline, JSON.stringify({ details, steps: {}, closedAt: null })]);
  await appendLedger(db, id, { actor, action: 'RECOVERY_STARTED', reason: input.reason, evidenceRef: { reference, amount: `${details.currency} ${details.amount}`, sentOn: details.sentOn, account: last4 ? `****${last4}` : null, deadline, basis: basis.basis, group: basis.group ?? null } }, { now });
  await raiseAlarm(db, 'PAYMENT_SENT_TO_WRONG_ACCOUNT', `${reference}: ${details.currency} ${details.amount} sent ${details.sentOn}. Recovery clock started, deadline ${formatWhen(deadline)}`, { now });
  return { id, deadline, drafts: recoveryDrafts({ ...details, deadlineText: formatWhen(deadline) }) };
}

/** A named person marks a step done after doing it outside Safi. All three done closes the recovery. */
export async function markRecoveryStep(db, actor, id, step, { note, now = Date.now(), access } = {}) {
  const auth = authorize('START_RECOVERY_CLOCK', actor);
  if (!auth.ok) throw fail(auth.code, auth.message);
  if (!RECOVERY_STEPS.includes(step)) throw fail('BAD_STEP', 'Unknown recovery step.');
  if (!String(note ?? '').trim()) throw fail('REASON_REQUIRED', 'Say what was done, for example the bank\'s reference.');
  const r = await load(db, id);
  if (!r) throw fail('NOT_FOUND', 'Recovery not found.');
  if (r.closedAt) throw fail('CLOSED', 'This recovery is closed.');
  if (r.steps[step]) return r;
  const basis = await recoveryAccess(db, actor, access, { now });
  const steps = { ...r.steps, [step]: { by: accountableHuman(actor), at: now } };
  const closedAt = RECOVERY_STEPS.every((s) => steps[s]) ? now : null;
  await appendIntent(db, id, actor, 'RECOVERY_STEP', { step }, { now });
  await db.exec('UPDATE recovery_clocks SET steps_done = ? WHERE case_id = ?', [JSON.stringify({ details: r.details, steps, closedAt }), id]);
  await appendLedger(db, id, { actor, action: 'RECOVERY_STEP_DONE', newValue: step, reason: note, evidenceRef: { step, basis: basis.basis, group: basis.group ?? null } }, { now });
  if (closedAt) await appendLedger(db, id, { actor, action: 'RECOVERY_CLOSED', reason: 'All recovery steps done' }, { now });
  return load(db, id);
}

export async function listRecoveries(db, now = Date.now()) {
  const rows = await db.query('SELECT case_id FROM recovery_clocks WHERE case_id LIKE ? ORDER BY started_at DESC', ['recovery:%']);
  const out = [];
  for (const { case_id: id } of rows) {
    const r = await load(db, id);
    const remainingMs = r.deadline - now;
    out.push({
      id, reference: r.details.reference, amount: `${r.details.currency} ${r.details.amount}`, sentOn: r.details.sentOn, account: r.details.wrongAccountLast4 ? `****${r.details.wrongAccountLast4}` : null,
      startedAt: formatWhen(r.startedAt), deadline: formatWhen(r.deadline), hoursLeft: Math.max(0, Math.floor(remainingMs / HOUR_MS)), overdue: !r.closedAt && remainingMs <= 0, closed: Boolean(r.closedAt),
      steps: RECOVERY_STEPS.map((s) => ({ step: s, label: STEP_LABEL[s], done: Boolean(r.steps[s]) })),
      drafts: recoveryDrafts({ ...r.details, deadlineText: formatWhen(r.deadline) })
    });
  }
  return out;
}

/** Hourly: an open recovery past its deadline raises an alarm (once per recovery). */
export async function checkRecoveryClocks(db, now = Date.now()) {
  const overdue = (await listRecoveries(db, now)).filter((r) => r.overdue);
  for (const r of overdue) await raiseAlarm(db, 'RECOVERY_CLOCK_OVERDUE', `${r.reference}: recovery deadline ${r.deadline} passed with steps still open`, { now });
  return overdue.length;
}
