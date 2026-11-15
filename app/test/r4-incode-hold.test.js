// Review R4: the in-code hold decides from Safi's run record and the file attached now, never from old ledger rows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, NOW } from './helpers/db.js';
import { handleIssueUpdated } from '../src/handlers/issueUpdated.js';
import { registerRun } from '../src/payments/service.js';
import { sha256Hex } from '../src/crypto/hash.js';
import { appendLedger } from '../src/ledger/append.js';
import { SAFI_ACTOR } from '../src/cases/hold.js';
import { openAlarms } from '../src/controls/alarms.js';
import { readLedger } from '../src/ledger/read.js';

const HEAD = 'payment_id,vendor_id,payee_name,account_scheme,account,bank_code,amount,currency,value_date';
const FILE_A = `${HEAD}\nP-1,V-1001,Acme,IBAN,GB82WEST12345698765432,,10.00,GBP,2026-11-20`;
const FILE_B = `${HEAD}\nP-1,V-1001,Acme,IBAN,GB33BUKB20201555555555,,10.00,GBP,2026-11-20`;
const move = (from, to) => ({ issue: { key: 'PAY-1', fields: { issuetype: { name: 'Payment run' } } }, atlassianId: 'u-ngozi', changelog: { items: [{ field: 'status', fieldId: 'status', fromString: from, toString: to }] } });
const lookupUser = async () => ({ accountType: 'atlassian', displayName: 'Ngozi' });
const jira = (file) => {
  const calls = [];
  return { calls, deps: { lookupUser, getIssue: async () => ({ fields: {} }), now: NOW, getRunFile: typeof file === 'function' ? file : async () => ({ file: { text: file } }),
    transitionTo: async (k, s) => { calls.push(s); return { ok: true }; }, addComment: async () => true } };
};
const released = async (db) => {
  await registerRun(db, 'PAY-1', { now: NOW });
  await db.exec("UPDATE payment_runs SET state = 'RELEASED', approved_file_hash = ? WHERE issue_key = 'PAY-1'", [sha256Hex(FILE_A)]);
};

test('a released run moved back, given file B and moved to Approved and Released by hand, is moved back each time', async () => {
  const db = makeDb();
  await released(db);
  const a = jira(FILE_A);
  assert.equal((await handleIssueUpdated(db, move('Released', 'Draft'), a.deps)).action, 'FLAGGED');
  assert.ok((await openAlarms(db)).some((x) => x.kind === 'RUN_MOVED_BACK'));
  const b = jira(FILE_B);
  const r1 = await handleIssueUpdated(db, move('Draft', 'Approved'), b.deps);
  assert.equal(r1.action, 'REVERT');
  assert.match(r1.reason, /not the file Safi approved/);
  const r2 = await handleIssueUpdated(db, move('Approved', 'Released'), b.deps);
  assert.equal(r2.action, 'REVERT');
  assert.deepEqual(b.calls, ['Draft', 'Draft']);
  // Control: the approved file at Released is left alone.
  assert.equal((await handleIssueUpdated(db, move('Approved', 'Released'), a.deps)).action, 'NONE');
});
test('a file that cannot be read counts as not the approved file (fail closed)', async () => {
  const db = makeDb();
  await released(db);
  for (const getRunFile of [async () => { throw new Error('429'); }, async () => ({ file: null }), async () => ({ file: { text: null, tooLarge: true } })]) {
    assert.equal((await handleIssueUpdated(db, move('Approved', 'Released'), jira(getRunFile).deps)).action, 'REVERT');
  }
});
test('old RUN_APPROVED and RUN_RELEASED ledger rows no longer pass a run Safi holds as Draft', async () => {
  const db = makeDb();
  await registerRun(db, 'PAY-1', { now: NOW });
  await appendLedger(db, 'run:PAY-1', { actor: SAFI_ACTOR, action: 'RUN_APPROVED' }, { now: NOW });
  await appendLedger(db, 'run:PAY-1', { actor: SAFI_ACTOR, action: 'RUN_RELEASED' }, { now: NOW });
  const j = jira(FILE_A);
  assert.equal((await handleIssueUpdated(db, move('Approved', 'Released'), j.deps)).action, 'REVERT');
  assert.deepEqual(j.calls, ['Draft']);
});
test("Safi's own revert out of Released (a run Safi never released) raises no alarm", async () => {
  const db = makeDb();
  await registerRun(db, 'PAY-1', { now: NOW });
  assert.equal((await handleIssueUpdated(db, move('Released', 'Draft'), jira(FILE_A).deps)).action, 'NONE');
  assert.equal((await openAlarms(db)).length, 0);
  assert.ok(!(await readLedger(db, 'run:PAY-1')).some((r) => r.action === 'RUN_MOVED_BACK'));
});
