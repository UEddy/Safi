// Tamper detection (R5, rule 3). A change to a protected value is legitimate only if Safi
// itself wrote it, which shows as a matching Safi ledger row. Pure decision.
import { KINDS } from '../actor/resolve.js';

/**
 * change: { field, newValue, at }
 * safiWrites: ledger rows Safi wrote for this field ({ field, new_value, ts, actor_kind })
 * changedBy: resolved actor from the event
 */
export function detectTamper({ change, safiWrites, changedBy, windowMs = 10 * 60 * 1000 }) {
  const matched = safiWrites.some(
    (r) => r.field === change.field && String(r.new_value) === String(change.newValue) && Math.abs(Number(r.ts) - change.at) <= windowMs
  );
  if (matched) return { tamper: false };
  // Whoever the actor appears to be: a human (possibly a remote agent with appUserToken, T18),
  // an automation, an admin script. None of them is a Safi resolver.
  return {
    tamper: true,
    actions: ['REHOLD', 'FLAG', 'LOG'],
    message: `Change to protected value by ${changedBy?.displayName ?? changedBy?.kind ?? KINDS.UNKNOWN} without Safi verification. Payee re-held.`
  };
}
