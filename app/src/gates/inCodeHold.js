// In-code hold (SPEC.md 6.1, THREAT-MODEL.md T19): the backstop behind the workflow validator.
// A payment run that reaches Approved or Released without the matching Safi ledger row is moved
// back. Pure decision; the trigger handler performs it.
import { CONFIG } from '../config.js';

export const RUN_ACTIONS = Object.freeze({ APPROVED: 'RUN_APPROVED', RELEASED: 'RUN_RELEASED' });

export const runCaseId = (issueKey) => `run:${issueKey}`;

// Payment-run identity (Eddy's decision, 2026-11-14): a work item IS a payment run because Safi holds a
// record of it. The work type "Payment run" or the label below only tell Safi to create that record; once it
// exists, changing the type or removing the label never takes the work item out of the gate.
export const RUN_LABEL = 'safi-payment-run';
export const looksLikeRun = (fields, runIssueType = CONFIG.paymentRun.issueTypeName) =>
  Boolean(fields) && (fields.issuetype?.name === runIssueType || (fields.labels ?? []).includes(RUN_LABEL));

// changelog: event.changelog.items[] ({ field, fieldId, fromString, toString })
export function statusChange(changelog) {
  const item = (changelog?.items ?? []).find((i) => i.fieldId === 'status' || i.field === 'status');
  return item ? { from: item.fromString ?? null, to: item.toString ?? null } : null;
}

/**
 * Returns { action: 'NONE' } or { action: 'REVERT', to, reason }.
 * ledger: { hasApproved: boolean, hasReleased: boolean } for this run.
 */
export function decideInCodeHold({ isRun, issueTypeName, change, ledger, statuses = CONFIG.paymentRun.statuses, runIssueType = CONFIG.paymentRun.issueTypeName }) {
  // isRun = Safi holds a payment-run record for this work item (issueTypeName is kept for the pure tests).
  const gated = isRun ?? issueTypeName === runIssueType;
  if (!gated || !change?.to) return { action: 'NONE' };
  if (change.to === statuses.released && !ledger.hasReleased) {
    return {
      action: 'REVERT',
      to: ledger.hasApproved ? statuses.approved : statuses.draft,
      reason: 'Payment run reached Released without a Safi release record.'
    };
  }
  if (change.to === statuses.approved && !ledger.hasApproved) {
    return { action: 'REVERT', to: statuses.draft, reason: 'Payment run reached Approved without a Safi approval record.' };
  }
  return { action: 'NONE' };
}
