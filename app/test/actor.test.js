import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveActor, KINDS, SOURCES, accountableHuman, describeActor } from '../src/actor/resolve.js';
import { checkRoleEligibility, fourDistinctHumans, ROLES, ELIGIBILITY } from '../src/actor/rules.js';

const users = {
  'u-ngozi': { accountType: 'atlassian', displayName: 'Ngozi Adeyemi' },
  'u-tunde': { accountType: 'atlassian', displayName: 'Tunde Bello' },
  'cust-acme': { accountType: 'customer', displayName: 'Acme AR' },
  'app-agent': { accountType: 'app', appType: 'agent', displayName: 'Remote agent' },
  'app-service': { accountType: 'app', appType: 'service', displayName: 'Automation for Jira' },
  'app-odd': { accountType: 'app', appType: 'unknown', displayName: 'Odd app' }
};
const lookup = async (id) => users[id] ?? null;
const failingLookup = async () => { throw new Error('network'); };

test('4.1 UI resolver: atlassian account resolves to HUMAN', async () => {
  const a = await resolveActor({ type: SOURCES.UI, accountId: 'u-ngozi' }, lookup);
  assert.equal(a.kind, KINDS.HUMAN);
  assert.equal(a.humanAccountId, 'u-ngozi');
  assert.equal(a.displayName, 'Ngozi Adeyemi');
});

test('4.1 UI resolver: customer resolves to EXTERNAL_CUSTOMER, unknown user to UNKNOWN', async () => {
  assert.equal((await resolveActor({ type: SOURCES.UI, accountId: 'cust-acme' }, lookup)).kind, KINDS.EXTERNAL_CUSTOMER);
  assert.equal((await resolveActor({ type: SOURCES.UI, accountId: 'nobody' }, lookup)).kind, KINDS.UNKNOWN);
});

test('4.1 Rovo action and MCP: AGENT_FOR the invoking human (R1)', async () => {
  // Eddy, 2026-11-16: only Safi's own action is named Safi Analyst; an MCP call names how it arrived.
  for (const [type, label] of [[SOURCES.ACTION, 'a Rovo agent using Safi\'s actions, for Ngozi Adeyemi'], [SOURCES.MCP, 'an AI agent over MCP, for Ngozi Adeyemi']]) {
    const a = await resolveActor({ type, accountId: 'u-ngozi' }, lookup);
    assert.equal(a.kind, KINDS.AGENT_FOR);
    assert.equal(accountableHuman(a), 'u-ngozi');
    assert.equal(describeActor(a), label);
  }
});

test('4.1 action without a resolvable human is a bare AGENT with no accountable human', async () => {
  const a = await resolveActor({ type: SOURCES.ACTION, accountId: null }, lookup);
  assert.equal(a.kind, KINDS.AGENT);
  assert.equal(accountableHuman(a), null);
});

test('4.1 Jira event: atlassian, agent app, service app, customer, unknown appType', async () => {
  const kind = async (id) => (await resolveActor({ type: SOURCES.EVENT, accountId: id }, lookup)).kind;
  assert.equal(await kind('u-tunde'), KINDS.HUMAN);
  assert.equal(await kind('app-agent'), KINDS.AGENT);
  assert.equal(await kind('app-service'), KINDS.SYSTEM);
  assert.equal(await kind('cust-acme'), KINDS.EXTERNAL_CUSTOMER);
  assert.equal(await kind('app-odd'), KINDS.UNKNOWN);
  assert.equal(await kind(undefined), KINDS.UNKNOWN);
});

test('4.1 JSM reporter: customer is EXTERNAL_CUSTOMER (F15), employee is HUMAN', async () => {
  assert.equal((await resolveActor({ type: SOURCES.JSM_REPORTER, accountId: 'cust-acme' }, lookup)).kind, KINDS.EXTERNAL_CUSTOMER);
  assert.equal((await resolveActor({ type: SOURCES.JSM_REPORTER, accountId: 'u-tunde' }, lookup)).kind, KINDS.HUMAN);
});

test('lookup failure fails closed to UNKNOWN, never HUMAN', async () => {
  assert.equal((await resolveActor({ type: SOURCES.UI, accountId: 'u-ngozi' }, failingLookup)).kind, KINDS.UNKNOWN);
  assert.equal((await resolveActor({ type: SOURCES.ACTION, accountId: 'u-ngozi' }, failingLookup)).kind, KINDS.AGENT);
});

test('only the system source resolves to Safi SYSTEM', async () => {
  assert.equal((await resolveActor({ type: SOURCES.SYSTEM }, lookup)).kind, KINDS.SYSTEM);
  assert.equal((await resolveActor({ type: 'made-up', accountId: 'u-ngozi' }, lookup)).kind, KINDS.UNKNOWN);
});

