// Issue panel resolver functions. Every call is UI-only (assertUiContext) and resolved by the
// actor engine before anything else runs. deps: { lookupUser, isJiraAdmin, getUserGroups, groups?, now }
// Group roles (review R3): a named person must be in the groups set in Safi settings for the role they take.
import { assertUiContext } from '../gates/policy.js';
import { resolveActor, SOURCES, describeActor } from '../actor/resolve.js';
import { getCaseByIssue, getRoles, assignVerifier, approve, reject, approveFraudReview, decisionCounts, APPROVAL_MEANING, FRAUD_CLEAR_MEANING } from '../cases/service.js';
import { getPayee, listContacts, verifiedAccounts, getRegistryVersion, listVendors } from '../registry/repo.js';
import { callbackOptions } from '../gates/contacts.js';
import { readLedger, verifyCaseChain } from '../ledger/read.js';
import { runCaseId } from '../gates/inCodeHold.js';
import { loadDemoData } from '../registry/demo.js';
import { progressStages, whyHeld, nextAction, actorBadge, actionText, formatWhen, roleCheckOutcome } from '../cases/view.js';
import { CALLBACK_SCREEN_MODULE_KEY } from '../reveal/contactReveal.js';
import { previewRun, approveRun, releaseRun, confirmFirstPayment, getRun, firstPaymentExclusions, registerRun, recordBlockedView } from '../payments/service.js';
import { looksLikeRun } from '../gates/inCodeHold.js';
import { CONFIG } from '../config.js';
import { isDemoPersonId, demoPersonName } from '../actor/demoPeople.js';
import { isFrozen } from '../controls/freeze.js';
import { openAlarms } from '../controls/alarms.js';
import { otherOpenCases } from '../cases/hold.js';
import { OPEN_STATES } from '../cases/stateMachine.js';
import { getControl } from '../controls/store.js';
import { requireGroupRole } from '../settings/groups.js';

// Ledger rows as timeline entries: newest first, with a kind badge so people and agents differ.
// Intent rows (backlog #6) stay in the ledger and its hash chain but are not shown as separate events.
export const timeline = (rows) => rows.filter((r) => !String(r.action).startsWith('INTENT_')).reverse().map((r) => ({ ...timelineRow(r), ...(roleCheckOutcome(r) ?? {}) }));
const timelineRow = (r) => ({
  seq: Number(r.seq), when: formatWhen(r.ts), action: r.action, text: actionText(r.action), ...actorBadge(r),
  actor: describeActor({ kind: r.actor_kind, humanAccountId: r.human_account_id, agentId: r.agent_id, displayName: r.display_name_at_time }),
  accountId: r.actor_kind === 'HUMAN' ? r.human_account_id : null,
  reason: r.reason, meaning: r.meaning, newValue: r.field === 'verified_account' || r.field === 'contact' ? r.new_value : null
});

async function isDemoVerification(db, verifiedCaseId) {
  if (verifiedCaseId === 'demo') return true;
  if (!verifiedCaseId) return false;
  const [row] = await db.query('SELECT is_demo FROM cases WHERE case_id = ?', [verifiedCaseId]);
  return Number(row?.is_demo) === 1;
}

async function caller(req, deps) {
  const { accountId } = assertUiContext(req.context);
  return resolveActor({ type: SOURCES.UI, accountId }, deps.lookupUser);
}

// Display names for the people on a case, looked up once per panel load.
async function namesFor(ids, lookupUser) {
  const out = {};
  for (const id of new Set(ids.filter(Boolean))) {
    if (isDemoPersonId(id)) { out[id] = { accountId: id, displayName: demoPersonName(id), kind: 'demo' }; continue; }
    const u = await lookupUser(id).catch(() => null);
    out[id] = { accountId: id, displayName: u?.displayName ?? null, kind: u?.accountType === 'customer' ? 'customer' : 'person' };
  }
  return out;
}

