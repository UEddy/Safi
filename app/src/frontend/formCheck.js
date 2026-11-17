// Text forms (Claude in Chrome, 2026-11-17): the first click after typing did nothing; only the second acted. In UI
// Kit each keystroke reaches the app through the bridge, so a button disabled until state caught up could miss the
// click (likely cause, UNVERIFIED in a browser). So: buttons are disabled only while a request is in flight; the
// click reads the latest typed value from a ref; a missing value shows a message next to the button.
import { useRef, useState } from 'react';

/** [value, ref, set]: ref.current is updated in the same call as the change event, before any re-render. */
export function useLatest(initial) {
  const [value, setValue] = useState(initial);
  const ref = useRef(initial);
  const set = (v) => { ref.current = typeof v === 'function' ? v(ref.current) : v; setValue(ref.current); };
  return [value, ref, set];
}

/** checks: [[okValue, messageIfMissing], ...]. The first message whose value is falsy, else null. */
export const firstMissing = (checks) => (checks.find(([ok]) => !ok) ?? [true, null])[1];
