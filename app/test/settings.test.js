// Group settings and group roles (review R3; SPEC.md 4.2 test plan; THREAT-MODEL.md B5, backlog #10, F54).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { makeDb, NOW, PEOPLE, GROUPS } from './helpers/db.js';
import { seedAcme, seedEmployee, openAcmeBankChange, verifyCall } from './helpers/fixtures.js';
import { proposeGroupChange, approveGroupChange, cancelGroupChange, currentGroups, requireGroupRole, seedDemoGroups, clearDemoGroups, SETTINGS_LEDGER_ID } from '../src/settings/groups.js';
import { readLedger } from '../src/ledger/read.js';
import { setControl } from '../src/controls/store.js';
import { panelHandlers } from '../src/handlers/panel.js';
import { openCase, approve, getCase, CASE_TYPES, APPROVAL_MEANING } from '../src/cases/service.js';
import { OWNER } from '../src/registry/repo.js';
import { buildHealth } from '../src/health/report.js';
import { proposeImport, approveImport } from '../src/registry/import.js';
import { loadDemoData } from '../src/registry/demo.js';

const HOUR = 3600 * 1000;
const admin = { isAdmin: true, groupExists: async () => true };
const set = async (db, setting, groups, now = NOW) => {
  const { changeId } = await proposeGroupChange(db, PEOPLE.ngozi, { setting, groups, reason: 'setup' }, { ...admin, now });
  await approveGroupChange(db, PEOPLE.amara, changeId, { reason: 'checked', isAdmin: true, now });
};

describe('dual control, delay and floors (B5, #10, F54)', () => {
  test('a change applies only after a second admin approves and the delay passes; every step is ledgered with old and new values', async () => {
    const db = makeDb();
    const { changeId } = await proposeGroupChange(db, PEOPLE.ngozi, { setting: 'approver', groups: 'safi-approvers, finance-leads', reason: 'initial setup' }, { ...admin, now: NOW });
    assert.deepEqual((await currentGroups(db, NOW + 48 * HOUR)).approver, [], 'proposed only: nothing changes');
    await assert.rejects(approveGroupChange(db, PEOPLE.ngozi, changeId, { reason: 'me', isAdmin: true, now: NOW }), { code: 'SAME_PERSON' });
    await assert.rejects(approveGroupChange(db, PEOPLE.amara, changeId, { reason: ' ', isAdmin: true, now: NOW }), { code: 'REASON_REQUIRED' });
    await approveGroupChange(db, PEOPLE.amara, changeId, { reason: 'checked with the CFO', isAdmin: true, now: NOW });
    assert.deepEqual((await currentGroups(db, NOW + 23 * HOUR)).approver, [], 'not before the 24-hour delay');
    assert.deepEqual((await currentGroups(db, NOW + 24 * HOUR)).approver, ['safi-approvers', 'finance-leads']);
    const rows = await readLedger(db, SETTINGS_LEDGER_ID);
    assert.deepEqual(rows.map((r) => r.action).filter((a) => !a.startsWith('INTENT_')), ['SETTINGS_CHANGE_PROPOSED', 'SETTINGS_CHANGE_REFUSED', 'SETTINGS_CHANGE_APPROVED', 'SETTINGS_CHANGE_APPLIED']);
    const applied = rows.at(-1);
    assert.equal(applied.old_value, '[]');
    assert.equal(applied.new_value, '["safi-approvers","finance-leads"]');
  });
  test('non-admins, agents, missing reasons, empty approver or AP lists, unknown groups and a failed group check are refused', async () => {
    const db = makeDb();
    const p = (actor, input, o = admin) => proposeGroupChange(db, actor, { setting: 'approver', groups: 'g', reason: 'r', ...input }, { now: NOW, ...o });
    await assert.rejects(p(PEOPLE.ngozi, {}, { isAdmin: false, groupExists: async () => true }), { code: 'ADMIN_ONLY' });
    await assert.rejects(p({ kind: 'AGENT_FOR', humanAccountId: 'u-ngozi' }, {}), { code: 'ADMIN_ONLY' });
    await assert.rejects(p(PEOPLE.ngozi, { reason: '' }), { code: 'REASON_REQUIRED' });
    await assert.rejects(p(PEOPLE.ngozi, { groups: '' }), { code: 'FLOOR' });
    await assert.rejects(p(PEOPLE.ngozi, { setting: 'ap', groups: ' , ' }), { code: 'FLOOR' });
    await assert.rejects(p(PEOPLE.ngozi, {}, { isAdmin: true, groupExists: async () => false }), { code: 'NO_SUCH_GROUP' });
    await assert.rejects(p(PEOPLE.ngozi, {}, { isAdmin: true, groupExists: async () => { throw new Error('503'); } }), { code: 'GROUP_CHECK_UNAVAILABLE' });
    await assert.rejects(p(PEOPLE.ngozi, {}, { isAdmin: true }), { code: 'GROUP_CHECK_UNAVAILABLE' });
    await assert.rejects(p(PEOPLE.ngozi, { setting: 'nope' }), { code: 'BAD_SETTING' });
    // Optional lists may be emptied.
    await proposeGroupChange(db, PEOPLE.ngozi, { setting: 'team', groups: '', reason: 'no team rule' }, { ...admin, now: NOW });
  });
  test('one pending change per list; any admin can cancel a pending change, even an approved one before it applies', async () => {
    const db = makeDb();
    const { changeId } = await proposeGroupChange(db, PEOPLE.ngozi, { setting: 'ap', groups: 'ap-team', reason: 'r' }, { ...admin, now: NOW });
    await assert.rejects(proposeGroupChange(db, PEOPLE.tunde, { setting: 'ap', groups: 'other', reason: 'r' }, { ...admin, now: NOW }), { code: 'ALREADY_PENDING' });
    await approveGroupChange(db, PEOPLE.amara, changeId, { reason: 'ok', isAdmin: true, now: NOW });
    await cancelGroupChange(db, PEOPLE.kemi, changeId, { reason: 'wrong group', isAdmin: true, now: NOW + HOUR });
    assert.deepEqual((await currentGroups(db, NOW + 48 * HOUR)).ap, []);
  });
});

