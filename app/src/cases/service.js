// Case lifecycle (SPEC.md 2.2) on top of the state machine, actor engine, registry and ledger.
// Every write that moves a gate goes through here; UI resolvers call these after assertUiContext.
import { randomUUID } from 'node:crypto';
import { STATES, EVENTS, nextState, isOpen } from './stateMachine.js';
import { placeHold, liftHoldIfClear, SAFI_ACTOR } from './hold.js';
import { appendLedger, appendIntent } from '../ledger/append.js';
import { ROLES, checkRoleEligibility, fourDistinctHumans } from '../actor/rules.js';
import { KINDS, accountableHuman, describeActor } from '../actor/resolve.js';
import { authorize } from '../gates/policy.js';
import { isFrozen } from '../controls/freeze.js';
import { checkCaseFlood } from '../controls/flood.js';
import { assertSelectableContact } from '../gates/contacts.js';
import { canonicalJson, sha256Hex, saltedHash, maskTail, normalizeContact, currentKeyVersion } from '../crypto/hash.js';
import {
  OWNER, PAYEE_STATUS, ACCOUNT_STATUS, CONTACT_STATUS, getPayee, getContact, insertAccount, insertContact,
  retireVerifiedAccounts, bumpRegistryVersion, requestedContactsForCase, setContactStatus
} from '../registry/repo.js';

export const CASE_TYPES = Object.freeze({
  VENDOR_BANK_CHANGE: 'VENDOR_BANK_CHANGE',
  VENDOR_CONTACT_CHANGE: 'VENDOR_CONTACT_CHANGE',
  NEW_VENDOR: 'NEW_VENDOR',
  PAYROLL_BANK_CHANGE: 'PAYROLL_BANK_CHANGE',
  DORMANT_REACTIVATION: 'DORMANT_REACTIVATION'
});

export const APPROVAL_MEANING = 'Approved bank change';
export const FRAUD_CLEAR_MEANING = 'Cleared fraud hold';
export const FRAUD_REVIEW = Object.freeze({ OPEN: 'OPEN', CLEARED: 'CLEARED' });
export const CALLBACK_MEANING = 'Verified callback';
export const OUTCOMES = Object.freeze({ CONFIRMED: 'CONFIRMED', DENIED: 'DENIED', UNREACHABLE: 'UNREACHABLE' });

const fail = (code, message) => Object.assign(new Error(message), { code });

// ---------- reads ----------

export async function getCase(db, caseId) {
  const rows = await db.query('SELECT * FROM cases WHERE case_id = ?', [caseId]);
  return rows[0] ?? null;
}

export async function getCaseByIssue(db, issueKey) {
  const rows = await db.query('SELECT * FROM cases WHERE issue_key = ?', [issueKey]);
  return rows[0] ?? null;
}

export async function getRoles(db, c) {
  const rows = await db.query('SELECT role, human_account_id FROM case_roles WHERE case_id = ?', [c.case_id]);
  const roles = Object.fromEntries(rows.map((r) => [r.role, r.human_account_id]));
  roles.REQUESTER = roles.REQUESTER ?? c.requester_account_id ?? null;
  roles.CONFLICTED = c.filer_account_id && c.filer_account_id !== roles.REQUESTER ? [c.filer_account_id] : [];
  return roles;
}

const listCallbacks = (db, caseId) => db.query('SELECT * FROM callbacks WHERE case_id = ? ORDER BY started_at ASC', [caseId]);
const listApprovals = (db, caseId) => db.query('SELECT * FROM approvals WHERE case_id = ? ORDER BY ts ASC', [caseId]);

// Signature linking (SPEC.md 5, record_hash): SHA-256 of the case record at that moment.
export async function caseRecordHash(db, caseId) {
  const c = await getCase(db, caseId);
  const record = { case: c, roles: await getRoles(db, c), callbacks: await listCallbacks(db, caseId), approvals: await listApprovals(db, caseId) };
  return sha256Hex(canonicalJson(record));
}

// ---------- writes ----------

async function setState(db, caseId, from, to, now) {
  const closed = to === STATES.RELEASED || to === STATES.REJECTED ? now : null;
  // Optimistic check on the old state so two concurrent resolvers cannot both move the case.
  const res = await db.exec('UPDATE cases SET state = ?, closed_at = ? WHERE case_id = ? AND state = ?', [to, closed, caseId, from]);
  if (res.affectedRows !== 1) throw fail('CONCURRENT_UPDATE', 'The case changed while you were working on it. Reload and try again.');
}

