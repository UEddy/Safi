// 2026-11-20, production 2.15.0 and 2.16.0: from about 17:58 UTC the callback screen refused Eddy (site admin, JSM
// agent, assigned verifier) on AP-2, a JSM portal request, and from 18:06 every admin page read failed. Logs: every
// failure was errorType NEEDS_AUTHENTICATION_ERR, Forge's error for an asUser() call when the user hasn't granted the
// app permission. Safi turned it into "can't see" (callback screen) or the generic error (admin page). The docs:
// "If this error isn't caught, the user is prompted to grant access to the app." Now it goes through; a real "no"
// from Jira (403, 404) or any other error still refuses. Also: "Nothing was changed." is never printed twice.
// Planted bugs: P254 resolverResponse swallows the auth error again; P255 the browse check turns it into "no" again;
// P256 nothingChanged appends even when the reason already says it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { makeDb, NOW, GROUPS } from './helpers/db.js';
import { panelHandlers } from '../src/handlers/panel.js';
import { callbackHandlers } from '../src/handlers/callback.js';
import { handleIssueCreated } from '../src/handlers/issueCreated.js';
import { resolverResponse } from '../src/platform/respond.js';
import { isAuthError, AUTH_ERROR } from '../src/platform/authError.js';
import { logLine } from '../src/platform/logLine.js';
import { nothingChanged, failureMessage, makeCallOnce } from '../src/frontend/readRetry.js';

// Forge's error, as the logs named it (errorType is the error's name).
const authError = () => { const e = new Error('Authentication required'); e.name = AUTH_ERROR; return e; };
const users = {
  'u-eddy': { accountType: 'atlassian', displayName: 'Eddy Hamez' },
  'cust-jo': { accountType: 'customer', displayName: 'Jo Okeke' },
  'u-ngozi': { accountType: 'atlassian', displayName: 'Ngozi Adeyemi' }
};
const lookupUser = async (id) => users[id] ?? null;
const adf = (text) => ({ type: 'doc', version: 1, content: text.split('\n').map((l) => ({ type: 'paragraph', content: [{ type: 'text', text: l }] })) });
const panelCtx = (accountId, key) => ({ context: { accountId, extension: { type: 'jira:issuePanel', issue: { key } } } });
const screen = (accountId) => ({ context: { accountId, moduleKey: 'safi-callback-screen', extension: { type: 'jira:globalPage' } } });

// AP-2 as it was: a JSM portal request (request type field, customer reporter, form fields), Eddy the verifier.
async function ap2() {
  const db = makeDb();
  const panel = panelHandlers(db, { ...GROUPS, lookupUser, isJiraAdmin: async () => true, now: NOW });
  await panel.loadDemoData(panelCtx('u-ngozi', 'MC-1'));
  const issue = { key: 'AP-2', fields: { summary: 'Please update our bank details', issuetype: { name: 'Service request' }, reporter: { accountId: 'cust-jo' }, customfield_10010: { requestType: { name: 'Change supplier bank details' } }, description: adf('Hello') } };
  const form = [{ fieldId: 'customfield_1', label: 'Vendor ID', value: 'V-1001' }, { fieldId: 'customfield_2', label: 'New account number', value: 'GB33 BUKB 2020 1555 5555 55' }];
  const { caseId } = await handleIssueCreated(db, { issue: { key: 'AP-2' } }, { getIssue: async () => issue, getRequestFields: async () => form, getChannel: async () => 'portal', lookupUser, now: NOW });
  await panel.assignVerifier({ ...panelCtx('u-eddy', 'AP-2'), payload: { caseId } });
  return { db, caseId };
}

test('the error Forge throws without the user\'s permission is recognised by its name or code', () => {
  assert.equal(isAuthError(authError()), true);
  assert.equal(isAuthError(Object.assign(new Error('x'), { code: AUTH_ERROR })), true);
  for (const e of [new Error('Request failed with status 403'), new TypeError('x'), Object.assign(new Error('x'), { code: 'NO_ISSUE_ACCESS' }), null]) assert.equal(isAuthError(e), false);
});

test('P254: a UI resolver lets the auth error through to Forge (so it prompts), and still answers every other error itself', async () => {
  const lines = [];
  const orig = console.log;
  console.log = (l) => lines.push(String(l));
  try {
    const db = makeDb();
    await assert.rejects(resolverResponse(db, 'getControls', async () => { throw authError(); })({ context: {} }), (e) => e.name === AUTH_ERROR);
    assert.deepEqual(await resolverResponse(db, 'getControls', async () => { throw new TypeError('boom'); })({ context: {} }), { ok: false, error: { code: 'INTERNAL', message: 'Something went wrong. Nothing was changed or released.' } });
  } finally { console.log = orig; }
  assert.match(lines[0], /"outcome":"NEEDS_AUTHENTICATION"/);
});