describe('group roles (SPEC.md 4.2 test plan)', () => {
  const groups = { approver: ['safi-approvers'], ap: ['accounts-payable'], payroll: ['payroll'], team: ['team-ar'] };
  const ctx = (getUserGroups, extra = {}) => ({ groups, getUserGroups, ledgerId: 'case-1', now: NOW, ...extra });
  test('1 to 3: a lookup that throws, returns an HTTP error or an unreadable body: not eligible, one GROUP_LOOKUP_FAILED row', async () => {
    for (const g of [async () => { throw new Error('ECONNRESET'); }, ...[401, 403, 404, 429, 500].map((s) => async () => { throw new Error(`Group lookup failed: ${s}`); }), async () => ({ groups: 'x' })]) {
      const db = makeDb();
      await assert.rejects(requireGroupRole(db, PEOPLE.tunde, 'VERIFIER', ctx(g)), { code: 'GROUP_LOOKUP_FAILED' });
      const rows = await readLedger(db, 'case-1');
      assert.equal(rows.length, 1);
      assert.equal(rows[0].action, 'GROUP_LOOKUP_FAILED');
      assert.equal(rows[0].actor_kind, 'SYSTEM');
    }
  });
  test('4 and 5: in the group is eligible; not in the group is refused; neither writes a lookup-failure row', async () => {
    const db = makeDb();
    assert.ok((await requireGroupRole(db, PEOPLE.tunde, 'VERIFIER', ctx(async () => ['accounts-payable']))).ok);
    await assert.rejects(requireGroupRole(db, PEOPLE.tunde, 'APPROVER', ctx(async () => ['accounts-payable'])), { code: 'NOT_IN_GROUP' });
    assert.equal((await readLedger(db, 'case-1')).length, 0);
  });
  test('6: R4 team rule: sharing a team group with an internal requester is a conflict; a failed requester lookup refuses', async () => {
    const db = makeDb();
    const lookup = (map) => async (id) => { if (map[id] instanceof Error) throw map[id]; return map[id]; };
    const base = { requesterId: 'u-emp', requesterKind: 'HUMAN' };
    await assert.rejects(requireGroupRole(db, PEOPLE.tunde, 'VERIFIER', ctx(lookup({ 'u-tunde': ['accounts-payable', 'team-ar'], 'u-emp': ['team-ar'] }), base)), { code: 'TEAM_CONFLICT' });
    await assert.rejects(requireGroupRole(db, PEOPLE.tunde, 'VERIFIER', ctx(lookup({ 'u-tunde': ['accounts-payable'], 'u-emp': new Error('500') }), base)), { code: 'GROUP_LOOKUP_FAILED' });
    assert.ok((await requireGroupRole(db, PEOPLE.tunde, 'VERIFIER', ctx(lookup({ 'u-tunde': ['accounts-payable'], 'u-emp': ['team-hr'] }), base))).ok);
    assert.ok((await requireGroupRole(db, PEOPLE.tunde, 'VERIFIER', ctx(lookup({ 'u-tunde': ['accounts-payable', 'team-ar'] }), { requesterId: 'cust-acme', requesterKind: 'EXTERNAL_CUSTOMER' }))).ok, 'a supplier requester has no team');
  });
  test('7: payroll cases also need a payroll group; a failed lookup refuses', async () => {
    const db = makeDb();
    const p = { caseType: 'PAYROLL_BANK_CHANGE' };
    await assert.rejects(requireGroupRole(db, PEOPLE.tunde, 'VERIFIER', ctx(async () => ['accounts-payable'], p)), { code: 'NOT_IN_GROUP' });
    assert.ok((await requireGroupRole(db, PEOPLE.tunde, 'VERIFIER', ctx(async () => ['accounts-payable', 'payroll'], p))).ok);
    await assert.rejects(requireGroupRole(db, PEOPLE.tunde, 'VERIFIER', ctx(async () => { throw new Error('x'); }, p)), { code: 'GROUP_LOOKUP_FAILED' });
    await assert.rejects(requireGroupRole(db, PEOPLE.tunde, 'VERIFIER', ctx(async () => ['accounts-payable'], { ...p, groups: { ...groups, payroll: [] } })), { code: 'NO_GROUP_SET' });
  });
  test('8: the lookup-failure ledger write itself fails: still not eligible', async () => {
    const db = makeDb();
    const exec = db.exec.bind(db);
    db.exec = async (sql, params) => { if (/INSERT INTO ledger/i.test(sql)) throw new Error('ledger down'); return exec(sql, params); };
    await assert.rejects(requireGroupRole(db, PEOPLE.tunde, 'VERIFIER', ctx(async () => { throw new Error('x'); })), { code: 'GROUP_LOOKUP_FAILED' });
  });
  test('no groups set: every role is refused (fail closed)', async () => {
    const db = makeDb();
    for (const role of ['VERIFIER', 'APPROVER', 'REJECT', 'FRAUD_REVIEW', 'RUN_APPROVE', 'RUN_RELEASE']) {
      await assert.rejects(requireGroupRole(db, PEOPLE.tunde, role, { getUserGroups: async () => ['anything'], now: NOW }), { code: 'NO_GROUP_SET' }, role);
    }
  });
  test('9: the panel resolvers refuse a person outside the group, and nothing changes', async () => {
    const db = makeDb();
    const { oldContactId } = await seedAcme(db);
    const c = await openAcmeBankChange(db);
    await verifyCall(db, c.case_id, PEOPLE.tunde, { contactId: oldContactId, outcome: 'CONFIRMED', durationS: 60, personReached: 'Jo', reason: 'ok' }, { now: NOW + 1 });
    const lookupUser = async (id) => ({ accountType: 'atlassian', displayName: id });
    const panel = (accountId) => ({ context: { accountId, extension: { type: 'jira:issuePanel', issue: { key: 'AP-1' } } } });
    const outsider = panelHandlers(db, { lookupUser, groups: GROUPS.groups, getUserGroups: async () => ['jira-users'], now: NOW + 2 });
    const ok = { reconfirm: true, meaning: APPROVAL_MEANING, reason: 'x' };
    await assert.rejects(outsider.approve({ ...panel('u-amara'), payload: ok }), { code: 'NOT_IN_GROUP' });
    await assert.rejects(outsider.reject({ ...panel('u-amara'), payload: { reason: 'x' } }), { code: 'NOT_IN_GROUP' });
    const failing = panelHandlers(db, { lookupUser, groups: GROUPS.groups, getUserGroups: async () => { throw new Error('429'); }, now: NOW + 2 });
    await assert.rejects(failing.approve({ ...panel('u-amara'), payload: ok }), { code: 'GROUP_LOOKUP_FAILED' });
    assert.equal((await db.query('SELECT COUNT(*) AS n FROM approvals WHERE case_id = ?', [c.case_id]))[0].n, 0);
    assert.equal((await getCase(db, c.case_id)).state, 'AWAITING_APPROVAL');
    const member = panelHandlers(db, { lookupUser, ...GROUPS, now: NOW + 3 });
    await member.approve({ ...panel('u-amara'), payload: ok });
    assert.equal((await db.query('SELECT COUNT(*) AS n FROM approvals WHERE case_id = ?', [c.case_id]))[0].n, 1);
  });
  test('10: no file under src/ calls /rest/api/3/group/member', () => {
    const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
    const hits = walk(new URL('../src', import.meta.url).pathname).filter((f) => /group\/member/.test(readFileSync(f, 'utf8')));
    assert.deepEqual(hits, []);
  });
});

