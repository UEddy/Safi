// F5 sensitive data in logs (Eddy, 2026-11-20): no log line carries an account number, contact value, hash, salt,
// account id or free-text reason. Every console call site in src is scanned, not only diag.js: each one must build
// its line with logLine (or diagLine inside diag.js). Planted bugs: P242 a call site logs e.message again; P243
// logLine passes an unlisted field through.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { logLine, errorFields, issueCreatedLog, inCodeHoldLog, hourlyLog, countsLog, WITHHELD, EVENTS } from '../src/platform/logLine.js';
import { asEntry } from '../src/platform/diag.js';
import { resolverResponse } from '../src/platform/respond.js';
import { makeDb, NOW } from './helpers/db.js';
import { seedAcme } from './helpers/fixtures.js';
import { handleIssueCreated } from '../src/handlers/issueCreated.js';

const SRC = new URL('../src/', import.meta.url).pathname;
const files = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? files(join(d, f)) : [join(d, f)])).filter((f) => /\.jsx?$/.test(f));
const SALT = process.env.SAFI_HASH_SALT;
const POISON = ['000987654321', 'GB33BUKB20201555555555', 'GB33 BUKB 2020 1555 5555 55', '+44 20 7946 0000', '+447700900123',
  'ar@acme.example', 'a'.repeat(64), '5f1d0a2b3c4d5e6f70809a0b', '557058:4a1b2c3d', 'u-ngozi', SALT, `x${SALT}y`,
  'Read back the last four digits 4321', 'They did not ask for this change', '****4321'];
const clean = (line) => { for (const p of POISON) assert.ok(!line.includes(p), `"${p}" reached the log: ${line}`); };