const H = (id) => ({ kind: KINDS.HUMAN, humanAccountId: id, via: 'ui' });
const roles = { REQUESTER: 'u-req', VERIFIER: null, APPROVER1: null, APPROVER2: null, CONFLICTED: [] };

test('R1: AGENT_FOR(requester) counts as the requester and cannot verify (F29)', () => {
  const r = checkRoleEligibility({ kind: KINDS.AGENT_FOR, humanAccountId: 'u-req', displayName: 'Req' }, ROLES.VERIFIER, roles);
  assert.equal(r.ok, false);
  assert.equal(r.code, ELIGIBILITY.AGENT_CANNOT_ACT);
  assert.match(r.explanation, /counts as the requester/);
});

test('R1: AGENT_FOR(any other human) still cannot hold a deciding role', () => {
  for (const role of [ROLES.VERIFIER, ROLES.APPROVER1, ROLES.APPROVER2]) {
    assert.equal(checkRoleEligibility({ kind: KINDS.AGENT_FOR, humanAccountId: 'u-other' }, role, roles).code, ELIGIBILITY.AGENT_CANNOT_ACT);
  }
});

test('R2: AGENT, SYSTEM, EXTERNAL_CUSTOMER and UNKNOWN never hold verifier or approver roles', () => {
  for (const kind of [KINDS.AGENT, KINDS.SYSTEM, KINDS.EXTERNAL_CUSTOMER, KINDS.UNKNOWN]) {
    for (const role of [ROLES.VERIFIER, ROLES.APPROVER1, ROLES.APPROVER2]) {
      const r = checkRoleEligibility({ kind, humanAccountId: kind === KINDS.EXTERNAL_CUSTOMER ? 'cust-x' : null }, role, roles);
      assert.equal(r.ok, false, `${kind} as ${role}`);
      assert.equal(r.code, ELIGIBILITY.NOT_HUMAN);
    }
  }
});

test('R3: requester cannot verify or approve (F17, F19)', () => {
  assert.equal(checkRoleEligibility(H('u-req'), ROLES.VERIFIER, roles).code, ELIGIBILITY.IS_REQUESTER);
  assert.equal(checkRoleEligibility(H('u-req'), ROLES.APPROVER1, roles).code, ELIGIBILITY.IS_REQUESTER);
});

test('R3: verifier cannot approve; one person cannot take both approvals (F18)', () => {
  const r = { ...roles, VERIFIER: 'u-ver', APPROVER1: 'u-a1' };
  assert.equal(checkRoleEligibility(H('u-ver'), ROLES.APPROVER2, r).code, ELIGIBILITY.IS_VERIFIER);
  assert.equal(checkRoleEligibility(H('u-a1'), ROLES.APPROVER2, r).code, ELIGIBILITY.IS_OTHER_APPROVER);
  assert.equal(checkRoleEligibility(H('u-a2'), ROLES.APPROVER2, r).ok, true);
});

test('R3: an approver cannot become the verifier; a taken role cannot be taken over', () => {
  assert.equal(checkRoleEligibility(H('u-a1'), ROLES.VERIFIER, { ...roles, APPROVER1: 'u-a1' }).code, ELIGIBILITY.IS_OTHER_APPROVER);
  assert.equal(checkRoleEligibility(H('u-x'), ROLES.VERIFIER, { ...roles, VERIFIER: 'u-ver' }).code, ELIGIBILITY.ROLE_TAKEN);
});

test('R3 payroll: the filer of someone else\'s change is conflicted', () => {
  assert.equal(checkRoleEligibility(H('u-filer'), ROLES.VERIFIER, { ...roles, CONFLICTED: ['u-filer'] }).code, ELIGIBILITY.CONFLICTED);
});

test('R3: four distinct humans', () => {
  assert.equal(fourDistinctHumans({ REQUESTER: 'a', VERIFIER: 'b', APPROVER1: 'c', APPROVER2: 'd' }), true);
  assert.equal(fourDistinctHumans({ REQUESTER: 'a', VERIFIER: 'b', APPROVER1: 'c', APPROVER2: 'c' }), false);
  assert.equal(fourDistinctHumans({ REQUESTER: 'a', VERIFIER: 'b', APPROVER1: 'c', APPROVER2: null }), false);
  assert.equal(fourDistinctHumans({ REQUESTER: 'a', VERIFIER: 'b', APPROVER1: 'c', APPROVER2: 'd', CONFLICTED: ['d'] }), false);
});
