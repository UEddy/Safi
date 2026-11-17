import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, NOW, PEOPLE, GROUPS } from './helpers/db.js';
import { seedAcme, seedEmployee } from './helpers/fixtures.js';
import { handleIssueCreated } from '../src/handlers/issueCreated.js';
import { handleIssueUpdated } from '../src/handlers/issueUpdated.js';
import { panelHandlers } from '../src/handlers/panel.js';
import { callbackHandlers } from '../src/handlers/callback.js';
import { classifyIssue, parseRequestText, adfToText } from '../src/intake/parse.js';
import { getPayee, OWNER } from '../src/registry/repo.js';
import { readLedger } from '../src/ledger/read.js';
import { appendLedger } from '../src/ledger/append.js';
import { SAFI_ACTOR } from '../src/cases/hold.js';
import { createVendor } from '../src/registry/service.js';
import { registerRun } from '../src/payments/service.js';
import { sha256Hex } from '../src/crypto/hash.js';

const users = {
  'cust-acme': { accountType: 'customer', displayName: 'Acme AR' },
  'u-ngozi': { accountType: 'atlassian', displayName: 'Ngozi Adeyemi' },
  'u-tunde': { accountType: 'atlassian', displayName: 'Tunde Bello' },
  'u-emp': { accountType: 'atlassian', displayName: 'Efe Employee' },
  'u-hr': { accountType: 'atlassian', displayName: 'Halima HR' },
  'app-auto': { accountType: 'app', appType: 'service', displayName: 'Automation for Jira' }
};
const lookupUser = async (id) => users[id] ?? null;
const adf = (text) => ({ type: 'doc', version: 1, content: text.split('\n').map((l) => ({ type: 'paragraph', content: [{ type: 'text', text: l }] })) });
const jsmIssue = (key, requestType, description, reporter = 'cust-acme') => ({
  key, fields: { summary: 'Please update', issuetype: { name: 'Service request' }, reporter: { accountId: reporter },
    customfield_10010: { requestType: { name: requestType } }, description: adf(description) }
});

describe('intake parsing', () => {
  test('classify by JSM request type, issue type or summary prefix; ignore other work', () => {
    assert.equal(classifyIssue(jsmIssue('AP-1', 'Change supplier bank details', '')), 'VENDOR_BANK_CHANGE');
    assert.equal(classifyIssue({ fields: { summary: 'New supplier: Kola Ltd', issuetype: { name: 'Task' } } }), 'NEW_VENDOR');
    assert.equal(classifyIssue({ fields: { summary: 'Fix the printer', issuetype: { name: 'Task' } } }), null);
  });
  test('reads Key: value lines from ADF and infers IBAN', () => {
    const text = adfToText(adf('Vendor ID: V-1001\nIBAN: GB33 BUKB 2020 1555 5555 55\nBank country: gb'));
    assert.deepEqual(parseRequestText(text), { vendor_id: 'V-1001', account: 'GB33 BUKB 2020 1555 5555 55', account_scheme: 'IBAN', bank_country: 'GB' });
  });
});

