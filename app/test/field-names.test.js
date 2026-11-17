// Experiment (Eddy, 2026-11-17): which fields does a Rovo action invocation carry? Names only, never values.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { fieldNames, fieldNameLine } from '../src/agent/fieldNames.js';

const payload = { vendorId: 'V-1003', account: '000987654321', accountScheme: 'US_ABA', context: { cloudId: 'cloud-secret-1', jira: { issueKey: 'MC-75' }, agent: { id: 'agent-xyz-123' } } };
const context = { principal: { accountId: '5f1d-real-account-id' }, installContext: 'ari:cloud:jira::site/abc', list: [{ who: 'someone@example.com' }] };

test('the log line carries field names and never a value', () => {
  const line = fieldNameLine('isSafeToPay', payload, context);
  for (const v of ['V-1003', '000987654321', 'US_ABA', 'cloud-secret-1', 'MC-75', 'agent-xyz-123', '5f1d-real-account-id', 'ari:cloud', 'someone@example.com']) assert.ok(!line.includes(v), `value leaked: ${v}`);
  for (const n of ['vendorId', 'context.cloudId', 'context.jira.issueKey', 'context.agent.id', 'principal.accountId', 'installContext', 'list[]', 'list[].who']) assert.ok(line.includes(n), `name missing: ${n}`);
  assert.deepEqual(fieldNames(null), []);
  assert.ok(fieldNames({ a: { b: { c: { d: { e: { f: { g: 1 } } } } } } }).length <= 7, 'depth is capped');
});

test('only the four Safi Analyst action functions log; the MCP functions do not', () => {
  const src = readFileSync(new URL('../src/agent.js', import.meta.url), 'utf8');
  for (const fn of ['getCaseStatus', 'checkRoleEligibility', 'getVendorStatus', 'isSafeToPay']) assert.match(src, new RegExp(`export const ${fn} = names\\('${fn}', seen\\(`));
  assert.doesNotMatch(src, /export const mcp\w+ = names\(/);
});

test('the four actions read "For Safi Analyst: ..." in Studio; the MCP tools keep their names', () => {
  const m = parse(readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8'));
  const name = (k) => m.modules.action.find((a) => a.key === k).name;
  assert.equal(name('get-case-status'), 'For Safi Analyst: Get Safi case status');
  assert.equal(name('check-role-eligibility'), 'For Safi Analyst: Check role eligibility');
  assert.equal(name('get-vendor-status'), 'For Safi Analyst: Get vendor status');
  assert.equal(name('is-safe-to-pay'), 'For Safi Analyst: Is it safe to pay');
  assert.equal(name('mcp-is-safe-to-pay'), 'Is it safe to pay');
  assert.equal(name('mcp-get-case-status'), 'Get Safi case status');
});
