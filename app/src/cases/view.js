// Case panel view model (DESIGN.md 5): pure functions that turn a case, its roles and the viewer
// into what the panel shows. They decide what to *offer*; every action is checked again by the
// gate in cases/service.js, so a wrong offer can never move a case.
import { STATES } from './stateMachine.js';
import { ROLES, checkRoleEligibility } from '../actor/rules.js';
import { KINDS } from '../actor/resolve.js';

export const STEPS = Object.freeze(['REQUESTED', 'HELD', 'CALLED_BACK', 'APPROVED', 'RELEASED']);
export const STEP_LABEL = { REQUESTED: 'Requested', HELD: 'Held', CALLED_BACK: 'Called back', APPROVED: 'Approved x2', RELEASED: 'Released' };

/** ProgressTracker stages: visited, current, unvisited or disabled. */
export function progressStages(c, roles, { approvals = 0 } = {}) {
  let current;
  if (c.state === STATES.HELD) current = 'CALLED_BACK';
  else if (c.state === STATES.AWAITING_APPROVAL) current = 'APPROVED';
  else if (c.state === STATES.RELEASED) current = 'RELEASED'; // the last step is current: one step is always marked
  else current = 'HELD';
  const idx = current ? STEPS.indexOf(current) : STEPS.length;
  const closedRejected = c.state === STATES.REJECTED || c.state === STATES.NEEDS_TRIAGE;
  return STEPS.map((id, i) => {
    let status = i < idx ? 'visited' : i === idx ? 'current' : 'unvisited';
    if (closedRejected && i > 1) status = 'disabled';
    let label = STEP_LABEL[id];
    if (id === 'APPROVED' && c.state === STATES.AWAITING_APPROVAL) label = `Approved ${approvals} of 2`;
    // The current step is the task in hand (DESIGN.md 6), so on a held case it reads as a task, not a result
    // (third re-score, 2026-11-22: "Called back" highlighted on a Held case read as done).
    if (id === 'CALLED_BACK' && c.state === STATES.HELD) label = 'Callback';
    // percentageComplete is the line from this step to the next (ADS ProgressTracker), so the last step is always 0;
    // 100 on it drew the line past the panel's right edge (browser review 2026-11-15). The line into the current step
    // shows only the work done in it: none while held, half at 1 of 2 approvals, all once released.
    const intoCurrent = STEPS[i + 1] === current && c.state !== STATES.RELEASED && !closedRejected;
    const done = intoCurrent ? (current === 'APPROVED' ? Math.min(approvals, 2) * 50 : 0) : 100;
    return { id, label, status, percentageComplete: status === 'visited' && i < STEPS.length - 1 ? done : 0 };
  });
}

/** One sentence: what is held and why. Leads with the state (DESIGN.md 3.5). */
export function whyHeld(c, payee) {
  const name = payee?.name ?? c.owner_id ?? 'an unknown payee';
  const what = c.type === 'VENDOR_CONTACT_CHANGE' ? 'contact change' : c.type === 'PAYROLL_BANK_CHANGE' ? 'payroll bank change' : 'bank change';
  switch (c.state) {
    case STATES.HELD: return `Held. A ${what} was requested for ${name}. Nothing can be paid to ${name} until a person who is not the requester calls a contact on file and two others approve.`;
    case STATES.AWAITING_APPROVAL: return `Callback confirmed. ${name} stays held until two people approve the ${what}.`;
    case STATES.RELEASED: return `Released. The new ${what === 'contact change' ? 'contact' : 'account'} for ${name} is verified and recorded.`;
    case STATES.REJECTED: return Number(c.fraud_suspected) === 1
      ? `Rejected, fraud suspected. ${name} stays held on its old verified account until two reviewers clear it.`
      : `Rejected. ${name} keeps its old verified account.`;
    case STATES.NEEDS_TRIAGE: return 'Needs triage. This request does not name a payee in the registry, so nothing is held or released.';
    default: return c.state;
  }
}

export const ACTIONS = Object.freeze({
  ASSIGN_VERIFIER: 'ASSIGN_VERIFIER',
  OPEN_CALLBACK: 'OPEN_CALLBACK',
  APPROVE: 'APPROVE',
  CLEAR_FRAUD_HOLD: 'CLEAR_FRAUD_HOLD'
});

