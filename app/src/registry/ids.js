// Payee ids (review R8). The longest registry ledger prefix is "employee:" (9 characters), so payee ids are at
// most 55 characters and every registry ledger id fits the 64-character column. No imports: the agent uses it.
export const MAX_PAYEE_ID = 55;
const PAYEE_ID = new RegExp(`^[A-Za-z0-9_-]{1,${MAX_PAYEE_ID}}$`);
export const isValidPayeeId = (id) => PAYEE_ID.test(String(id ?? ''));
