// G1 request floods (Eddy, 2026-11-20; THREAT-MODEL.md G1). After a bank-change case opens, Safi counts the
// bank-change cases opened on the site in the last hour and for that payee in the last 24 hours. Over the limit, it
// raises an alarm (ledgered on the alarms ledger, shown until two admins acknowledge it). It never approves,
// releases, lifts or freezes anything: every case in the flood is held as usual. Demo cases (cases.is_demo = 1,
// written only by the judge demo seeder) are not counted, so seeding never triggers it.
import { CONFIG } from '../config.js';
import { raiseAlarm } from './alarms.js';

export const BANK_CHANGE_TYPES = Object.freeze(['VENDOR_BANK_CHANGE', 'PAYROLL_BANK_CHANGE']);
const IN = BANK_CHANGE_TYPES.map(() => '?').join(', ');
const n = (rows) => Number(rows[0]?.n ?? 0);

/** c: the case just opened. Returns what it found and raised. */
export async function checkCaseFlood(db, c, { now = Date.now(), limits = CONFIG.caseFlood } = {}) {
  if (!BANK_CHANGE_TYPES.includes(c.type) || Number(c.is_demo) === 1) return { checked: false };
  const site = n(await db.query(`SELECT COUNT(*) AS n FROM cases WHERE type IN (${IN}) AND (is_demo IS NULL OR is_demo = 0) AND opened_at > ? AND opened_at <= ?`,
    [...BANK_CHANGE_TYPES, now - limits.siteWindowMs, now]));
  const payee = c.owner_type && c.owner_id
    ? n(await db.query(`SELECT COUNT(*) AS n FROM cases WHERE owner_type = ? AND owner_id = ? AND type IN (${IN}) AND (is_demo IS NULL OR is_demo = 0) AND opened_at > ? AND opened_at <= ?`,
      [c.owner_type, c.owner_id, ...BANK_CHANGE_TYPES, now - limits.payeeWindowMs, now]))
    : 0;
  const raised = [];
  // One open alarm per site flood and per payee: the detail names the scope, not the count, so raiseAlarm keeps
  // a running flood to one banner until two admins acknowledge it.
  if (site > limits.siteMax) raised.push(await raiseAlarm(db, 'CASE_FLOOD_SITE', `Site: more than ${limits.siteMax} bank-change requests opened in one hour.`, { now }));
  if (payee > limits.payeeMax) raised.push(await raiseAlarm(db, 'CASE_FLOOD_PAYEE', `${c.owner_type === 'EMPLOYEE' ? 'Payroll payee' : 'Vendor'} ${c.owner_id}: more than ${limits.payeeMax} bank-change requests in 24 hours.`, { now }));
  return { checked: true, site, payee, raised };
}
