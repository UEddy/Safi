// Safi Analyst action handlers (rovo action, actionVerb GET only). They explain and check; they never
// move a gate (rule 7, manifest-authority test). Every caller resolves as AGENT_FOR(the invoking human)
// (R1), so the agent can never count as anyone but the person it acts for.
// deps: { lookupUser, canBrowse(issueKey) -> boolean (as the user), now }
import { resolveActor, SOURCES, describeActor, KINDS } from '../actor/resolve.js';
import { checkRoleEligibility, ROLES } from '../actor/rules.js';
import { whyHeld, nextAction, progressStages, actionText, actorBadge, formatWhen } from '../cases/view.js';
import { isSafeToPay } from '../gates/safeToPay.js';
import { hashAccount } from '../crypto/hash.js';
import { appendLedger } from '../ledger/append.js';
import { readLedger } from '../ledger/read.js';
import { CONFIG, DAY_MS } from '../config.js';
import * as R from './reads.js';
import { isFrozen } from '../controls/freeze.js';
import { isValidPayeeId } from '../registry/ids.js';
import { days } from '../gates/contacts.js';
import { logRefusal } from '../platform/respond.js';

const fail = (code, message) => Object.assign(new Error(message), { code });

// The invoking human: "The context contains the user's accountId" (rovo-action docs, VERIFIED).
export const invokerId = (payload, context) => context?.principal?.accountId ?? context?.accountId ?? payload?.context?.accountId ?? null;
const issueKeyOf = (payload) => String(payload?.issueKey ?? payload?.context?.jira?.issueKey ?? '').trim().toUpperCase() || null;

const ROLE_BY_NAME = { requester: ROLES.REQUESTER, verifier: ROLES.VERIFIER, approver: ROLES.APPROVER1, approver1: ROLES.APPROVER1, approver2: ROLES.APPROVER2 };

