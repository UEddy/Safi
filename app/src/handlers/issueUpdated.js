// avi:jira:updated:issue -> in-code hold for payment runs (backstop behind the validator).
// deps: { getIssue(key), getRunFile(key), lookupUser(accountId), transitionTo(key, status), addComment(key, text), now }
import { decideInCodeHold, statusChange, runCaseId, RUN_ACTIONS, looksLikeRun } from '../gates/inCodeHold.js';
import { registerRun, getRun, RUN_STATES } from '../payments/service.js';
import { sha256Hex } from '../crypto/hash.js';
import { CONFIG } from '../config.js';
import { appendLedger, appendIntent } from '../ledger/append.js';
import { resolveActor, SOURCES, describeActor } from '../actor/resolve.js';
import { SAFI_ACTOR } from '../cases/hold.js';
import { raiseAlarm } from '../controls/alarms.js';

export async function handleIssueUpdated(db, event, deps) {
  const key = event?.issue?.key;
  if (!key) return { action: 'NONE' };
  const now0 = deps.now ?? Date.now();
  // Register the payment-run record whenever the work type or label says "payment run" (event fields, no extra call).
  if (looksLikeRun(event.issue.fields)) await registerRun(db, key, { now: now0, source: 'work type or label on update' });
  const change = statusChange(event?.changelog);
  if (!change) return { action: 'NONE' };
  if (!event.issue.fields && looksLikeRun((await deps.getIssue(key)).fields)) await registerRun(db, key, { now: now0, source: 'work type or label' });
  // Gated because Safi holds a record, not because of the current type or label (they can be changed).
  const isRun = Boolean(await getRun(db, key));
  const caseId = runCaseId(key);
  // Review R4: decide from Safi's run record and the file attached now, not from ledger history. A file that
  // can't be read counts as not the approved file (fail closed).
  const statuses = CONFIG.paymentRun.statuses;
  const run = isRun ? await getRun(db, key) : null;
  let fileHash = null;
  if (run && (change.to === statuses.approved || change.to === statuses.released)) {
    try {
      const info = deps.getRunFile ? await deps.getRunFile(key) : null;
      fileHash = typeof info?.file?.text === 'string' ? sha256Hex(info.file.text) : null;
    } catch { fileHash = null; }
  }
  const fileOk = Boolean(run?.approved_file_hash) && fileHash === run.approved_file_hash;
  const ledger = {
    hasApproved: Boolean(run) && run.state !== RUN_STATES.DRAFT && fileOk,
    hasReleased: run?.state === RUN_STATES.RELEASED && fileOk,
    fileMismatch: Boolean(run) && run.state !== RUN_STATES.DRAFT && !fileOk
  };
  const decision = decideInCodeHold({ isRun, change, ledger });
  if (decision.action !== 'REVERT') {
    // A run moved back out of Released is flagged: it may be re-sent with a different file.
    if (run?.state === RUN_STATES.RELEASED && change.from === statuses.released && change.to !== statuses.released) {
      const t = deps.now ?? Date.now();
      await appendLedger(db, caseId, { actor: SAFI_ACTOR, action: 'RUN_MOVED_BACK', field: 'status', oldValue: change.from, newValue: change.to, reason: 'A released payment run was moved back in Jira; Safi checks the file again if it reaches Approved or Released.' }, { now: t });
      await raiseAlarm(db, 'RUN_MOVED_BACK', `Payment run ${key} was moved from ${change.from} back to ${change.to}`, { now: t });
      return { action: 'FLAGGED' };
    }
    return decision;
  }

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
