// avi:jira:updated:issue -> in-code hold for payment runs (backstop behind the validator).
// deps: { getIssue(key), lookupUser(accountId), transitionTo(key, status), addComment(key, text), now }
import { decideInCodeHold, statusChange, runCaseId, RUN_ACTIONS } from '../gates/inCodeHold.js';
import { hasAction } from '../ledger/read.js';
import { appendLedger, appendIntent } from '../ledger/append.js';
import { resolveActor, SOURCES, describeActor } from '../actor/resolve.js';
import { SAFI_ACTOR } from '../cases/hold.js';
import { raiseAlarm } from '../controls/alarms.js';

export async function handleIssueUpdated(db, event, deps) {
  const key = event?.issue?.key;
  const change = statusChange(event?.changelog);
  if (!key || !change) return { action: 'NONE' };
  const issueTypeName = event.issue.fields?.issuetype?.name ?? (await deps.getIssue(key)).fields?.issuetype?.name;
  const caseId = runCaseId(key);
  const ledger = {
    hasApproved: await hasAction(db, caseId, RUN_ACTIONS.APPROVED),
    hasReleased: await hasAction(db, caseId, RUN_ACTIONS.RELEASED)
  };
  const decision = decideInCodeHold({ issueTypeName, change, ledger });
  if (decision.action !== 'REVERT') return decision;

  const changedBy = await resolveActor({ type: SOURCES.EVENT, accountId: event.atlassianId }, deps.lookupUser);
  const now = deps.now ?? Date.now();
  await appendIntent(db, caseId, SAFI_ACTOR, 'REVERT_RUN', { from: change.to, to: decision.to }, { now });
  const moved = await deps.transitionTo(key, decision.to);
  await appendLedger(db, caseId, {
    actor: SAFI_ACTOR,
    action: moved.ok ? 'INCODE_HOLD_REVERTED' : 'INCODE_HOLD_REVERT_FAILED',
    field: 'status', oldValue: change.to, newValue: moved.ok ? decision.to : change.to,
    reason: moved.ok ? decision.reason : `${decision.reason} Revert failed: ${moved.reason}`,
    evidenceRef: { from: change.from, to: change.to, changedByKind: changedBy.kind, changedBy: changedBy.humanAccountId ?? changedBy.agentId ?? null }
  }, { now });
  if (!moved.ok) await raiseAlarm(db, 'INCODE_HOLD_REVERT_FAILED', `Payment run ${key} reached ${change.to} and could not be moved back (${moved.reason})`, { now });
  await deps.addComment(key, moved.ok
    ? `Safi moved this payment run back to ${decision.to}. ${decision.reason} Changed by ${describeActor(changedBy)}.`
    : `Safi could not move this payment run back to ${decision.to} (${moved.reason}). ${decision.reason} Do not send this run to the bank.`);
  return { ...decision, moved: moved.ok };
}
