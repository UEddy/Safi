// Diagnostics (Eddy, 2026-11-20): a start line per entry point, and a warning naming the step when one platform call
// takes over 5 seconds. Names and durations only. Planted bugs P221 to P224.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { diagLine, sqlStep, timed, timedDb, asEntry, SLOW_MS, TABLES } from '../src/platform/diag.js';
import { MIGRATIONS } from '../src/db/schema.js';

// Values that must never reach a log line: an account number, an IBAN, an account id, a hash, a phone, an email.
const SECRETS = ['000987654321', 'GB33BUKB20201555555555', '5f1d0a2b3c4d5e6f70809a0b', 'a'.repeat(64), '+44 20 7946 0000', 'ar@acme.example'];
const clock = (steps) => { let i = 0; return () => steps[Math.min(i++, steps.length - 1)]; };

test('a logged field can only be a registered function name, a known step or a whole number of milliseconds', () => {
  asEntry('listRegistry', () => null, { log: () => {} }); // registers the name, as module load does
  assert.equal(diagLine('Safi slow platform call', { fn: 'listRegistry', step: 'sql SELECT ledger', ms: 6200 }), 'Safi slow platform call {"fn":"listRegistry","step":"sql SELECT ledger","ms":6200}');
  for (const v of SECRETS) {
    assert.throws(() => diagLine('Safi slow platform call', { fn: v, step: 'sql SELECT ledger', ms: 1 }), /not allowed/, `fn ${v}`);
    assert.throws(() => diagLine('Safi slow platform call', { fn: 'x', step: v, ms: 1 }), /not allowed/, `step ${v}`);
    assert.throws(() => diagLine('Safi slow platform call', { fn: 'x', step: 'sql SELECT ledger', ms: v }), /not allowed/, `ms ${v}`);
    assert.throws(() => diagLine('Safi slow platform call', { fn: 'x', params: v }), /not allowed/, 'unknown key');
  }
  assert.throws(() => diagLine('Something else', { fn: 'x' }), /Unknown diagnostic event/);
});

test('a SQL step is named by its verb and Safi table only, never its parameters or literals', () => {
  assert.equal(sqlStep("SELECT * FROM ledger WHERE case_id = ? AND reason = 'x'"), 'sql SELECT ledger');
  assert.equal(sqlStep('INSERT INTO contacts (contact_id, value_display) VALUES (?, ?)'), 'sql INSERT contacts');
  assert.equal(sqlStep("UPDATE vendors SET status = 'HOLD' WHERE vendor_id = 'V-1003'"), 'sql UPDATE vendors');
  assert.equal(sqlStep('SELECT COUNT(*) AS n FROM someone_elses_table'), 'sql SELECT other');
  assert.equal(sqlStep('SELECT 1'), 'sql SELECT other');
  assert.deepEqual([...TABLES].sort(), [...new Set(MIGRATIONS.map((m) => m.name).filter((n) => n.startsWith('create_')).map((n) => n.slice(7)))].sort(), 'TABLES matches the schema');
});

test('a platform call over 5 seconds logs the function, the step and the duration, and nothing else', async () => {
  const warned = [];
  const slowDb = timedDb({ query: async () => [{ account: SECRETS[0] }], exec: async () => ({ affectedRows: 1 }) }, { now: clock([1000, 1000 + SLOW_MS + 1200]), warn: (l) => warned.push(l) });
  const run = asEntry('listRegistry', () => slowDb.query('SELECT * FROM ledger WHERE case_id = ?', [SECRETS[2]]), { log: () => {} });
  await run();
  assert.deepEqual(warned, ['Safi slow platform call {"fn":"listRegistry","step":"sql SELECT ledger","ms":6200}']);
  for (const v of SECRETS) assert.ok(!warned.join(' ').includes(v), `value leaked: ${v}`);
});

test('a call of 5 seconds or less logs nothing; a failing slow call is still logged', async () => {
  const warned = [];
  await timed('jira user lookup', async () => 1, { now: clock([0, SLOW_MS]), warn: (l) => warned.push(l) });
  assert.equal(warned.length, 0);
  await assert.rejects(timed('jira user lookup', async () => { throw new Error(SECRETS[2]); }, { now: clock([0, SLOW_MS + 1]), warn: (l) => warned.push(l) }));
  assert.equal(warned.length, 1);
  assert.ok(!warned[0].includes(SECRETS[2]));
});

test('every entry point logs a start line naming its function', async () => {
  const logged = [];
  await asEntry('getControls', async () => 'ok', { log: (l) => logged.push(l) })();
  assert.deepEqual(logged, ['Safi function start {"fn":"getControls"}']);
  const index = readFileSync(new URL('../src/index.js', import.meta.url), 'utf8');
  assert.match(index, /const safe = \(name, fn\) => asEntry\(name, resolverResponse\(/);
  for (const fn of ['onIssueCreated', 'onIssueUpdated', 'hourly', 'validatePaymentRun']) assert.match(index, new RegExp(`export const ${fn} = asEntry\\('${fn}',`));
  const agent = readFileSync(new URL('../src/agent.js', import.meta.url), 'utf8');
  for (const fn of ['getCaseStatus', 'checkRoleEligibility', 'getVendorStatus', 'isSafeToPay', 'mcpGetCaseStatus', 'mcpIsSafeToPay']) assert.match(agent, new RegExp(`export const ${fn} = asEntry\\('${fn}',`));
});

test('the Forge SQL adapters and the Jira user calls are timed', () => {
  assert.match(readFileSync(new URL('../src/platform/db.js', import.meta.url), 'utf8'), /export const forgeDb = timedDb\(\{/);
  assert.match(readFileSync(new URL('../src/agent.js', import.meta.url), 'utf8'), /const db = timedDb\(\{/);
  const jira = readFileSync(new URL('../src/platform/jira.js', import.meta.url), 'utf8');
  assert.match(jira, /timed\('jira user lookup', \(\) => api\.asApp\(\)\.requestJira\(route`\/rest\/api\/3\/user\?accountId=/);
  assert.match(jira, /timed\('jira user groups', \(\) => api\.asApp\(\)\.requestJira\(route`\/rest\/api\/3\/user\/groups\?accountId=/);
});
