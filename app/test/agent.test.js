// Safi Analyst actions (rovo:agent, GET actions, SPEC.md 4.4, 6.2, 7.2; THREAT-MODEL.md D5, D6, D8).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, NOW } from './helpers/db.js';
import { loadDemoData } from '../src/registry/demo.js';
import { agentHandlers, asAction, invokerId } from '../src/agent/handlers.js';
import { panelHandlers } from '../src/handlers/panel.js';
import { handleIssueCreated } from '../src/handlers/issueCreated.js';
import { readLedger } from '../src/ledger/read.js';
import { PEOPLE } from './helpers/db.js';

const users = {
  'cust-acme': { accountType: 'customer', displayName: 'Acme AR' },
  'u-ngozi': { accountType: 'atlassian', displayName: 'Ngozi Adeyemi' },
  'u-tunde': { accountType: 'atlassian', displayName: 'Tunde Bello' },
  'u-req': { accountType: 'atlassian', displayName: 'Rita Requester' },
  'app-x': { accountType: 'app', appType: 'service', displayName: 'Some app' }
};
const lookupUser = async (id) => users[id] ?? null;
const as = (accountId, extra = {}) => [{ ...extra }, { principal: { accountId } }];

async function world({ visible = () => true } = {}) {
  const db = makeDb();
  await loadDemoData(db, PEOPLE.ngozi, { now: NOW, isAdmin: true });
  // An internal requester (Rita) asks for a bank change on V-1001 by work item AP-7.
  const issue = { key: 'AP-7', fields: { summary: 'Change supplier bank details', issuetype: { name: 'Service request' }, reporter: { accountId: 'u-req' }, customfield_10010: { requestType: { name: 'Change supplier bank details' } } } };
  const form = [{ fieldId: 'f1', label: 'Vendor ID', value: 'V-1001' }, { fieldId: 'f2', label: 'New account number', value: 'GB33 BUKB 2020 1555 5555 55' }];
  await handleIssueCreated(db, { issue: { key: 'AP-7' }, atlassianId: 'u-req' }, { getIssue: async () => issue, getRequestFields: async () => form, getChannel: async () => 'portal', lookupUser, now: NOW });
  const h = agentHandlers(db, { lookupUser, canBrowse: async (k) => visible(k), now: NOW });
  return { db, h };
}

