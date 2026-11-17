// The Registry tab shows each payee's latest is-safe-to-pay question from its own ledger, so the judge can see
// the entry the Payment runner step creates (Eddy, 2026-11-17). Masked account only; the asker named honestly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDb, NOW, PEOPLE } from './helpers/db.js';
import { loadDemoData } from '../src/registry/demo.js';
import { agentHandlers } from '../src/agent/handlers.js';
import { lastSafeToPayCheck } from '../src/handlers/callback.js';
import { SOURCES } from '../src/actor/resolve.js';

const lookupUser = async (id) => (id === 'u-eddy' ? { accountType: 'atlassian', displayName: 'Eddy Hamez' } : null);

test('after a Payment runner question, the Registry shows DO_NOT_PAY, the reason with ****4321, and who asked', async () => {
  const db = makeDb();
  await loadDemoData(db, PEOPLE.ngozi, { now: NOW, isAdmin: true });
  assert.equal(await lastSafeToPayCheck(db, 'V-1003'), null, 'nothing before the question');
  const mcp = agentHandlers(db, { lookupUser, canBrowse: async () => true, now: NOW, via: SOURCES.MCP });
  await mcp.isSafeToPay({ vendorId: 'V-1003', accountScheme: 'US_ABA', account: '000111222333', bankCode: '021000021' }, { principal: { accountId: 'u-eddy' } });
  await mcp.isSafeToPay({ vendorId: 'V-1003', accountScheme: 'US_ABA', account: '000987654321', bankCode: '021000021', amount: 'USD 880.00' }, { principal: { accountId: 'u-eddy' } });
  const last = await lastSafeToPayCheck(db, 'V-1003');
  assert.equal(last.decision, 'DO_NOT_PAY');
  assert.equal(last.reason, 'ACCOUNT_MISMATCH for US_ABA ****4321');
  assert.equal(last.by, 'an AI agent over MCP, for Eddy Hamez');
  assert.doesNotMatch(JSON.stringify(last), /000987654321|000123456789/);
  assert.equal(await lastSafeToPayCheck(db, 'V-1001'), null, 'only that payee');
});

test('the Registry tab renders the column', () => {
  const src = readFileSync(new URL('../src/frontend/callback.jsx', import.meta.url), 'utf8');
  assert.match(src, /content: 'Last safe-to-pay check'/);
  assert.match(src, /v\.lastSafeToPay\.decision/);
});
