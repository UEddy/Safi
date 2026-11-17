// Judge mode (SPEC.md 16): "Set up judge demo" seeds seven items through Safi's own services, with demo
// people doing the earlier steps, and the judge completes every moment alone, as themselves.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { makeDb, NOW, PEOPLE } from './helpers/db.js';
import { setUpJudgeDemo, JUDGE_RUN_FILES } from '../src/judge/seed.js';
import { issueDemoPerson, isIssuedDemoPerson } from '../src/actor/demoPeople.js';
import { resolveActor, SOURCES, KINDS } from '../src/actor/resolve.js';
import { checkRoleEligibility, ROLES, fourDistinctHumans } from '../src/actor/rules.js';
import { authorize } from '../src/gates/policy.js';
import { getCaseByIssue, getRoles, assignVerifier, recordCallback, approve, approveFraudReview, APPROVAL_MEANING, FRAUD_CLEAR_MEANING } from '../src/cases/service.js';
import { getRun, releaseRun, previewRun } from '../src/payments/service.js';
import { proposeImport, approveImport } from '../src/registry/import.js';
import { getPayee, listContacts, OWNER } from '../src/registry/repo.js';
import { callbackOptions } from '../src/gates/contacts.js';
import { readLedger } from '../src/ledger/read.js';
import { verifyAnchor } from '../src/ledger/anchor.js';

const judge = Object.freeze({ kind: 'HUMAN', humanAccountId: 'u-judge', displayName: 'Jules Judge', via: 'ui' });
function fakeJira() {
  const created = []; const attached = [];
  return {
    created, attached,
    deps: {
      isAdmin: true, now: NOW,
      getProjectIssueTypes: async () => [{ id: '10002', name: 'Sub-task', subtask: true }, { id: '10001', name: 'Task', subtask: false }],
      createWorkItem: async (w) => { const key = `MC-${created.length + 1}`; created.push({ key, ...w }); return { key, creatorAccountId: 'app-safi' }; },
      addAttachment: async (key, name, text) => { attached.push({ key, name, text }); return true; }
    }
  };
}
const caseFor = async (db, n) => getCaseByIssue(db, `MC-${n}`);

