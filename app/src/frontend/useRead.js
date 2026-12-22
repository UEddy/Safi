// Reads on the Safi page with Try again and reload-on-reopen (Eddy, 2026-11-20; fresh-site test, 2026-11-20: the Registry
// kept a timeout error until Safi was reopened). Only reads: runRead refuses any function not in READS, so Try again
// can never repeat a write. The call passed in is withReadRetry(callOnce): the same 8 s timeout and one retry as
// every other read (4.13.0).
import { useEffect, useState } from 'react';
import { READS } from './readRetry.js';

export function readOnly(name) {
  if (!READS.includes(name)) throw Object.assign(new Error(`${name} is not a read; Safi never repeats it.`), { code: 'NOT_A_READ' });
  return name;
}

/** One attempt of a read through `call`. Rejects without calling anything if `name` is not a read. */
export const runRead = (call, name, payload) => Promise.resolve().then(() => call(readOnly(name), payload));

export function makeUseRead(call) {
  return function useRead(name, { reloadKey = 0, payload } = {}) {
    const [s, setS] = useState({ data: null, error: null, loading: true });
    const reload = () => {
      setS((p) => ({ ...p, error: null, loading: true }));
      return runRead(call, name, payload)
        .then((data) => setS({ data, error: null, loading: false }))
        .catch((e) => setS({ data: null, error: e?.message ?? 'Safi could not load this.', loading: false }));
    };
    useEffect(() => { reload(); }, [reloadKey]);
    return { ...s, reload };
  };
}
