// Safi global page resolver (jira:globalPage safi-callback-screen). Tabs: My callbacks and Registry.
// It is the only resolver that can reveal an on-file contact value, and only through
// revealContactForCallback (assigned verifier, case HELD, selectable contact, ledgered first).
// Also the Recovery tab for Jira admins and the configured approver and AP groups (SPEC.md 2.4).
// deps: { lookupUser, canBrowse(issueKey) as the user, isJiraAdmin, getUserGroups, groups, now }
import { resolveActor, SOURCES, describeActor } from '../actor/resolve.js';
import { latestOfAction } from '../ledger/read.js';
import { getCase, getRoles, recordCallback, casesAwaitingCallbackBy, OUTCOMES } from '../cases/service.js';
import { listContacts, getPayee, listVendors, verifiedAccounts, OWNER } from '../registry/repo.js';
import { callbackOptions } from '../gates/contacts.js';
import { assertCallbackScreen, revealContactForCallback } from '../reveal/contactReveal.js';
import { formatWhen } from '../cases/view.js';
import { CONFIG, DAY_MS } from '../config.js';
import { getControl } from '../controls/store.js';
import { demoModeState } from '../registry/demo.js';
import { recoveryAccess, startRecovery, markRecoveryStep, listRecoveries } from '../recovery/service.js';
import { requireGroupRole, currentGroups } from '../settings/groups.js';
import { isAuthError } from '../platform/authError.js';

// The guided script (SPEC.md 2.2 step 4). Asking for the current account's last four digits before
// anything is revealed follows the Bitdefender template cited in THREAT-MODEL.md A8.
export const CALLBACK_SCRIPT = Object.freeze([
  'Call the number on file below. Never use a number from the request, an email signature or an invoice.',
  'Introduce yourself and say you are confirming a requested change to payment details.',
  'Ask the person to state the payee name and the last four digits of the account you pay today. Do not say them first.',
  'Ask them to read out the new account details they requested, and compare them with the request.',
  'Record what you heard. If they did not ask for this change, record "Denied": the payee stays held and a fraud review opens.'
]);

const payeeName = (p) => p?.legal_name ?? p?.display_name ?? null;

// The latest is-safe-to-pay question about a payee, from its own ledger (vendor:<id>), so a judge can see the
// entry the Payment runner step creates (Eddy, 2026-11-17). Only what the ledger row holds: when, who (as the
// agent for whom), the decision and the reason code with the masked account. Never an account number.
export async function lastSafeToPayCheck(db, vendorId) {
  // G3: one indexed row, not the vendor's whole ledger, on every Registry load.
  const r = await latestOfAction(db, `vendor:${vendorId}`, 'SAFE_TO_PAY_CHECKED');
  if (!r) return null;
  return { when: formatWhen(r.ts), by: describeActor({ kind: r.actor_kind, humanAccountId: r.human_account_id, agentId: r.agent_id, displayName: r.display_name_at_time }), decision: r.new_value, reason: r.reason };
}