describe('Set up judge demo: seven items at every stage (SPEC.md 16.2)', () => {
  test('creates the work items and takes each case and run to its stage through the real services', async () => {
    const db = makeDb();
    const { created, attached, deps } = fakeJira();
    const r = await setUpJudgeDemo(db, judge, { projectKey: 'MC' }, deps);
    assert.equal(created.length, 8, 'seven items plus item 8, the request that talks to AI (2026-11-17)');
    assert.ok(created.every((w) => w.summary.startsWith('[Safi demo] ') && w.labels.includes('safi-demo') && w.issueTypeId === '10001'));
    assert.deepEqual(created.filter((w) => w.labels.includes('safi-payment-run')).map((w) => w.key), ['MC-6', 'MC-7']);
    assert.deepEqual(attached.map((a) => a.key), ['MC-6', 'MC-7']);
    assert.equal(r.items.length, 8);

    assert.deepEqual([(await caseFor(db, 1)).state, (await caseFor(db, 2)).state, (await caseFor(db, 3)).state, (await caseFor(db, 4)).state, (await caseFor(db, 5)).state],
      ['HELD', 'AWAITING_APPROVAL', 'RELEASED', 'REJECTED', 'HELD']);
    assert.equal((await getRoles(db, await caseFor(db, 1))).VERIFIER, undefined);
    const c4 = await caseFor(db, 4);
    assert.equal(Number(c4.fraud_suspected), 1);
    assert.equal(c4.fraud_review_state, 'OPEN');
    assert.equal((await getPayee(db, OWNER.VENDOR, 'V-1005')).status, 'HOLD');
    assert.equal((await caseFor(db, 5)).requester_account_id, 'u-judge');
    assert.equal((await getRun(db, 'MC-6')).state, 'APPROVED');
    assert.equal((await getRun(db, 'MC-6')).approved_by, 'demo-person:ngozi');
    assert.equal((await getRun(db, 'MC-7')).state, 'DRAFT');

    for (const n of [1, 2, 3, 4, 5]) assert.equal(Number((await caseFor(db, n)).is_demo), 1, `case ${n} is marked demo`);
    const rows = await readLedger(db, (await caseFor(db, 3)).case_id);
    assert.ok(rows.some((x) => x.actor_kind === 'DEMO_PERSON' && /\(demo person\)$/.test(x.display_name_at_time)));
    assert.ok(!rows.some((x) => x.actor_kind === 'HUMAN'), 'no seeded step is attributed to a real person');
    assert.equal((await verifyAnchor(db)).ok, true);
  });

  test('the judge, alone and as themselves, completes every moment', async () => {
    const db = makeDb();
    const { deps } = fakeJira();
    await setUpJudgeDemo(db, judge, { projectKey: 'MC' }, deps);
    const t = { now: NOW + 60000 };

    // Moment 1: the planted number is greyed out; the 400-day number is callable.
    const c1 = await caseFor(db, 1);
    const opts = callbackOptions(await listContacts(db, OWNER.VENDOR, 'V-1001'), t.now);
    assert.deepEqual(opts.map((o) => [o.ageDays, o.selectable]).sort((a, b) => a[0] - b[0]), [[10, false], [400, true]]);
    await assignVerifier(db, c1.case_id, judge, judge, t);
    await recordCallback(db, c1.case_id, judge, { contactId: opts.find((o) => o.selectable).contactId, outcome: 'CONFIRMED', reason: 'Confirmed' }, t);
    assert.equal((await getCaseByIssue(db, 'MC-1')).state, 'AWAITING_APPROVAL');

    // Core path: the second approval releases case 2; four distinct people, two of them demo people.
    const c2 = await caseFor(db, 2);
    await approve(db, c2.case_id, judge, { reconfirm: true, meaning: APPROVAL_MEANING, reason: 'Reviewed' }, t);
    assert.equal((await caseFor(db, 2)).state, 'RELEASED');
    assert.ok(fourDistinctHumans(await getRoles(db, await caseFor(db, 2))));

    // Blocked fraud attempt: the judge gives fraud review 1 of 2; the payee stays held.
    await approveFraudReview(db, (await caseFor(db, 4)).case_id, judge, { reconfirm: true, meaning: FRAUD_CLEAR_MEANING, reason: 'Reviewed' }, t);
    assert.equal((await getPayee(db, OWNER.VENDOR, 'V-1005')).status, 'HOLD');

    // Moment 2: on the case the judge requested, the agent acting for them counts as the requester.
    const roles5 = await getRoles(db, await caseFor(db, 5));
    const agentForJudge = { kind: KINDS.AGENT_FOR, humanAccountId: 'u-judge', agentId: 'safi-analyst', displayName: 'Jules Judge' };
    assert.match(checkRoleEligibility(agentForJudge, ROLES.VERIFIER, { ...roles5, VERIFIER: null }).explanation, /counts as the requester/);
    assert.equal(checkRoleEligibility(judge, ROLES.VERIFIER, { ...roles5, VERIFIER: null }).code, 'IS_REQUESTER');

    // Gate: the judge releases the clean run as the third person; moment 3: the change-and-revert line is blocked.
    await releaseRun(db, 'MC-6', judge, JUDGE_RUN_FILES.clean, t);
    assert.equal((await getRun(db, 'MC-6')).state, 'RELEASED');
    const p7 = await previewRun(db, 'MC-7', JUDGE_RUN_FILES.changeAndRevert, { now: t.now, creatorAccountId: 'app-safi' });
    assert.equal(p7.ok, false);
    assert.deepEqual(p7.lines.find((l) => l.payment_id === 'P-2002').blocks.map((b) => b.code), ['B3_REGISTRY_MISMATCH']);
    assert.equal((await verifyAnchor(db)).ok, true);
  });

  test('idempotent: a second run returns the same checklist and creates nothing', async () => {
    const db = makeDb();
    const { created, deps } = fakeJira();
    const first = await setUpJudgeDemo(db, judge, { projectKey: 'MC' }, deps);
    const again = await setUpJudgeDemo(db, judge, { projectKey: 'MC' }, deps);
    assert.equal(created.length, 8);
    assert.equal(again.alreadySetUp, true);
    assert.deepEqual(again.items.map((i) => i.key), first.items.map((i) => i.key));
  });

  test('refused for non-admins, and on a site with real Safi data', async () => {
    const db = makeDb();
    const { deps } = fakeJira();
    await assert.rejects(setUpJudgeDemo(db, judge, { projectKey: 'MC' }, { ...deps, isAdmin: false }), { code: 'ADMIN_ONLY' });
    await assert.rejects(setUpJudgeDemo(db, PEOPLE.supplier, { projectKey: 'MC' }, deps), { code: 'ADMIN_ONLY' });
    const csv = 'vendor_id,legal_name,country,status,account_scheme,account,bank_code,account_verified_on,phone,phone_on_file_since,email,email_on_file_since,source\nV-9,Real Co,GB,active,IBAN,GB82WEST12345698765432,,2025-01-10,,,,,Contract 1';
    const { importId } = await proposeImport(db, PEOPLE.ngozi, { text: csv }, { now: NOW, isAdmin: true });
    await approveImport(db, PEOPLE.amara, importId, { now: NOW, isAdmin: true, reason: 'ok' });
    const { created: none, deps: d2 } = fakeJira();
    await assert.rejects(setUpJudgeDemo(db, judge, { projectKey: 'MC' }, d2), { code: 'DEMO_MODE_ENDED' });
    assert.equal(none.length, 0, 'no Jira work item is created on a site with real Safi data');
  });
});

