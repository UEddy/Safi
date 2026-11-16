// rovo:mcp (SPEC.md 6.1, 6.2; THREAT-MODEL.md D7, F32 to F35). Read-only tools; descriptions pinned;
// every call ledgered as the agent for the person asking; never an account number or contact value.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { canonicalJson, sha256Hex } from '../src/crypto/hash.js';
import { MCP_TOOLS_VERSION } from '../src/agent/mcpVersion.js';
import { makeDb, NOW, PEOPLE } from './helpers/db.js';
import { loadDemoData } from '../src/registry/demo.js';
import { agentHandlers } from '../src/agent/handlers.js';
import { handleIssueCreated } from '../src/handlers/issueCreated.js';
import { readLedger } from '../src/ledger/read.js';

const manifest = parse(readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8'));
const mcp = manifest.modules['rovo:mcp'] ?? [];
const toolDefs = () => mcp[0].tools.map((k) => manifest.modules.action.find((a) => a.key === k)).map((a) => ({ key: a.key, name: a.name, description: a.description, inputs: a.inputs }));

// Pins per version. A change to any tool definition needs MCP_TOOLS_VERSION + 1 and a new pin here.
const PINS = { 1: 'a03cb94815b0f70378d40f57950dfe737f6618414f4db3e0156783f3ef316dfc', 2: '0aa0a411f4b47f4e12ec884ab6461b1a65a1e92bd82daa85151c1a7531bef9ec' };

describe('rovo:mcp module', () => {
  test('one module, a name of at most 30 characters, exposing only mcp-is-safe-to-pay and mcp-get-case-status, both GET actions', () => {
    assert.equal(mcp.length, 1, 'an app can have at most one rovo:mcp module');
    assert.ok(mcp[0].name.length <= 30);
    assert.deepEqual(mcp[0].tools, ['mcp-is-safe-to-pay', 'mcp-get-case-status']);
    for (const d of mcp[0].tools) assert.equal(manifest.modules.action.find((a) => a.key === d).actionVerb, 'GET');
  });
  test('F35: tool descriptions are pinned to MCP_TOOLS_VERSION (a silent change fails here)', () => {
    assert.equal(sha256Hex(canonicalJson(toolDefs())), PINS[MCP_TOOLS_VERSION], 'tool definitions changed: bump MCP_TOOLS_VERSION and add a pin');
  });
});

describe('MCP tool calls (the same handlers Rovo and MCP clients reach)', () => {
  const users = { 'u-ngozi': { accountType: 'atlassian', displayName: 'Ngozi Adeyemi' }, 'u-req': { accountType: 'atlassian', displayName: 'Rita' } };
  const setup = async () => {
    const db = makeDb();
    await loadDemoData(db, PEOPLE.ngozi, { now: NOW, isAdmin: true });
    const issue = { key: 'AP-7', fields: { summary: 'x', issuetype: { name: 'Service request' }, reporter: { accountId: 'u-req' }, customfield_10010: { requestType: { name: 'Change supplier bank details' } } } };
    const form = [{ fieldId: 'f1', label: 'Vendor ID', value: 'V-1001' }, { fieldId: 'f2', label: 'New account number', value: 'GB33 BUKB 2020 1555 5555 55' }];
    await handleIssueCreated(db, { issue: { key: 'AP-7' }, atlassianId: 'u-req' }, { getIssue: async () => issue, getRequestFields: async () => form, getChannel: async () => 'portal', lookupUser: async (id) => users[id] ?? null, now: NOW });
    return { db, h: agentHandlers(db, { lookupUser: async (id) => users[id] ?? null, canBrowse: async () => true, now: NOW }) };
  };
  const as = (accountId, payload) => [payload, { principal: { accountId } }];

  test('get-case-status is ledgered on the case as the agent for the person asking, and carries no account or contact value', async () => {
    const { db, h } = await setup();
    const r = await h.getCaseStatus(...as('u-ngozi', { issueKey: 'AP-7' }));
    const rows = await readLedger(db, (await db.query("SELECT case_id FROM cases WHERE issue_key = 'AP-7'"))[0].case_id);
    const read = rows.find((x) => x.action === 'CASE_STATUS_READ');
    assert.equal(read.actor_kind, 'AGENT_FOR');
    assert.equal(read.human_account_id, 'u-ngozi');
    assert.doesNotMatch(JSON.stringify(r), /GB33BUKB|20201555555555|442079460000|447700900123|7946|900123/);
    await h.getCaseStatus(...as('u-ngozi', { issueKey: 'AP-404' }));
    assert.equal((await readLedger(db, 'issue:AP-404'))[0].action, 'CASE_STATUS_READ', 'a read about a work item with no case is ledgered too');
  });
  test('is-safe-to-pay answers match or no match only, ledgered with a masked account; a call with no person is refused', async () => {
    const { db, h } = await setup();
    const r = await h.isSafeToPay(...as('u-ngozi', { vendorId: 'V-1003', accountScheme: 'US_ABA', account: '000987654321', bankCode: '021000021' }));
    assert.equal(r.decision, 'DO_NOT_PAY');
    assert.doesNotMatch(JSON.stringify(r), /000123456789/, 'the account on record is never returned');
    const row = (await readLedger(db, 'vendor:V-1003')).at(-1);
    assert.equal(row.action, 'SAFE_TO_PAY_CHECKED');
    assert.equal(row.actor_kind, 'AGENT_FOR');
    await assert.rejects(h.isSafeToPay({ vendorId: 'V-1003', accountScheme: 'US_ABA', account: '1', bankCode: '021000021' }, {}), { code: 'NO_PERSON' });
  });
});
