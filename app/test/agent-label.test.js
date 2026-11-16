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
import { resolveActor, describeActor, SOURCES, KINDS, SAFI_AGENT_ID, MCP_AGENT_ID } from '../src/actor/resolve.js';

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
  test('Safi Analyst\'s own action is still ledgered as Safi Analyst', async () => {
    const { db, h } = await setup(SOURCES.ACTION);
    const r = await h.isSafeToPay(...ask);
    assert.equal(r.askedBy, 'Safi Analyst (agent) for Eddy Hamez');
    assert.equal((await readLedger(db, 'vendor:V-1003')).find((x) => x.action === 'SAFE_TO_PAY_CHECKED').agent_id, SAFI_AGENT_ID);
  });
  test('only the Safi Analyst agent id is ever named Safi Analyst', async () => {
    for (const agentId of [MCP_AGENT_ID, 'payment-runner', null, undefined, '', 'Safi Analyst']) {
      for (const kind of [KINDS.AGENT_FOR, KINDS.AGENT]) {
        assert.doesNotMatch(describeActor({ kind, humanAccountId: 'u-eddy', agentId, displayName: 'Eddy Hamez' }), /Safi Analyst/, `${kind} ${agentId}`);
      }
    }
    const mcp = await resolveActor({ type: SOURCES.MCP, accountId: 'u-eddy' }, lookupUser);
    assert.equal(mcp.agentId, MCP_AGENT_ID);
    assert.equal((await resolveActor({ type: SOURCES.ACTION, accountId: 'u-eddy' }, lookupUser)).agentId, SAFI_AGENT_ID);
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
    assert.match(agentSrc, /export const mcpIsSafeToPay = seen\(asAction\(m\.isSafeToPay,/);
    assert.match(agentSrc, /export const mcpGetCaseStatus = seen\(asAction\(m\.getCaseStatus,/);
  });
});
