// Written labels for every status Safi shows (2026-11-15 browser review). One casing rule everywhere: sentence
// case, first word capitalised, the rest lower case ("On hold", "Awaiting approval"). Never a raw code.
// Plain data so tests can check it; the UI Kit screens import it.
export const PAYEE_STATUS = Object.freeze({ ACTIVE: ['success', 'Active'], HOLD: ['removed', 'On hold'], DORMANT: ['moved', 'Dormant'], PENDING: ['moved', 'Pending'] });
export const CASE_STATE = Object.freeze({
  HELD: { label: 'Held', lozenge: 'removed', banner: 'error' },
  AWAITING_APPROVAL: { label: 'Awaiting approval', lozenge: 'inprogress', banner: 'information' },
  RELEASED: { label: 'Released', lozenge: 'success', banner: 'success' },
  REJECTED: { label: 'Rejected', lozenge: 'default', banner: 'information' },
  NEEDS_TRIAGE: { label: 'Needs triage', lozenge: 'moved', banner: 'warning' }
});
export const RUN_STAGE = Object.freeze({ DRAFT: ['default', 'Draft'], APPROVED: ['inprogress', 'Approved'], RELEASED: ['success', 'Released'] });
export const ALARM_LABEL = Object.freeze({
  LEDGER_INTEGRITY_FAILED: 'Ledger check failed', LEDGER_CHECK_BLIND: 'Ledger check blind', FREEZE_ENGAGED: 'Releases frozen', FREEZE_LIFTED: 'Releases unfrozen',
  BREAK_GLASS_USED: 'Break-glass used', INCODE_HOLD_REVERT_FAILED: 'Run not moved back', PAYMENT_SENT_TO_WRONG_ACCOUNT: 'Paid to a wrong account',
  RECOVERY_CLOCK_OVERDUE: 'Recovery overdue', RUN_MOVED_BACK: 'Released run moved back',
  CASE_FLOOD_SITE: 'Many bank changes at once', CASE_FLOOD_PAYEE: 'Many bank changes for one payee'
});
// Lozenge per alarm (2026-11-17): the good-news alarm (releases unfrozen by two admins) is green; every other
// alarm, and any kind not listed, stays red so a new alarm can never look reassuring by accident.
export const ALARM_APPEARANCE = Object.freeze({ FREEZE_LIFTED: 'success' });
export const alarmAppearance = (kind) => ALARM_APPEARANCE[kind] ?? 'removed';
export const BREAK_GLASS_STATE = Object.freeze({ REQUESTED: 'Requested', ACTIVE: 'Active', USED: 'Used', EXPIRED: 'Expired' });
export const IMPORT_STATE = Object.freeze({ PROPOSED: 'Proposed', APPLYING: 'Applying', APPLIED: 'Applied', REJECTED: 'Rejected', FAILED: 'Failed' });

/** A code Safi has no label for still reads as a sentence, never as SHOUTING_SNAKE_CASE. */
export const sentence = (code) => { const s = String(code ?? '').replaceAll('_', ' ').toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); };
export const label = (map, code) => { const v = map[code]; return Array.isArray(v) ? v[1] : typeof v === 'string' ? v : v?.label ?? sentence(code); };

/**
 * Demo tags (item 8): a seeded case says "Demo case" in its header; a real case whose payee is sample data says
 * nothing in the header; a payee from the demo registry is tagged "Sample payee" wherever it shows.
 */
export const demoTags = ({ caseIsDemo, payeeIsDemo }) => ({ header: caseIsDemo ? 'Demo case' : null, payee: payeeIsDemo ? 'Sample payee' : null });

/** Amounts never wrap: a no-break space between the currency and the number. */
export const money = (amount, currency) => `${currency}\u00a0${Number(amount).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** "1 day", "2 days" (third re-score, 2026-11-22: the callback screen said "1 days left"). Same as gates/contacts.js days. */
export const days = (n) => `${n} day${Number(n) === 1 ? '' : 's'}`;

/** Why a payee stays on hold after this case closed (third re-score, 2026-11-22: "Released" beside "On hold" with no reason). */
export const heldByOthersText = (n) => `Still held: ${n} other open case${Number(n) === 1 ? '' : 's'} for this payee.`;
