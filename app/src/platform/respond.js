// Review R12 (THREAT-MODEL.md PBT2: "every refused call left a ledger row"). Every refusal that reaches a UI
// resolver or an agent action is written to a daily refusals ledger before the answer goes back: who asked,
// from where, which function and which code. The message is kept (it never holds an account number or a
// contact value); the request payload is not. A failed ledger write never changes the answer (it stays refused).
import { appendLedger } from '../ledger/append.js';
import { logLine } from './logLine.js';
import { isAuthError } from './authError.js';

const SAFI = Object.freeze({ kind: 'SYSTEM', via: 'system', displayName: 'Safi', humanAccountId: null, agentId: null });
export const refusalsLedgerId = (now) => `refusals:${new Date(now).toISOString().slice(0, 10)}`;

export async function logRefusal(db, { surface, fn, code, accountId, message, now = Date.now() }) {
  await appendLedger(db, refusalsLedgerId(now), {
    actor: SAFI, action: 'CALL_REFUSED', newValue: String(code).slice(0, 64), reason: String(message ?? '').slice(0, 300),
    evidenceRef: { surface, fn, code, accountId: accountId ?? null }
  }, { now }).catch(() => {});
}

/** UI resolver wrapper: expected refusals go back as data (and are ledgered); anything else is a safe generic error. */
export const resolverResponse = (db, name, fn, { ensureSchema = async () => {}, now = () => Date.now(), onError = () => {} } = {}) => async (req) => {
  const t0 = Date.now();
  let t1 = t0;
  const timing = (outcome) => console.log(logLine('Safi resolver timing', { fn: name, schemaMs: t1 - t0, handlerMs: Date.now() - t1, outcome }));
  try {
    await ensureSchema();
    t1 = Date.now();
    const data = await fn(req);
    timing('ok');
    return { ok: true, data };
  } catch (e) {
    if (t1 === t0) t1 = Date.now();
    // The user hasn't granted access: let it through so Forge prompts them (platform/authError.js). Never swallowed.
    if (isAuthError(e)) { timing('NEEDS_AUTHENTICATION'); throw e; }
    timing(e?.code ?? 'error');
    if (e?.code) {
      await logRefusal(db, { surface: req?.context?.extension?.type ?? 'unknown', fn: name, code: e.code, accountId: req?.context?.accountId, message: e.message, now: now() });
      return { ok: false, error: { code: e.code, message: e.message } };
    }
    onError(e);
    return { ok: false, error: { code: 'INTERNAL', message: 'Something went wrong. Nothing was changed or released.' } };
  }
};
