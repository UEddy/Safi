// UI defects from the third independent re-score (2026-11-22). Planted bugs:
// P269 "1 days" again (the callback screen's "Cooling off, 1 days left", the contact age, the agent's vendor status);
// P270 "(demo history)" on an account a real case verified, because its payee is a sample payee;
// P271 a released case says nothing about why its payee is still on hold;
// P272 on a Held case the line into "Called back" is filled and the step reads as done.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDb, NOW, DAY, GROUPS } from './helpers/db.js';
import { panelHandlers } from '../src/handlers/panel.js';
import { callbackHandlers } from '../src/handlers/callback.js';
import { handleIssueCreated } from '../src/handlers/issueCreated.js';
import { progressStages } from '../src/cases/view.js';
import { callbackOptions, days } from '../src/gates/contacts.js';
import { days as uiDays, heldByOthersText } from '../src/frontend/labels.js';
import { readLedger } from '../src/ledger/read.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const people = {
  'cust-jo': { accountType: 'customer', displayName: 'Jo Okeke' }, 'u-tunde': { accountType: 'atlassian', displayName: 'Tunde Bello' },
  'u-ngozi': { accountType: 'atlassian', displayName: 'Ngozi Adeyemi' }, 'u-ayo': { accountType: 'atlassian', displayName: 'Ayo Okafor' },
  'u-kemi': { accountType: 'atlassian', displayName: 'Kemi Bello' }
};
const look = async (id) => people[id] ?? null;
const panel = (accountId, key) => ({ context: { accountId, extension: { type: 'jira:issuePanel', issue: { key } } } });
const screen = (accountId) => ({ context: { accountId, moduleKey: 'safi-callback-screen', extension: { type: 'jira:globalPage' } } });
const adf = (text) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });

// A real JSM portal request on a sample payee (Acme, V-1001), as AP-2 was on the demo site.
async function portalCase(db, key, iban, now = NOW) {
  const issue = { key, fields: { summary: 'Please update our bank details', issuetype: { name: 'Service request' }, reporter: { accountId: 'cust-jo' }, customfield_10010: { requestType: { name: 'Change supplier bank details' } }, description: adf('Hello') } };
  const form = [{ fieldId: 'c1', label: 'Vendor ID', value: 'V-1001' }, { fieldId: 'c2', label: 'New account number', value: iban }];
  return (await handleIssueCreated(db, { issue: { key } }, { getIssue: async () => issue, getRequestFields: async () => form, getChannel: async () => 'portal', lookupUser: look, now })).caseId;
}
async function demoSite() {
  const db = makeDb();
  const h = panelHandlers(db, { ...GROUPS, lookupUser: look, isJiraAdmin: async () => true, now: NOW });
  const cb = callbackHandlers(db, { ...GROUPS, lookupUser: look, canBrowse: async () => true, now: NOW });
  await h.loadDemoData(panel('u-ngozi', 'X-0'));
  return { db, h, cb };
}
async function release(h, cb, key, caseId) {
  await h.assignVerifier({ ...panel('u-tunde', key), payload: { caseId } });
  const s = await cb.getCallbackScreen({ ...screen('u-tunde'), payload: { caseId } });
  const old = s.contacts.find((c) => c.selectable);
  await cb.revealContact({ ...screen('u-tunde'), payload: { caseId, contactId: old.contactId } });
  await cb.recordCallback({ ...screen('u-tunde'), payload: { caseId, contactId: old.contactId, outcome: 'CONFIRMED', durationS: 90, personReached: 'Jo', reason: 'Read back' } });
  for (const who of ['u-ngozi', 'u-ayo']) {
    const p = await h.getPanel(panel(who, key));
    await h.approve({ ...panel(who, key), payload: { caseId, reconfirm: true, meaning: p.case.meanings.approve, reason: 'ok' } });
  }
}

test('P269: one day reads "1 day", everywhere a day count is shown', async () => {
  assert.deepEqual([0, 1, 2, 13].map(days), ['0 days', '1 day', '2 days', '13 days']);
  assert.deepEqual([1, 4].map(uiDays), ['1 day', '4 days']);
  const contacts = [{ contact_id: 'a', kind: 'PHONE', on_file_since: NOW - 1 * DAY, status: 'ACTIVE' }, { contact_id: 'b', kind: 'PHONE', on_file_since: NOW - 13 * DAY, status: 'ACTIVE' }];
  assert.deepEqual(callbackOptions(contacts, NOW).map((c) => c.reason), ['on file 1 day, cooling off', 'on file 13 days, cooling off']);
  const cbSrc = read('../src/frontend/callback.jsx');
  assert.match(cbSrc, /`Cooling off, \$\{days\(s\.minAgeDays - ct\.ageDays\)\} left`/);
  assert.match(cbSrc, /on file \{days\(ct\.ageDays\)\}/);
  for (const f of ['../src/frontend/callback.jsx', '../src/frontend/index.jsx', '../src/agent/handlers.js', '../src/gates/contacts.js', '../src/cases/hold.js']) {
    assert.doesNotMatch(read(f), /\} days\b|\} days left|case\(s\)/, f);
  }
});