describe('who the agent is (R1) and what it may see (D8)', () => {
  test('the invoking human comes from the action context', () => {
    assert.equal(invokerId({}, { principal: { accountId: 'a' } }), 'a');
    assert.equal(invokerId({}, { accountId: 'b' }), 'b');
    assert.equal(invokerId({ context: { accountId: 'c' } }, {}), 'c');
  });
  test('no named person, an app, or a work item the user cannot see: refused, nothing read', async () => {
    const { h } = await world({ visible: (k) => k !== 'AP-7' });
    await assert.rejects(h.getCaseStatus({ issueKey: 'AP-7' }, {}), { code: 'NO_PERSON' });
    await assert.rejects(h.getCaseStatus(...as('app-x', { issueKey: 'AP-7' })), { code: 'NO_PERSON' });
    await assert.rejects(h.getCaseStatus(...as('u-ngozi', { issueKey: 'AP-7' })), { code: 'NOT_VISIBLE' });
    const err = await asAction(h.getCaseStatus)(...as('u-ngozi', { issueKey: 'AP-7' }));
    assert.equal(err.error, 'NOT_VISIBLE');
    assert.match(err.message, /can't see AP-7 as you/);
  });
});

describe('get-case-status', () => {
  test('explains the state, the reason and the next step for the person asking, from the issue context', async () => {
    const { h } = await world();
    const r = await h.getCaseStatus(...as('u-tunde', { context: { jira: { issueKey: 'ap-7' } } }));
    assert.equal(r.state, 'HELD');
    assert.match(r.why, /^Held\. A bank change was requested for Acme Supplies Ltd/);
    assert.equal(r.people.requester, 'Rita Requester');
    assert.equal(r.yourNextStepInSafi, 'Assign verifier, in the Safi panel on AP-7');
    assert.match(r.note, /Answered by a Rovo agent using Safi's actions, for Tunde Bello\./);
    assert.ok(r.recentActivity.some((x) => /Put the payee on hold by Safi \(Safi\)/.test(x)));
    const forRequester = await h.getCaseStatus(...as('u-req', { issueKey: 'AP-7' }));
    assert.match(forRequester.yourNextStepInSafi, /Waiting for someone who is not the requester/);
  });
});

describe('check-role-eligibility (the reusable actor engine, demo moment 3)', () => {
  test('the agent asked by the requester counts as the requester and can never verify', async () => {
    const { h } = await world();
    const r = await h.checkRoleEligibility(...as('u-req', { issueKey: 'AP-7', role: 'verifier' }));
    assert.match(r.agentForYou, /^The agent acting for Rita Requester counts as the requester; an agent can never act as verifier\.$/);
    assert.equal(r.you.eligible, false);
    assert.match(r.you.reason, /is the requester/);
  });
  test('another person may verify; the agent acting for them still may not', async () => {
    const { h } = await world();
    const r = await h.checkRoleEligibility(...as('u-req', { issueKey: 'AP-7', role: 'verifier', personAccountId: 'u-tunde' }));
    assert.equal(r.person.eligible, true);
    const t = await h.checkRoleEligibility(...as('u-tunde', { issueKey: 'AP-7', role: 'Verifier' }));
    assert.equal(t.you.eligible, true);
    assert.match(t.agentForYou, /counts as the person it acts for; an agent can never act as verifier/);
    await assert.rejects(h.checkRoleEligibility(...as('u-tunde', { issueKey: 'AP-7', role: 'boss' })), { code: 'BAD_ROLE' });
  });
});

describe('get-vendor-status and is-safe-to-pay (SPEC.md 6.2)', () => {
  test('vendor status shows masks and contact ages, never a contact value', async () => {
    const { h } = await world();
    const v = await h.getVendorStatus(...as('u-ngozi', { vendorId: 'V-1001' }));
    assert.equal(v.status, 'HOLD');
    assert.deepEqual(v.paidToday, ['IBAN ****5432, on record 400 days']);
    assert.ok(v.contactsOnFile.some((c) => /on file 10 days \(cooling off/.test(c)));
    assert.equal(v.openCases, 1);
    assert.doesNotMatch(JSON.stringify(v), /7946|7700|900123|\+44/);
  });
  test('PAY for the account on record, DO_NOT_PAY for a held payee or another account; each call ledgered as the agent for the person', async () => {
    const { db, h } = await world();
    const pay = await h.isSafeToPay(...as('u-ngozi', { vendorId: 'V-1003', accountScheme: 'US_ABA', account: '000123456789', bankCode: '021000021' }));
    assert.equal(pay.decision, 'PAY');
    assert.equal(pay.reason_code, 'VERIFIED_MATCH');
    const held = await h.isSafeToPay(...as('u-ngozi', { vendorId: 'V-1001', accountScheme: 'IBAN', account: 'GB82 WEST 1234 5698 7654 32' }));
    assert.equal(held.reason_code, 'ON_HOLD');
    const other = await h.isSafeToPay(...as('u-ngozi', { vendorId: 'V-1003', accountScheme: 'US_ABA', account: '000987654321', bankCode: '021000021' }));
    assert.equal(other.reason_code, 'ACCOUNT_MISMATCH');
    assert.equal(other.account, '****4321');
    const rows = await readLedger(db, 'vendor:V-1003');
    const checks = rows.filter((r) => r.action === 'SAFE_TO_PAY_CHECKED');
    assert.equal(checks.length, 2);
    assert.ok(checks.every((r) => r.actor_kind === 'AGENT_FOR' && r.human_account_id === 'u-ngozi'));
    assert.doesNotMatch(JSON.stringify(rows), /000987654321|000123456789/); // only masks in the ledger
  });
});

describe('the agent has no deciding path (rule 7, D5, D6)', () => {
  test('every handler is read-only: no case, role, approval or registry row changes after any call', async () => {
    const { db, h } = await world();
    const snap = async () => JSON.stringify(await Promise.all(['cases', 'case_roles', 'approvals', 'callbacks', 'accounts', 'contacts', 'vendors'].map((t) => db.query(`SELECT * FROM ${t}`))));
    const before = await snap();
    await h.getCaseStatus(...as('u-tunde', { issueKey: 'AP-7' }));
    await h.checkRoleEligibility(...as('u-tunde', { issueKey: 'AP-7', role: 'approver1' }));
    await h.getVendorStatus(...as('u-tunde', { vendorId: 'V-1001' }));
    await h.isSafeToPay(...as('u-tunde', { vendorId: 'V-1001', accountScheme: 'IBAN', account: 'GB82WEST12345698765432' }));
    assert.equal(await snap(), before);
  });
  test('an agent-style context is refused by every Safi panel resolver (the agent cannot borrow the UI)', async () => {
    const { db } = await world();
    const p = panelHandlers(db, { lookupUser, now: NOW });
    const agentCtx = { context: { accountId: 'u-tunde', principal: { accountId: 'u-tunde' }, extension: { type: 'jira:issuePanel', issue: { key: 'AP-7' } } }, payload: { caseId: 'x' } };
    for (const [n, fn] of Object.entries(p)) await assert.rejects(fn(agentCtx), { code: 'UI_ONLY' }, n);
  });
});