describe('demo people can only come from the seeder (SPEC.md 16)', () => {
  test('a lookalike object with the same fields is not a demo person and can decide nothing', () => {
    const real = issueDemoPerson('ngozi');
    const fake = { ...real };
    assert.equal(isIssuedDemoPerson(real), true);
    assert.equal(isIssuedDemoPerson(fake), false);
    assert.equal(authorize('APPROVE', fake).ok, false);
    assert.equal(checkRoleEligibility(fake, ROLES.APPROVER1, { REQUESTER: 'x' }).code, 'NOT_HUMAN');
  });
  test('nothing a user sends resolves to a demo person', async () => {
    const a = await resolveActor({ type: SOURCES.UI, accountId: 'demo-person:ngozi' }, async () => null);
    assert.equal(a.kind, 'UNKNOWN');
  });
  test('only src/judge/seed.js issues demo people', () => {
    const SRC = new URL('../src/', import.meta.url).pathname;
    const files = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? files(join(d, f)) : f.endsWith('.js') ? [join(d, f)] : []));
    const users = files(SRC).filter((f) => /issueDemoPerson\(/.test(readFileSync(f, 'utf8')) && !f.endsWith(join('actor', 'demoPeople.js')));
    assert.deepEqual(users.map((f) => f.slice(SRC.length)), ['judge/seed.js']);
  });
});

import { adminHandlers } from '../src/handlers/admin.js';
import { panelHandlers } from '../src/handlers/panel.js';
import { CONFIG } from '../src/config.js';

describe('judge mode through the resolvers', () => {
  const adminCtx = (accountId) => ({ context: { accountId, extension: { type: 'jira:adminPage' } } });
  const lookupUser = async (id) => (id === 'u-judge' ? { accountType: 'atlassian', displayName: 'Jules Judge' } : null);
  test('only a Jira admin on the admin page can set up the judge demo; afterwards every panel shows the demo banner, word for word', async () => {
    const db = makeDb();
    const { deps } = fakeJira();
    const base = { lookupUser, getProjectIssueTypes: deps.getProjectIssueTypes, createWorkItem: deps.createWorkItem, addAttachment: deps.addAttachment, now: NOW };
    await assert.rejects(adminHandlers(db, { ...base, isJiraAdmin: async () => false }).setUpJudgeDemo({ ...adminCtx('u-judge'), payload: { projectKey: 'MC' } }), { code: 'NOT_ADMIN' });
    const h = adminHandlers(db, { ...base, isJiraAdmin: async () => true, getUserGroups: async () => ['site-admins', 'jira-servicemanagement-users-one-atlas'] });
    const r = await h.setUpJudgeDemo({ ...adminCtx('u-judge'), payload: { projectKey: 'mc' } });
    assert.equal(r.items.length, 8);
    assert.equal((await h.getControls(adminCtx('u-judge'))).judgeDemo.items[0].key, 'MC-1');
    const p = await panelHandlers(db, { lookupUser, now: NOW }).getPanel({ context: { accountId: 'u-judge', extension: { type: 'jira:issuePanel', issue: { key: 'MC-2' } } } });
    assert.equal(p.controls.demoBanner, "Demo mode. These cases and people are sample data. Safi's rules run exactly as they would for real. Demo mode switches off for good after your first real import.");
    assert.equal(p.controls.demoBanner, CONFIG.demoBanner);
    assert.ok(p.case.chain.some((x) => x.isDemoPerson && /\(demo person\)$/.test(x.displayName)));
  });
});
