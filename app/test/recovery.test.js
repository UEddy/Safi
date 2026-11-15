// Recovery clock (SPEC.md 2.4, gate rows 15 and 16, THREAT-MODEL.md F42).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, NOW, PEOPLE } from './helpers/db.js';
import { startRecovery, markRecoveryStep, listRecoveries, checkRecoveryClocks, recoveryDrafts, RECOVERY_STEPS, RECOVERY_ACCESS_ID } from '../src/recovery/service.js';
import { callbackHandlers } from '../src/handlers/callback.js';
import { openAlarms } from '../src/controls/alarms.js';
import { readLedger } from '../src/ledger/read.js';
import { verifyAnchor } from '../src/ledger/anchor.js';

const HOUR = 3600 * 1000;
// A Jira admin, the default access in the older tests.
const ADMIN = Object.freeze({ isJiraAdmin: async () => true, getUserGroups: async () => [], groups: { approver: [], ap: [] } });
const input = { reference: 'mc-42', amount: '48250.00', currency: 'GBP', sentOn: '2026-11-13', wrongAccountLast4: '5555', payeeName: 'Acme Supplies Ltd', reason: 'Acme says they never received it' };

describe('starting the clock (gate row 15)', () => {
  test('a named person starts a 72-hour clock; it is ledgered and raises an alarm', async () => {
    const db = makeDb();
    const r = await startRecovery(db, PEOPLE.ngozi, input, { now: NOW, access: ADMIN });
    assert.equal(r.deadline, NOW + 72 * HOUR);
    const rows = await readLedger(db, r.id);
    assert.deepEqual(rows.map((x) => x.action), ['INTENT_START_RECOVERY', 'RECOVERY_STARTED']);
    assert.equal(rows[1].human_account_id, 'u-ngozi');
    assert.ok((await openAlarms(db)).some((a) => a.kind === 'PAYMENT_SENT_TO_WRONG_ACCOUNT'));
    assert.equal((await verifyAnchor(db)).ok, true);
  });
  test('agents, customers and Safi itself cannot start it', async () => {
    const db = makeDb();
    for (const a of [{ kind: 'AGENT_FOR', humanAccountId: 'u-ngozi', agentId: 'safi-analyst' }, PEOPLE.supplier, { kind: 'SYSTEM', via: 'system' }, { kind: 'UNKNOWN' }]) {
      await assert.rejects(startRecovery(db, a, input, { now: NOW, access: ADMIN }), (e) => ['AGENT_CANNOT_ACT', 'NOT_HUMAN'].includes(e.code), a.kind);
    }
    assert.equal((await listRecoveries(db, NOW)).length, 0);
  });
  test('only the last four digits are ever accepted or shown; bad input is refused', async () => {
    const db = makeDb();
    await assert.rejects(startRecovery(db, PEOPLE.ngozi, { ...input, wrongAccountLast4: 'GB33BUKB20201555555555' }, { now: NOW, access: ADMIN }), { code: 'LAST4_ONLY' });
    await assert.rejects(startRecovery(db, PEOPLE.ngozi, { ...input, amount: 'lots' }, { now: NOW, access: ADMIN }), { code: 'BAD_AMOUNT' });
    await assert.rejects(startRecovery(db, PEOPLE.ngozi, { ...input, reason: ' ' }, { now: NOW, access: ADMIN }), { code: 'REASON_REQUIRED' });
    const r = await startRecovery(db, PEOPLE.ngozi, input, { now: NOW, access: ADMIN });
    const all = JSON.stringify({ list: await listRecoveries(db, NOW), ledger: await readLedger(db, r.id), drafts: r.drafts });
    assert.doesNotMatch(all, /GB33|20201555/);
    assert.match(all, /ending 5555/);
  });
});

describe('the drafts (no outbound calls; a human sends them)', () => {
  test('bank recall asks for a recall or reversal and a Hold Harmless Letter or Letter of Indemnity; the IC3 checklist asks for banking information and states thresholds are not published', () => {
    const d = recoveryDrafts({ ...input, reference: 'MC-42', deadlineText: '19 Nov 2026, 09:00 UTC' });
    assert.match(d.BANK_RECALL, /recall or reverse the payment of GBP 48250\.00 sent on 2026-11-13 to the account ending 5555/);
    assert.match(d.BANK_RECALL, /Hold Harmless Letter or Letter of Indemnity/);
    assert.match(d.BANK_RECALL, /not one from any email/);
    assert.match(d.IC3_COMPLAINT, /https:\/\/www\.ic3\.gov/);
    assert.match(d.IC3_COMPLAINT, /including banking information/);
    assert.match(d.IC3_COMPLAINT, /thresholds are not published/);
    assert.match(d.INTERNAL_NOTICE, /contact that was on file before the change/);
  });
});