export function agentHandlers(db, deps) {
  const now = () => deps.now ?? Date.now();
  // deps.via: SOURCES.ACTION for Safi Analyst's actions, SOURCES.MCP for the rovo:mcp tools (src/agent.js).
  const via = deps.via === SOURCES.MCP ? SOURCES.MCP : SOURCES.ACTION;
  const whoAsks = async (payload, context) => resolveActor({ type: via, accountId: invokerId(payload, context) }, deps.lookupUser);

  // D8: answer about a work item only if the invoking user can see it in Jira. Fails closed.
  async function loadCase(payload, context) {
    const actor = await whoAsks(payload, context);
    if (actor.kind !== KINDS.AGENT_FOR) throw fail('NO_PERSON', 'Safi only answers for a named person signed in to Jira.');
    const key = issueKeyOf(payload);
    if (!key) throw fail('NO_ISSUE', 'Tell me which work item, for example AP-12.');
    const visible = await deps.canBrowse(key).catch(() => false);
    if (!visible) throw fail('NOT_VISIBLE', `I can't see ${key} as you, so I can't describe it.`);
    const c = await R.caseByIssue(db, key);
    return { actor, key, c };
  }

  const STEP_WORD = { visited: 'done', current: 'now', unvisited: 'not yet', disabled: 'skipped' };
  const who = (people, id, fallback) => (id ? people[id]?.displayName ?? fallback : null);
  // The case's state, what is done and the next step, in plain words (never a code to interpret).
  function statusInPlainWords(c, roles, cnt, people, cb) {
    const verifier = who(people, roles.VERIFIER, 'the verifier');
    switch (c.state) {
      case 'HELD': return {
        status: 'Held: waiting for the callback.',
        whereItStands: roles.VERIFIER ? `${verifier} is the verifier and has not recorded a confirmed callback yet.` : 'No verifier is assigned yet.',
        nextStep: roles.VERIFIER
          ? `${verifier} calls a contact on file for at least 14 days and records the outcome on Safi's callback screen.`
          : 'Someone who is not the requester assigns a verifier in the Safi panel; the verifier then calls a contact on file for at least 14 days.'
      };
      case 'AWAITING_APPROVAL': return {
        status: `Awaiting approval: the callback is done; ${cnt.approvals} of 2 approvals given.`,
        whereItStands: `The callback is done${cb && cb.outcome === 'CONFIRMED' ? `: ${who(people, cb.called_by, verifier) ?? verifier} recorded it as confirmed` : ''}. No callback is needed now. The payee stays on hold until two approvals are given.`,
        nextStep: `Approval ${cnt.approvals + 1} of 2, in the Safi panel, by someone who is not the requester${roles.APPROVER1 ? ', the verifier or the first approver' : ' or the verifier'}.`
      };
      case 'RELEASED': return { status: 'Released.', whereItStands: 'The callback and both approvals are done; the new account is verified and the hold is lifted.', nextStep: 'Nothing; the case is closed.' };
      case 'REJECTED': return {
        status: 'Rejected.',
        whereItStands: Number(c.fraud_suspected) === 1 ? 'The change was refused as suspected fraud; the payee keeps its old verified account and stays on hold until two fraud reviewers clear it.' : 'The change was refused; the payee keeps its old verified account.',
        nextStep: Number(c.fraud_suspected) === 1 && c.fraud_review_state === 'OPEN' ? `Fraud review ${cnt.fraudReviewers.length + 1} of 2, in the Safi panel, by someone who is not the requester or the verifier.` : 'Nothing; the case is closed.'
      };
      case 'NEEDS_TRIAGE': return { status: 'Needs triage.', whereItStands: "The request names no payee in Safi's registry, so nothing can be released from it.", nextStep: 'A person checks the request and rejects it or asks for a new one naming the payee.' };
      default: return { status: c.state, whereItStands: '', nextStep: '' };
    }
  }

  const name = async (id) => (id ? (await deps.lookupUser(id).catch(() => null))?.displayName ?? 'someone' : null);

  return {
    /** get-case-status: state, the reason, the steps, the people and the latest activity. */
    // 2026-11-21 (recording, AP-2): with the callback recorded and the case Awaiting approval, Safi Analyst said
    // "Awaiting Verification... a verifier must call a contact". The answer led with a raw state code and steps marked
    // "visited/current", which it misread. It now leads with the state, what is done and the exact next step, in plain words.
    async getCaseStatus(payload, context) {
      const { actor, key, c } = await loadCase(payload, context);
      // Every call is ledgered (SPEC.md 6.2): who asked, as the agent for whom, about which work item.
      await appendLedger(db, c ? c.case_id : `issue:${key}`, { actor, action: 'CASE_STATUS_READ', reason: `Case status read for ${key}`, evidenceRef: { tool: 'get-case-status', issueKey: key } }, { now: now() });
      if (!c) return { issueKey: key, hasCase: false, answer: `${key} has no Safi case. Safi opens one automatically when a change to payment details is requested.` };
      const roles = await R.rolesOf(db, c);
      const cnt = await R.counts(db, c.case_id);
      const payee = c.owner_type === 'VENDOR' ? await R.vendor(db, c.owner_id) : null;
      const people = {};
      for (const id of [roles.REQUESTER, roles.VERIFIER, roles.APPROVER1, roles.APPROVER2]) if (id) people[id] = { displayName: await name(id) };
      // What the *person* asking could do next, in Safi's own screens (the agent itself can do none of it).
      const asPerson = { kind: KINDS.HUMAN, humanAccountId: actor.humanAccountId, displayName: actor.displayName };
      const next = nextAction(c, roles, asPerson, { ...cnt, people });
      const rows = (await readLedger(db, c.case_id)).filter((r) => !String(r.action).startsWith('INTENT_')).slice(-8).reverse();
      const plain = statusInPlainWords(c, roles, cnt, people, await R.lastCallback(db, c.case_id));
      return {
        issueKey: key, hasCase: true,
        status: plain.status, whereItStands: plain.whereItStands, nextStep: plain.nextStep,
        state: c.state,
        why: whyHeld(c, payee ? { name: payee.legal_name } : null),
        steps: progressStages(c, roles, cnt).map((s) => `${s.label}: ${STEP_WORD[s.status] ?? s.status}`),
        people: Object.fromEntries([['requester', roles.REQUESTER], ['verifier', roles.VERIFIER], ['approver1', roles.APPROVER1], ['approver2', roles.APPROVER2]].map(([k, id]) => [k, id ? people[id].displayName : 'not yet'])),
        requested: JSON.parse(c.requested_values_masked ?? '{}'),
        yourNextStepInSafi: next.primary ? `${next.label}, in the Safi panel on ${key}` : next.waiting ?? 'Nothing for you to do.',
        recentActivity: rows.map((r) => `${formatWhen(r.ts)}: ${actionText(r.action)} by ${describeActor({ kind: r.actor_kind, humanAccountId: r.human_account_id, agentId: r.agent_id, displayName: r.display_name_at_time })} (${actorBadge(r).badge})`),
        note: `Answered by ${describeActor(actor)}. I can explain; only people can act, in Safi's own screens.`
      };
    },

    /** check-role-eligibility: may a person, or the agent for you, take a role on this case? (actor engine, R1 to R3) */
    async checkRoleEligibility(payload, context) {
      const { actor, key, c } = await loadCase(payload, context);
      // Every call is ledgered as the agent for the person asking (Eddy, 2026-11-15), like the MCP tools.
      const ledgerRead = (evidence, reason) => appendLedger(db, c ? c.case_id : `issue:${key}`, { actor, action: 'ROLE_CHECKED', reason, evidenceRef: { tool: 'check-role-eligibility', issueKey: key, ...evidence } }, { now: now() });
      if (!c) { await ledgerRead({ role: String(payload?.role ?? '').slice(0, 16) }, `Role check for ${key}: no Safi case`); return { issueKey: key, answer: `${key} has no Safi case, so no roles apply.` }; }
      const role = ROLE_BY_NAME[String(payload?.role ?? '').toLowerCase().replace(/\s+/g, '')];
      if (!role) throw fail('BAD_ROLE', 'Role must be requester, verifier, approver1 or approver2.');
      const roles = await R.rolesOf(db, c);
      const ctxRoles = role === ROLES.VERIFIER ? { ...roles, VERIFIER: null } : roles;
      const forAgent = checkRoleEligibility(actor, role, ctxRoles);
      const out = { issueKey: key, role: role.toLowerCase(), agentForYou: forAgent.explanation };
      if (payload?.personAccountId) {
        const person = await resolveActor({ type: SOURCES.UI, accountId: payload.personAccountId }, deps.lookupUser);
        const r = checkRoleEligibility(person, role, ctxRoles);
        out.person = { name: describeActor(person), eligible: r.ok, reason: r.explanation };
      } else {
        const you = checkRoleEligibility({ kind: KINDS.HUMAN, humanAccountId: actor.humanAccountId, displayName: actor.displayName }, role, ctxRoles);
        out.you = { eligible: you.ok, reason: you.explanation };
      }
      out.rule = 'An agent always counts as the person it acts for, and can never hold a deciding role. Requester, verifier and two approvers must be four different people.';
      await ledgerRead({ role: role.toLowerCase(), checked: payload?.personAccountId ? 'other person' : 'the person asking', personAccountId: payload?.personAccountId ?? null, eligible: out.person ? out.person.eligible : out.you.eligible }, `Role check for ${key}: ${role.toLowerCase()}`);
      return out;
    },

    /** get-vendor-status: status, the paid-today account mask, contact ages and open cases. Never a contact value. */
    async getVendorStatus(payload, context) {
      const actor = await whoAsks(payload, context);
      if (actor.kind !== KINDS.AGENT_FOR) throw fail('NO_PERSON', 'Safi only answers for a named person signed in to Jira.');
      const id = String(payload?.vendorId ?? '').trim();
      const v = id ? await R.vendor(db, id) : null;
      // Every call is ledgered on the vendor's ledger as the agent for the person asking (Eddy, 2026-11-15).
      await appendLedger(db, isValidPayeeId(id) ? `vendor:${id}` : 'vendor:unknown', { actor, action: 'VENDOR_STATUS_READ', reason: `Vendor status read for ${id.slice(0, 55) || '(none given)'}`, evidenceRef: { tool: 'get-vendor-status', vendorId: id.slice(0, 64), found: Boolean(v) } }, { now: now() });
      if (!v) return { vendorId: id, found: false, answer: `No vendor ${id || '(none given)'} in Safi.` };
      const t = now();
      const accts = await R.verifiedAccountsOf(db, 'VENDOR', id);
      const contacts = await R.contactAges(db, 'VENDOR', id);
      return {
        vendorId: id, found: true, name: v.legal_name, status: v.status,
        paidToday: accts.map((a) => `${a.scheme} ${a.account_masked}, on record ${days(Math.floor((t - Number(a.verified_at)) / DAY_MS))}`),
        contactsOnFile: contacts.filter((c) => c.status === 'ACTIVE').map((c) => {
          const age = Math.floor((t - Number(c.on_file_since)) / DAY_MS);
          return `${c.kind === 'PHONE' ? 'Phone' : 'Email'}, on file ${days(age)}${age < CONFIG.contactMinAgeDays ? ' (cooling off, not usable for a callback yet)' : ''}`;
        }),
        openCases: Number(await R.openCasesFor(db, 'VENDOR', id))
      };
    },

    /** is-safe-to-pay (SPEC.md 6.2): match or no match only, never the stored account; every call is ledgered. */
    async isSafeToPay(payload, context) {
      const actor = await whoAsks(payload, context);
      if (actor.kind !== KINDS.AGENT_FOR) throw fail('NO_PERSON', 'Safi only answers for a named person signed in to Jira.');
      const id = String(payload?.vendorId ?? '').trim();
      let h;
      try { h = hashAccount({ scheme: payload?.accountScheme, account: payload?.account, bankCode: payload?.bankCode }); } catch (e) { throw fail('BAD_ACCOUNT', `I couldn't read that account: ${e.message}.`); }
      const v = id ? await R.vendor(db, id) : null;
      const accounts = v ? await R.verifiedAccountsOf(db, 'VENDOR', id) : [];
      const t = now();
      const answer = isSafeToPay({ vendor: v, verifiedAccounts: accounts, accountHash: h.accountHash, accountHashes: h.accountHashes, registryVersion: await R.registryVersion(db), now: t, paidAccountHashes: await R.paidAccountHashes(db), frozen: await isFrozen(db) });
      // Review R8: an id that isn't a valid payee id is never put into a ledger id.
      await appendLedger(db, isValidPayeeId(id) ? `vendor:${id}` : 'vendor:unknown', {
        actor, action: 'SAFE_TO_PAY_CHECKED', newValue: answer.decision, reason: `${answer.reason_code} for ${h.scheme} ${h.accountMasked}`,
        evidenceRef: { tool: 'is-safe-to-pay', vendorId: id.slice(0, 64), account: h.accountMasked, amount: payload?.amount ?? null }
      }, { now: t });
      return { ...answer, checked_at: formatWhen(t), account: h.accountMasked, askedBy: describeActor(actor) };
    }
  };
}

// Forge function errors become a plain sentence for the agent to relay (no stack traces).
// Agent and MCP refusals are ledgered too (review R12), with the person the agent acts for.
export const asAction = (fn, { db, name, surface = 'rovo-action' } = {}) => async (payload, context) => {
  try {
    return await fn(payload, context);
  } catch (e) {
    if (e?.code && db) await logRefusal(db, { surface, fn: name ?? 'action', code: e.code, accountId: context?.principal?.accountId ?? null, message: e.message });
    return { error: e?.code ?? 'ERROR', message: e?.code ? e.message : 'Safi could not answer that right now. Nothing was changed.' };
  }
};