describe('issue created trigger (gate rows 1 and 2)', () => {
  test('a supplier bank-change request opens a held case with a masked requested account', async () => {
    const db = makeDb();
    await seedAcme(db);
    const issue = jsmIssue('AP-7', 'Change supplier bank details', 'Please pay us at our new bank.');
    const form = [{ fieldId: 'customfield_10101', label: 'Vendor ID', value: 'V-1001' }, { fieldId: 'customfield_10102', label: 'New account number', value: 'GB33 BUKB 2020 1555 5555 55' }];
    const r = await handleIssueCreated(db, { issue: { key: 'AP-7' }, atlassianId: 'cust-acme' }, { getIssue: async () => issue, getRequestFields: async () => form, getChannel: async () => 'portal', lookupUser, now: NOW });
    assert.equal(r.state, 'HELD');
    assert.equal(r.intakeSource, 'FORM');
    assert.equal((await getPayee(db, OWNER.VENDOR, 'V-1001')).status, 'HOLD');
    const c = (await db.query('SELECT * FROM cases WHERE issue_key = ?', ['AP-7']))[0];
    assert.equal(c.requester_kind, 'EXTERNAL_CUSTOMER');
    assert.equal(JSON.parse(c.requested_values_masked).account, '****5555');
    assert.doesNotMatch(JSON.stringify(c), /GB33BUKB/); // the full number is never stored
  });
  test('an unreadable account still holds the payee but cannot be released', async () => {
    const db = makeDb();
    await seedAcme(db);
    const issue = jsmIssue('AP-8', 'Change supplier bank details', 'Vendor ID: V-1001\nAccount: 12345\nScheme: SWIFT');
    const r = await handleIssueCreated(db, { issue: { key: 'AP-8' } }, { getIssue: async () => issue, getChannel: async () => 'email', lookupUser, now: NOW });
    assert.equal(r.intakeSource, 'EMAIL_TEXT');
    assert.equal(r.state, 'HELD');
    assert.match(r.accountError, /Unknown account scheme/);
  });
  test('payroll request from the employee resolves the payee by account id', async () => {
    const db = makeDb();
    await seedEmployee(db);
    const issue = jsmIssue('HR-3', 'Change my payroll bank account', '', 'u-emp');
    const form = [{ fieldId: 'f1', label: 'New account number', value: '0987654321' }, { fieldId: 'f2', label: 'Account scheme', value: { value: 'NUBAN' } }, { fieldId: 'f3', label: 'Bank code', value: '044' }];
    const r = await handleIssueCreated(db, { issue: { key: 'HR-3' }, atlassianId: 'u-emp' }, { getIssue: async () => issue, getRequestFields: async () => form, lookupUser, now: NOW });
    assert.equal(r.state, 'HELD');
    assert.equal((await getPayee(db, OWNER.EMPLOYEE, 'E-77')).status, 'HOLD');
  });
  test('ordinary work items are ignored', async () => {
    const db = makeDb();
    const r = await handleIssueCreated(db, { issue: { key: 'X-1' } }, { getIssue: async () => ({ fields: { summary: 'Hello', issuetype: { name: 'Task' } } }), lookupUser });
    assert.equal(r.skipped, 'not a Safi request');
  });
});

