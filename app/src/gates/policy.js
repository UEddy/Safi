// The gate table (SPEC.md 3) as data, plus the authority checks every entry point uses.
import { KINDS, describeActor } from '../actor/resolve.js';
import { isIssuedDemoPerson } from '../actor/demoPeople.js';
import { CONFIG, HOUR_MS } from '../config.js';

export const AUTHORITY = Object.freeze({ CODE: 'CODE', AGENT: 'AGENT', HUMAN: 'HUMAN', HUMAN_CODE: 'HUMAN+CODE', OUTSIDE: 'HUMAN_OUTSIDE_APP' });

// One row per gate-table step. `op` is the operation name used in code.
export const GATE_TABLE = Object.freeze([
  { op: 'OPEN_CASE', step: 'Open case from request', authority: AUTHORITY.CODE },
  { op: 'PLACE_HOLD', step: 'Place hold', authority: AUTHORITY.CODE },
  { op: 'COMPUTE_SIGNALS', step: 'Compute risk signals', authority: AUTHORITY.CODE, advisory: true },
  { op: 'DRAFT_TEXT', step: 'Explain signals, draft verification packet, draft incident and recovery text', authority: AUTHORITY.AGENT },
  { op: 'CHOOSE_CONTACT', step: 'Choose callback contact', authority: AUTHORITY.CODE },
  { op: 'ASSIGN_VERIFIER', step: 'Assign verifier', authority: AUTHORITY.HUMAN, uiOnly: true },
  { op: 'REVEAL_CONTACT', step: 'Reveal an on-file contact value', authority: AUTHORITY.HUMAN, uiOnly: true },
  { op: 'RECORD_CALLBACK', step: 'Make callback and record outcome', authority: AUTHORITY.HUMAN, uiOnly: true },
  { op: 'APPROVE', step: 'Approve (x2)', authority: AUTHORITY.HUMAN, uiOnly: true },
  { op: 'WRITE_VERIFIED_ACCOUNT', step: 'Write verified account, lift hold', authority: AUTHORITY.CODE },
  { op: 'REJECT', step: 'Reject / escalate fraud', authority: AUTHORITY.HUMAN, uiOnly: true },
  { op: 'LIFT_FRAUD_HOLD', step: 'Lift fraud hold', authority: AUTHORITY.HUMAN, uiOnly: true },
  { op: 'RUN_APPROVE', step: 'Payment run Draft -> Approved', authority: AUTHORITY.HUMAN_CODE },
  { op: 'RUN_RELEASE', step: 'Payment run Approved -> Released', authority: AUTHORITY.HUMAN_CODE },
  { op: 'HIDE_RELEASE', step: 'Hide release while blocked', authority: AUTHORITY.CODE, cosmetic: true },
  { op: 'DETECT_TAMPER', step: 'Detect tampering', authority: AUTHORITY.CODE },
  { op: 'IS_SAFE_TO_PAY', step: 'is_safe_to_pay answers', authority: AUTHORITY.CODE, readOnly: true },
  { op: 'START_RECOVERY_CLOCK', step: 'Start recovery clock', authority: AUTHORITY.HUMAN, uiOnly: true },
  { op: 'SEND_RECALL', step: 'Send recall / file IC3', authority: AUTHORITY.OUTSIDE }
]);

const byOp = new Map(GATE_TABLE.map((g) => [g.op, g]));
export const gate = (op) => {
  const g = byOp.get(op);
  if (!g) throw new Error(`Unknown gate ${op}`);
  return g;
};

const deny = (code, message) => ({ ok: false, code, message });
const allow = () => ({ ok: true });

/**
 * May `actor` perform `op`? CODE steps run only as Safi itself (SYSTEM via 'system').
 * HUMAN steps need a resolved HUMAN; agents (AGENT, AGENT_FOR) never pass.
 * AGENT steps accept AGENT_FOR (drafts are attributed to the human) and humans.
 * HUMAN_OUTSIDE_APP steps have no in-app path at all.
 */
export function authorize(op, actor) {
  const g = gate(op);
  switch (g.authority) {
    case AUTHORITY.CODE:
      return actor?.kind === KINDS.SYSTEM && actor.via === 'system' ? allow() : deny('CODE_ONLY', `${g.step} is done by Safi code only.`);
    case AUTHORITY.HUMAN:
    case AUTHORITY.HUMAN_CODE:
      if (actor?.kind === KINDS.HUMAN && actor.humanAccountId) return allow();
      if (isIssuedDemoPerson(actor)) return allow(); // judge mode: sample people doing the earlier steps
      if (actor?.kind === KINDS.AGENT_FOR) return deny('AGENT_CANNOT_ACT', `${describeActor(actor)} cannot ${g.step.toLowerCase()}; only a named human can.`);
      return deny('NOT_HUMAN', `${g.step} needs a named human (${actor?.kind ?? 'UNKNOWN'} given).`);
    case AUTHORITY.AGENT:
      if (actor?.kind === KINDS.AGENT_FOR || actor?.kind === KINDS.HUMAN) return allow();
      return deny('NO_ACCOUNTABLE_HUMAN', 'Drafts must name the human the agent acts for.');
    case AUTHORITY.OUTSIDE:
      return deny('OUTSIDE_APP', `${g.step} is done by a human outside Safi; the app only drafts it.`);
    default:
      return deny('UNKNOWN_AUTHORITY', 'Unknown authority');
  }
}

// UI-only resolvers (resolver-authority, SPEC.md 3): reject anything that is not a Safi UI module
// context, including Rovo action and MCP invocations.
export const UI_MODULE_TYPES = Object.freeze(['jira:issuePanel', 'jira:globalPage', 'jira:adminPage']);

export function assertUiContext(context) {
  const type = context?.extension?.type ?? null;
  const looksLikeAction = Boolean(context?.principal) || Boolean(context?.extension?.action) || type === 'rovo:agent' || type === 'action';
  if (looksLikeAction || !UI_MODULE_TYPES.includes(type) || !context?.accountId) {
    const e = new Error('This operation is available only from Safi UI.');
    e.code = 'UI_ONLY';
    throw e;
  }
  return { accountId: context.accountId, moduleType: type };
}

// Agent drafts are comments marked with the human they act for (SPEC.md 3, AGENT row).
export function draftLabel(actor, agentName = CONFIG.agentName) {
  if (actor?.kind !== KINDS.AGENT_FOR) throw new Error('Only an agent acting for a named human drafts');
  return `Drafted by ${agentName} (agent) for ${actor.displayName ?? actor.humanAccountId}`;
}

// Recovery clock (SPEC.md 2.4): started by a named human only.
export function startRecoveryClock(actor, now) {
  const auth = authorize('START_RECOVERY_CLOCK', actor);
  if (!auth.ok) return auth;
  return { ok: true, startedBy: actor.humanAccountId, startedAt: now, deadline: now + CONFIG.recoveryClockHours * HOUR_MS };
}