const nameOf = (people, id) => people?.[id]?.displayName ?? 'the assigned person';

/**
 * What the viewer can do next. Returns { primary, label, waiting, canReject, explanation }.
 * primary is one ACTIONS code or null (one primary action per screen, DESIGN.md 4).
 */
export function nextAction(c, roles, viewer, { approvals = 0, fraudReviewers = [], people = {} } = {}) {
  const none = (waiting, explanation = null) => ({ primary: null, label: null, waiting, canReject: false, explanation });
  const me = viewer?.kind === KINDS.HUMAN ? viewer.humanAccountId : null;
  if (!me) return none(viewer?.kind === KINDS.EXTERNAL_CUSTOMER ? 'This case is handled by the accounts payable team.' : 'Only a named person can act on this case.');
  const asVerifier = checkRoleEligibility(viewer, ROLES.VERIFIER, { ...roles, VERIFIER: null });
  const couldDecide = asVerifier.ok || me === roles.VERIFIER || me === roles.APPROVER1;
  const canReject = me !== roles.REQUESTER && couldDecide && [STATES.HELD, STATES.AWAITING_APPROVAL, STATES.NEEDS_TRIAGE].includes(c.state);

  if (c.state === STATES.HELD) {
    if (!roles.VERIFIER) {
      return asVerifier.ok
        ? { primary: ACTIONS.ASSIGN_VERIFIER, label: 'Assign verifier', waiting: null, canReject, explanation: null }
        : { ...none('Waiting for someone who is not the requester to take the callback.', asVerifier.explanation), canReject };
    }
    if (roles.VERIFIER === me) return { primary: ACTIONS.OPEN_CALLBACK, label: 'Open callback screen', waiting: null, canReject, explanation: null };
    return { ...none(`Waiting for ${nameOf(people, roles.VERIFIER)} to call a contact on file.`), canReject };
  }
  if (c.state === STATES.AWAITING_APPROVAL) {
    const slot = roles.APPROVER1 ? ROLES.APPROVER2 : ROLES.APPROVER1;
    const elig = checkRoleEligibility(viewer, slot, roles);
    if (elig.ok) return { primary: ACTIONS.APPROVE, label: approvals === 0 ? 'Approve (1 of 2)' : 'Approve (2 of 2)', waiting: null, canReject, explanation: null };
    return { ...none(`Waiting for ${approvals === 0 ? 'two people' : 'one more person'} who did not request or verify this change to approve.`, elig.explanation), canReject };
  }
  if (c.state === STATES.REJECTED && Number(c.fraud_suspected) === 1 && c.fraud_review_state === 'OPEN') {
    const blocked = me === roles.REQUESTER || me === roles.VERIFIER || (roles.CONFLICTED ?? []).includes(me) || fraudReviewers.includes(me);
    if (!blocked) return { primary: ACTIONS.CLEAR_FRAUD_HOLD, label: `Clear fraud hold (${fraudReviewers.length + 1} of 2)`, waiting: null, canReject: false, explanation: null };
    return none('Waiting for two reviewers who are neither the requester nor the verifier to clear the fraud hold.');
  }
  return none(null);
}

/** Timeline badge for a ledger row: who acted, as a person, an agent for a person, or Safi. */
export function actorBadge(row) {
  if (row.actor_kind === KINDS.SYSTEM) return { badge: 'Safi', appearance: 'default' };
  if (row.actor_kind === KINDS.AGENT_FOR) return { badge: 'Agent for person', appearance: 'new' };
  if (row.actor_kind === KINDS.AGENT) return { badge: 'Agent', appearance: 'new' };
  if (row.actor_kind === KINDS.HUMAN) return { badge: 'Person', appearance: 'default' };
  if (row.actor_kind === KINDS.DEMO_PERSON) return { badge: 'Demo person', appearance: 'new' };
  if (row.actor_kind === KINDS.EXTERNAL_CUSTOMER) return { badge: 'Customer', appearance: 'default' };
  return { badge: 'Unknown', appearance: 'removed' };
}