const FILE_A = 'payment_id,vendor_id,payee_name,account_scheme,account,bank_code,amount,currency,value_date\nP-1,V-1001,Acme,IBAN,GB82WEST12345698765432,,10.00,GBP,2026-11-20';
describe('issue updated trigger: in-code hold (F26)', () => {
  const run = (to, from = 'Approved') => ({
    issue: { key: 'PAY-1', fields: { issuetype: { name: 'Payment run' } } }, atlassianId: 'app-auto',
    changelog: { items: [{ field: 'status', fieldId: 'status', fromString: from, toString: to }] }
  });
  const fakeJira = () => {
    const calls = { transitions: [], comments: [] };
    return { calls, deps: { lookupUser, getIssue: async () => ({ fields: {} }), getRunFile: async () => ({ file: { text: FILE_A } }), now: NOW,
      transitionTo: async (k, s) => { calls.transitions.push([k, s]); return { ok: true }; },
      addComment: async (k, t) => { calls.comments.push([k, t]); return true; } } };
  };

  test('automation releases a run with no Safi approval or release record: moved back to Draft and logged', async () => {
    const db = makeDb();
    const { calls, deps } = fakeJira();
    const r = await handleIssueUpdated(db, run('Released'), deps);
    assert.equal(r.action, 'REVERT');
    assert.deepEqual(calls.transitions, [['PAY-1', 'Draft']]);
    assert.match(calls.comments[0][1], /Changed by Automation for Jira/);
    const rows = (await readLedger(db, 'run:PAY-1')).map((x) => x);
    assert.deepEqual(rows.map((x) => x.action).slice(0, 3), ['RUN_REGISTERED', 'INTENT_REVERT_RUN', 'INCODE_HOLD_REVERTED']); // record, then intent before the Jira transition (#6)
    const row = rows[2];
    assert.equal(row.action, 'INCODE_HOLD_REVERTED');
    assert.match(row.evidence_ref, /"changedByKind":"SYSTEM"/);
  });
  // Review R4: the hold reads Safi's run record and the file attached now, not ledger history.
  const setRun = async (db, state, fileText = FILE_A) => {
    await registerRun(db, 'PAY-1', { now: NOW });
    await db.exec('UPDATE payment_runs SET state = ?, approved_file_hash = ? WHERE issue_key = ?', [state, sha256Hex(fileText), 'PAY-1']);
  };
  test('with a Safi approval but no release record: moved back to Approved', async () => {
    const db = makeDb();
    await setRun(db, 'APPROVED');
    const { calls, deps } = fakeJira();
    await handleIssueUpdated(db, run('Released'), deps);
    assert.deepEqual(calls.transitions, [['PAY-1', 'Approved']]);
  });
  test('with a Safi release record: left alone', async () => {
    const db = makeDb();
    await setRun(db, 'RELEASED');
    const { calls, deps } = fakeJira();
    assert.equal((await handleIssueUpdated(db, run('Released'), deps)).action, 'NONE');
    assert.equal(calls.transitions.length, 0);
  });
  test('the revert to Draft does not trigger another revert; other issue types are ignored', async () => {
    const db = makeDb();
    const { calls, deps } = fakeJira();
    assert.equal((await handleIssueUpdated(db, run('Draft', 'Released'), deps)).action, 'NONE');
    const other = { ...run('Released'), issue: { key: 'T-1', fields: { issuetype: { name: 'Task' } } } };
    assert.equal((await handleIssueUpdated(db, other, deps)).action, 'NONE');
    assert.equal(calls.transitions.length, 0);
  });
  test("removing the label can't take a payment run out of the gate (Eddy's decision 6)", async () => {
    const db = makeDb();
    const { calls, deps } = fakeJira();
    const labelled = { issue: { key: 'MC-9', fields: { issuetype: { name: 'Task' }, labels: ['safi-payment-run'] } }, atlassianId: 'app-auto' };
    await handleIssueUpdated(db, labelled, deps); // Safi sees the label: record created
    const unlabelled = { issue: { key: 'MC-9', fields: { issuetype: { name: 'Task' }, labels: [] } }, atlassianId: 'u-ngozi',
      changelog: { items: [{ field: 'status', fieldId: 'status', fromString: 'Draft', toString: 'Approved' }] } };
    const r = await handleIssueUpdated(db, unlabelled, deps);
    assert.equal(r.action, 'REVERT');
    assert.deepEqual(calls.transitions, [['MC-9', 'Draft']]);
  });
  test("changing the work type can't take a payment run out of the gate", async () => {
    const db = makeDb();
    const { calls, deps } = fakeJira();
    // Created as a Payment run: the creation trigger records it.
    await handleIssueCreated(db, { issue: { key: 'MC-10' } }, { getIssue: async () => ({ key: 'MC-10', fields: { issuetype: { name: 'Payment run' }, labels: [] } }), lookupUser, now: NOW });
    const asTask = { issue: { key: 'MC-10', fields: { issuetype: { name: 'Task' }, labels: [] } }, atlassianId: 'u-ngozi',
      changelog: { items: [{ field: 'status', fieldId: 'status', fromString: 'Approved', toString: 'Released' }] } };
    assert.equal((await handleIssueUpdated(db, asTask, deps)).action, 'REVERT');
    assert.deepEqual(calls.transitions, [['MC-10', 'Draft']]);
  });
  test('a work item Safi never saw as a payment run is not touched', async () => {
    const db = makeDb();
    const { calls, deps } = fakeJira();
    const task = { issue: { key: 'MC-11', fields: { issuetype: { name: 'Task' }, labels: [] } }, changelog: { items: [{ field: 'status', fieldId: 'status', fromString: 'To Do', toString: 'Approved' }] } };
    assert.equal((await handleIssueUpdated(db, task, deps)).action, 'NONE');
    assert.equal(calls.transitions.length, 0);
  });
  test('a failed revert is logged and the comment says not to pay', async () => {
    const db = makeDb();
    const { calls, deps } = fakeJira();
    deps.transitionTo = async () => ({ ok: false, reason: 'no transition to Draft' });
    await handleIssueUpdated(db, run('Released'), deps);
    assert.ok((await readLedger(db, 'run:PAY-1')).some((x) => x.action === 'INCODE_HOLD_REVERT_FAILED'));
    assert.match(calls.comments[0][1], /Do not send this run to the bank/);
  });
});

