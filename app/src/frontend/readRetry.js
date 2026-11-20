// Cold first load (PC session 2026-11-16): the admin page sat on its skeleton for over 40 s after an idle
// night and never rendered, while the logs show getControls and getHealth answering in 1.1 to 1.4 s, so the
// answer was not getting back to the page. A read that hasn't answered within timeoutMs is tried once more,
// and the screen says it is still loading; if every try fails, the screen shows an error instead of waiting.
// Only for reads (getControls, getHealth, getSettings, getPanel): an action is never retried.
export const READ_TIMEOUT_MS = 8000;

export const READS = Object.freeze(['getControls', 'getHealth', 'getSettings', 'getPanel', 'getDemoState', 'listMyCallbacks', 'listRegistry', 'getRecoveries']);

const timeout = (ms) => new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error('timed out'), { code: 'READ_TIMEOUT' })), ms));

/** read: () => Promise. onSlow(attempt) is called when an attempt times out and another starts. */
export async function readWithRetry(read, { timeoutMs = READ_TIMEOUT_MS, attempts = 2, onSlow = () => {} } = {}) {
  let last;
  for (let i = 1; i <= attempts; i++) {
    try {
      return await Promise.race([read(), timeout(timeoutMs)]);
    } catch (e) {
      last = e;
      if (e?.code !== 'READ_TIMEOUT') throw e; // a real answer (an error) is never retried
      if (i < attempts) onSlow(i);
    }
  }
  throw Object.assign(new Error(`Safi didn't answer within ${Math.round((timeoutMs * attempts) / 1000)} seconds.`), { code: 'READ_TIMEOUT', cause: last });
}

/** Wraps a name-based call(name, payload) so reads get the timeout and one retry, and actions pass through. */
export const withReadRetry = (call, opts = {}) => (name, payload) => (READS.includes(name) ? readWithRetry(() => call(name, payload), opts) : call(name, payload));

// Error copy (P21 step 2, 2026-11-20: offline, the Registry printed "Failed to fetch Nothing was changed."). If the
// call itself throws, Safi was not reached (offline, or the bridge failed): plain words instead of browser text.
// A refusal keeps Safi's own message. Every reason ends with a full stop, because screens append
// "Nothing was changed." after it.
export const UNREACHABLE = "Safi couldn't be reached.";
export function readableReason(message) {
  const s = String(message ?? '').trim();
  if (!s) return 'Something went wrong.';
  return /[.!?]$/.test(s) ? s : `${s}.`;
}
// Reads that are never retried (one-off views and checks). Every function in neither list is a write.
export const OTHER_READS = Object.freeze(['getCallbackScreen', 'listProjects', 'verifyChain', 'verifyLedger']);
export const isRead = (name) => READS.includes(name) || OTHER_READS.includes(name);

// A write whose answer never arrived (2026-11-20, AP-2: "Assign me as verifier" said "Nothing was changed" while
// Safi had assigned the verifier in 680 ms). Its outcome is unknown: the screen re-reads and shows the real state,
// never "Nothing was changed". Safi's generic INTERNAL error on a write is unknown too: it may have failed part way.
// "Nothing was changed" stays only for reads and for refusals Safi returned.
export const OUTCOME_UNKNOWN = 'OUTCOME_UNKNOWN';
export const NO_CONFIRM = "Safi didn't confirm in time.";
export const NO_CONFIRM_TITLE = "Safi didn't confirm in time";
export const NO_CONFIRM_CHECKING = "Safi didn't confirm in time. Checking what happened...";
export const NO_CONFIRM_CHECKED = "Safi didn't confirm in time, so it checked again: what you see now is what Safi recorded. Look at it before trying again.";
export const NO_CONFIRM_UNCHECKED = "Safi didn't confirm in time and couldn't check again. It may have gone through: reload and look before trying again.";
export const isOutcomeUnknown = (e) => e?.code === OUTCOME_UNKNOWN;

export const makeCallOnce = (invoke) => async (name, payload) => {
  let r;
  try {
    r = await invoke(name, payload);
  } catch {
    if (isRead(name)) throw Object.assign(new Error(UNREACHABLE), { code: 'UNREACHABLE' });
    throw Object.assign(new Error(NO_CONFIRM), { code: OUTCOME_UNKNOWN });
  }
  if (!r?.ok) {
    if (r?.error?.code === 'INTERNAL' && !isRead(name)) throw Object.assign(new Error(NO_CONFIRM), { code: OUTCOME_UNKNOWN });
    throw Object.assign(new Error(readableReason(r?.error?.message)), { code: r?.error?.code });
  }
  return r.data;
};

/** A reason plus "Nothing was changed.", added only if the reason doesn't already say it (many of Safi's refusals do,
 * and its generic error says "Nothing was changed or released"): never printed twice (2026-11-20, AP-2). */
export function nothingChanged(message) {
  const s = readableReason(message);
  return /Nothing was changed/i.test(s) ? s : `${s} Nothing was changed.`;
}

/** What a screen shows for a failed call: a refusal or read error ends "Nothing was changed."; an unknown write never does. */
export function failureMessage(e) {
  if (isOutcomeUnknown(e)) return { appearance: 'warning', title: NO_CONFIRM_TITLE, text: NO_CONFIRM_CHECKING, unknown: true };
  return { appearance: 'error', title: "That didn't go through", text: nothingChanged(e?.message), unknown: false };
}

/**
 * Show a failed write. An unknown outcome is checked: `reread()` loads the real state again (it must reject if it
 * couldn't), then the message says what was found; `checked(result)` may word it for the screen. Never retries the write.
 */
export async function reportWriteError(e, { show, reread, checked } = {}) {
  const f = failureMessage(e);
  show(f);
  if (!f.unknown) return f;
  try {
    const result = await reread();
    const text = (checked && checked(result)) || NO_CONFIRM_CHECKED;
    show({ ...f, text });
    return { ...f, text };
  } catch {
    show({ ...f, text: NO_CONFIRM_UNCHECKED });
    return { ...f, text: NO_CONFIRM_UNCHECKED };
  }
}