async function setRole(db, caseId, role, humanAccountId, now) {
  await db.exec('INSERT INTO case_roles (case_id, role, human_account_id, assigned_at) VALUES (?, ?, ?, ?)', [caseId, role, humanAccountId, now]);
}

/**
 * Open a case from an intake request and hold the payee (gate rows 1 and 2).
 * request: { issueKey, type, ownerType, ownerId, requester (resolved actor), filer (resolved actor),
 *            requestedAccount?: { accountHash, accountMasked, scheme, bankCode, bankCountry },
 *            requestedContact?: { kind, value }, intakeSource?: 'FORM' | 'EMAIL_TEXT' }
 * A requested contact is stored as REQUESTED: never offered for a callback.
 */
export async function openCase(db, request, { now = Date.now() } = {}) {
  const auth = authorize('OPEN_CASE', SAFI_ACTOR);
  if (!auth.ok) throw fail(auth.code, auth.message);
  if (!request.issueKey || String(request.issueKey).length > 64) throw fail('BAD_ISSUE_KEY', 'Work item key missing or too long.');
  const existing = await getCaseByIssue(db, request.issueKey);
  // Trigger redelivery is idempotent, and repairs a case a crash left half-open (review R7).
  if (existing) return repairOpenCase(db, existing, { now });

  const caseId = randomUUID();
  const payee = request.ownerType && request.ownerId ? await getPayee(db, request.ownerType, request.ownerId) : null;

  // R3 (payroll): the employee whose pay changes is always the requester, even when someone
  // else filed it. The filer is kept as a conflicted party who can decide nothing.
  let requesterId = accountableHuman(request.requester);
  let requesterKind = request.requester?.kind ?? KINDS.UNKNOWN;
  if (request.type === CASE_TYPES.PAYROLL_BANK_CHANGE && payee?.account_id) {
    requesterId = payee.account_id;
    requesterKind = KINDS.HUMAN;
  }
  const filerId = accountableHuman(request.filer ?? request.requester);
  const state = payee ? STATES.HELD : STATES.NEEDS_TRIAGE;
  // Review R7: a value too long for its column (TiDB refuses it; SQLite doesn't) is dropped, not written. The
  // case still opens and holds the payee; without a readable value it can never be released.
  const unreadable = [];
  let ra = request.requestedAccount ?? null;
  if (ra && (String(ra.bankCode ?? '').length > 32 || String(ra.scheme ?? '').length > 16 || (ra.bankCountry != null && String(ra.bankCountry).length !== 2))) { unreadable.push('account'); ra = null; }
  let rc = request.requestedContact ?? null;
  if (rc && (String(rc.kind ?? '').length > 8 || normalizeContact(rc.kind, rc.value).length > 255)) { unreadable.push('contact'); rc = null; }
  const masked = { account: ra?.accountMasked ?? null, contact: rc ? maskTail(rc.value) : null };

  await appendIntent(db, caseId, SAFI_ACTOR, 'OPEN_CASE', { issueKey: request.issueKey }, { now });
  await db.exec(
    `INSERT INTO cases (case_id, issue_key, type, owner_type, owner_id, state, requester_account_id, requester_kind, filer_account_id,
      requested_values_masked, requested_account_hash, requested_scheme, requested_bank_code, requested_bank_country,
      requested_contact_kind, requested_contact_display, requested_contact_hash, fraud_suspected, opened_at, closed_at, intake_source, requested_hash_key_version)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 0, ?, NULL, ?, ?)`,
    [caseId, request.issueKey, request.type, payee ? request.ownerType : null, payee ? request.ownerId : null, state, requesterId,
      requesterKind, filerId, canonicalJson(masked), ra?.accountHash ?? null, ra?.scheme ?? null, ra?.bankCode ?? null,
      ra?.bankCountry ?? null, rc?.kind ?? null,
      rc ? saltedHash(`${rc.kind}|${normalizeContact(rc.kind, rc.value)}`) : null, now, request.intakeSource ?? null, ra ? (ra.hashKeyVersion ?? currentKeyVersion()) : null]
  );
  if (requesterId) await setRole(db, caseId, ROLES.REQUESTER, requesterId, now);
  await appendLedger(db, caseId, {
    actor: SAFI_ACTOR, action: 'CASE_OPENED', newValue: state,
    reason: `Opened from ${request.issueKey}, requested by ${describeActor(request.requester)}`,
    evidenceRef: { issueKey: request.issueKey, type: request.type, requesterKind }
  }, { now });
  // The hold goes on before anything else can fail (review R7).
  if (payee) await placeHold(db, { ownerType: request.ownerType, ownerId: request.ownerId, caseId, now, reason: `Change requested on ${request.issueKey}` });
  if (unreadable.length) await appendLedger(db, caseId, { actor: SAFI_ACTOR, action: 'REQUEST_VALUE_UNREADABLE', reason: `The requested ${unreadable.join(' and ')} is too long to store, so it was not kept. This case can't be released; ask the requester to raise a new request.`, evidenceRef: { fields: unreadable } }, { now });
  if (rc && payee) {
    const display = normalizeContact(rc.kind, rc.value);
    await insertContact(db, {
      contactId: randomUUID(), ownerType: request.ownerType, ownerId: request.ownerId, kind: rc.kind, valueDisplay: display,
      valueMasked: maskTail(display), valueHash: saltedHash(`${rc.kind}|${display}`), onFileSince: now,
      status: CONTACT_STATUS.REQUESTED, sourceCaseId: caseId
    });
  }

  if (!payee) {
    await appendLedger(db, caseId, { actor: SAFI_ACTOR, action: 'NEEDS_TRIAGE', reason: 'Request does not name a registry payee; nothing can be released from this case.' }, { now });
  }
  // G1: demo cases are marked before the flood count, and are not counted (only the judge demo seeder sets isDemo).
  if (request.isDemo === true) await db.exec('UPDATE cases SET is_demo = 1 WHERE case_id = ?', [caseId]);
  // The hold is already on; a failed flood check is ledgered and never stops the case opening.
  try { await checkCaseFlood(db, await getCase(db, caseId), { now }); }
  catch (e) { await appendLedger(db, caseId, { actor: SAFI_ACTOR, action: 'FLOOD_CHECK_FAILED', reason: 'Safi could not count recent bank-change requests for the flood alarm.', evidenceRef: { code: e?.code ?? null } }, { now }); }
  return getCase(db, caseId);
}