export function callbackHandlers(db, deps) {
  const now = () => deps.now ?? Date.now();
  const caller = async (req) => {
    const { accountId } = assertCallbackScreen(req.context);
    return resolveActor({ type: SOURCES.UI, accountId }, deps.lookupUser);
  };
  // Review R2: the callback screen takes a case id from the client, so check the person can see its work item.
  const mayBrowse = async (caseId) => {
    const c = await getCase(db, caseId);
    if (!c) return;
    // A missing user permission is not "can't see": it goes up to Forge, which asks the user to grant access
    // (2026-11-20, AP-2). Jira saying no (403, 404) or any other error still refuses: the check is never weakened.
    let ok = false;
    try { ok = deps.canBrowse ? await deps.canBrowse(c.issue_key) : false; }
    catch (e) { if (isAuthError(e)) throw e; ok = false; }
    if (ok !== true) throw Object.assign(new Error("You can't see this case's work item in Jira, so Safi won't show or record anything for it. Nothing was changed."), { code: 'NO_ISSUE_ACCESS' });
  };
  const access = async () => ({ isJiraAdmin: deps.isJiraAdmin, getUserGroups: deps.getUserGroups, groups: deps.groups ?? (await currentGroups(db, now())) });
  // Review R3: the verifier must still be in the AP group (and a payroll group on a payroll case) to reveal or record.
  const verifierRole = async (actor, caseId) => {
    if (actor?.kind !== 'HUMAN') return;
    const c = await getCase(db, caseId);
    if (!c) return;
    await requireGroupRole(db, actor, 'VERIFIER', { caseType: c.type, requesterId: c.requester_account_id, requesterKind: c.requester_kind, ledgerId: c.case_id, getUserGroups: deps.getUserGroups, groups: deps.groups, now: now() });
  };
  return {
    // Recovery tab: only people allowed to work a recovery see the list (amounts, last four digits).
    async getRecoveries(req) {
      const actor = await caller(req);
      try {
        await recoveryAccess(db, actor, await access(), { now: now() });
      } catch (e) {
        if (['NOT_RECOVERY_ROLE', 'GROUP_LOOKUP_FAILED', 'NOT_HUMAN', 'AGENT_CANNOT_ACT'].includes(e.code)) return { allowed: false, message: e.message, recoveries: [] };
        throw e;
      }
      return { allowed: true, message: null, recoveries: await listRecoveries(db, now()) };
    },
    async startRecovery(req) {
      return startRecovery(db, await caller(req), req.payload ?? {}, { now: now(), access: await access() });
    },
    async markRecoveryStep(req) {
      return markRecoveryStep(db, await caller(req), req.payload?.id, req.payload?.step, { note: req.payload?.note, now: now(), access: await access() });
    },
    // Cases waiting for this person's callback (empty for anyone who isn't an assigned verifier).
    async listMyCallbacks(req) {
      const actor = await caller(req);
      if (actor.kind !== 'HUMAN') return { viewer: actor.displayName ?? actor.kind, cases: [] };
      const rows = await casesAwaitingCallbackBy(db, actor.humanAccountId);
      const cases = [];
      for (const r of rows) {
        const p = r.owner_type ? await getPayee(db, r.owner_type, r.owner_id) : null;
        cases.push({ caseId: r.case_id, issueKey: r.issue_key, type: r.type, payee: payeeName(p) ?? r.owner_id, requested: JSON.parse(r.requested_values_masked ?? '{}'), openedAt: formatWhen(r.opened_at) });
      }
      return { viewer: actor.displayName ?? 'you', cases };
    },
    // One case: masked contacts only. Values are fetched one at a time with revealContact.
    async getCallbackScreen(req) {
      const actor = await caller(req);
      await mayBrowse(req.payload?.caseId);
      const c = await getCase(db, req.payload?.caseId);
      if (!c) return { case: null };
      const roles = await getRoles(db, c);
      const isVerifier = actor.kind === 'HUMAN' && roles.VERIFIER === actor.humanAccountId;
      const payee = c.owner_type ? await getPayee(db, c.owner_type, c.owner_id) : null;
      const contacts = c.owner_type ? callbackOptions(await listContacts(db, c.owner_type, c.owner_id), now()) : [];
      const accounts = c.owner_type ? (await verifiedAccounts(db, c.owner_type, c.owner_id)).map((a) => a.account_masked) : [];
      return {
        case: { caseId: c.case_id, issueKey: c.issue_key, state: c.state, type: c.type, payee: payeeName(payee) ?? c.owner_id, isDemo: Number(payee?.is_demo) === 1, requested: JSON.parse(c.requested_values_masked ?? '{}'), currentAccount: accounts[0] ?? null },
        isAssignedVerifier: isVerifier, contacts, script: CALLBACK_SCRIPT, minAgeDays: CONFIG.contactMinAgeDays, outcomes: Object.values(OUTCOMES)
      };
    },
    async revealContact(req) {
      const actor = await caller(req);
      await mayBrowse(req.payload?.caseId);
      await verifierRole(actor, req.payload?.caseId);
      return revealContactForCallback(db, { context: req.context, actor, caseId: req.payload?.caseId, contactId: req.payload?.contactId, now: now() });
    },
    async recordCallback(req) {
      const actor = await caller(req);
      await mayBrowse(req.payload?.caseId);
      await verifierRole(actor, req.payload?.caseId);
      return recordCallback(db, req.payload.caseId, actor, req.payload, { now: now() });
    },
    // Judge mode banner and the link to set up the judge demo (SPEC.md 16).
    async getDemoState(req) {
      await caller(req);
      const on = (await getControl(db, 'demo_mode'))?.value === 'ON';
      return { banner: on ? CONFIG.demoBanner : null, judgeDemoAvailable: (await demoModeState(db)).available, judgeDemoSetUp: Boolean(await getControl(db, 'judge_demo')) };
    },
    // Read-only registry view: statuses, masked accounts, contact ages. Never contact values.
    async listRegistry(req) {
      await caller(req);
      const t = now();
      const vendors = [];
      for (const v of await listVendors(db)) {
        const accounts = await verifiedAccounts(db, OWNER.VENDOR, v.vendor_id);
        const contacts = callbackOptions(await listContacts(db, OWNER.VENDOR, v.vendor_id), t);
        vendors.push({
          vendorId: v.vendor_id, name: v.legal_name, country: v.country, status: v.status, isDemo: Number(v.is_demo) === 1,
          // Eddy, 2026-11-15 (fix 7): a held payee still shows what it was before the hold.
          beforeHold: v.status === 'HOLD' && v.status_before_hold && v.status_before_hold !== 'HOLD' ? v.status_before_hold : null,
          account: accounts[0] ? { masked: accounts[0].account_masked, scheme: accounts[0].scheme, verifiedDays: Math.floor((t - Number(accounts[0].verified_at)) / DAY_MS) } : null,
          contacts: contacts.map((c) => ({ kind: c.kind, ageDays: c.ageDays, selectable: c.selectable, reason: c.reason })),
          lastPaid: v.last_paid_at ? formatWhen(v.last_paid_at).split(',')[0] : null,
          lastSafeToPay: await lastSafeToPayCheck(db, v.vendor_id)
        });
      }
      return { vendors };
    }
  };
}