test('P255: AP-2 (JSM portal request), Eddy its verifier: without his permission the callback screen asks Forge to prompt, not "can\'t see"', async () => {
  const { db, caseId } = await ap2();
  const asked = [];
  const cb = callbackHandlers(db, { ...GROUPS, lookupUser, canBrowse: async (key) => { asked.push(key); throw authError(); }, now: NOW });
  await assert.rejects(cb.getCallbackScreen({ ...screen('u-eddy'), payload: { caseId } }), (e) => e.name === AUTH_ERROR);
  await assert.rejects(cb.recordCallback({ ...screen('u-eddy'), payload: { caseId, contactId: 'x', outcome: 'CONFIRMED', reason: 'r' } }), (e) => e.name === AUTH_ERROR);
  assert.deepEqual([...new Set(asked)], ['AP-2'], 'the check asks about the JSM request itself');
});

test('AP-2 with permission granted: the verifier sees the callback screen', async () => {
  const { db, caseId } = await ap2();
  const cb = callbackHandlers(db, { ...GROUPS, lookupUser, canBrowse: async (key) => key === 'AP-2', now: NOW });
  const s = await cb.getCallbackScreen({ ...screen('u-eddy'), payload: { caseId } });
  assert.equal(s.case.issueKey, 'AP-2');
  assert.equal(s.isAssignedVerifier, true);
});

test('the check is not weakened: Jira saying no, or any other error, still refuses with NO_ISSUE_ACCESS', async () => {
  const { db, caseId } = await ap2();
  for (const canBrowse of [async () => false, async () => { throw new Error('Request failed with status 500'); }, async () => { throw new TypeError('x'); }, undefined]) {
    const cb = callbackHandlers(db, { ...GROUPS, lookupUser, canBrowse, now: NOW });
    await assert.rejects(cb.getCallbackScreen({ ...screen('u-eddy'), payload: { caseId } }), { code: 'NO_ISSUE_ACCESS' });
    await assert.rejects(cb.revealContact({ ...screen('u-eddy'), payload: { caseId, contactId: 'demo-old-V-1001' } }), { code: 'NO_ISSUE_ACCESS' });
  }
});

test('the browse check logs the status Jira gave, nothing else', () => {
  assert.equal(logLine('Safi browse check', { status: 403, ok: false }), 'Safi browse check {"status":403,"ok":false}');
  const src = readFileSync(new URL('../src/platform/jira.js', import.meta.url), 'utf8');
  assert.match(src, /console\.log\(logLine\('Safi browse check', \{ status: res\.status, ok: res\.ok \}\)\);/);
});

test('P256: "Nothing was changed." is never printed twice, whatever Safi\'s reason already says', async () => {
  const messages = [];
  const SRC = new URL('../src/', import.meta.url).pathname;
  const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
  for (const f of walk(SRC).filter((x) => /\.jsx?$/.test(x) && !x.includes('frontend'))) {
    for (const m of readFileSync(f, 'utf8').matchAll(/['"`]([^'"`]*Nothing was changed[^'"`]*)['"`]/g)) messages.push(m[1]);
  }
  assert.ok(messages.length >= 10, `${messages.length} server messages say it`);
  for (const m of messages) assert.equal((nothingChanged(m).match(/Nothing was changed/g) ?? []).length, 1, m);
  const refusal = "You can't see this case's work item in Jira, so Safi won't show or record anything for it. Nothing was changed.";
  assert.equal(nothingChanged(refusal), refusal);
  assert.equal(nothingChanged('Something went wrong. Nothing was changed or released.'), 'Something went wrong. Nothing was changed or released.');
  assert.equal(nothingChanged('Type a reason first'), 'Type a reason first. Nothing was changed.');
  const e = await makeCallOnce(async () => ({ ok: false, error: { code: 'NO_ISSUE_ACCESS', message: refusal } }))('getCallbackScreen').catch((x) => x);
  assert.equal(failureMessage(e).text, refusal);
  // No screen appends the words itself any more: they go through nothingChanged.
  for (const f of ['index.jsx', 'callback.jsx', 'admin.jsx', 'recovery.jsx']) {
    const src = readFileSync(new URL(`../src/frontend/${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /\}\s*Nothing was changed|\$\{[^}]+\} Nothing was changed/, f);
  }
});