describe('demo mode seeds the groups so the judge path works', () => {
  test('seeded only in demo mode and never over real groups; a failed lookup refuses; cleared when a real import applies', async () => {
    const db = makeDb();
    assert.equal(await seedDemoGroups(db, PEOPLE.ngozi, { getUserGroups: async () => ['x'], now: NOW }), null, 'demo mode off: nothing seeded');
    await loadDemoData(db, PEOPLE.ngozi, { now: NOW, isAdmin: true });
    await assert.rejects(seedDemoGroups(db, PEOPLE.ngozi, { getUserGroups: async () => { throw new Error('x'); }, now: NOW }), { code: 'GROUP_LOOKUP_FAILED' });
    const seeded = await seedDemoGroups(db, PEOPLE.ngozi, { getUserGroups: async () => ['site-admins', 'jira-servicemanagement-users-x'], now: NOW });
    assert.deepEqual(seeded.approver, ['jira-servicemanagement-users-x']);
    assert.equal((await currentGroups(db, NOW)).seededForDemo, true);
    const HEADER = 'vendor_id,legal_name,country,status,account_scheme,account,bank_code,account_verified_on,phone,phone_on_file_since,email,email_on_file_since,source';
    const { importId } = await proposeImport(db, PEOPLE.ngozi, { text: `${HEADER}\nV-77,Real Co,GB,active,IBAN,GB82WEST12345698765432,,2025-01-10,+44 20 7946 0077,2025-01-10,ap@real.example,2025-06-01,Contract` }, { now: NOW, isAdmin: true });
    await approveImport(db, PEOPLE.amara, importId, { now: NOW, isAdmin: true, reason: 'checked' });
    const after = await currentGroups(db, NOW);
    assert.deepEqual([after.approver, after.ap, after.payroll, after.seededForDemo], [[], [], [], false]);
    assert.ok((await readLedger(db, SETTINGS_LEDGER_ID)).some((r) => r.action === 'SETTINGS_DEMO_GROUPS_CLEARED'));
  });
  test('real groups set through dual control are not replaced by seeding, and not cleared when demo mode ends', async () => {
    const db = makeDb();
    await set(db, 'approver', 'safi-approvers');
    await currentGroups(db, NOW + 25 * HOUR);
    await setControl(db, 'demo_mode', 'ON', NOW);
    await seedDemoGroups(db, PEOPLE.ngozi, { getUserGroups: async () => ['other'], now: NOW + 25 * HOUR });
    assert.deepEqual((await currentGroups(db, NOW + 25 * HOUR)).approver, ['safi-approvers']);
    assert.equal(await clearDemoGroups(db, NOW + 26 * HOUR), false);
  });
});