/** Review R7: an open case whose payee isn't on hold, or whose requester role is missing, is repaired. */
async function repairOpenCase(db, c, { now }) {
  if (!isOpen(c.state)) return c;
  if (c.requester_account_id) {
    // getRoles falls back to requester_account_id, so separation of duties already holds; this restores the row.
    const [row] = await db.query('SELECT human_account_id FROM case_roles WHERE case_id = ? AND role = ?', [c.case_id, ROLES.REQUESTER]);
    if (!row) {
      await setRole(db, c.case_id, ROLES.REQUESTER, c.requester_account_id, now);
      await appendLedger(db, c.case_id, { actor: SAFI_ACTOR, action: 'CASE_REPAIRED', reason: 'Requester role restored after an interrupted open', evidenceRef: { repaired: 'REQUESTER' } }, { now });
    }
  }
  if (c.owner_type && c.owner_id) {
    const payee = await getPayee(db, c.owner_type, c.owner_id);
    if (payee && payee.status !== PAYEE_STATUS.HOLD) await placeHold(db, { ownerType: c.owner_type, ownerId: c.owner_id, caseId: c.case_id, now, reason: `Hold restored for open case ${c.issue_key} after an interrupted open` });
  }
  return getCase(db, c.case_id);
}

async function loadOpenCase(db, caseId) {
  const c = await getCase(db, caseId);
  if (!c) throw fail('CASE_NOT_FOUND', 'Case not found');
  if (!isOpen(c.state)) throw fail('CASE_CLOSED', `Case is ${c.state}`);
  return c;
}

async function refuse(db, caseId, actor, action, code, message, now) {
  await appendLedger(db, caseId, {
    actor, action, reason: message, evidenceRef: { code }
  }, { now });
  throw fail(code, message);
}

/**
 * Gate row "Assign verifier": a human who could verify assigns an eligible human (possibly
 * themselves). Only the assigned verifier sees on-file contact values and records the callback.
 */
