// Break-glass for one payment run (SPEC.md 6.7, THREAT-MODEL.md G4 and 6.1, backlog #3).
// Two distinct Jira admins, neither the run's creator, each with a reason; one run; valid 24 hours.
// It overrides only B4 (payee on hold) and B7 (first-payment watch). Never B1, B2, B3, B5, B6 or B8,
// and never the kill switch: it can pay a held payee's old verified account, never a new one.
import { randomUUID } from 'node:crypto';
import { appendLedger, appendIntent } from '../ledger/append.js';
import { KINDS } from '../actor/resolve.js';
import { runCaseId } from '../gates/inCodeHold.js';
import { BLOCKS } from '../gates/paymentRun.js';

const fail = (code, message) => Object.assign(new Error(message), { code });
export const BREAK_GLASS_HOURS = 24;
export const OVERRIDABLE = Object.freeze([BLOCKS.B4, BLOCKS.B7]);

// Review R10: an unknown creator refuses (as approveRun does); null never matches "not the creator".
async function requireKnownCreator(db, actor, issueKey, creatorAccountId, now) {
  if (creatorAccountId) return;
  await appendLedger(db, runCaseId(issueKey), { actor, action: 'BREAK_GLASS_REFUSED', reason: 'Creator of the run could not be read', evidenceRef: { code: 'CREATOR_UNKNOWN' } }, { now }).catch(() => {});
  throw fail('CREATOR_UNKNOWN', "Safi couldn't tell who created this payment run, so it can't check that you aren't its creator. Nothing was changed. Try again in a minute.");
}

const requireAdmin = (actor, isAdmin) => {
  if (actor?.kind !== KINDS.HUMAN || !actor.humanAccountId || !isAdmin) throw fail('ADMIN_ONLY', 'Only a Jira admin can use break-glass.');
};

export async function requestBreakGlass(db, actor, issueKey, { reason, creatorAccountId, now = Date.now(), isAdmin = false } = {}) {
  requireAdmin(actor, isAdmin);
  await requireKnownCreator(db, actor, issueKey, creatorAccountId, now);
  if (actor.humanAccountId === creatorAccountId) throw fail('IS_CREATOR', "The run's creator can't request break-glass for it.");
  if (!String(reason ?? '').trim()) throw fail('REASON_REQUIRED', 'Say why this run must be paid now.');
  const open = await db.query("SELECT bg_id FROM break_glass WHERE issue_key = ? AND state IN ('REQUESTED', 'ACTIVE')", [issueKey]);
  if (open.length) throw fail('ALREADY_OPEN', 'Break-glass is already requested or active for this run.');
  const bgId = randomUUID();
  await db.exec('INSERT INTO break_glass (bg_id, issue_key, state, requested_by, requested_at, approved_by, approved_at, expires_at, reason) VALUES (?, ?, ?, ?, ?, NULL, NULL, NULL, ?)',
    [bgId, issueKey, 'REQUESTED', actor.humanAccountId, now, reason]);
  await appendLedger(db, runCaseId(issueKey), { actor, action: 'BREAK_GLASS_REQUESTED', reason, evidenceRef: { bgId } }, { now });
  return { bgId };
}

export async function approveBreakGlass(db, actor, bgId, { reason, creatorAccountId, now = Date.now(), isAdmin = false } = {}) {
  requireAdmin(actor, isAdmin);
  const [bg] = await db.query('SELECT * FROM break_glass WHERE bg_id = ?', [bgId]);
  if (!bg || bg.state !== 'REQUESTED') throw fail('NOT_REQUESTED', 'This break-glass request is not waiting for approval.');
  if (actor.humanAccountId === bg.requested_by) throw fail('SAME_PERSON', 'A second, different admin must approve break-glass.');
  await requireKnownCreator(db, actor, bg.issue_key, creatorAccountId, now);
  if (actor.humanAccountId === creatorAccountId) throw fail('IS_CREATOR', "The run's creator can't approve break-glass for it.");
  if (!String(reason ?? '').trim()) throw fail('REASON_REQUIRED', 'Say why you approve.');
  await appendIntent(db, runCaseId(bg.issue_key), actor, 'ACTIVATE_BREAK_GLASS', { bgId }, { now });
  const expires = now + BREAK_GLASS_HOURS * 3600 * 1000;
  await db.exec("UPDATE break_glass SET state = 'ACTIVE', approved_by = ?, approved_at = ?, expires_at = ? WHERE bg_id = ? AND state = 'REQUESTED'", [actor.humanAccountId, now, expires, bgId]);
  await appendLedger(db, runCaseId(bg.issue_key), { actor, action: 'BREAK_GLASS_APPROVED', meaning: 'Approved break-glass', reason, evidenceRef: { bgId, expiresAt: expires, overrides: OVERRIDABLE } }, { now });
  return { bgId, expiresAt: expires };
}

/** The break-glass that may apply to this run now (ACTIVE and not expired), or one already USED for it. */
export async function breakGlassFor(db, issueKey, now = Date.now()) {
  const rows = await db.query("SELECT * FROM break_glass WHERE issue_key = ? AND state IN ('ACTIVE', 'USED') ORDER BY requested_at DESC", [issueKey]);
  return rows.find((r) => r.state === 'USED' || Number(r.expires_at) > now) ?? null;
}

/** Split release blocks into the ones break-glass may override and the ones it never may. */
export function applyBreakGlass(blocks, bg) {
  if (!bg) return { blocks, overridden: [] };
  const overridden = blocks.filter((b) => OVERRIDABLE.includes(b.code));
  return { blocks: blocks.filter((b) => !OVERRIDABLE.includes(b.code)), overridden };
}

export async function listBreakGlass(db) {
  const rows = await db.query('SELECT bg_id, issue_key, state, requested_by, requested_at, approved_by, expires_at, reason FROM break_glass ORDER BY requested_at DESC');
  return rows.map((r) => ({ bgId: r.bg_id, issueKey: r.issue_key, state: r.state, requestedBy: r.requested_by, requestedAt: Number(r.requested_at), approvedBy: r.approved_by, expiresAt: r.expires_at ? Number(r.expires_at) : null, reason: r.reason }));
}