test('health: missing approver or AP groups is a FAIL that says nothing can be released', () => {
  const base = { now: NOW, hashKey: { ok: true, version: 1 }, migrations: { ok: true, expected: 1, present: 1, missing: [], extra: [], note: '' }, ledgerCheck: { ok: true, at: NOW, message: 'ok' }, frozen: false, openAlarms: 0, overdueRecoveries: 0, scopeProbes: [], validatorLastSeen: null, agentLastSeen: null, demo: { on: false, available: false } };
  const r = buildHealth({ ...base, groups: { approver: [], ap: ['ap'], payroll: [], team: [] }, pendingSettings: 0 });
  const g = r.checks.find((c) => c.key === 'groups');
  assert.equal(g.status, 'FAIL');
  assert.match(g.whileNotOk, /no change can be released/);
  assert.equal(buildHealth({ ...base, groups: { approver: ['a'], ap: ['b'], payroll: ['c'], team: [] }, pendingSettings: 1 }).checks.find((c) => c.key === 'settings_pending').status, 'WARN');
});

describe('every resolver that moves a gate checks the group', () => {
  const lookupUser = async (id) => ({ accountType: 'atlassian', displayName: id });
  const panel = (accountId, key = 'AP-1') => ({ context: { accountId, extension: { type: 'jira:issuePanel', issue: { key } } } });
  const screen = (accountId) => ({ context: { accountId, moduleKey: 'safi-callback-screen', extension: { type: 'jira:globalPage' } } });
  test('assign verifier: the candidate must be in an AP group', async () => {
    const db = makeDb();
    await seedAcme(db);
    const c = await openAcmeBankChange(db);
    const h = panelHandlers(db, { lookupUser, groups: GROUPS.groups, getUserGroups: async () => ['safi-approvers'], now: NOW });
    await assert.rejects(h.assignVerifier({ ...panel('u-tunde'), payload: { caseId: c.case_id } }), { code: 'NOT_IN_GROUP' });
    assert.equal((await db.query("SELECT COUNT(*) AS n FROM case_roles WHERE case_id = ? AND role = 'VERIFIER'", [c.case_id]))[0].n, 0);
  });
  test('callback screen: a verifier removed from the AP group can no longer reveal or record', async () => {
    const { callbackHandlers } = await import('../src/handlers/callback.js');
    const db = makeDb();
    const { oldContactId } = await seedAcme(db);
    const c = await openAcmeBankChange(db);
    await panelHandlers(db, { lookupUser, ...GROUPS, now: NOW }).assignVerifier({ ...panel('u-tunde'), payload: { caseId: c.case_id } });
    const cb = callbackHandlers(db, { lookupUser, canBrowse: async () => true, groups: GROUPS.groups, getUserGroups: async () => ['jira-users'], now: NOW });
    await assert.rejects(cb.revealContact({ ...screen('u-tunde'), payload: { caseId: c.case_id, contactId: oldContactId } }), { code: 'NOT_IN_GROUP' });
    await assert.rejects(cb.recordCallback({ ...screen('u-tunde'), payload: { caseId: c.case_id, contactId: oldContactId, outcome: 'CONFIRMED', reason: 'x' } }), { code: 'NOT_IN_GROUP' });
    assert.ok(!(await readLedger(db, c.case_id)).some((r) => r.action === 'CONTACT_REVEALED' || r.action === 'CALLBACK_RECORDED'));
  });
  test('payment runs: approve and release need an approver group', async () => {
    const db = makeDb();
    const file = { text: 'payment_id,vendor_id,payee_name,account_scheme,account,bank_code,amount,currency,value_date\nP-1,V-1001,Acme,IBAN,GB82WEST12345698765432,,10.00,GBP,2026-11-20' };
    const h = panelHandlers(db, { lookupUser, groups: GROUPS.groups, getUserGroups: async () => ['accounts-payable'], getRunFile: async () => ({ issueType: 'Payment run', labels: [], creatorAccountId: 'u-hr', file }), now: NOW });
    await assert.rejects(h.approveRun(panel('u-amara', 'PAY-1')), { code: 'NOT_IN_GROUP' });
    await assert.rejects(h.releaseRun(panel('u-amara', 'PAY-1')), { code: 'NOT_IN_GROUP' });
    assert.ok(!(await readLedger(db, 'run:PAY-1')).some((r) => r.action === 'RUN_APPROVED' || r.action === 'RUN_RELEASED'));
  });
});

test('fraud review: clearing a fraud hold needs an approver group', async () => {
  const db = makeDb();
  await seedAcme(db);
  const c = await openAcmeBankChange(db);
  const lookupUser = async (id) => ({ accountType: 'atlassian', displayName: id });
  const panel = (accountId) => ({ context: { accountId, extension: { type: 'jira:issuePanel', issue: { key: 'AP-1' } } } });
  await panelHandlers(db, { lookupUser, ...GROUPS, now: NOW }).reject({ ...panel('u-tunde'), payload: { reason: 'Supplier says they never asked', fraudSuspected: true } });
  const outsider = panelHandlers(db, { lookupUser, groups: GROUPS.groups, getUserGroups: async () => ['accounts-payable'], now: NOW + 1 });
  await assert.rejects(outsider.approveFraudReview({ ...panel('u-amara'), payload: { reason: 'checked', meaning: 'x' } }), { code: 'NOT_IN_GROUP' });
  assert.ok(!(await readLedger(db, c.case_id)).some((r) => r.action === 'FRAUD_REVIEW_APPROVED'));
});