export function panelHandlers(db, deps) {
  const now = () => deps.now ?? Date.now();
  const issueKeyOf = (req) => req.context?.extension?.issue?.key;
  // Review R2: a case action never trusts a case id from the client. The case is the one Safi holds for the
  // work item this panel is open on; a different id in the payload is refused.
  const boundCase = async (req) => {
    const c = await getCaseByIssue(db, issueKeyOf(req));
    if (!c) throw Object.assign(new Error('This work item has no Safi case. Nothing was changed.'), { code: 'NO_CASE_HERE' });
    if (req.payload?.caseId && req.payload.caseId !== c.case_id) throw Object.assign(new Error('That case does not belong to this work item. Nothing was changed.'), { code: 'CASE_MISMATCH' });
    return c;
  };
  // Agents, customers and unknown callers are refused (and ledgered) by the case service itself; a named person
  // must also hold the role's group. Fails closed on any lookup error.
  const groupRole = async (actor, role, c, ledgerId) => {
    if (actor?.kind !== 'HUMAN') return;
    await requireGroupRole(db, actor, role, { caseType: c?.type, requesterId: c?.requester_account_id, requesterKind: c?.requester_kind, ledgerId: ledgerId ?? c?.case_id, getUserGroups: deps.getUserGroups, groups: deps.groups, now: now() });
  };
  const isAdmin = async () => (deps.isJiraAdmin ? deps.isJiraAdmin().catch(() => false) : false);
  // Payment run panel (gate rows 10 to 12): the file check, the line table and one primary action.
  // A payment run is a work item Safi holds a record for; the work type or the label only creates that record.
  async function isRunItem(issueKey, info) {
    if (looksLikeRun({ issuetype: { name: info.issueType }, labels: info.labels })) await registerRun(db, issueKey, { now: now(), source: 'work type or label in the panel' });
    return Boolean(await getRun(db, issueKey));
  }
  async function runView(issueKey, info, actor, runRows) {
    const found = await getRun(db, issueKey);
    const run = found && found.state !== 'DRAFT' ? found : null;
    const base = { isPaymentRun: true, timeline: timeline(runRows), state: run?.state ?? 'DRAFT', file: info.file ? { name: info.file.name, size: info.file.size, tooLarge: Boolean(info.file.tooLarge) } : null };
    if (!info.file || info.file.tooLarge) return { ...base, check: null, next: null };
    const check = await previewRun(db, issueKey, info.file.text, { now: now(), creatorAccountId: info.creatorAccountId });
    await recordBlockedView(db, issueKey, actor, check, { now: now(), priorRows: runRows });
    const me = actor.kind === 'HUMAN' ? actor.humanAccountId : null;
    const isCreator = me && me === info.creatorAccountId;
    let next = null;
    if (!me) next = { primary: null, waiting: 'Only a named person can approve or release a payment run.' };
    else if (!run) next = isCreator ? { primary: null, waiting: 'You created this payment run, so someone else must approve it.' } : { primary: 'APPROVE_RUN', label: 'Approve payment run', disabled: !check.ok };
    else if (run.state === 'APPROVED') {
      // Initiator, approver and releaser are three different people.
      next = me === run.created_by ? { primary: null, waiting: 'You created this payment run, so a third person must release it.' }
        : me === run.approved_by ? { primary: null, waiting: 'You approved this payment run, so someone else must release it.' }
        : { primary: 'RELEASE_RUN', label: 'Release payment run', disabled: !check.ok };
    } else next = { primary: null, waiting: 'Released. Upload exactly this file to the bank and match the control totals.' };
    const blockedOnFirst = check.lines.filter((l) => l.blocks.some((b) => b.code === 'B7_FIRST_PAYMENT_UNCONFIRMED')).map((l) => l.payment_id);
    const needsConfirm = [];
    for (const id of blockedOnFirst) if (me && !(await firstPaymentExclusions(db, issueKey, id, info.creatorAccountId)).excluded.has(me)) needsConfirm.push(id);
    return { ...base, check, next, canConfirmFirstPayments: needsConfirm.length > 0, needsConfirm, approvedHash: run?.approved_file_hash ?? null };
  }
  const runAction = async (req, fn) => {
    const actor = await caller(req, deps);
    const key = issueKeyOf(req);
    const info = await deps.getRunFile(key);
    if (!(await isRunItem(key, info))) throw Object.assign(new Error('This work item is not a payment run.'), { code: 'NOT_A_RUN' });
    if (!info.file?.text) throw Object.assign(new Error('Attach the payment file (CSV) first.'), { code: 'NO_FILE' });
    return fn(actor, key, info);
  };

  return {
    async approveRun(req) {
      return runAction(req, async (actor, key, info) => {
        await groupRole(actor, 'RUN_APPROVE', null, runCaseId(key));
        const run = await approveRun(db, key, actor, info.file.text, { creatorAccountId: info.creatorAccountId, now: now() });
        const moved = deps.transitionTo ? await deps.transitionTo(key, CONFIG.paymentRun.statuses.approved) : { ok: false };
        return { run, moved: moved.ok };
      });
    },
    async releaseRun(req) {
      return runAction(req, async (actor, key, info) => {
        await groupRole(actor, 'RUN_RELEASE', null, runCaseId(key));
        const run = await releaseRun(db, key, actor, info.file.text, { now: now() });
        const moved = deps.transitionTo ? await deps.transitionTo(key, CONFIG.paymentRun.statuses.released) : { ok: false };
        return { run, moved: moved.ok };
      });
    },
    async confirmFirstPayment(req) {
      return runAction(req, (actor, key, info) => confirmFirstPayment(db, key, actor, req.payload?.paymentId, { creatorAccountId: info.creatorAccountId, reason: req.payload?.reason, now: now() }));
    },
    async getPanel(req) {
      const actor = await caller(req, deps);
      const issueKey = issueKeyOf(req);
      const c = issueKey ? await getCaseByIssue(db, issueKey) : null;
      const registry = { version: await getRegistryVersion(db), vendors: (await listVendors(db)).length };
      const viewer = { label: describeActor(actor), kind: actor.kind, accountId: actor.humanAccountId ?? null };
      // Kill switch and alarms show on every Safi panel until two admins deal with them (SPEC.md 6.7).
      const controls = { frozen: await isFrozen(db), alarms: (await openAlarms(db)).map((a) => a.text), demoBanner: (await getControl(db, 'demo_mode'))?.value === 'ON' ? CONFIG.demoBanner : null };
      if (!c) {
        const runRows = issueKey ? await readLedger(db, runCaseId(issueKey)) : [];
        const runInfo = issueKey && deps.getRunFile ? await deps.getRunFile(issueKey).catch(() => null) : null;
        const isRun = runInfo ? await isRunItem(issueKey, runInfo) : false;
        return {
          viewer, registry, controls, canLoadDemo: !isRun && registry.vendors === 0 && (await isAdmin()), case: null,
          run: isRun ? await runView(issueKey, runInfo, actor, runRows) : runRows.length ? { timeline: timeline(runRows) } : null
        };
      }
      const roles = await getRoles(db, c);
      const counts = await decisionCounts(db, c.case_id);
      const people = await namesFor([roles.REQUESTER, roles.VERIFIER, roles.APPROVER1, roles.APPROVER2], deps.lookupUser);
      const payeeRow = c.owner_type ? await getPayee(db, c.owner_type, c.owner_id) : null;
      const payee = payeeRow && { id: c.owner_id, type: c.owner_type, status: payeeRow.status, beforeHold: payeeRow.status === 'HOLD' && payeeRow.status_before_hold && payeeRow.status_before_hold !== 'HOLD' ? payeeRow.status_before_hold : null, name: payeeRow.legal_name ?? payeeRow.display_name, isDemo: Number(payeeRow.is_demo) === 1 };
      const contacts = payeeRow ? callbackOptions(await listContacts(db, c.owner_type, c.owner_id), now()) : [];
      // "(demo history)" only on seeded accounts (verified_case_id 'demo') or ones a demo case verified, never on one a
      // real case verified on a demo payee (third re-score, 2026-11-22: AP-2's own release showed "(demo history)").
      const accounts = payeeRow ? await Promise.all((await verifiedAccounts(db, c.owner_type, c.owner_id)).map(async (a) => ({
        masked: a.account_masked, scheme: a.scheme, verifiedAt: formatWhen(a.verified_at), demoHistory: await isDemoVerification(db, a.verified_case_id)
      }))) : [];
      // A closed case whose payee is still on hold says why: other open cases on the same payee keep it held.
      if (payee && payee.status === 'HOLD' && !OPEN_STATES.includes(c.state)) payee.heldByOthers = await otherOpenCases(db, c.owner_type, c.owner_id, c.case_id);
      const chain = [
        { role: 'Requester', id: roles.REQUESTER },
        { role: 'Verifier', id: roles.VERIFIER },
        { role: 'Approver 1', id: roles.APPROVER1 },
        { role: 'Approver 2', id: roles.APPROVER2 }
      ].map((p) => ({ role: p.role, accountId: p.id ?? null, displayName: p.id ? people[p.id]?.displayName : null, isCustomer: p.id ? people[p.id]?.kind === 'customer' : false, isDemoPerson: p.id ? people[p.id]?.kind === 'demo' : false }));
      return {
        viewer, registry, controls,
        case: {
          caseId: c.case_id, type: c.type, state: c.state, isDemoCase: Number(c.is_demo) === 1, fraudSuspected: Number(c.fraud_suspected) === 1, fraudReview: c.fraud_review_state ?? null,
          intakeSource: c.intake_source ?? null, requested: { ...JSON.parse(c.requested_values_masked ?? '{}'), scheme: c.requested_scheme ?? null }, payee, contacts, accounts, chain,
          stages: progressStages(c, roles, counts), why: whyHeld(c, payee), next: nextAction(c, roles, actor, { ...counts, people }),
          meanings: { approve: APPROVAL_MEANING, clearFraud: FRAUD_CLEAR_MEANING }, callbackModuleKey: CALLBACK_SCREEN_MODULE_KEY
        },
        timeline: timeline(await readLedger(db, c.case_id))
      };
    },
    async verifyChain(req) {
      await caller(req, deps);
      const issueKey = issueKeyOf(req);
      const c = await getCaseByIssue(db, issueKey);
      return verifyCaseChain(db, c ? c.case_id : runCaseId(issueKey));
    },
    // Demo data is for Jira admins only, and only into an empty or demo-only registry (THREAT-MODEL.md B10).
    async loadDemoData(req) {
      const actor = await caller(req, deps);
      return loadDemoData(db, actor, { now: now(), isAdmin: await isAdmin() });
    },
    // The verifier records the callback on the callback screen (callback.js), not here.
    async assignVerifier(req) {
      const actor = await caller(req, deps);
      const verifier = req.payload?.verifierAccountId
        ? await resolveActor({ type: SOURCES.UI, accountId: req.payload.verifierAccountId }, deps.lookupUser)
        : actor;
      const c = await boundCase(req);
      await groupRole(verifier, 'VERIFIER', c);
      return assignVerifier(db, c.case_id, actor, verifier, { now: now(), reason: req.payload?.reason });
    },
    async approveFraudReview(req) {
      const actor = await caller(req, deps);
      const c = await boundCase(req);
      await groupRole(actor, 'FRAUD_REVIEW', c);
      return approveFraudReview(db, c.case_id, actor, req.payload, { now: now() });
    },
    async approve(req) {
      const actor = await caller(req, deps);
      const c = await boundCase(req);
      await groupRole(actor, 'APPROVER', c);
      return approve(db, c.case_id, actor, req.payload, { now: now() });
    },
    async reject(req) {
      const actor = await caller(req, deps);
      const c = await boundCase(req);
      await groupRole(actor, 'REJECT', c);
      return reject(db, c.case_id, actor, req.payload, { now: now() });
    }
  };
}
