// Diagnostics (Eddy, 2026-11-20; fresh-site test, 2026-11-20: a 25 second platform timeout named no function). Every entry
// point logs a start line naming its function, and any single platform call (a Forge SQL statement, a Jira user or
// group lookup) that takes over 5 seconds logs a warning naming the function, the step and the duration.
// Names and durations only: every line goes through diagLine, which accepts a function name, a known step and a
// whole number of milliseconds, and throws on anything else, so no value, account id, hash or contact can be logged.
import { AsyncLocalStorage } from 'node:async_hooks';

export const SLOW_MS = 5000;
// Safi's own table names (test/diag.test.js keeps this equal to src/db/schema.js). No column names here: the agent
// imports this module, and its import graph must not reach column names (contact-reveal.test.js).
export const TABLES = Object.freeze(['accounts', 'alarms', 'anchor_log', 'anchor_meta', 'approvals', 'break_glass', 'callbacks', 'case_heads', 'case_roles', 'cases', 'contacts', 'controls', 'drill_anchor_log', 'drill_anchor_meta', 'drill_case_heads', 'drill_ledger', 'employees_payees', 'fraud_reviews', 'imports', 'invoice_scans', 'ledger', 'payment_run_lines', 'payment_runs', 'recovery_clocks', 'registry_meta', 'selftest_scratch', 'settings_changes', 'signals', 'vendors']);
const TABLE_SET = new Set(TABLES);
const VERBS = ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'CREATE', 'ALTER', 'OTHER'];
export const FIXED_STEPS = Object.freeze(['jira user lookup', 'jira user groups']);
const FN = /^[A-Za-z][A-Za-z0-9]{0,47}$/;
// Function names that may be logged: only those asEntry was given, which is only ever code (literals and resolver
// handler keys at module load). A value can look like a name (an IBAN is letters and digits), so the shape alone
// is not enough: an unregistered fn throws.
const KNOWN_FNS = new Set(['unknown']);
export const isKnownFn = (v) => typeof v === 'string' && KNOWN_FNS.has(v);
const STEP = new RegExp(`^(sql (${VERBS.join('|')}) (${TABLES.join('|')}|other)|${FIXED_STEPS.join('|')})$`);

/** A SQL statement's step name: its verb and its first table, only if that is one of Safi's tables. */
export function sqlStep(statement) {
  const s = String(statement ?? '').trim();
  const verb = (s.match(/^(SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER)\b/i)?.[1] ?? 'OTHER').toUpperCase();
  const t = s.match(/\b(?:FROM|INTO|UPDATE|TABLE(?: IF NOT EXISTS)?)\s+`?([A-Za-z_]+)/i)?.[1]?.toLowerCase();
  return `sql ${verb} ${t && TABLE_SET.has(t) ? t : 'other'}`;
}

/** The only way a diagnostic line is built. Unknown keys, or a value that isn't a name, step or duration, throw. */
export function diagLine(event, fields) {
  if (!['Safi function start', 'Safi slow platform call'].includes(event)) throw new Error('Unknown diagnostic event');
  const out = {};
  for (const [k, v] of Object.entries(fields)) {
    if (k === 'fn' && typeof v === 'string' && KNOWN_FNS.has(v)) out.fn = v;
    else if (k === 'step' && typeof v === 'string' && STEP.test(v)) out.step = v;
    else if (k === 'ms' && Number.isInteger(v) && v >= 0) out.ms = v;
    else throw new Error(`Diagnostic field not allowed: ${k}`);
  }
  return `${event} ${JSON.stringify(out)}`;
}

const als = new AsyncLocalStorage();
export const currentFn = () => als.getStore()?.fn ?? 'unknown';

/** Run an entry point: one start line, and the function name carried to every slow-call warning inside it. */
export function asEntry(fn, run, { log = console.log } = {}) {
  const name = FN.test(fn) ? fn : 'unknown';
  KNOWN_FNS.add(name);
  return (...args) => als.run({ fn: name }, () => { log(diagLine('Safi function start', { fn: name })); return run(...args); });
}

/** Time one platform call; over SLOW_MS, warn with the function, the step and the duration. Never the arguments. */
export async function timed(step, call, { now = Date.now, warn = console.warn } = {}) {
  const t0 = now();
  try {
    return await call();
  } finally {
    const ms = Math.max(0, Math.round(now() - t0));
    if (ms > SLOW_MS) warn(diagLine('Safi slow platform call', { fn: currentFn(), step, ms }));
  }
}

/** A database adapter whose every statement is timed by its step name (verb and table), never its parameters. */
export const timedDb = (db, opts) => Object.freeze({
  query: (statement, params) => timed(sqlStep(statement), () => db.query(statement, params), opts),
  exec: (statement, params) => timed(sqlStep(statement), () => db.exec(statement, params), opts)
});
