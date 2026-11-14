// Issue panel resolver functions. Every call is UI-only (assertUiContext) and resolved by the
// actor engine before anything else runs. deps: { lookupUser, now }
import { assertUiContext } from '../gates/policy.js';
import { resolveActor, SOURCES, describeActor } from '../actor/resolve.js';
import { getCaseByIssue, getRoles, assignVerifier, approve, reject, approveFraudReview } from '../cases/service.js';
import { getPayee, listContacts, verifiedAccounts, getRegistryVersion, listVendors } from '../registry/repo.js';
import { callbackOptions } from '../gates/contacts.js';
import { readLedger, verifyCaseChain } from '../ledger/read.js';
import { runCaseId } from '../gates/inCodeHold.js';
import { loadDemoData } from '../registry/demo.js';

const timeline = (rows) => rows.slice().reverse().map((r) => ({
  seq: Number(r.seq), ts: Number(r.ts), action: r.action, actorKind: r.actor_kind,
  actor: describeActor({ kind: r.actor_kind, humanAccountId: r.human_account_id, agentId: r.agent_id, displayName: r.display_name_at_time }),
  reason: r.reason, meaning: r.meaning, field: r.field, oldValue: r.old_value, newValue: r.new_value
}));

async function caller(req, deps) {
  const { accountId } = assertUiContext(req.context);
  const actor = await resolveActor({ type: SOURCES.UI, accountId }, deps.lookupUser);
  return actor;
}

export function panelHandlers(db, deps) {
  const now = () => deps.now ?? Date.now();
  const issueKeyOf = (req) => req.context?.extension?.issue?.key;
  return {
    async getPanel(req) {
      const actor = await caller(req, deps);
      const issueKey = issueKeyOf(req);
      const c = issueKey ? await getCaseByIssue(db, issueKey) : null;
      const registry = { version: await getRegistryVersion(db), vendors: (await listVendors(db)).length };
      if (!c) {
        const runRows = issueKey ? await readLedger(db, runCaseId(issueKey)) : [];
        return { viewer: describeActor(actor), registry, case: null, run: runRows.length ? { timeline: timeline(runRows) } : null };
      }
      const payee = c.owner_type ? await getPayee(db, c.owner_type, c.owner_id) : null;
      const contacts = payee ? callbackOptions(await listContacts(db, c.owner_type, c.owner_id), now()) : [];
      const accounts = payee ? (await verifiedAccounts(db, c.owner_type, c.owner_id)).map((a) => ({ masked: a.account_masked, scheme: a.scheme, verifiedAt: Number(a.verified_at) })) : [];
      return {
        viewer: describeActor(actor), registry,
        case: { caseId: c.case_id, type: c.type, state: c.state, fraudSuspected: Number(c.fraud_suspected) === 1, fraudReview: c.fraud_review_state ?? null, intakeSource: c.intake_source ?? null, requested: JSON.parse(c.requested_values_masked ?? '{}'),
          roles: await getRoles(db, c), payee: payee && { id: c.owner_id, type: c.owner_type, status: payee.status, name: payee.legal_name ?? payee.display_name },
          contacts, accounts },
        timeline: timeline(await readLedger(db, c.case_id))
      };
    },
    async verifyChain(req) {
      await caller(req, deps);
      const issueKey = issueKeyOf(req);
      const c = await getCaseByIssue(db, issueKey);
      return verifyCaseChain(db, c ? c.case_id : runCaseId(issueKey));
    },
    async loadDemoData(req) {
      return loadDemoData(db, await caller(req, deps), { now: now() });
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