test('F5: every console call in src builds its line with logLine (or diagLine inside diag.js)', () => {
  const sites = [];
  for (const f of files(SRC)) {
    const text = readFileSync(f, 'utf8');
    assert.doesNotMatch(text, /console\s*\[|process\.(stdout|stderr)|\bdebugger\b/, f);
    for (const m of text.matchAll(/console\.(\w+)\s*(\()?/g)) {
      const rest = text.slice(m.index + m[0].length, m.index + m[0].length + 80);
      const where = `${f.replace(SRC, 'src/')}: console.${m[1]}${m[2] ?? ''}${rest.slice(0, 40)}`;
      sites.push(where);
      if (!m[2]) { assert.ok(f.endsWith('platform/diag.js') && /^\s*\}/.test(rest), `only diag.js passes console as a default: ${where}`); continue; }
      assert.ok(['log', 'warn', 'error'].includes(m[1]), where);
      assert.match(rest, /^(logLine|issueCreatedLog|inCodeHoldLog|hourlyLog|countsLog)\(/, where);
      const call = rest.split('\n')[0];
      assert.doesNotMatch(call, /\.message\b|JSON\.stringify|\.\.\.r\b|\.reason\b/, where);
    }
  }
  assert.ok(sites.length >= 9, `found ${sites.length} console sites`);
  // diag.js: its two console defaults only ever print diagLine output (test/diag.test.js covers diagLine).
  const diag = readFileSync(join(SRC, 'platform/diag.js'), 'utf8');
  assert.equal([...diag.matchAll(/\b(log|warn)\(/g)].length, 2);
  assert.match(diag, /log\(diagLine\('Safi function start'/);
  assert.match(diag, /warn\(diagLine\('Safi slow platform call'/);
});

test('F5: no listed field lets a sensitive value through, whatever the field', () => {
  asEntry('listRegistry', () => null, { log: () => {} });
  const keys = ['fn', 'key', 'caseId', 'state', 'type', 'intakeSource', 'channel', 'action', 'outcome', 'code', 'errorType', 'to', 'paymentRun', 'skipped',
    'accountUnreadable', 'moved', 'ok', 'frozen', 'blind', 'countError', 'schemaMs', 'handlerMs', 'overdueRecoveries', 'ledgerRows', 'anchorCounter'];
  for (const ev of EVENTS) for (const k of keys) for (const p of POISON) {
    const line = logLine(ev, { [k]: p });
    clean(line);
    assert.match(line, new RegExp(`"${k}":"\\[withheld\\]"`), `${k} = ${p}`);
  }
  // An unlisted field is dropped, name and value.
  for (const p of POISON) { const line = logLine('Safi issue-created', { reason: p, message: p, account: p, value_display: p, accountId: p }); clean(line); assert.equal(line, 'Safi issue-created {}'); }
  // What should get through does.
  assert.equal(logLine('Safi resolver timing', { fn: 'listRegistry', schemaMs: 3, handlerMs: 140, outcome: 'ok' }), 'Safi resolver timing {"fn":"listRegistry","schemaMs":3,"handlerMs":140,"outcome":"ok"}');
  assert.equal(logLine('Safi in-code hold', { key: 'MC-67', action: 'REVERT', to: 'Draft', moved: true }), 'Safi in-code hold {"key":"MC-67","action":"REVERT","to":"Draft","moved":true}');
});

test('F5: errors are logged by type and code only: a Forge SQL duplicate-key message quoting a hash never reaches the log', () => {
  asEntry('approve', () => null, { log: () => {} });
  const dup = Object.assign(new Error(`Duplicate entry '${'a'.repeat(64)}' for key 'accounts.ux_hash', account GB33BUKB20201555555555`), { name: 'ForgeSQLError', code: 'ER_DUP_ENTRY' });
  const line = logLine('Safi resolver error', { fn: 'approve', ...errorFields(dup) });
  clean(line);
  assert.equal(line, 'Safi resolver error {"fn":"approve","errorType":"ForgeSQLError","code":"ER_DUP_ENTRY"}');
  assert.equal(logLine('Safi validator error', errorFields(new TypeError('Cannot read GB33BUKB20201555555555'))), 'Safi validator error {"errorType":"TypeError"}');
});

test('F5: issue-created with an account error that quotes the input logs only that the account was unreadable', async () => {
  const db = makeDb();
  await seedAcme(db);
  const form = [{ fieldId: 'c1', label: 'Vendor ID', value: 'V-1001' }, { fieldId: 'c2', label: 'Account scheme', value: 'GB33BUKB20201555555555' }, { fieldId: 'c3', label: 'New account number', value: '000987654321' }];
  const issue = { key: 'AP-5', fields: { summary: 'Change supplier bank details', issuetype: { name: 'Service request' }, reporter: { accountId: 'cust-acme' } } };
  const r = await handleIssueCreated(db, { issue: { key: 'AP-5' } }, { getIssue: async () => issue, getRequestFields: async () => form, getChannel: async () => 'portal', lookupUser: async () => ({ accountType: 'customer', displayName: 'Acme AR' }), now: NOW });
  assert.match(r.accountError, /GB33BUKB20201555555555/, 'the handler result does quote it (so the log line must not)');
  const line = issueCreatedLog('AP-5', r);
  clean(line);
  assert.match(line, /"accountUnreadable":true/);
  assert.match(line, /"key":"AP-5"/);
});

test('F5: the in-code hold, hourly and count lines drop reasons and messages', () => {
  const reason = 'They did not ask for this change';
  clean(inCodeHoldLog('MC-67', { action: 'REVERT', to: 'Draft', reason, moved: false }));
  const h = hourlyLog({ ok: false, frozen: true, message: `The ledger check could not run: Duplicate entry '${'a'.repeat(64)}'` }, 2);
  clean(h);
  assert.equal(h, 'Safi hourly ledger check {"ok":false,"frozen":true,"overdueRecoveries":2}');
  assert.equal(countsLog({ error: `bad ${SALT}` }), 'Safi hourly ledger counts {"countError":true}');
  assert.equal(countsLog({ ledgerRows: 120, anchorCounter: 120 }), 'Safi hourly ledger counts {"ledgerRows":120,"anchorCounter":120}');
});

test('F5: resolver timing lines carry the function, durations and the code, nothing from the request or the error', async () => {
  const lines = [];
  const orig = console.log;
  console.log = (l) => lines.push(String(l));
  try {
    asEntry('recordCallback', () => null, { log: () => {} });
    const fn = resolverResponse(makeDb(), 'recordCallback', async () => { throw Object.assign(new Error(`Contact +447700900123 for ${'a'.repeat(64)}`), { code: 'CONTACT_COOLING_OFF' }); });
    await fn({ payload: { account: '000987654321', notes: 'Read back the last four digits 4321' }, context: { accountId: '557058:4a1b2c3d' } });
    const fn2 = resolverResponse(makeDb(), 'recordCallback', async () => { throw new Error('ar@acme.example GB33BUKB20201555555555'); });
    await fn2({ context: { accountId: '557058:4a1b2c3d' } });
  } finally { console.log = orig; }
  assert.equal(lines.length, 2);
  for (const l of lines) clean(l);
  assert.match(lines[0], /^Safi resolver timing \{"fn":"recordCallback","schemaMs":\d+,"handlerMs":\d+,"outcome":"CONTACT_COOLING_OFF"\}$/);
  assert.match(lines[1], /"outcome":"error"/);
});
