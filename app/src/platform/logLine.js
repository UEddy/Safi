// F5 log hygiene (Eddy, 2026-11-20). Every console line in src outside diag.js is built here, from an allow-list of
// field names, each with a value shape that no account number, IBAN, contact value, hash, salt, account id or
// free-text reason can match. A value that doesn't fit is replaced with "[withheld]"; logging never throws, so a
// handler never fails because of its log line. Errors are logged by their type and code, never their message
// (a Forge SQL duplicate-key message can quote the value). test/log-hygiene.test.js scans every call site.
import { isKnownFn } from './diag.js';
import { CONFIG } from '../config.js';

const WORD = /^[A-Za-z_]{1,48}$/; // enums and codes: letters and underscores only, no digits, spaces, @ or +
const SHAPES = Object.freeze({
  fn: isKnownFn,
  key: (v) => typeof v === 'string' && /^[A-Z][A-Z0-9_]{0,15}-\d{1,9}$/.test(v), // a Jira work item key
  caseId: (v) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v),
  word: (v) => typeof v === 'string' && WORD.test(v),
  status: (v) => typeof v === 'string' && Object.values(CONFIG.paymentRun.statuses).includes(v), // only Safi's configured run statuses
  bool: (v) => typeof v === 'boolean',
  count: (v) => Number.isInteger(v) && v >= 0
});
const FIELDS = Object.freeze({
  fn: 'fn', key: 'key', caseId: 'caseId', state: 'word', type: 'word', intakeSource: 'word', channel: 'word', action: 'word',
  outcome: 'word', code: 'word', errorType: 'word', to: 'status', paymentRun: 'bool', skipped: 'bool', accountUnreadable: 'bool',
  moved: 'bool', ok: 'bool', frozen: 'bool', blind: 'bool', countError: 'bool', schemaMs: 'count', handlerMs: 'count',
  overdueRecoveries: 'count', ledgerRows: 'count', anchorCounter: 'count', status: 'count'
});
export const EVENTS = Object.freeze(['Safi resolver timing', 'Safi resolver error', 'Safi issue-created', 'Safi in-code hold',
  'Safi hourly ledger check', 'Safi hourly ledger counts', 'Safi validator refused', 'Safi validator error', 'Safi browse check']);
export const WITHHELD = '[withheld]';

// Belt and braces: a value holding a configured salt or hash key is withheld whatever its shape.
const SECRET_ENV = /^SAFI_HASH_(SALT|KEY_\d+)$/;
const holdsSecret = (v) => typeof v === 'string' && Object.entries(process.env).some(([k, s]) => SECRET_ENV.test(k) && s && s.length >= 8 && v.includes(s));

export function logLine(event, fields = {}) {
  const ev = EVENTS.includes(event) ? event : 'Safi log';
  const out = {};
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined || v === null) continue;
    const shape = FIELDS[k];
    if (!shape) continue; // an unlisted field is dropped, name and value
    out[k] = SHAPES[shape](v) && !holdsSecret(v) ? v : WITHHELD;
  }
  return `${ev} ${JSON.stringify(out)}`;
}

/** An error by its type and code only. */
export const errorFields = (e) => ({ errorType: e?.name ?? typeof e, code: e?.code });

export const issueCreatedLog = (key, r = {}) => logLine('Safi issue-created', {
  key, caseId: r.caseId, state: r.state, type: r.type, intakeSource: r.intakeSource, channel: r.channel,
  paymentRun: r.paymentRun === true ? true : undefined, skipped: r.skipped ? true : undefined, accountUnreadable: r.accountError ? true : undefined
});
export const inCodeHoldLog = (key, r = {}) => logLine('Safi in-code hold', { key, action: r.action, to: r.to, moved: r.moved });
export const hourlyLog = (r = {}, overdue) => logLine('Safi hourly ledger check', { ok: Boolean(r.ok), frozen: Boolean(r.frozen), blind: r.blind === true ? true : undefined, overdueRecoveries: overdue });
export const countsLog = (c = {}) => logLine('Safi hourly ledger counts', c.error ? { countError: true } : { ledgerRows: c.ledgerRows, anchorCounter: c.anchorCounter });