describe('panel resolver (UI-only, F40)', () => {
  const ctx = (accountId, type = 'jira:issuePanel', key = 'AP-7') => ({ context: { accountId, extension: { type, issue: { key } } } });

  test('loads demo data and shows a held case to a human', async () => {
    const db = makeDb();
    const h = panelHandlers(db, { ...GROUPS, lookupUser, isJiraAdmin: async () => true, now: NOW });
    const demo = await h.loadDemoData(ctx('u-ngozi'));
    assert.equal(demo.created.length, 7, 'six demo payees plus V-1007 for judge item 8');
    assert.equal((await h.loadDemoData(ctx("u-ngozi"))).skipped, 7);
    const issue = jsmIssue('AP-7', 'Change supplier bank details', 'Vendor ID: V-1001\nIBAN: GB33 BUKB 2020 1555 5555 55');
    await handleIssueCreated(db, { issue: { key: 'AP-7' } }, { getIssue: async () => issue, getChannel: async () => 'email', lookupUser, now: NOW });
    const p = await h.getPanel(ctx('u-ngozi'));
    assert.equal(p.case.state, 'HELD');
    assert.deepEqual(p.case.contacts.map((c) => c.selectable), [true, false]); // 400-day phone, planted 10-day phone
    assert.equal(p.timeline[0].action, 'HOLD_PLACED');
    assert.equal((await h.verifyChain(ctx('u-ngozi'))).ok, true);
    assert.equal(p.viewer.label, 'Ngozi Adeyemi');
  });

  test('every resolver refuses an action-style or non-UI context before touching data', async () => {
    const db = makeDb();
    const h = panelHandlers(db, { ...GROUPS, lookupUser, now: NOW });
    const agentCtx = { context: { accountId: 'u-ngozi', principal: { accountId: 'u-ngozi' }, extension: { type: 'jira:issuePanel', issue: { key: 'AP-7' } } } };
    for (const [name, fn] of Object.entries(h)) {
      await assert.rejects(fn({ ...agentCtx, payload: { caseId: 'x' } }), { code: 'UI_ONLY' }, name);
      await assert.rejects(fn({ ...ctx('u-ngozi', 'rovo:agent'), payload: { caseId: 'x' } }), { code: 'UI_ONLY' }, name);
    }
    assert.equal((await db.query('SELECT COUNT(*) AS n FROM vendors'))[0].n, 0);
  });

  test('a customer account in the UI cannot load data or decide', async () => {
    const db = makeDb();
    const h = panelHandlers(db, { ...GROUPS, lookupUser, isJiraAdmin: async () => true, now: NOW });
    await assert.rejects(h.loadDemoData(ctx('cust-acme')), { code: 'ADMIN_ONLY' });
  });

  test('callback through the resolvers: assigned on the panel, the cooling-off contact refused on the callback screen', async () => {
    const db = makeDb();
    const h = panelHandlers(db, { ...GROUPS, lookupUser, isJiraAdmin: async () => true, now: NOW });
    const cb = callbackHandlers(db, { ...GROUPS, lookupUser, canBrowse: async () => true, now: NOW });
    await h.loadDemoData(ctx('u-ngozi'));
    const issue = jsmIssue('AP-7', 'Change supplier bank details', 'Vendor ID: V-1001\nIBAN: GB33 BUKB 2020 1555 5555 55');
    const { caseId } = await handleIssueCreated(db, { issue: { key: 'AP-7' } }, { getIssue: async () => issue, getChannel: async () => 'email', lookupUser, now: NOW });
    await h.assignVerifier({ ...ctx('u-tunde'), payload: { caseId } });
    const screen = { context: { accountId: 'u-tunde', moduleKey: 'safi-callback-screen', extension: { type: 'jira:globalPage' } } };
    await assert.rejects(cb.recordCallback({ ...screen, payload: { caseId, contactId: 'demo-planted-V-1001', outcome: 'CONFIRMED', reason: 'x' } }), { code: 'CONTACT_COOLING_OFF' });
    const p = await h.getPanel(ctx('u-tunde'));
    assert.equal(p.case.state, 'HELD');
    assert.equal(p.timeline[0].action, 'CALLBACK_REFUSED');
  });

  test('demo data: only a Jira admin, and only into an empty or demo-only registry (THREAT-MODEL.md B10)', async () => {
    const db = makeDb();
    const notAdmin = panelHandlers(db, { ...GROUPS, lookupUser, isJiraAdmin: async () => false, now: NOW });
    await assert.rejects(notAdmin.loadDemoData(ctx('u-ngozi')), { code: 'ADMIN_ONLY' });
    const noCheck = panelHandlers(db, { ...GROUPS, lookupUser, now: NOW }); // no admin check wired: refuse
    await assert.rejects(noCheck.loadDemoData(ctx('u-ngozi')), { code: 'ADMIN_ONLY' });
    assert.equal((await db.query('SELECT COUNT(*) AS n FROM vendors'))[0].n, 0);
    const admin = panelHandlers(db, { ...GROUPS, lookupUser, isJiraAdmin: async () => true, now: NOW });
    await createVendor(db, PEOPLE.ngozi, { vendorId: 'V-REAL', legalName: 'Real Co', country: 'GB' }, { now: NOW }); // a real (pending) vendor
    await assert.rejects(admin.loadDemoData(ctx('u-ngozi')), { code: 'REGISTRY_NOT_EMPTY' });
    assert.equal((await db.query('SELECT COUNT(*) AS n FROM vendors'))[0].n, 1);
    const db2 = makeDb();
    await seedAcme(db2); // a real, dual-approved import: demo mode has ended for good
    await db2.exec("DELETE FROM vendors"); // even an emptied registry stays out of demo mode
    await assert.rejects(panelHandlers(db2, { lookupUser, isJiraAdmin: async () => true, now: NOW }).loadDemoData(ctx('u-ngozi')), { code: 'DEMO_MODE_ENDED' });
    assert.equal((await admin.getPanel(ctx('u-ngozi', 'jira:issuePanel', 'X-1'))).canLoadDemo, false);
  });
});

