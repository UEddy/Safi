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
  throw Object.assign(new Error(`Safi didn't answer within ${Math.round((timeoutMs * attempts) / 1000)} seconds. Nothing was changed. Reload the page to try again.`), { code: 'READ_TIMEOUT', cause: last });
}

/** Wraps a name-based call(name, payload) so reads get the timeout and one retry, and actions pass through. */
export const withReadRetry = (call, opts = {}) => (name, payload) => (READS.includes(name) ? readWithRetry(() => call(name, payload), opts) : call(name, payload));
