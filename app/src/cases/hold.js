// Hold placement and lift. Called only by Safi services (gate table: Place hold = CODE).
import { getPayee, setPayeeStatus, PAYEE_STATUS } from '../registry/repo.js';
import { appendLedger } from '../ledger/append.js';
import { OPEN_STATES } from './stateMachine.js';
import { authorize } from '../gates/policy.js';

const SAFI = Object.freeze({ kind: 'SYSTEM', via: 'system', displayName: 'Safi', humanAccountId: null, agentId: null });
export const SAFI_ACTOR = SAFI;

export async function placeHold(db, { ownerType, ownerId, caseId, now, reason }) {
  const auth = authorize('PLACE_HOLD', SAFI);
  if (!auth.ok) throw new Error(auth.message);
  const payee = await getPayee(db, ownerType, ownerId);
  if (!payee) throw new Error(`Payee ${ownerType} ${ownerId} not found`);
  if (payee.status !== PAYEE_STATUS.HOLD) {
    await setPayeeStatus(db, ownerType, ownerId, PAYEE_STATUS.HOLD, payee.status);
  }
  await appendLedger(db, caseId, {
    actor: SAFI, action: 'HOLD_PLACED', field: 'payee_status', oldValue: payee.status, newValue: PAYEE_STATUS.HOLD,
    reason, evidenceRef: { ownerType, ownerId }
  }, { now });
}

// Other cases that still hold this payee: open ones, and rejected ones whose fraud review is open.
async function otherOpenCases(db, ownerType, ownerId, caseId) {
  const placeholders = OPEN_STATES.map(() => '?').join(', ');
  const rows = await db.query(
    `SELECT COUNT(*) AS n FROM cases WHERE owner_type = ? AND owner_id = ? AND case_id <> ?
      AND (state IN (${placeholders}) OR (fraud_suspected = 1 AND fraud_review_state = ?))`,
    [ownerType, ownerId, caseId, ...OPEN_STATES, 'OPEN']
  );
  return Number(rows[0]?.n ?? 0);
}

// Lift only when no other open case holds the same payee. A PENDING payee (new vendor) or a
// DORMANT one being reactivated becomes ACTIVE only on a release.
export async function liftHoldIfClear(db, { ownerType, ownerId, caseId, now, released }) {
  const payee = await getPayee(db, ownerType, ownerId);
  if (!payee || payee.status !== PAYEE_STATUS.HOLD) return { lifted: false, reason: 'not on hold' };
  const others = await otherOpenCases(db, ownerType, ownerId, caseId);
  if (others > 0) {
    await appendLedger(db, caseId, { actor: SAFI, action: 'HOLD_KEPT', reason: `${others} other open case(s) on this payee` }, { now });
    return { lifted: false, reason: 'other open cases' };
  }
  const before = payee.status_before_hold ?? PAYEE_STATUS.ACTIVE;
  const restored = released && (before === PAYEE_STATUS.PENDING || before === PAYEE_STATUS.DORMANT) ? PAYEE_STATUS.ACTIVE : before;
  await setPayeeStatus(db, ownerType, ownerId, restored, null);
  await appendLedger(db, caseId, {
    actor: SAFI, action: 'HOLD_LIFTED', field: 'payee_status', oldValue: PAYEE_STATUS.HOLD, newValue: restored,
    reason: released ? 'case released' : 'case closed without a change'
  }, { now });
  return { lifted: true, status: restored };
}