describe('steps, closing and the overdue alarm', () => {
  test('each step is marked by a named person with a note; all three close the recovery', async () => {
    const db = makeDb();
    const { id } = await startRecovery(db, PEOPLE.ngozi, input, { now: NOW, access: ADMIN });
    await assert.rejects(markRecoveryStep(db, { kind: 'AGENT_FOR', humanAccountId: 'u-ngozi' }, id, 'BANK_RECALL', { note: 'x', now: NOW, access: ADMIN }), { code: 'AGENT_CANNOT_ACT' });
    await assert.rejects(markRecoveryStep(db, PEOPLE.tunde, id, 'BANK_RECALL', { note: '', now: NOW, access: ADMIN }), { code: 'REASON_REQUIRED' });
    for (const s of RECOVERY_STEPS) await markRecoveryStep(db, PEOPLE.tunde, id, s, { note: `done ${s}`, now: NOW + HOUR, access: ADMIN });
    const [r] = await listRecoveries(db, NOW + 2 * HOUR);
    assert.equal(r.closed, true);
    assert.ok(r.steps.every((s) => s.done));
    assert.equal((await readLedger(db, id)).at(-1).action, 'RECOVERY_CLOSED');
    await assert.rejects(markRecoveryStep(db, PEOPLE.tunde, id, 'BANK_RECALL', { note: 'again', now: NOW, access: ADMIN }), { code: 'CLOSED' });
  });
  test('an open recovery past 72 hours raises RECOVERY_CLOCK_OVERDUE once; a closed one never does', async () => {
    const db = makeDb();
    await startRecovery(db, PEOPLE.ngozi, input, { now: NOW, access: ADMIN });
    assert.equal(await checkRecoveryClocks(db, NOW + 71 * HOUR), 0);
    assert.equal(await checkRecoveryClocks(db, NOW + 73 * HOUR), 1);
    await checkRecoveryClocks(db, NOW + 74 * HOUR);
    assert.equal((await openAlarms(db)).filter((a) => a.kind === 'RECOVERY_CLOCK_OVERDUE').length, 1);
    const [r] = await listRecoveries(db, NOW + 73 * HOUR);
    assert.equal(r.overdue, true);
    assert.equal(r.hoursLeft, 0);
  });
});