test('P270: "(demo history)" marks seeded accounts only, never one a real case verified on a sample payee', async () => {
  const { db, h, cb } = await demoSite();
  const caseId = await portalCase(db, 'AP-2', 'GB33 BUKB 2020 1555 5555 55');
  let p = await h.getPanel(panel('u-kemi', 'AP-2'));
  assert.equal(p.case.payee.isDemo, true);
  assert.deepEqual(p.case.accounts.map((a) => a.demoHistory), [true], 'the seeded account is demo history');
  await release(h, cb, 'AP-2', caseId);
  p = await h.getPanel(panel('u-kemi', 'AP-2'));
  assert.equal(p.case.state, 'RELEASED');
  assert.deepEqual(p.case.accounts.map((a) => [a.masked, a.demoHistory]), [['****5555', false]], 'AP-2 verified it for real');
  // A demo case's own verification is demo history.
  db.raw.prepare('UPDATE cases SET is_demo = 1 WHERE case_id = ?').run(caseId);
  assert.equal((await h.getPanel(panel('u-kemi', 'AP-2'))).case.accounts[0].demoHistory, true);
  assert.match(read('../src/frontend/index.jsx'), /\{verified\.demoHistory \? ' \(demo history\)' : ''\}/);
  assert.doesNotMatch(read('../src/frontend/index.jsx'), /c\.payee\?\.isDemo \? ' \(demo history\)'/);
});

test('P271: a released case whose payee stays on hold says why: another open case on that payee', async () => {
  const { db, h, cb } = await demoSite();
  const first = await portalCase(db, 'AP-2', 'GB33 BUKB 2020 1555 5555 55');
  const second = await portalCase(db, 'AP-3', 'GB29 NWBK 6016 1331 9268 19', NOW + 1);
  await release(h, cb, 'AP-2', first);
  const p = await h.getPanel(panel('u-kemi', 'AP-2'));
  assert.equal(p.case.state, 'RELEASED');
  assert.equal(p.case.payee.status, 'HOLD');
  assert.equal(p.case.payee.heldByOthers, 1);
  assert.equal(heldByOthersText(1), 'Still held: 1 other open case for this payee.');
  assert.equal(heldByOthersText(2), 'Still held: 2 other open cases for this payee.');
  assert.equal((await readLedger(db, first)).find((r) => r.action === 'HOLD_KEPT').reason, '1 other open case on this payee');
  // The open case's own panel says nothing extra: its hold is its own.
  assert.equal((await h.getPanel(panel('u-kemi', 'AP-3'))).case.payee.heldByOthers, undefined);
  assert.equal(second.length > 0, true);
  assert.match(read('../src/frontend/index.jsx'), /\{c\.payee\.heldByOthers > 0 && <Text size="small" color="color\.text\.subtle">\{heldByOthersText\(c\.payee\.heldByOthers\)\}<\/Text>\}/);
});

test('P272: the stepper marks the task in hand without filling the line into it', () => {
  const roles = {};
  const held = progressStages({ state: 'HELD' }, roles);
  assert.deepEqual(held.map((s) => [s.label, s.status, s.percentageComplete]), [
    ['Requested', 'visited', 100], ['Held', 'visited', 0], ['Callback', 'current', 0], ['Approved x2', 'unvisited', 0], ['Released', 'unvisited', 0]]);
  const one = progressStages({ state: 'AWAITING_APPROVAL' }, roles, { approvals: 1 });
  assert.deepEqual(one.map((s) => [s.label, s.status, s.percentageComplete]), [
    ['Requested', 'visited', 100], ['Held', 'visited', 100], ['Called back', 'visited', 50], ['Approved 1 of 2', 'current', 0], ['Released', 'unvisited', 0]]);
  assert.equal(progressStages({ state: 'AWAITING_APPROVAL' }, roles, { approvals: 0 })[2].percentageComplete, 0);
  const rel = progressStages({ state: 'RELEASED' }, roles);
  assert.deepEqual(rel.map((s) => s.percentageComplete), [100, 100, 100, 100, 0]);
  const rej = progressStages({ state: 'REJECTED' }, roles);
  assert.deepEqual(rej.map((s) => [s.status, s.percentageComplete]), [['visited', 100], ['current', 0], ['disabled', 0], ['disabled', 0], ['disabled', 0]]);
});
