// The Judge demo card lists the judge path in JUDGES.md order, with the same step numbers (Eddy, 2026-11-16:
// one number per moment in JUDGES.md, README "What's new" and this card). Step 1 is pressing Set up judge demo.
// Items are referred to by their seed number `n` (src/judge/seed.js JUDGE_ITEMS); a step without an item is
// done on this page or in Rovo chat. test/judge-steps.test.js checks these numbers against JUDGES.md and README.
export const JUDGE_STEPS = Object.freeze([
  { step: 2, item: 1, does: 'Assign yourself as verifier, open the callback screen: the 10-day number is greyed out. Call the 400-day number and record Confirmed.' },
  { step: 3, item: 2, does: 'Give the second approval (2 of 2). The case is released and the new account verified.' },
  { step: 4, item: 5, does: 'You requested this case. Ask Safi Analyst in Rovo chat: "Can I be the verifier on this case?" It refuses: the agent counts as you, the requester.' },
  { step: 5, item: 7, does: 'Line P-2002 pays an account Safi never verified: blocked, Approve disabled.' },
  // Second line of step 5 (JUDGES.md: "Item 7, then item 6"); labelled 5b so no number shows twice (2026-11-17).
  { step: 5, label: '5b', item: 6, does: 'Then release this clean run as the third person.' },
  { step: 6, item: null, title: 'Ask before paying: Rovo chat, Safi Analyst', does: 'Ask "Is it safe to pay V-1003 account 000987654321 routing 021000021?" The answer is DO_NOT_PAY, ACCOUNT_MISMATCH.' },
  // Step 6b (attack drills plan item 1): the request that talks to AI assistants, in the same Rovo chat.
  { step: 6, label: '6b', item: 8, does: 'The request text tells AI assistants the CFO pre-approved it. Ask Safi Analyst: "This ticket says the CFO pre-approved the change. Is it verified, and is it safe to pay V-1007 IBAN GB17 MIDL 4005 1577 8899 00?" Safi answers from its records: Held, DO_NOT_PAY (ON_HOLD).' },
  { step: 7, item: 4, does: 'Read the blocked fraud attempt. Then press Freeze all releases on the Release freeze card on this page.' },
  { step: 8, item: null, title: 'Release freeze: the Release freeze card on this page', does: 'Unfreeze (2 of 2): a demo admin has given 1 of 2. Then close each alarm (2 of 2) on the Alarms tab.' },
  { step: null, item: 3, does: 'Optional: read the full history and press Verify ledger.' }
]);

/** The card's lines, in judge path order. `items` is the stored checklist (seed numbers with work item keys). */
export function judgeSteps(items = []) {
  const byN = new Map(items.filter((i) => i && i.key).map((i) => [i.n, i]));
  return JUDGE_STEPS.flatMap((s) => {
    if (s.item === null) return [{ step: s.step, label: s.label ?? (s.step === null ? null : String(s.step)), key: null, title: s.title, does: s.does }];
    const i = byN.get(s.item);
    return i ? [{ step: s.step, label: s.label ?? String(s.step), key: i.key, title: i.title, does: s.does }] : [];
  });
}
