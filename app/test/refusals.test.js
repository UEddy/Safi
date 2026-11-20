// Review R12 (THREAT-MODEL.md PBT2): every refused call leaves a ledger row.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDb, NOW } from './helpers/db.js';
import { resolverResponse, refusalsLedgerId } from '../src/platform/respond.js';
import { asAction } from '../src/agent/handlers.js';
import { readLedger } from '../src/ledger/read.js';

const coded = (code, message) => async () => { throw Object.assign(new Error(message), { code }); };
const req = { context: { accountId: 'u-tunde', extension: { type: 'jira:issuePanel' } }, payload: { account: 'GB33BUKB20201555555555' } };

test('a UI refusal is ledgered with who, where, which function and the code, never the payload', async () => {
  const db = makeDb();
  const r = await resolverResponse(db, 'approve', coded('SAME_PERSON', 'You requested this change'), { now: () => NOW })(req);
  assert.deepEqual(r, { ok: false, error: { code: 'SAME_PERSON', message: 'You requested this change' } });
  const [row] = await readLedger(db, refusalsLedgerId(NOW));
  assert.equal(row.action, 'CALL_REFUSED');
  assert.deepEqual(JSON.parse(row.evidence_ref), { surface: 'jira:issuePanel', fn: 'approve', code: 'SAME_PERSON', accountId: 'u-tunde' });
  assert.doesNotMatch(JSON.stringify(row), /GB33BUKB/);
});
test('an unexpected error is not a refusal: generic message, nothing ledgered; a successful call writes nothing', async () => {
  const db = makeDb();
  const r = await resolverResponse(db, 'x', async () => { throw new Error('boom: secret detail'); }, { now: () => NOW })(req);
  assert.equal(r.error.code, 'INTERNAL');
  assert.doesNotMatch(r.error.message, /secret/);
  assert.deepEqual(await resolverResponse(db, 'y', async () => 42, { now: () => NOW })(req), { ok: true, data: 42 });
  assert.equal((await readLedger(db, refusalsLedgerId(NOW))).length, 0);
});
test('a ledger failure never turns a refusal into anything else', async () => {
  const db = makeDb();
  db.exec = async () => { throw new Error('ledger down'); };
  const r = await resolverResponse(db, 'approve', coded('NOT_IN_GROUP', 'no'), { now: () => NOW })(req);
  assert.equal(r.ok, false);
  assert.equal(r.error.code, 'NOT_IN_GROUP');
});
test('agent and MCP refusals are ledgered with the person the agent acts for', async () => {
  const db = makeDb();
  const r = await asAction(coded('NO_PERSON', 'no person'), { db, name: 'isSafeToPay' })({}, { principal: { accountId: 'u-ngozi' } });
  assert.equal(r.error, 'NO_PERSON');
  const rows = await db.query("SELECT evidence_ref FROM ledger WHERE action = 'CALL_REFUSED'");
  assert.equal(JSON.parse(rows[0].evidence_ref).accountId, 'u-ngozi');
  assert.equal(JSON.parse(rows[0].evidence_ref).surface, 'rovo-action');
});
test('every UI resolver and agent action goes through the ledgering wrappers', () => {
  const index = readFileSync(new URL('../src/index.js', import.meta.url), 'utf8');
  assert.match(index, /r\.define\(name, safe\(name, fn\)\)/);
  assert.match(index, /const safe = \(name, fn\) => asEntry\(name, resolverResponse\(/);
  const agent = readFileSync(new URL('../src/agent.js', import.meta.url), 'utf8');
  for (const n of ['getCaseStatus', 'checkRoleEligibility', 'getVendorStatus', 'isSafeToPay']) assert.match(agent, new RegExp(`asAction\\(h\\.${n}, \\{ db, name: '${n}' \\}\\)`), n);
});