describe('core path end to end through the resolvers (SPEC.md 2.2 steps 1 to 8)', () => {
  const panel = (accountId, key = 'AP-7') => ({ context: { accountId, extension: { type: 'jira:issuePanel', issue: { key } } } });
  const screen = (accountId) => ({ context: { accountId, moduleKey: 'safi-callback-screen', extension: { type: 'jira:globalPage' } } });
  const people = { ...users, 'u-ayo': { accountType: 'atlassian', displayName: 'Ayo Okafor' }, 'u-kemi': { accountType: 'atlassian', displayName: 'Kemi Bello' } };
  const look = async (id) => people[id] ?? null;

  test('request, hold, assign, callback, approve x2, release; every step ledgered and the chain intact', async () => {
    const db = makeDb();
    const h = panelHandlers(db, { ...GROUPS, lookupUser: look, isJiraAdmin: async () => true, now: NOW });
    const cb = callbackHandlers(db, { ...GROUPS, lookupUser: look, canBrowse: async () => true, now: NOW });
    await h.loadDemoData(panel('u-ngozi', 'X-0'));
    const issue = jsmIssue('AP-7', 'Change supplier bank details', 'ignored for portal requests');
    const form = [{ fieldId: 'f1', label: 'Vendor ID', value: 'V-1001' }, { fieldId: 'f2', label: 'New account number', value: 'GB33 BUKB 2020 1555 5555 55' }];
    const { caseId } = await handleIssueCreated(db, { issue: { key: 'AP-7' }, atlassianId: 'cust-acme' },
      { getIssue: async () => issue, getRequestFields: async () => form, getChannel: async () => 'portal', lookupUser: look, now: NOW });

    // 1. Held: the next step for an eligible person is to take the callback.
    let p = await h.getPanel(panel('u-tunde'));
    assert.equal(p.case.state, 'HELD');
    assert.equal(p.case.next.primary, 'ASSIGN_VERIFIER');
    assert.match(p.case.why, /^Held\. A bank change was requested for Acme Supplies Ltd/);
    assert.deepEqual(p.case.stages.map((s) => s.status), ['visited', 'visited', 'current', 'unvisited', 'unvisited']);
    assert.equal(p.case.chain[0].isCustomer, true);

    // 2. Tunde assigns himself; the callback screen lists the case for him only.
    await h.assignVerifier({ ...panel('u-tunde'), payload: { caseId } });
    assert.equal((await cb.listMyCallbacks(screen('u-tunde'))).cases.length, 1);
    assert.equal((await cb.listMyCallbacks(screen('u-ngozi'))).cases.length, 0);
    assert.equal((await h.getPanel(panel('u-tunde'))).case.next.primary, 'OPEN_CALLBACK');
    assert.match((await h.getPanel(panel('u-ngozi'))).case.next.waiting, /Waiting for Tunde Bello/);

    // 3. Callback screen: script, masked contacts, reveal of the 400-day number, outcome recorded.
    const s = await cb.getCallbackScreen({ ...screen('u-tunde'), payload: { caseId } });
    assert.equal(s.isAssignedVerifier, true);
    assert.equal(s.script.length, 5);
    assert.equal(s.case.currentAccount, '****5432');
    const old = s.contacts.find((c) => c.selectable);
    assert.doesNotMatch(JSON.stringify(s), /442079460000|447700900123/); // nothing dialable before a reveal
    const shown = await cb.revealContact({ ...screen('u-tunde'), payload: { caseId, contactId: old.contactId } });
    assert.equal(shown.value, '+442079460000');
    await cb.recordCallback({ ...screen('u-tunde'), payload: { caseId, contactId: old.contactId, outcome: 'CONFIRMED', durationS: 140, personReached: 'Jo, AR lead', reason: 'Confirmed the new IBAN' } });

    // 4. Approvals: Ngozi first, Ayo second; Tunde (verifier) is offered nothing.
    assert.equal((await h.getPanel(panel('u-tunde'))).case.next.primary, null);
    p = await h.getPanel(panel('u-ngozi'));
    assert.equal(p.case.next.primary, 'APPROVE');
    assert.equal(p.case.next.label, 'Approve (1 of 2)');
    await h.approve({ ...panel('u-ngozi'), payload: { caseId, reconfirm: true, meaning: p.case.meanings.approve, reason: 'Callback evidence reviewed' } });
    assert.equal((await h.getPanel(panel('u-ngozi'))).case.next.primary, null); // one person, one approval
    p = await h.getPanel(panel('u-ayo'));
    assert.equal(p.case.next.label, 'Approve (2 of 2)');
    await h.approve({ ...panel('u-ayo'), payload: { caseId, reconfirm: true, meaning: p.case.meanings.approve, reason: 'Second approval' } });

    // 5. Released: payee off hold, new account verified, every step in an intact ledger.
    p = await h.getPanel(panel('u-kemi'));
    assert.equal(p.case.state, 'RELEASED');
    assert.equal(p.case.payee.status, 'ACTIVE');
    assert.deepEqual(p.case.accounts.map((a) => a.masked), ['****5555']);
    assert.deepEqual(p.case.stages.map((st) => st.status), ['visited', 'visited', 'visited', 'visited', 'current']);
    const actions = p.timeline.map((r) => r.action).reverse();
    for (const a of ['CASE_OPENED', 'HOLD_PLACED', 'VERIFIER_ASSIGNED', 'CONTACT_REVEALED', 'CALLBACK_RECORDED', 'APPROVED', 'ACCOUNT_VERIFIED', 'CASE_RELEASED']) assert.ok(actions.includes(a), a);
    assert.equal(actions.filter((a) => a === 'APPROVED').length, 2);
    assert.deepEqual(p.case.chain.map((x) => x.displayName), ['Acme AR', 'Tunde Bello', 'Ngozi Adeyemi', 'Ayo Okafor']);
    assert.equal((await h.verifyChain(panel('u-kemi'))).ok, true);
    assert.ok(p.timeline.every((r) => /UTC$/.test(r.when) && r.badge));
  });
});