export async function assignVerifier(db, caseId, assigner, verifier, { now = Date.now(), reason } = {}) {
  const c = await loadOpenCase(db, caseId);
  if (c.state !== STATES.HELD) throw fail('WRONG_STATE', `A verifier is assigned while HELD, not ${c.state}`);
  const auth = authorize('ASSIGN_VERIFIER', assigner);
  if (!auth.ok) return refuse(db, caseId, assigner, 'ASSIGN_REFUSED', auth.code, auth.message, now);
  const roles = await getRoles(db, c);
  // The assigner must be someone who could verify: the requester cannot pick an accomplice.
  const asAssigner = checkRoleEligibility(assigner, ROLES.VERIFIER, { ...roles, VERIFIER: null });
  if (!asAssigner.ok) return refuse(db, caseId, assigner, 'ASSIGN_REFUSED', asAssigner.code, asAssigner.explanation, now);
  const elig = checkRoleEligibility(verifier, ROLES.VERIFIER, roles);
  if (!elig.ok) return refuse(db, caseId, assigner, 'ASSIGN_REFUSED', elig.code, elig.explanation, now);
  if (roles.VERIFIER === verifier.humanAccountId) return getCase(db, caseId);
  await appendIntent(db, caseId, assigner, 'ASSIGN_VERIFIER', { verifier: verifier.humanAccountId }, { now });
  await setRole(db, caseId, ROLES.VERIFIER, verifier.humanAccountId, now);
  await appendLedger(db, caseId, {
    actor: assigner, action: 'VERIFIER_ASSIGNED', newValue: verifier.humanAccountId,
    reason: reason ?? `Assigned ${describeActor(verifier)} as verifier`
  }, { now });
  return getCase(db, caseId);
}

// H3 replays (Eddy, 2026-11-20): an approve or a deciding callback sent twice counts once, keyed on case, role and
// person. The repeat returns the case as it is and writes nothing. An UNREACHABLE callback is a real call attempt
// each time, so it is not folded.
const DECIDING = new Set([OUTCOMES.CONFIRMED, OUTCOMES.DENIED]);
async function priorApproval(db, caseId, humanAccountId) {
  const [row] = await db.query('SELECT slot FROM approvals WHERE case_id = ? AND approver = ?', [caseId, humanAccountId]);
  return row ?? null;
}
async function priorCallback(db, caseId, humanAccountId, outcome) {
  const [row] = await db.query('SELECT callback_id FROM callbacks WHERE case_id = ? AND called_by = ? AND outcome = ?', [caseId, humanAccountId, outcome]);
  return row ?? null;
}
const isReplayOf = (actor, auth) => actor?.kind === KINDS.HUMAN && Boolean(actor.humanAccountId) && auth.ok;