describe('who may start and work a recovery clock (Eddy, 2026-11-14)', () => {
  const groups = { approver: ['safi-approvers'], ap: ['accounts-payable'] };
  const member = (g) => ({ isJiraAdmin: async () => false, getUserGroups: async () => g, groups });
  test('a Jira admin, an approver-group member and an AP-group member may start it; the basis is ledgered', async () => {
    const db = makeDb();
    for (const [access, basis, group] of [[ADMIN, 'JIRA_ADMIN', null], [member(['safi-approvers']), 'GROUP', 'safi-approvers'], [member(['jira-users', 'accounts-payable']), 'GROUP', 'accounts-payable']]) {
      const r = await startRecovery(db, PEOPLE.tunde, input, { now: NOW, access });
      const row = (await readLedger(db, r.id)).find((x) => x.action === 'RECOVERY_STARTED');
      const ev = JSON.parse(row.evidence_ref);
      assert.equal(ev.basis, basis);
      assert.equal(ev.group, group);
      assert.equal(row.human_account_id, 'u-tunde');
    }
  });
  test('a named person in neither group is refused, and nothing is created', async () => {
    const db = makeDb();
    await assert.rejects(startRecovery(db, PEOPLE.tunde, input, { now: NOW, access: member(['jira-users']) }), { code: 'NOT_RECOVERY_ROLE' });
    await assert.rejects(startRecovery(db, PEOPLE.tunde, input, { now: NOW, access: { isJiraAdmin: async () => false, getUserGroups: async () => ['safi-approvers'], groups: { approver: [], ap: [] } } }), { code: 'NOT_RECOVERY_ROLE' }, 'no groups configured: admins only');
    assert.equal((await listRecoveries(db, NOW)).length, 0);
  });
  test('fails closed: missing access deps, an admin check that throws, or a failed group lookup refuse; the lookup failure is ledgered', async () => {
    const db = makeDb();
    await assert.rejects(startRecovery(db, PEOPLE.tunde, input, { now: NOW }), { code: 'NOT_RECOVERY_ROLE' });
    await assert.rejects(startRecovery(db, PEOPLE.tunde, input, { now: NOW, access: { isJiraAdmin: async () => { throw new Error('500'); }, groups } }), { code: 'NOT_RECOVERY_ROLE' });
    for (const getUserGroups of [async () => { throw new Error('Group lookup failed: 503'); }, async () => ({ not: 'a list' })]) {
      await assert.rejects(startRecovery(db, PEOPLE.tunde, input, { now: NOW, access: { isJiraAdmin: async () => false, getUserGroups, groups } }), { code: 'GROUP_LOOKUP_FAILED' });
    }
    const rows = await readLedger(db, RECOVERY_ACCESS_ID);
    assert.deepEqual(rows.map((r) => r.action), ['GROUP_LOOKUP_FAILED', 'GROUP_LOOKUP_FAILED']);
    assert.equal(rows[0].actor_kind, 'SYSTEM');
    assert.equal((await listRecoveries(db, NOW)).length, 0);
  });
  test('agents and customers are refused even when the person they act for is an admin', async () => {
    const db = makeDb();
    await assert.rejects(startRecovery(db, { kind: 'AGENT_FOR', humanAccountId: 'u-ngozi', agentId: 'safi-analyst' }, input, { now: NOW, access: ADMIN }), { code: 'AGENT_CANNOT_ACT' });
    await assert.rejects(startRecovery(db, PEOPLE.supplier, input, { now: NOW, access: ADMIN }), { code: 'NOT_HUMAN' });
  });
  test('marking a step needs the same role', async () => {
    const db = makeDb();
    const { id } = await startRecovery(db, PEOPLE.ngozi, input, { now: NOW, access: ADMIN });
    await assert.rejects(markRecoveryStep(db, PEOPLE.tunde, id, 'BANK_RECALL', { note: 'called', now: NOW, access: member(['jira-users']) }), { code: 'NOT_RECOVERY_ROLE' });
    const r = await markRecoveryStep(db, PEOPLE.tunde, id, 'BANK_RECALL', { note: 'called', now: NOW, access: member(['accounts-payable']) });
    assert.ok(r.steps.BANK_RECALL);
  });
  test('the Safi page resolver: an AP-group member can start one; someone outside the groups sees no list', async () => {
    const db = makeDb();
    const users = { 'u-tunde': { accountType: 'atlassian', displayName: 'Tunde' }, 'u-cust': { accountType: 'customer', displayName: 'C' } };
    const mk = (g) => callbackHandlers(db, { lookupUser: async (id) => users[id] ?? null, isJiraAdmin: async () => false, getUserGroups: async () => g, groups, now: NOW });
    const ctx = (accountId) => ({ context: { accountId, moduleKey: 'safi-callback-screen', extension: { type: 'jira:globalPage' } } });
    await mk(['accounts-payable']).startRecovery({ ...ctx('u-tunde'), payload: input });
    const inGroup = await mk(['accounts-payable']).getRecoveries(ctx('u-tunde'));
    assert.equal(inGroup.allowed, true);
    assert.equal(inGroup.recoveries.length, 1);
    const outside = await mk(['jira-users']).getRecoveries(ctx('u-tunde'));
    assert.equal(outside.allowed, false);
    assert.equal(outside.recoveries.length, 0);
    await assert.rejects(mk(['accounts-payable']).startRecovery({ ...ctx('u-cust'), payload: input }), { code: 'NOT_HUMAN' });
    await assert.rejects(mk(['accounts-payable']).startRecovery({ context: { accountId: 'u-tunde', moduleKey: 'safi-callback-screen', principal: { accountId: 'u-tunde' }, extension: { type: 'jira:globalPage' } }, payload: input }), { code: 'UI_ONLY' }, 'an action or MCP invocation never reaches it');
  });
});
