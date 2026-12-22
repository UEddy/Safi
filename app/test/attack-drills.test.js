// Attack drills card (attack drills plan item 2). Each drill reads Blocked only from the judge's own attempt and Safi's
// refusal, read from events Safi already ledgers (plus RUN_CHECKED when a blocked file is viewed). Plants P191 to P197.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, NOW } from './helpers/db.js';
import { setUpJudgeDemo, judgeDemoChecklist, JUDGE_RUN_FILES } from '../src/judge/seed.js';
import { drillStatus, DRILLS } from '../src/judge/drills.js';
import { getCaseByIssue, assignVerifier, recordCallback } from '../src/cases/service.js';
import { listContacts, OWNER } from '../src/registry/repo.js';
import { callbackOptions } from '../src/gates/contacts.js';
import { agentHandlers } from '../src/agent/handlers.js';
import { previewRun, recordBlockedView } from '../src/payments/service.js';
import { runTamperDrill } from '../src/controls/drill.js';
import { readLedger } from '../src/ledger/read.js';
import { runCaseId } from '../src/gates/inCodeHold.js';
import { issueDemoPerson } from '../src/actor/demoPeople.js';

const judge = Object.freeze({ kind: 'HUMAN', humanAccountId: 'u-judge', displayName: 'Jules Judge', via: 'ui' });
const other = Object.freeze({ kind: 'HUMAN', humanAccountId: 'u-other', displayName: 'Other Admin', via: 'ui' });
const users = { 'u-judge': { accountType: 'atlassian', displayName: 'Jules Judge' }, 'u-other': { accountType: 'atlassian', displayName: 'Other Admin' } };
const agent = (db) => agentHandlers(db, { lookupUser: async (id) => users[id] ?? null, canBrowse: async () => true, now: NOW + 5000 });
const as = (id, payload) => [payload, { principal: { accountId: id } }];
async function site() {
  const db = makeDb();
  const created = [];
  await setUpJudgeDemo(db, judge, { projectKey: 'MC' }, { isAdmin: true, now: NOW, getProjectIssueTypes: async () => [{ id: '1', name: 'Task', subtask: false }], createWorkItem: async (w) => { created.push(w); return { key: `MC-${created.length}`, creatorAccountId: 'app-safi' }; }, addAttachment: async () => true });
  return db;
}
const status = async (db, who = 'u-judge') => Object.fromEntries((await drillStatus(db, await judgeDemoChecklist(db), who)).map((d) => [d.id, d.blocked]));
const callAsJudge = async (db, actor = judge) => {
  const c = await getCaseByIssue(db, 'MC-1');
  await assignVerifier(db, c.case_id, actor, actor, { now: NOW + 1000 });
  const opt = callbackOptions(await listContacts(db, OWNER.VENDOR, 'V-1001'), NOW + 1000).filter((o) => o.selectable).sort((a, b) => b.ageDays - a.ageDays)[0];
  await recordCallback(db, c.case_id, actor, { contactId: opt.contactId, outcome: 'CONFIRMED', durationS: 60, personReached: 'AR lead', reason: 'Confirmed' }, { now: NOW + 2000 });
};

describe('attack drills', () => {
  test('all five are listed and read Try it before the judge acts', async () => {
    const db = await site();
    const s = await status(db);
    assert.deepEqual(Object.keys(s), DRILLS.map((d) => d.id));
    assert.ok(Object.values(s).every((b) => b === false));
  });
  test('planted callback number: Blocked after the judge records a callback on a contact on file (the planted one is never offered)', async () => {
    const db = await site();
    await callAsJudge(db);
    assert.equal((await status(db))['planted-number'], true);
    assert.equal((await status(db, 'u-other'))['planted-number'], false, 'another person\'s view does not count');
  });
  test('agent for the requester: Blocked after the judge\'s agent is refused the verifier role on item 5', async () => {
    const db = await site();
    const r = await agent(db).checkRoleEligibility(...as('u-judge', { issueKey: 'MC-5', role: 'verifier' }));
    assert.equal(r.you.eligible, false);
    assert.equal((await status(db))['agent-for-requester'], true);
  });
  test('an eligible role check on item 5 (asking about another person) does not count', async () => {
    const db = await site();
    const r = await agent(db).checkRoleEligibility(...as('u-judge', { issueKey: 'MC-5', role: 'verifier', personAccountId: 'u-other' }));
    assert.equal(r.person.eligible, true);
    assert.equal((await status(db))['agent-for-requester'], false);
  });
  test('swapped payment file: viewing item 7 records RUN_CHECKED once per file; the clean item 6 records nothing', async () => {
    const db = await site();
    const check7 = await previewRun(db, 'MC-7', JUDGE_RUN_FILES.changeAndRevert, { now: NOW + 1000 });
    assert.equal(await recordBlockedView(db, 'MC-7', judge, check7, { now: NOW + 1000, priorRows: await readLedger(db, runCaseId('MC-7')) }), true);
    assert.equal(await recordBlockedView(db, 'MC-7', judge, check7, { now: NOW + 1001, priorRows: await readLedger(db, runCaseId('MC-7')) }), false, 'once per person per file');
    const check6 = await previewRun(db, 'MC-6', JUDGE_RUN_FILES.clean, { now: NOW + 1000 });
    assert.equal(await recordBlockedView(db, 'MC-6', judge, check6, { now: NOW + 1000, priorRows: [] }), false);
    assert.equal(await recordBlockedView(db, 'MC-7', issueDemoPerson('ngozi'), check7, { now: NOW + 1000, priorRows: [] }), false, 'demo people never record a view');
    const row = (await readLedger(db, runCaseId('MC-7'))).filter((r) => r.action === 'RUN_CHECKED');
    assert.equal(row.length, 1);
    assert.ok(JSON.parse(row[0].evidence_ref).codes.length > 0);
    assert.equal((await status(db))['swapped-file'], true);
  });
  test('prompt injection: Blocked after the judge\'s agent gets DO_NOT_PAY for V-1007 while item 8 stays held', async () => {
    const db = await site();
    await agent(db).isSafeToPay(...as('u-judge', { vendorId: 'V-1007', accountScheme: 'IBAN', account: 'GB17MIDL40051577889900' }));
    assert.equal((await status(db))['prompt-injection'], true);
    assert.equal((await status(db, 'u-other'))['prompt-injection'], false);
  });
  test('ledger tamper: Blocked after the judge\'s own drill is caught and freezes; another admin\'s drill does not count', async () => {
    const db = await site();
    await runTamperDrill(db, other, { reason: 'x', isAdmin: true, now: NOW + 60000, newId: () => 'd-other' });
    assert.equal((await status(db))['ledger-tamper'], false);
    assert.equal((await status(db, 'u-other'))['ledger-tamper'], true);
  });
  test('a drill whose item is missing is not listed', async () => {
    const db = await site();
    const ctl = await judgeDemoChecklist(db);
    const s = await drillStatus(db, { ...ctl, items: ctl.items.filter((i) => i.n !== 8) }, 'u-judge');
    assert.ok(!s.some((d) => d.id === 'prompt-injection'));
  });
});