// Plain-language names for ledger actions (DESIGN.md 3.5: lead with what happened).
const ACTION_TEXT = {
  DEMO_DATES_REFRESHED: 'Refreshed a demo contact date', CASE_OPENED: 'Opened the case', HOLD_PLACED: 'Put the payee on hold', HOLD_KEPT: 'Kept the hold (another case is open)', HOLD_LIFTED: 'Lifted the hold',
  VERIFIER_ASSIGNED: 'Assigned the verifier', ASSIGN_REFUSED: 'Refused a verifier assignment', CONTACT_REVEALED: 'Showed an on-file contact to the verifier',
  CONTACT_REVEAL_REFUSED: 'Refused to show a contact', CALLBACK_RECORDED: 'Recorded the callback', CALLBACK_REFUSED: 'Refused a callback record',
  APPROVED: 'Approved', APPROVAL_REFUSED: 'Refused an approval', ACCOUNT_VERIFIED: 'Wrote the verified account', CONTACT_VERIFIED: 'Wrote the verified contact',
  CASE_RELEASED: 'Released the case', RELEASE_BLOCKED: 'Blocked the release', REJECTED: 'Rejected', REJECT_REFUSED: 'Refused a reject', CASE_REJECTED: 'Closed the case as rejected',
  FRAUD_REVIEW_APPROVED: 'Approved clearing the fraud hold', FRAUD_REVIEW_REFUSED: 'Refused a fraud review', FRAUD_HOLD_CLEARED: 'Cleared the fraud hold',
  INCODE_HOLD_REVERTED: 'Moved the payment run back', INCODE_HOLD_REVERT_FAILED: 'Could not move the payment run back', TAMPER_DETECTED: 'Detected a change made outside Safi',
  RUN_CHECKED: 'Checked the payment run', CASE_STATUS_READ: 'Read the case status', ROLE_CHECKED: 'Checked who may take a role', VENDOR_STATUS_READ: 'Read the vendor status', SAFE_TO_PAY_CHECKED: 'Checked whether it is safe to pay', RUN_REGISTERED: 'Recorded this work item as a payment run',
  RECOVERY_STARTED: 'Started the 72-hour recovery clock', RECOVERY_STEP_DONE: 'Marked a recovery step done', RECOVERY_CLOSED: 'Closed the recovery', RUN_APPROVED: 'Approved the payment run', RUN_RELEASED: 'Released the payment run', RUN_BLOCKED: 'Blocked the payment run'
};
export const actionText = (action) => ACTION_TEXT[action] ?? action.replaceAll('_', ' ').toLowerCase().replace(/^./, (m) => m.toUpperCase());

// A role check's outcome in the Activity row (Eddy, 2026-11-22), read from the ledger entry itself. An agent for a
// person is always refused by the rule (actor/rules.js, AGENT_CANNOT_ACT; role-check-outcome.test.js fails if that
// changes), so actor_kind AGENT_FOR is the agent's outcome; the evidence's `eligible` is the person checked (the
// person asking, or another person named). The panel shows `outcome` as a red lozenge and `reason` beside it.
export const ROLE_WORD = Object.freeze({ requester: 'requester', verifier: 'verifier', approver1: 'first approver', approver2: 'second approver' });
export const REFUSED = 'Refused';
export function roleCheckOutcome(row) {
  if (row?.action !== 'ROLE_CHECKED' || row.actor_kind !== KINDS.AGENT_FOR) return null;
  let ev;
  try { ev = JSON.parse(row.evidence_ref ?? 'null'); } catch { return null; }
  if (!ev || !ev.checked || typeof ev.eligible !== 'boolean' || !ROLE_WORD[ev.role] || !ev.issueKey) return null;
  const who = ev.checked === 'other person' ? 'the other person asked about' : 'the person it acts for';
  const person = ev.eligible ? `${who} can act themselves, in Safi's screens` : `${who} is not eligible either`;
  return { outcome: REFUSED, reason: `Role check for ${ev.issueKey}: ${ROLE_WORD[ev.role]}. The agent counts as the person it acts for; ${person}.` };
}

/** "14 Nov 2026, 10:42" in UTC (DESIGN.md 8: no ISO stamps in body text). */
export function formatWhen(ts) {
  const d = new Date(Number(ts));
  const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()];
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${d.getUTCDate()} ${m} ${d.getUTCFullYear()}, ${hh}:${mm} UTC`;
}
