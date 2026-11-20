// Eddy, 2026-11-16: a ledger entry names the actual caller. Calls through Safi's rovo:mcp tools (a Rovo Studio
// agent or an external MCP client) are "an AI agent over MCP, for <person>"; only Safi's own agent is ever
// named Safi Analyst. The docs don't confirm a caller field (moduleKey) on MCP invocations, so the route is
// static: the MCP tools have their own action keys and functions (manifest.yml, src/agent.js).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { makeDb, NOW, PEOPLE } from './helpers/db.js';
import { loadDemoData } from '../src/registry/demo.js';
import { agentHandlers } from '../src/agent/handlers.js';
import { readLedger } from '../src/ledger/read.js';
import { resolveActor, describeActor, SOURCES, KINDS, SAFI_AGENT_ID, MCP_AGENT_ID, ACTION_AGENT_ID } from '../src/actor/resolve.js';

const manifest = parse(readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8'));
const agentSrc = readFileSync(new URL('../src/agent.js', import.meta.url), 'utf8');
const users = { 'u-eddy': { accountType: 'atlassian', displayName: 'Eddy Hamez' } };
const lookupUser = async (id) => users[id] ?? null;
const ask = [{ vendorId: 'V-1003', accountScheme: 'US_ABA', account: '000987654321', bankCode: '021000021', amount: 'USD 880.00' }, { principal: { accountId: 'u-eddy' } }];

const setup = async (via) => {
  const db = makeDb();
  await loadDemoData(db, PEOPLE.ngozi, { now: NOW, isAdmin: true });
  return { db, h: agentHandlers(db, { lookupUser, canBrowse: async () => true, now: NOW, via }) };
};

describe('who the ledger says asked', () => {
  test('an MCP call is ledgered and answered as "an AI agent over MCP, for <person>", never Safi Analyst', async () => {
    const { db, h } = await setup(SOURCES.MCP);
    const r = await h.isSafeToPay(...ask);
    assert.equal(r.decision, 'DO_NOT_PAY');
    assert.equal(r.askedBy, 'an AI agent over MCP, for Eddy Hamez');
    const row = (await readLedger(db, 'vendor:V-1003')).find((x) => x.action === 'SAFE_TO_PAY_CHECKED');
    assert.equal(row.actor_kind, KINDS.AGENT_FOR, 'it still counts as the person it acts for');
    assert.equal(row.human_account_id, 'u-eddy');
    assert.equal(row.agent_id, MCP_AGENT_ID);
    assert.equal(describeActor({ kind: row.actor_kind, humanAccountId: row.human_account_id, agentId: row.agent_id, displayName: row.display_name_at_time }), 'an AI agent over MCP, for Eddy Hamez');
    assert.doesNotMatch(JSON.stringify(r), /Safi Analyst/);
  });
  test('a call through the four actions is ledgered as "a Rovo agent using Safi\'s actions, for <person>" (any agent can attach them)', async () => {
    const { db, h } = await setup(SOURCES.ACTION);
    const r = await h.isSafeToPay(...ask);
    assert.equal(r.askedBy, "a Rovo agent using Safi's actions, for Eddy Hamez");
    const row = (await readLedger(db, 'vendor:V-1003')).find((x) => x.action === 'SAFE_TO_PAY_CHECKED');
    assert.equal(row.agent_id, ACTION_AGENT_ID);
    assert.equal(row.actor_kind, KINDS.AGENT_FOR, 'it still counts as the person it acts for');
  });
  test('no record ever names Safi Analyst: not new rows, not older rows with the legacy id, not any agent id', async () => {
    for (const agentId of [ACTION_AGENT_ID, SAFI_AGENT_ID, MCP_AGENT_ID, 'payment-runner', null, undefined, '', 'Safi Analyst']) {
      for (const kind of [KINDS.AGENT_FOR, KINDS.AGENT]) {
        assert.doesNotMatch(describeActor({ kind, humanAccountId: 'u-eddy', agentId, displayName: 'Eddy Hamez' }), /Safi Analyst/, `${kind} ${agentId}`);
      }
    }
    assert.equal(describeActor({ kind: KINDS.AGENT_FOR, humanAccountId: 'u-eddy', agentId: SAFI_AGENT_ID, displayName: 'Eddy Hamez' }), "a Rovo agent using Safi's actions, for Eddy Hamez", 'older rows read the same as new ones');
    assert.equal((await resolveActor({ type: SOURCES.MCP, accountId: 'u-eddy' }, lookupUser)).agentId, MCP_AGENT_ID);
    assert.equal((await resolveActor({ type: SOURCES.ACTION, accountId: 'u-eddy' }, lookupUser)).agentId, ACTION_AGENT_ID);
  });
  test('Safi never reads or stores agentId (undocumented, possibly agent-influenced; THREAT-MODEL.md D11)', () => {
    for (const f of ['../src/agent.js', '../src/agent/handlers.js', '../src/actor/resolve.js']) {
      const code = readFileSync(new URL(f, import.meta.url), 'utf8').replace(/\/\/[^\n]*/g, '');
      assert.doesNotMatch(code, /context\??\.agentId|payload\??\.context\??\.agentId|\bagentId\b[^\n]*payload/, f);
    }
  });
  test('the experiment logging is gone', () => {
    assert.doesNotMatch(agentSrc, /fieldNameLine|field names/);
  });
  test('Safi Analyst still names itself in chat; the prompt explains how records name it', () => {
    const prompt = readFileSync(new URL('../resources/agent/safi-analyst-prompt.txt', import.meta.url), 'utf8');
    assert.match(prompt, /In chat you are Safi Analyst\. Safi's records name you "a Rovo agent using Safi's actions, for <the person asking>"/);
    assert.doesNotMatch(prompt, /use "Safi Analyst \(agent\) for/);
  });
});

describe('the route is fixed in the manifest', () => {
  const actions = new Map(manifest.modules.action.map((a) => [a.key, a]));
  const handlers = new Map(manifest.modules.function.map((f) => [f.key, f.handler]));
  const handlerOf = (actionKey) => handlers.get(actions.get(actionKey).function);
  test('every rovo:mcp tool runs an MCP function, and Safi Analyst runs none of them', () => {
    const tools = manifest.modules['rovo:mcp'][0].tools;
    const agentActions = manifest.modules['rovo:agent'].flatMap((a) => a.actions);
    for (const t of tools) {
      assert.match(handlerOf(t), /^agent\.mcp[A-Z]/, `${t} must run an MCP function`);
      assert.ok(!agentActions.includes(t), `Safi Analyst must not use the MCP tool ${t}`);
    }
    for (const a of agentActions) assert.doesNotMatch(handlerOf(a), /^agent\.mcp/, `Safi Analyst's ${a} must not run an MCP function`);
  });
  test('the MCP functions are built with SOURCES.MCP', () => {
    assert.match(agentSrc, /const m = agentHandlers\(db, \{[^}]*via: SOURCES\.MCP[^}]*\}\);/);
    assert.match(agentSrc, /export const mcpIsSafeToPay = asEntry\('mcpIsSafeToPay', seen\(asAction\(m\.isSafeToPay,/);
    assert.match(agentSrc, /export const mcpGetCaseStatus = asEntry\('mcpGetCaseStatus', seen\(asAction\(m\.getCaseStatus,/);
  });
});

test('the four actions read "For Safi Analyst: ..." in Studio; the MCP tools keep their names', () => {
  const name = (k) => manifest.modules.action.find((a) => a.key === k).name;
  assert.equal(name('get-case-status'), 'For Safi Analyst: Get Safi case status');
  assert.equal(name('check-role-eligibility'), 'For Safi Analyst: Check role eligibility');
  assert.equal(name('get-vendor-status'), 'For Safi Analyst: Get vendor status');
  assert.equal(name('is-safe-to-pay'), 'For Safi Analyst: Is it safe to pay');
  assert.equal(name('mcp-is-safe-to-pay'), 'Is it safe to pay');
  assert.equal(name('mcp-get-case-status'), 'Get Safi case status');
});
