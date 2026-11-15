// Case hold state machine (SPEC.md 2.2). Pure. Risk signals are not an input: they can
// never move a case (SPEC.md 8).
export const STATES = Object.freeze({
  HELD: 'HELD', // payee on HOLD, waiting for a callback
  AWAITING_APPROVAL: 'AWAITING_APPROVAL', // callback confirmed, 0 or 1 approvals
  RELEASED: 'RELEASED', // verified account written, hold lifted (if no other open case)
  REJECTED: 'REJECTED', // denied or rejected; payee stays on its old verified account
  NEEDS_TRIAGE: 'NEEDS_TRIAGE' // request could not be tied to a registry payee; nothing to release
});

export const EVENTS = Object.freeze({
  CALLBACK_CONFIRMED: 'CALLBACK_CONFIRMED',
  CALLBACK_DENIED: 'CALLBACK_DENIED',
  CALLBACK_UNREACHABLE: 'CALLBACK_UNREACHABLE',
  APPROVED_FIRST: 'APPROVED_FIRST',
  APPROVED_SECOND: 'APPROVED_SECOND',
  REJECT: 'REJECT'
});

const T = {
  [STATES.HELD]: {
    [EVENTS.CALLBACK_CONFIRMED]: STATES.AWAITING_APPROVAL,
    [EVENTS.CALLBACK_DENIED]: STATES.REJECTED,
    [EVENTS.CALLBACK_UNREACHABLE]: STATES.HELD,
    [EVENTS.REJECT]: STATES.REJECTED
  },
  [STATES.AWAITING_APPROVAL]: {
    [EVENTS.APPROVED_FIRST]: STATES.AWAITING_APPROVAL,
    [EVENTS.APPROVED_SECOND]: STATES.RELEASED,
    [EVENTS.REJECT]: STATES.REJECTED
  },
  [STATES.NEEDS_TRIAGE]: { [EVENTS.REJECT]: STATES.REJECTED },
  [STATES.RELEASED]: {},
  [STATES.REJECTED]: {}
};

export const OPEN_STATES = Object.freeze([STATES.HELD, STATES.AWAITING_APPROVAL, STATES.NEEDS_TRIAGE]);
export const isOpen = (state) => OPEN_STATES.includes(state);

export function nextState(state, event) {
  const to = T[state]?.[event];
  if (!to) throw Object.assign(new Error(`Illegal transition: ${event} from ${state}`), { code: 'ILLEGAL_TRANSITION' });
  return to;
}

export const canTransition = (state, event) => Boolean(T[state]?.[event]);
