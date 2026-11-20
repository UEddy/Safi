// G3 ledger growth (Eddy, 2026-11-20): the Registry reads one ledger row per vendor (the latest safe-to-pay check by
// the (case_id, action) index), however long the ledger grows. Verify ledger and the hourly check still read every
// row. Planted bugs: P239 the whole vendor ledger again; P240 the oldest check instead of the latest.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDb, NOW, PEOPLE } from './helpers/db.js';
import { loadDemoData } from '../src/registry/demo.js';
import { agentHandlers } from '../src/agent/handlers.js';
import { callbackHandlers } from '../src/handlers/callback.js';
import { verifyAnchor } from '../src/ledger/anchor.js';
import { SOURCES } from '../src/actor/resolve.js';
import { MIGRATIONS } from '../src/db/schema.js';

const lookupUser = async () => ({ accountType: 'atlassian', displayName: 'Eddy Hamez' });
const req = { context: { accountId: 'u-eddy', moduleKey: 'safi-callback-screen', extension: { type: 'jira:globalPage' } } };
const ask = (mcp, vendorId, account, at) => mcp(at).isSafeToPay({ vendorId, accountScheme: 'US_ABA', account, bankCode: '021000021' }, { principal: { accountId: 'u-eddy' } });

async function grownSite(checks) {
  const db = makeDb();
  await loadDemoData(db, PEOPLE.ngozi, { now: NOW, isAdmin: true });
  const mcp = (at) => agentHandlers(db, { lookupUser, canBrowse: async () => true, now: at, via: SOURCES.MCP });
  const ids = db.raw.prepare('SELECT vendor_id FROM vendors ORDER BY vendor_id').all().map((r) => r.vendor_id);
  for (const id of ids) for (let i = 0; i < checks; i++) await ask(mcp, id, '000111222333', NOW + i);
  return { db, ids, mcp };
}
async function measured(db) {
  let ledgerRows = 0; const q = db.query;
  db.query = async (sql, p) => { const r = await q.call(db, sql, p); if (/FROM ledger\b/.test(sql)) ledgerRows += r.length; return r; };
  const out = await callbackHandlers(db, { lookupUser, now: NOW }).listRegistry(req);
  db.query = q;
  return { out, ledgerRows };
}

test('G3: the Registry reads one ledger row per vendor at 1, 50 and 200 checks per vendor', async () => {
  for (const n of [1, 50, 200]) {
    const { db, ids } = await grownSite(n);
    const { out, ledgerRows } = await measured(db);
    assert.equal(ledgerRows, ids.length, `${n} checks per vendor: ${ledgerRows} ledger rows read`);
    assert.ok(out.vendors.every((v) => v.lastSafeToPay?.by === 'an AI agent over MCP, for Eddy Hamez'));
  }
});

test('G3: the Registry still shows the latest check, not the first', async () => {
  const { db, mcp } = await grownSite(3);
  await ask(mcp, 'V-1003', '000987654321', NOW + 1000);
  const { out } = await measured(db);
  const v = out.vendors.find((x) => x.vendorId === 'V-1003');
  assert.equal(v.lastSafeToPay.decision, 'DO_NOT_PAY');
  assert.equal(v.lastSafeToPay.reason, 'ACCOUNT_MISMATCH for US_ABA ****4321');
});

test('G3: the lookup uses the (case_id, action) index', () => {
  const ix = MIGRATIONS.find((m) => /ix_ledger_case_action/.test(m.name) || /ix_ledger_case_action/.test(m.sql));
  assert.ok(ix && /\(case_id, action\)/.test(ix.sql), 'the index exists');
  const read = readFileSync(new URL('../src/ledger/read.js', import.meta.url), 'utf8');
  assert.match(read, /WHERE case_id = \? AND action = \? ORDER BY seq DESC LIMIT 1/);
});

test('G3: Verify ledger and the hourly check still read every row, and still catch an edit to an old check', async () => {
  const { db } = await grownSite(20);
  const total = Number(db.raw.prepare('SELECT COUNT(*) AS n FROM ledger').get().n);
  let ledgerRows = 0; const q = db.query;
  db.query = async (sql, p) => { const r = await q.call(db, sql, p); if (/FROM ledger\b/.test(sql)) ledgerRows += r.length; return r; };
  assert.equal((await verifyAnchor(db)).ok, true);
  assert.ok(ledgerRows >= total, `verify read ${ledgerRows} of ${total} rows`);
  db.query = q;
  const old = db.raw.prepare("SELECT id FROM ledger WHERE action = 'SAFE_TO_PAY_CHECKED' ORDER BY id ASC LIMIT 1").get();
  db.raw.prepare("UPDATE ledger SET new_value = 'PAY' WHERE id = ?").run(old.id);
  assert.equal((await verifyAnchor(db)).ok, false);
  const anchor = readFileSync(new URL('../src/ledger/anchor.js', import.meta.url), 'utf8');
  assert.doesNotMatch(anchor, /LIMIT/);
});