/** Gate row "Make callback and record outcome": the assigned HUMAN verifier, on-file contact. */
export async function recordCallback(db, caseId, actor, input, { now = Date.now() } = {}) {
  const before = await getCase(db, caseId);
  if (before && before.state !== STATES.HELD && DECIDING.has(input?.outcome) && isReplayOf(actor, authorize('RECORD_CALLBACK', actor))
    && (await priorCallback(db, caseId, actor.humanAccountId, input.outcome))) return before;
  const c = await loadOpenCase(db, caseId);
  const auth = authorize('RECORD_CALLBACK', actor);
  if (!auth.ok) return refuse(db, caseId, actor, 'CALLBACK_REFUSED', auth.code, auth.message, now);
  const roles = await getRoles(db, c);
  const elig = checkRoleEligibility(actor, ROLES.VERIFIER, { ...roles, VERIFIER: null });
  if (!elig.ok) return refuse(db, caseId, actor, 'CALLBACK_REFUSED', elig.code, elig.explanation, now);
  if (roles.VERIFIER !== actor.humanAccountId) {
    return refuse(db, caseId, actor, 'CALLBACK_REFUSED', 'NOT_ASSIGNED_VERIFIER', 'Only the assigned verifier records the callback.', now);
  }
  if (c.state !== STATES.HELD) throw fail('WRONG_STATE', `Callback is recorded while HELD, not ${c.state}`);
  if (!Object.values(OUTCOMES).includes(input.outcome)) throw fail('BAD_OUTCOME', 'Outcome must be CONFIRMED, DENIED or UNREACHABLE');

  const contact = await getContact(db, input.contactId);
  const sel = assertSelectableContact(contact, { ownerType: c.owner_type, ownerId: c.owner_id }, now);
  if (!sel.ok) return refuse(db, caseId, actor, 'CALLBACK_REFUSED', sel.code, `Contact not usable for a callback: ${sel.detail ?? sel.code}`, now);

  const event = { CONFIRMED: EVENTS.CALLBACK_CONFIRMED, DENIED: EVENTS.CALLBACK_DENIED, UNREACHABLE: EVENTS.CALLBACK_UNREACHABLE }[input.outcome];
  const to = nextState(c.state, event);
  const callbackId = randomUUID();
  await appendIntent(db, caseId, actor, 'RECORD_CALLBACK', { callbackId, outcome: input.outcome }, { now });
  // H3: a deciding outcome claims the state before its row is written, so two identical calls racing write one row.
  // Only the assigned verifier's CONFIRMED moves HELD to AWAITING_APPROVAL, so finding that state means this person's
  // other call won; a REJECTED case counts as a replay only if this person's DENIED row is there.
  if (to !== c.state) {
    try { await setState(db, caseId, c.state, to, now); }
    catch (e) {
      const after = e.code === 'CONCURRENT_UPDATE' ? await getCase(db, caseId) : null;
      if (after?.state === to && (to === STATES.AWAITING_APPROVAL || (await priorCallback(db, caseId, actor.humanAccountId, input.outcome)))) return after;
      throw e;
    }
  }
  await db.exec(
    `INSERT INTO callbacks (callback_id, case_id, contact_id, contact_age_days, called_by, started_at, duration_s, person_reached, outcome, notes_hash)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [callbackId, caseId, contact.contact_id, sel.ageDays, actor.humanAccountId, now, input.durationS ?? null, input.personReached ?? null,
      input.outcome, input.notes ? sha256Hex(input.notes) : null]
  );
  await appendLedger(db, caseId, {
    actor, action: 'CALLBACK_RECORDED', newValue: input.outcome, reason: input.reason ?? 'Callback recorded',
    meaning: input.outcome === OUTCOMES.CONFIRMED ? CALLBACK_MEANING : null,
    evidenceRef: { callbackId, contactId: contact.contact_id, contactAgeDays: sel.ageDays }, recordHash: await caseRecordHash(db, caseId)
  }, { now });

  if (to === STATES.REJECTED) await closeRejected(db, caseId, c, { fraudSuspected: true, now, why: 'Callback denied' });
  return getCase(db, caseId);
}

/** Gate row "Approve (x2)": HUMAN, re-confirmed, distinct from requester, verifier and each other. */
export async function approve(db, caseId, actor, input, { now = Date.now() } = {}) {
  const before = await getCase(db, caseId);
  if (before && isReplayOf(actor, authorize('APPROVE', actor)) && (await priorApproval(db, caseId, actor.humanAccountId))) return before;
  const c = await loadOpenCase(db, caseId);
  const auth = authorize('APPROVE', actor);
  if (!auth.ok) return refuse(db, caseId, actor, 'APPROVAL_REFUSED', auth.code, auth.message, now);
  if (c.state !== STATES.AWAITING_APPROVAL) return refuse(db, caseId, actor, 'APPROVAL_REFUSED', 'WRONG_STATE', `Approval needs a confirmed callback first (case is ${c.state}).`, now);
  if (input?.reconfirm !== true || input?.meaning !== APPROVAL_MEANING) {
    return refuse(db, caseId, actor, 'APPROVAL_REFUSED', 'NOT_RECONFIRMED', `Approval must be re-confirmed with the meaning "${APPROVAL_MEANING}".`, now);
  }
  const roles = await getRoles(db, c);
  const slot = roles.APPROVER1 ? ROLES.APPROVER2 : ROLES.APPROVER1;
  const elig = checkRoleEligibility(actor, slot, roles);
  if (!elig.ok) return refuse(db, caseId, actor, 'APPROVAL_REFUSED', elig.code, elig.explanation, now);
  // The second approval releases the case, so it waits while releases are frozen (SPEC.md 6.7).
  if (slot === ROLES.APPROVER2 && (await isFrozen(db))) return refuse(db, caseId, actor, 'APPROVAL_REFUSED', 'FROZEN', 'Safi has frozen all releases while an alarm is investigated. The second approval can be given once two admins lift the freeze.', now);

  const recordHash = await caseRecordHash(db, caseId);
  await appendIntent(db, caseId, actor, 'APPROVE', { slot }, { now });
  // H1 and H3: the key (case_id, slot) lets one approval into each slot. A loser that finds its own approval there
  // (the same call twice, racing) returns the case; one that finds someone else's is told to reload.
  try {
    await db.exec('INSERT INTO approvals (case_id, approver, slot, meaning, ts, record_hash) VALUES (?, ?, ?, ?, ?, ?)',
      [caseId, actor.humanAccountId, slot, APPROVAL_MEANING, now, recordHash]);
  } catch (e) {
    if (await priorApproval(db, caseId, actor.humanAccountId)) return getCase(db, caseId);
    const [taken] = await db.query('SELECT approver FROM approvals WHERE case_id = ? AND slot = ?', [caseId, slot]);
    if (taken) throw fail('CONCURRENT_UPDATE', 'Someone else approved this case at the same moment. Reload to see it, then approve again if a second approval is still needed.');
    throw e;
  }
  await setRole(db, caseId, slot, actor.humanAccountId, now);
  await appendLedger(db, caseId, {
    actor, action: 'APPROVED', meaning: APPROVAL_MEANING, reason: input.reason ?? APPROVAL_MEANING, recordHash, evidenceRef: { slot }
  }, { now });

  if (slot === ROLES.APPROVER2) return releaseCase(db, caseId, { now });
  return getCase(db, caseId);
}

/** Gate row "Write verified account, lift hold": CODE, only after the CODE checks pass on HUMAN inputs. */
async function releaseCase(db, caseId, { now }) {
  const auth = authorize('WRITE_VERIFIED_ACCOUNT', SAFI_ACTOR);
  if (!auth.ok) throw fail(auth.code, auth.message);
  const c = await getCase(db, caseId);
  const roles = await getRoles(db, c);
  const callbacks = await listCallbacks(db, caseId);
  const approvals = await listApprovals(db, caseId);
  const confirmed = callbacks.some((cb) => cb.outcome === OUTCOMES.CONFIRMED && cb.called_by === roles.VERIFIER);
  const problems = [];
  if (!confirmed) problems.push('no confirmed callback by the verifier');
  if (approvals.length !== 2) problems.push('needs exactly two approvals');
  if (!fourDistinctHumans(roles)) problems.push('requester, verifier and two approvers are not four distinct humans');
  if (await isFrozen(db)) problems.push('releases are frozen');
  if (c.type !== CASE_TYPES.VENDOR_CONTACT_CHANGE && !c.requested_account_hash) problems.push('the request has no readable new account');
  if (c.type === CASE_TYPES.VENDOR_CONTACT_CHANGE && (await requestedContactsForCase(db, caseId)).length !== 1) problems.push('the request has no readable new contact');
  if (problems.length) {
    await appendLedger(db, caseId, { actor: SAFI_ACTOR, action: 'RELEASE_BLOCKED', reason: problems.join('; ') }, { now });
    throw fail('RELEASE_BLOCKED', problems.join('; '));
  }

  const ownerType = c.owner_type;
  const ownerId = c.owner_id;
  await appendIntent(db, caseId, SAFI_ACTOR, 'RELEASE_CASE', { type: c.type }, { now });
  // Claim the state first (review R1): a reject, or a second release, that lands between the checks above and
  // the registry write loses here, before anything is verified. If a write below then fails, the case reads
  // RELEASED with the payee still held (fail closed) and the intent row shows the unfinished release.
  await setState(db, caseId, STATES.AWAITING_APPROVAL, STATES.RELEASED, now);
  if (c.type === CASE_TYPES.VENDOR_CONTACT_CHANGE) {
    // The requested contact becomes ACTIVE now, so its contact age starts now (cooling-off).
    // The prior contacts stay on file (rule 4: the prior contact is always notified).
    const [requested] = await requestedContactsForCase(db, caseId);
    if (!requested) throw fail('RELEASE_BLOCKED', 'Contact change has no requested contact');
    await setContactStatus(db, requested.contact_id, CONTACT_STATUS.REQUESTED, CONTACT_STATUS.ACTIVE, now);
    await bumpRegistryVersion(db);
    await appendLedger(db, caseId, { actor: SAFI_ACTOR, action: 'CONTACT_VERIFIED', field: 'contact', newValue: requested.value_masked, reason: 'Requested contact verified; usable for callbacks after the minimum contact age.', evidenceRef: { contactId: requested.contact_id } }, { now });
  } else if (c.requested_account_hash) {
    const masked = JSON.parse(c.requested_values_masked ?? '{}');
    const versionId = randomUUID();
    await retireVerifiedAccounts(db, ownerType, ownerId);
    await insertAccount(db, {
      accountVersionId: versionId, ownerType, ownerId, scheme: c.requested_scheme, accountHash: c.requested_account_hash, hashKeyVersion: Number(c.requested_hash_key_version ?? 0),
      accountMasked: masked.account ?? '****', bankCode: c.requested_bank_code, bankCountry: c.requested_bank_country, status: ACCOUNT_STATUS.VERIFIED, verifiedCaseId: caseId, verifiedAt: now, createdAt: now
    });
    const version = await bumpRegistryVersion(db);
    await appendLedger(db, caseId, {
      actor: SAFI_ACTOR, action: 'ACCOUNT_VERIFIED', field: 'verified_account', newValue: masked.account ?? null,
      reason: 'Callback confirmed and two distinct approvals', evidenceRef: { accountVersionId: versionId, registryVersion: version }
    }, { now });
  }
  await liftHoldIfClear(db, { ownerType, ownerId, caseId, now, released: true });
  await appendLedger(db, caseId, { actor: SAFI_ACTOR, action: 'CASE_RELEASED', recordHash: await caseRecordHash(db, caseId) }, { now });
  return getCase(db, caseId);
}

async function closeRejected(db, caseId, c, { fraudSuspected, now, why }) {
  await appendIntent(db, caseId, SAFI_ACTOR, 'CLOSE_REJECTED', { fraudSuspected: Boolean(fraudSuspected) }, { now });
  if (fraudSuspected) await db.exec('UPDATE cases SET fraud_suspected = 1, fraud_review_state = ? WHERE case_id = ?', [FRAUD_REVIEW.OPEN, caseId]);
  for (const rc of await requestedContactsForCase(db, caseId)) await setContactStatus(db, rc.contact_id, CONTACT_STATUS.REQUESTED, CONTACT_STATUS.RETIRED);
  await appendLedger(db, caseId, { actor: SAFI_ACTOR, action: 'CASE_REJECTED', reason: why, evidenceRef: { fraudSuspected: Boolean(fraudSuspected) } }, { now });
  // The payee stays on its old verified account. With fraud suspected the hold stays until a
  // fraud review clears it (two approvers, neither requester nor original verifier); otherwise it lifts.
  if (c.owner_type && !fraudSuspected) await liftHoldIfClear(db, { ownerType: c.owner_type, ownerId: c.owner_id, caseId, now, released: false });
}

/**
 * Gate row "Lift fraud hold": two humans, neither the requester nor the original verifier, and
 * distinct from each other, each with a logged reason. The second approval lifts the hold if no
 * other case or fraud review still holds the payee.
 */
export async function approveFraudReview(db, caseId, actor, input, { now = Date.now() } = {}) {
  const c = await getCase(db, caseId);
  if (!c) throw fail('CASE_NOT_FOUND', 'Case not found');
  if (Number(c.fraud_suspected) !== 1 || c.fraud_review_state !== FRAUD_REVIEW.OPEN) throw fail('NO_FRAUD_HOLD', 'This case has no open fraud hold');
  const auth = authorize('LIFT_FRAUD_HOLD', actor);
  if (!auth.ok) return refuse(db, caseId, actor, 'FRAUD_REVIEW_REFUSED', auth.code, auth.message, now);
  if (input?.reconfirm !== true || input?.meaning !== FRAUD_CLEAR_MEANING) {
    return refuse(db, caseId, actor, 'FRAUD_REVIEW_REFUSED', 'NOT_RECONFIRMED', `Clearing must be re-confirmed with the meaning "${FRAUD_CLEAR_MEANING}".`, now);
  }
  if (!String(input?.reason ?? '').trim()) throw fail('REASON_REQUIRED', 'A reason is required to clear a fraud hold');
  const roles = await getRoles(db, c);
  const human = actor.humanAccountId;
  const reviews = await db.query('SELECT reviewer, slot FROM fraud_reviews WHERE case_id = ? ORDER BY ts ASC', [caseId]);
  let code = null;
  if (human === roles.REQUESTER) code = 'IS_REQUESTER';
  else if ((roles.CONFLICTED ?? []).includes(human)) code = 'CONFLICTED';
  else if (human === roles.VERIFIER) code = 'IS_ORIGINAL_VERIFIER';
  else if (reviews.some((r) => r.reviewer === human)) code = 'IS_OTHER_REVIEWER';
  if (code) return refuse(db, caseId, actor, 'FRAUD_REVIEW_REFUSED', code, `${describeActor(actor)} cannot clear this fraud hold (${code}).`, now);

  const slot = reviews.length === 0 ? 'REVIEWER1' : 'REVIEWER2';
  const recordHash = await caseRecordHash(db, caseId);
  await appendIntent(db, caseId, actor, 'FRAUD_REVIEW', { slot }, { now });
  await db.exec('INSERT INTO fraud_reviews (case_id, reviewer, slot, reason, ts, record_hash) VALUES (?, ?, ?, ?, ?, ?)', [caseId, human, slot, input.reason, now, recordHash]);
  await appendLedger(db, caseId, { actor, action: 'FRAUD_REVIEW_APPROVED', meaning: FRAUD_CLEAR_MEANING, reason: input.reason, recordHash, evidenceRef: { slot } }, { now });
  if (slot === 'REVIEWER1') return getCase(db, caseId);

  const res = await db.exec('UPDATE cases SET fraud_review_state = ? WHERE case_id = ? AND fraud_review_state = ?', [FRAUD_REVIEW.CLEARED, caseId, FRAUD_REVIEW.OPEN]);
  if (res.affectedRows !== 1) throw fail('CONCURRENT_UPDATE', 'The fraud review changed while you were working on it.');
  await appendLedger(db, caseId, { actor: SAFI_ACTOR, action: 'FRAUD_HOLD_CLEARED', reason: 'Two fraud reviewers cleared the hold' }, { now });
  if (c.owner_type) await liftHoldIfClear(db, { ownerType: c.owner_type, ownerId: c.owner_id, caseId, now, released: false });
  return getCase(db, caseId);
}

/** Gate row "Reject / escalate fraud": HUMAN, any verifier or approver (not the requester). */
export async function reject(db, caseId, actor, input, { now = Date.now() } = {}) {
  const c = await loadOpenCase(db, caseId);
  const auth = authorize('REJECT', actor);
  if (!auth.ok) return refuse(db, caseId, actor, 'REJECT_REFUSED', auth.code, auth.message, now);
  const roles = await getRoles(db, c);
  const human = actor.humanAccountId;
  // Anyone who could verify or approve this case may reject it; the requester may not
  // (a requester withdrawing goes through JSM, not through Safi's decision path).
  const asVerifier = checkRoleEligibility(actor, ROLES.VERIFIER, { ...roles, VERIFIER: null });
  if (human === roles.REQUESTER || (!asVerifier.ok && human !== roles.VERIFIER && human !== roles.APPROVER1)) {
    return refuse(db, caseId, actor, 'REJECT_REFUSED', asVerifier.code, asVerifier.explanation, now);
  }
  if (!String(input?.reason ?? '').trim()) throw fail('REASON_REQUIRED', 'A reason is required to reject');
  await appendIntent(db, caseId, actor, 'REJECT', { fraudSuspected: Boolean(input.fraudSuspected) }, { now });
  await setState(db, caseId, c.state, nextState(c.state, EVENTS.REJECT), now);
  await appendLedger(db, caseId, { actor, action: 'REJECTED', reason: input.reason, evidenceRef: { fraudSuspected: Boolean(input.fraudSuspected) } }, { now });
  await closeRejected(db, caseId, c, { fraudSuspected: input.fraudSuspected, now, why: input.reason });
  return getCase(db, caseId);
}

export { OWNER, PAYEE_STATUS, CONTACT_STATUS, insertContact };

// ---------- reads for the UI ----------

/** Approval and fraud-review counts for the panel view model. */
export async function decisionCounts(db, caseId) {
  const approvals = await db.query('SELECT approver, slot FROM approvals WHERE case_id = ?', [caseId]);
  const reviews = await db.query('SELECT reviewer FROM fraud_reviews WHERE case_id = ?', [caseId]);
  return { approvals: approvals.length, fraudReviewers: reviews.map((r) => r.reviewer) };
}

/** Open cases where `humanAccountId` is the assigned verifier and a callback is still due. */
export async function casesAwaitingCallbackBy(db, humanAccountId) {
  return db.query(
    `SELECT c.case_id, c.issue_key, c.type, c.state, c.owner_type, c.owner_id, c.requested_values_masked, c.opened_at
       FROM cases c JOIN case_roles r ON r.case_id = c.case_id AND r.role = ?
      WHERE r.human_account_id = ? AND c.state = ? ORDER BY c.opened_at ASC`,
    [ROLES.VERIFIER, humanAccountId, STATES.HELD]
  );
}
