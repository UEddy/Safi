// Eddy, 2026-11-15 (fix 5): every agent action is ledgered as the agent for the person asking, including
// check-role-eligibility and get-vendor-status, which customer-built Studio agents can call too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, NOW, PEOPLE } from './helpers/db.js';
import { loadDemoData } from '../src/registry/demo.js';
import { agentHandlers } from '../src/agent/handlers.js';
import { handleIssueCreated } from '../src/handlers/issueCreated.js';
import { readLedger } from '../src/ledger/read.js';

const users = { 'u-ngozi': { accountType: 'atlassian', displayName: 'Ngozi Adeyemi' }, 'u-req': { accountType: 'atlassian', displayName: 'Rita' }, 'u-tunde': { accountType: 'atlassian', displayName: 'Tunde' } };
const as = (accountId, payload) => [payload, { principal: { accountId } }];
const setup = async () => {
  const db = makeDb();
  await loadDemoData(db, PEOPLE.ngozi, { now: NOW, isAdmin: true });
  const issue = { key: 'AP-7', fields: { summary: 'x', issuetype: { name: 'Service request' }, reporter: { accountId: 'u-req' }, customfield_10010: { requestType: { name: 'Change supplier bank details' } } } };
  const form = [{ fieldId: 'f1', label: 'Vendor ID', value: 'V-1001' }, { fieldId: 'f2', label: 'New account number', value: 'GB33 BUKB 2020 1555 5555 55' }];
  await handleIssueCreated(db, { issue: { key: 'AP-7' }, atlassianId: 'u-req' }, { getIssue: async () => issue, getRequestFields: async () => form, getChannel: async () => 'portal', lookupUser: async (id) => users[id] ?? null, now: NOW });
  const caseId = (await db.query("SELECT case_id FROM cases WHERE issue_key = 'AP-7'"))[0].case_id;
  return { db, caseId, h: agentHandlers(db, { lookupUser: async (id) => users[id] ?? null, canBrowse: async () => true, now: NOW }) };
};

test('check-role-eligibility writes ROLE_CHECKED on the case as the agent for the person asking, with the role and the result', async () => {
  const { db, caseId, h } = await setup();
  await h.checkRoleEligibility(...as('u-req', { issueKey: 'AP-7', role: 'verifier' }));
  await h.checkRoleEligibility(...as('u-ngozi', { issueKey: 'AP-7', role: 'approver1', personAccountId: 'u-tunde' }));
  const rows = (await readLedger(db, caseId)).filter((r) => r.action === 'ROLE_CHECKED');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].actor_kind, 'AGENT_FOR');
  assert.equal(rows[0].human_account_id, 'u-req');
  assert.deepEqual(JSON.parse(rows[0].evidence_ref), { tool: 'check-role-eligibility', issueKey: 'AP-7', role: 'verifier', checked: 'the person asking', personAccountId: null, eligible: false });
  assert.equal(JSON.parse(rows[1].evidence_ref).personAccountId, 'u-tunde');
  await h.checkRoleEligibility(...as('u-ngozi', { issueKey: 'AP-404', role: 'verifier' }));
  assert.equal((await readLedger(db, 'issue:AP-404'))[0].action, 'ROLE_CHECKED', 'a check about a work item with no case is ledgered too');
});
test('get-vendor-status writes VENDOR_STATUS_READ on the vendor ledger as the agent for the person asking, never a contact value', async () => {
  const { db, h } = await setup();
  const r = await h.getVendorStatus(...as('u-ngozi', { vendorId: 'V-1001' }));
  const row = (await readLedger(db, 'vendor:V-1001')).at(-1);
  assert.equal(row.action, 'VENDOR_STATUS_READ');
  assert.equal(row.actor_kind, 'AGENT_FOR');
  assert.equal(row.human_account_id, 'u-ngozi');
  assert.doesNotMatch(JSON.stringify({ r, row }), /442079460000|\+44 ?20 ?7946|79460000/);
  await h.getVendorStatus(...as('u-ngozi', { vendorId: 'X'.repeat(80) }));
  assert.equal((await readLedger(db, 'vendor:unknown')).at(-1).action, 'VENDOR_STATUS_READ');
  await assert.rejects(h.getVendorStatus({ vendorId: 'V-1001' }, {}), { code: 'NO_PERSON' });
});

test('fix 7: a held payee that was Dormant shows On hold plus "Dormant before this change" (registry and panel)', async () => {
  const { callbackHandlers } = await import('../src/handlers/callback.js');
  const { openCase, CASE_TYPES } = await import('../src/cases/service.js');
  const { readFileSync } = await import('node:fs');
  const db = makeDb();
  await loadDemoData(db, PEOPLE.ngozi, { now: NOW, isAdmin: true });
  await openCase(db, { issueKey: 'AP-9', type: CASE_TYPES.VENDOR_BANK_CHANGE, ownerType: 'VENDOR', ownerId: 'V-1004', requester: PEOPLE.supplier,
    requestedAccount: { accountHash: 'c'.repeat(64), accountMasked: '****5678', scheme: 'UK_SORT', bankCode: '601613', bankCountry: 'GB' } }, { now: NOW });
  const cb = callbackHandlers(db, { lookupUser: async () => ({ accountType: 'atlassian', displayName: 'N' }), now: NOW });
  const r = await cb.listRegistry({ context: { accountId: 'u-ngozi', moduleKey: 'safi-callback-screen', extension: { type: 'jira:globalPage' } } });
  const dormant = r.vendors.find((v) => v.vendorId === 'V-1004');
  assert.equal(dormant.status, 'HOLD');
  assert.equal(dormant.beforeHold, 'DORMANT');
  assert.equal(r.vendors.find((v) => v.vendorId === 'V-1003').beforeHold, null, 'not held: no note');
  for (const f of ['frontend/callback.jsx', 'frontend/index.jsx']) assert.match(readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'), /beforeHold === 'DORMANT' && <Text size="small" color="color.text.subtle">Dormant before this change<\/Text>/, f);
});
