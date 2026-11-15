// Group settings (SPEC.md 2.2 step 15 and 4.2; THREAT-MODEL.md B5, backlog #10; review R3).
// Four lists of Jira group names: approver, ap (accounts payable), payroll and team (R4).
// Changes are dual control: one Jira admin proposes with a reason, a different Jira admin approves with a reason,
// and the change takes effect SETTINGS_DELAY_HOURS later. Any admin can cancel a pending change. Every step is
// ledgered with the old and new values. Floors: the approver and AP lists can never be empty.
// Membership is checked per user (GET /rest/api/3/user/groups) and fails closed.
import { randomUUID } from 'node:crypto';
import { appendLedger, appendIntent } from '../ledger/append.js';
import { getControl, setControl } from '../controls/store.js';
import { KINDS } from '../actor/resolve.js';
import { isDemoPersonId } from '../actor/demoPeople.js';
import { HOUR_MS } from '../config.js';

const fail = (code, message) => Object.assign(new Error(message), { code });
const SAFI = Object.freeze({ kind: 'SYSTEM', via: 'system', displayName: 'Safi', humanAccountId: null, agentId: null });
export const SETTINGS_LEDGER_ID = 'settings:groups';
export const SETTINGS_DELAY_HOURS = 24;
export const GROUP_LISTS = Object.freeze(['approver', 'ap', 'payroll', 'team']);
export const LIST_LABEL = Object.freeze({ approver: 'Approver groups', ap: 'Accounts payable groups', payroll: 'Payroll groups', team: 'Team groups (rule R4)' });
const FLOORED = new Set(['approver', 'ap']);
const MAX_GROUPS = 20;
const EMPTY = Object.freeze({ approver: [], ap: [], payroll: [], team: [], seededForDemo: false });

// Which lists a role needs (proposed mapping, Eddy to confirm). A payroll case also needs a payroll group.
export const ROLE_LISTS = Object.freeze({
  VERIFIER: ['ap'], APPROVER: ['approver'], REJECT: ['ap', 'approver'], FRAUD_REVIEW: ['approver'],
  RUN_APPROVE: ['approver'], RUN_RELEASE: ['approver'], RECOVERY: ['approver', 'ap']
});
const ROLE_NAME = { VERIFIER: 'verifier', APPROVER: 'approver', REJECT: 'the person who rejects', FRAUD_REVIEW: 'fraud reviewer', RUN_APPROVE: 'payment run approver', RUN_RELEASE: 'payment run releaser', RECOVERY: 'recovery lead' };
const CASE_ROLES = new Set(['VERIFIER', 'APPROVER', 'FRAUD_REVIEW', 'REJECT']);

const readStored = async (db) => {
  const c = await getControl(db, 'groups');
  if (!c?.value) return { ...EMPTY };
  try { return { ...EMPTY, ...JSON.parse(c.value) }; } catch { return { ...EMPTY }; }
};

/** The groups in force now. Applies any approved change whose delay has passed (ledgered as Safi). */
export async function currentGroups(db, now = Date.now()) {
  const due = await db.query("SELECT change_id, setting, new_value FROM settings_changes WHERE state = 'APPROVED' AND effective_at <= ? ORDER BY effective_at ASC", [now]);
  for (const ch of due) {
    const res = await db.exec("UPDATE settings_changes SET state = 'APPLIED', closed_at = ? WHERE change_id = ? AND state = 'APPROVED'", [now, ch.change_id]);
    if (res.affectedRows !== 1) continue;
    const stored = await readStored(db);
    const value = JSON.parse(ch.new_value);
    await setControl(db, 'groups', JSON.stringify({ ...stored, [ch.setting]: value, seededForDemo: false }), now);
    await appendLedger(db, SETTINGS_LEDGER_ID, { actor: SAFI, action: 'SETTINGS_CHANGE_APPLIED', field: ch.setting, oldValue: JSON.stringify(stored[ch.setting] ?? []), newValue: ch.new_value, reason: 'Approved change took effect after the delay', evidenceRef: { changeId: ch.change_id } }, { now });
  }
  return readStored(db);
}

