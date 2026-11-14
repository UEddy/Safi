// Issue panel resolver functions. Every call is UI-only (assertUiContext) and resolved by the
// actor engine before anything else runs. deps: { lookupUser, isJiraAdmin, now }
import { assertUiContext } from '../gates/policy.js';
import { resolveActor, SOURCES, describeActor } from '../actor/resolve.js';
import { getCaseByIssue, getRoles, assignVerifier, approve, reject, approveFraudReview, decisionCounts, APPROVAL_MEANING, FRAUD_CLEAR_MEANING } from '../cases/service.js';
import { getPayee, listContacts, verifiedAccounts, getRegistryVersion, listVendors } from '../registry/repo.js';
import { callbackOptions } from '../gates/contacts.js';
import { readLedger, verifyCaseChain } from '../ledger/read.js';
import { runCaseId } from '../gates/inCodeHold.js';
import { loadDemoData } from '../registry/demo.js';
import { progressStages, whyHeld, nextAction, actorBadge, actionText, formatWhen } from '../cases/view.js';
import { CALLBACK_SCREEN_MODULE_KEY } from '../reveal/contactReveal.js';

// Ledger rows as timeline entries: newest first, with a kind badge so people and agents differ.
export const timeline = (rows) => rows.slice().reverse().map((r) => ({
  seq: Number(r.seq), when: formatWhen(r.ts), action: r.action, text: actionText(r.action), ...actorBadge(r),
  actor: describeActor({ kind: r.actor_kind, humanAccountId: r.human_account_id, agentId: r.agent_id, displayName: r.display_name_at_time }),
  accountId: r.actor_kind === 'HUMAN' ? r.human_account_id : null,
  reason: r.reason, meaning: r.meaning, newValue: r.field === 'verified_account' || r.field === 'contact' ? r.new_value : null
}));

async function caller(req, deps) {
  const { accountId } = assertUiContext(req.context);
  return resolveActor({ type: SOURCES.UI, accountId }, deps.lookupUser);
}

// Display names for the people on a case, looked up once per panel load.
async function namesFor(ids, lookupUser) {
  const out = {};
  for (const id of new Set(ids.filter(Boolean))) {
    const u = await lookupUser(id).catch(() => null);
    out[id] = { accountId: id, displayName: u?.displayName ?? null, kind: u?.accountType === 'customer' ? 'customer' : 'person' };
  }
  return out;
}

export function panelHandlers(db, deps) {
  const now = () => deps.now ?? Date.now();
  const issueKeyOf = (req) => req.context?.extension?.issue?.key;
  const isAdmin = async () => (deps.isJiraAdmin ? deps.isJiraAdmin().catch(() => false) : false);
  return {
    async getPanel(req) {
      const actor = await caller(req, deps);
      const issueKey = issueKeyOf(req);
      const c = issueKey ? await getCaseByIssue(db, issueKey) : null;
      const registry = { version: await getRegistryVersion(db), vendors: (await listVendors(db)).length };
      const viewer = { label: describeActor(actor), kind: actor.kind, accountId: actor.humanAccountId ?? null };
      if (!c) {
        const runRows = issueKey ? await readLedger(db, runCaseId(issueKey)) : [];
        return { viewer, registry, canLoadDemo: registry.vendors === 0 && (await isAdmin()), case: null, run: runRows.length ? { timeline: timeline(runRows) } : null };
      }
      const roles = await getRoles(db, c);
      const counts = await decisionCounts(db, c.case_id);
      const people = await namesFor([roles.REQUESTER, roles.VERIFIER, roles.APPROVER1, roles.APPROVER2], deps.lookupUser);
      const payeeRow = c.owner_type ? await getPayee(db, c.owner_type, c.owner_id) : null;
      const payee = payeeRow && { id: c.owner_id, type: c.owner_type, status: payeeRow.status, name: payeeRow.legal_name ?? payeeRow.display_name };
      const contacts = payeeRow ? callbackOptions(await listContacts(db, c.owner_type, c.owner_id), now()) : [];
      const accounts = payeeRow ? (await verifiedAccounts(db, c.owner_type, c.owner_id)).map((a) => ({ masked: a.account_masked, scheme: a.scheme, verifiedAt: formatWhen(a.verified_at) })) : [];
      const chain = [
        { role: 'Requester', id: roles.REQUESTER },
        { role: 'Verifier', id: roles.VERIFIER },
        { role: 'Approver 1', id: roles.APPROVER1 },
        { role: 'Approver 2', id: roles.APPROVER2 }
      ].map((p) => ({ role: p.role, accountId: p.id ?? null, displayName: p.id ? people[p.id]?.displayName : null, isCustomer: p.id ? people[p.id]?.kind === 'customer' : false }));
      return {
        viewer, registry,
        case: {
          caseId: c.case_id, type: c.type, state: c.state, fraudSuspected: Number(c.fraud_suspected) === 1, fraudReview: c.fraud_review_state ?? null,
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
      return assignVerifier(db, req.payload.caseId, actor, verifier, { now: now(), reason: req.payload?.reason });
    },
    async approveFraudReview(req) {
      const actor = await caller(req, deps);
      return approveFraudReview(db, req.payload.caseId, actor, req.payload, { now: now() });
    },
    async approve(req) {
      const actor = await caller(req, deps);
      return approve(db, req.payload.caseId, actor, req.payload, { now: now() });
    },
    async reject(req) {
      const actor = await caller(req, deps);
      return reject(db, req.payload.caseId, actor, req.payload, { now: now() });
    }
  };
}
