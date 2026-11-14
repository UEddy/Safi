// In-code hold (SPEC.md 6.1, THREAT-MODEL.md T19): the backstop behind the workflow validator.
// A payment run that reaches Approved or Released without the matching Safi ledger row is moved
// back. Pure decision; the trigger handler performs it.
import { CONFIG } from '../config.js';

export const RUN_ACTIONS = Object.freeze({ APPROVED: 'RUN_APPROVED', RELEASED: 'RUN_RELEASED' });

export const runCaseId = (issueKey) => `run:${issueKey}`;

// changelog: event.changelog.items[] ({ field, fieldId, fromString, toString })
export function statusChange(changelog) {
  const item = (changelog?.items ?? []).find((i) => i.fieldId === 'status' || i.field === 'status');
  return item ? { from: item.fromString ?? null, to: item.toString ?? null } : null;
}

/**
 * Returns { action: 'NONE' } or { action: 'REVERT', to, reason }.
 * ledger: { hasApproved: boolean, hasReleased: boolean } for this run.
 */
export function decideInCodeHold({ issueTypeName, change, ledger, statuses = CONFIG.paymentRun.statuses, runIssueType = CONFIG.paymentRun.issueTypeName }) {
  if (issueTypeName !== runIssueType || !change?.to) return { action: 'NONE' };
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