const requireAdmin = (actor, isAdmin) => {
  if (actor?.kind !== KINDS.HUMAN || !actor.humanAccountId || !isAdmin) throw fail('ADMIN_ONLY', 'Only a Jira admin can change Safi settings.');
};

/** Step 1: a Jira admin proposes a new value for one list. groupExists(name) checks the name in Jira (fails closed). */
export async function proposeGroupChange(db, actor, { setting, groups, reason }, { now = Date.now(), isAdmin = false, groupExists } = {}) {
  requireAdmin(actor, isAdmin);
  if (!GROUP_LISTS.includes(setting)) throw fail('BAD_SETTING', 'Unknown group setting.');
  if (!String(reason ?? '').trim()) throw fail('REASON_REQUIRED', 'Say why this change is needed.');
  const names = [...new Set((Array.isArray(groups) ? groups : String(groups ?? '').split(',')).map((g) => String(g).trim()).filter(Boolean))];
  if (names.length > MAX_GROUPS) throw fail('TOO_MANY', `At most ${MAX_GROUPS} groups per list.`);
  if (names.some((n) => n.length > 255)) throw fail('BAD_GROUP', 'A group name is longer than 255 characters.');
  if (FLOORED.has(setting) && names.length === 0) throw fail('FLOOR', `${LIST_LABEL[setting]} can't be empty: without them nobody can ${setting === 'ap' ? 'verify' : 'approve'}.`);
  if (typeof groupExists !== 'function') throw fail('GROUP_CHECK_UNAVAILABLE', "Safi couldn't check the group names in Jira. Nothing was changed.");
  for (const n of names) {
    let ok = false;
    try { ok = (await groupExists(n)) === true; } catch { throw fail('GROUP_CHECK_UNAVAILABLE', `Safi couldn't check the group "${n}" in Jira. Nothing was changed. Try again.`); }
    if (!ok) throw fail('NO_SUCH_GROUP', `There is no Jira group named "${n}". Nothing was changed.`);
  }
  const open = await db.query("SELECT change_id FROM settings_changes WHERE setting = ? AND state IN ('PROPOSED', 'APPROVED')", [setting]);
  if (open.length) throw fail('ALREADY_PENDING', `A change to ${LIST_LABEL[setting].toLowerCase()} is already pending. Approve or cancel it first.`);
  const stored = await currentGroups(db, now);
  const changeId = randomUUID();
  await db.exec('INSERT INTO settings_changes (change_id, setting, old_value, new_value, state, proposed_by, proposed_at, propose_reason) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [changeId, setting, JSON.stringify(stored[setting] ?? []), JSON.stringify(names), 'PROPOSED', actor.humanAccountId, now, reason]);
  await appendLedger(db, SETTINGS_LEDGER_ID, { actor, action: 'SETTINGS_CHANGE_PROPOSED', field: setting, oldValue: JSON.stringify(stored[setting] ?? []), newValue: JSON.stringify(names), reason, evidenceRef: { changeId } }, { now });
  return { changeId };
}

/** Step 2: a different Jira admin approves. The change takes effect SETTINGS_DELAY_HOURS later. */
export async function approveGroupChange(db, actor, changeId, { reason, now = Date.now(), isAdmin = false } = {}) {
  requireAdmin(actor, isAdmin);
  const [ch] = await db.query('SELECT * FROM settings_changes WHERE change_id = ?', [changeId]);
  if (!ch || ch.state !== 'PROPOSED') throw fail('NOT_PROPOSED', 'This change is not waiting for approval.');
  if (ch.proposed_by === actor.humanAccountId) {
    await appendLedger(db, SETTINGS_LEDGER_ID, { actor, action: 'SETTINGS_CHANGE_REFUSED', field: ch.setting, reason: 'The proposer cannot approve their own change', evidenceRef: { changeId, code: 'SAME_PERSON' } }, { now });
    throw fail('SAME_PERSON', 'A second, different Jira admin must approve a settings change.');
  }
  if (!String(reason ?? '').trim()) throw fail('REASON_REQUIRED', 'Say why you approve.');
  const effectiveAt = now + SETTINGS_DELAY_HOURS * HOUR_MS;
  await appendIntent(db, SETTINGS_LEDGER_ID, actor, 'APPROVE_SETTINGS_CHANGE', { changeId }, { now });
  const res = await db.exec("UPDATE settings_changes SET state = 'APPROVED', approved_by = ?, approved_at = ?, approve_reason = ?, effective_at = ? WHERE change_id = ? AND state = 'PROPOSED'", [actor.humanAccountId, now, reason, effectiveAt, changeId]);
  if (res.affectedRows !== 1) throw fail('CONCURRENT_UPDATE', 'The change was updated while you were working on it.');
  await appendLedger(db, SETTINGS_LEDGER_ID, { actor, action: 'SETTINGS_CHANGE_APPROVED', meaning: 'Approved settings change', field: ch.setting, oldValue: ch.old_value, newValue: ch.new_value, reason, evidenceRef: { changeId, effectiveAt, proposedBy: ch.proposed_by } }, { now });
  return { changeId, effectiveAt };
}

/** Any Jira admin may cancel a pending change (cancelling never weakens a control). */
export async function cancelGroupChange(db, actor, changeId, { reason, now = Date.now(), isAdmin = false } = {}) {
  requireAdmin(actor, isAdmin);
  if (!String(reason ?? '').trim()) throw fail('REASON_REQUIRED', 'Say why you cancel it.');
  const res = await db.exec("UPDATE settings_changes SET state = 'CANCELLED', closed_at = ? WHERE change_id = ? AND state IN ('PROPOSED', 'APPROVED')", [now, changeId]);
  if (res.affectedRows !== 1) throw fail('NOT_PENDING', 'This change is not pending.');
  await appendLedger(db, SETTINGS_LEDGER_ID, { actor, action: 'SETTINGS_CHANGE_CANCELLED', reason, evidenceRef: { changeId } }, { now });
  return { changeId };
}

export async function listGroupChanges(db) {
  const rows = await db.query('SELECT * FROM settings_changes ORDER BY proposed_at DESC');
  return rows.slice(0, 30).map((r) => ({ changeId: r.change_id, setting: r.setting, label: LIST_LABEL[r.setting] ?? r.setting, oldValue: JSON.parse(r.old_value ?? '[]'), newValue: JSON.parse(r.new_value), state: r.state,
    proposedBy: r.proposed_by, proposedAt: Number(r.proposed_at), proposeReason: r.propose_reason, approvedBy: r.approved_by, effectiveAt: r.effective_at ? Number(r.effective_at) : null }));
}

/**
 * Judge mode (SPEC.md 16): while demo mode is on and no groups were ever set, the approver, AP and payroll lists
 * are seeded with one group the admin belongs to, so the judge can act. Cleared when demo mode ends.
 */
export async function seedDemoGroups(db, admin, { getUserGroups, now = Date.now() }) {
  if ((await getControl(db, 'demo_mode'))?.value !== 'ON') return null;
  const stored = await readStored(db);
  if (stored.approver.length || stored.ap.length || (await getControl(db, 'groups'))) return stored;
  let mine;
  try { mine = await getUserGroups(admin.humanAccountId); if (!Array.isArray(mine)) throw new Error('unreadable'); } catch {
    throw fail('GROUP_LOOKUP_FAILED', "Safi couldn't read your Jira groups, so it can't set up the demo groups. Nothing was changed. Try again.");
  }
  const pick = mine.find((g) => /^jira-servicemanagement-users/.test(g)) ?? mine.find((g) => /^jira-software-users/.test(g)) ?? mine.find((g) => /^jira-users/.test(g)) ?? mine.find((g) => g !== 'site-admins') ?? mine[0];
  if (!pick) throw fail('NO_GROUPS', "You aren't in any Jira group, so Safi can't seed the demo groups.");
  const seeded = { approver: [pick], ap: [pick], payroll: [pick], team: [], seededForDemo: true };
  await setControl(db, 'groups', JSON.stringify(seeded), now);
  await appendLedger(db, SETTINGS_LEDGER_ID, { actor: admin, action: 'SETTINGS_SEEDED_FOR_DEMO', newValue: JSON.stringify(seeded), reason: `Demo mode: approver, AP and payroll groups set to ${pick} so the judge path works. Cleared when demo mode ends.` }, { now });
  return seeded;
}

/** When demo mode ends, seeded groups are removed: real groups come only through dual control. */
export async function clearDemoGroups(db, now = Date.now()) {
  const stored = await readStored(db);
  if (!stored.seededForDemo) return false;
  await setControl(db, 'groups', JSON.stringify({ ...EMPTY }), now);
  await appendLedger(db, SETTINGS_LEDGER_ID, { actor: SAFI, action: 'SETTINGS_DEMO_GROUPS_CLEARED', oldValue: JSON.stringify(stored), newValue: JSON.stringify(EMPTY), reason: 'Demo mode ended; a Jira admin sets real groups with dual control.' }, { now });
  return true;
}

/**
 * May this person take this role? Throws NO_GROUP_SET, NOT_IN_GROUP, GROUP_LOOKUP_FAILED or TEAM_CONFLICT.
 * ctx: { caseType, requesterId, requesterKind, ledgerId, getUserGroups, groups, now }. Demo people (issued only by the
 * judge seeder, only in demo mode) never reach the resolvers that call this.
 */
export async function requireGroupRole(db, actor, role, ctx) {
  const now = ctx.now ?? Date.now();
  const groups = ctx.groups ?? (await currentGroups(db, now));
  const lists = [...ROLE_LISTS[role]];
  const name = actor?.displayName ?? 'this person';
  const allowed = lists.flatMap((l) => groups[l] ?? []);
  if (allowed.length === 0) throw fail('NO_GROUP_SET', `No ${lists.map((l) => LIST_LABEL[l].toLowerCase()).join(' or ')} are set in Safi, so nobody can be ${ROLE_NAME[role]} yet. Nothing was changed. A Jira admin sets them on the admin page, tab Settings.`);
  const lookup = async (accountId, whose) => {
    try {
      if (typeof ctx.getUserGroups !== 'function') throw new Error('no lookup');
      const g = await ctx.getUserGroups(accountId);
      if (!Array.isArray(g)) throw new Error('unreadable');
      return g;
    } catch (e) {
      if (ctx.ledgerId) await appendLedger(db, ctx.ledgerId, { actor: SAFI, action: 'GROUP_LOOKUP_FAILED', newValue: whose, evidenceRef: { role, error: String(e?.message ?? 'error').slice(0, 80) } }, { now }).catch(() => {});
      throw fail('GROUP_LOOKUP_FAILED', `Safi couldn't check group membership for ${whose === 'requester' ? 'the requester' : name}, so ${name} can't be ${ROLE_NAME[role]} right now. Nothing was changed. Try again, or ask a Jira admin to check Safi's Health check.`);
    }
  };
  const mine = await lookup(actor.humanAccountId, 'candidate');
  if (!allowed.some((g) => mine.includes(g))) throw fail('NOT_IN_GROUP', `${name} isn't in ${lists.map((l) => LIST_LABEL[l].toLowerCase()).join(' or ')} set in Safi, so they can't be ${ROLE_NAME[role]}. Nothing was changed.`);
  if (ctx.caseType === 'PAYROLL_BANK_CHANGE' && (role === 'VERIFIER' || role === 'APPROVER')) {
    if (!(groups.payroll ?? []).length) throw fail('NO_GROUP_SET', `No payroll groups are set in Safi, so nobody can be ${ROLE_NAME[role]} on a payroll change yet. Nothing was changed.`);
    if (!groups.payroll.some((g) => mine.includes(g))) throw fail('NOT_IN_GROUP', `${name} isn't in a payroll group set in Safi, so they can't be ${ROLE_NAME[role]} on a payroll change. Nothing was changed.`);
  }
  // R4: with team groups set, the verifier and approvers may not share one with an internal requester.
  if (CASE_ROLES.has(role) && (groups.team ?? []).length && ctx.requesterId && ctx.requesterKind === KINDS.HUMAN && !isDemoPersonId(ctx.requesterId)) {
    const theirs = await lookup(ctx.requesterId, 'requester');
    const shared = groups.team.filter((g) => theirs.includes(g) && mine.includes(g));
    if (shared.length) throw fail('TEAM_CONFLICT', `${name} is in the requester's team group (${shared[0]}), so they can't be ${ROLE_NAME[role]} (rule R4). Nothing was changed.`);
  }
  return { ok: true };
}
