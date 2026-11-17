// Actor engine, rules half (SPEC.md 4.2, R1 to R3). Pure functions.
import { KINDS, accountableHuman, describeActor } from './resolve.js';
import { isIssuedDemoPerson } from './demoPeople.js';

export const ROLES = Object.freeze({
  REQUESTER: 'REQUESTER',
  VERIFIER: 'VERIFIER',
  APPROVER1: 'APPROVER1',
  APPROVER2: 'APPROVER2'
});

export const ELIGIBILITY = Object.freeze({
  OK: 'OK',
  NOT_HUMAN: 'NOT_HUMAN', // R2
  AGENT_CANNOT_ACT: 'AGENT_CANNOT_ACT', // R1 + rule 7: agents never act in a human role
  IS_REQUESTER: 'IS_REQUESTER', // R3
  IS_VERIFIER: 'IS_VERIFIER',
  IS_OTHER_APPROVER: 'IS_OTHER_APPROVER',
  CONFLICTED: 'CONFLICTED', // filer of a payroll change, or another configured conflict
  ROLE_TAKEN: 'ROLE_TAKEN'
});

/**
 * May `actor` take `role` on a case?
 * caseRoles: { REQUESTER, VERIFIER, APPROVER1, APPROVER2 } human account ids (or null),
 *            plus CONFLICTED: [account ids] that may hold no deciding role.
 * Returns { ok, code, humanAccountId, explanation }.
 */
export function checkRoleEligibility(actor, role, caseRoles = {}) {
  const who = describeActor(actor);
  const human = accountableHuman(actor);
  const result = (code, explanation) => ({ ok: code === ELIGIBILITY.OK, code, humanAccountId: human, explanation });

  if (role === ROLES.REQUESTER) return result(ELIGIBILITY.OK, `${who} is the requester.`);

  const requester = caseRoles.REQUESTER ?? null;

  if (actor?.kind === KINDS.AGENT_FOR) {
    const countsAs = human && human === requester ? 'counts as the requester' : 'counts as the person it acts for';
    // Judge step 4 wording, kept close to the original and true for any agent (Eddy, 2026-11-17).
    return result(ELIGIBILITY.AGENT_CANNOT_ACT, `The agent acting for ${actor.displayName ?? actor.humanAccountId ?? 'this person'} ${countsAs}; an agent can never act as ${role.toLowerCase()}.`);
  }
  // A demo person (judge mode) decides like a person; any other non-human never can.
  if ((actor?.kind !== KINDS.HUMAN && !isIssuedDemoPerson(actor)) || !human) {
    return result(ELIGIBILITY.NOT_HUMAN, `${who} is ${actor?.kind ?? 'UNKNOWN'}; only a resolved human can act as ${role.toLowerCase()} (R2).`);
  }
  if (caseRoles[role] && caseRoles[role] !== human) return result(ELIGIBILITY.ROLE_TAKEN, `${role} is already held by someone else.`);
  if (human === requester) return result(ELIGIBILITY.IS_REQUESTER, `${who} is the requester and cannot act as ${role.toLowerCase()} (R3).`);
  if ((caseRoles.CONFLICTED ?? []).includes(human)) return result(ELIGIBILITY.CONFLICTED, `${who} filed this change for someone else and cannot decide it.`);

  if (role === ROLES.APPROVER1 || role === ROLES.APPROVER2) {
    if (human === caseRoles.VERIFIER) return result(ELIGIBILITY.IS_VERIFIER, `${who} verified the callback and cannot also approve (R3).`);
    const other = role === ROLES.APPROVER1 ? caseRoles.APPROVER2 : caseRoles.APPROVER1;
    if (human === other) return result(ELIGIBILITY.IS_OTHER_APPROVER, `${who} already approved; the second approval needs a different person (R3).`);
  }
  if (role === ROLES.VERIFIER && (human === caseRoles.APPROVER1 || human === caseRoles.APPROVER2)) {
    return result(ELIGIBILITY.IS_OTHER_APPROVER, `${who} is an approver and cannot also verify (R3).`);
  }
  return result(ELIGIBILITY.OK, `${who} may act as ${role.toLowerCase()}.`);
}

// R3: requester, verifier, approver 1 and approver 2 are four distinct humans.
export function fourDistinctHumans(caseRoles) {
  const ids = [caseRoles.REQUESTER, caseRoles.VERIFIER, caseRoles.APPROVER1, caseRoles.APPROVER2];
  if (ids.some((x) => !x)) return false;
  if (ids.some((x) => (caseRoles.CONFLICTED ?? []).includes(x) && x !== caseRoles.REQUESTER)) return false;
  return new Set(ids).size === 4;
}
