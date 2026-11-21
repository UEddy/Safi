// Refresh demo dates (Eddy, 2026-11-21): on the demo site Acme's planted number reached 14 days on 21 Nov and became
// callable. The action sets the seeded cooling-off contacts back to their seeded ages (planted 10 days, Dormant Paper
// 5 days), Jira admin and demo mode only, and writes each change to that vendor's ledger as a demo action.
// Planted bugs: P257 no demo-mode check; P258 any contact on a demo vendor is moved; P259 no admin check;
// P260 no ledger entry; P261 the registry version is bumped (an approved payment run would then differ).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDb, NOW, DAY, PEOPLE } from './helpers/db.js';
import { loadDemoData, refreshDemoDates, DEMO_COOLING_CONTACTS } from '../src/registry/demo.js';
import { listContacts, insertContact, getRegistryVersion, OWNER, CONTACT_STATUS } from '../src/registry/repo.js';
import { callbackOptions } from '../src/gates/contacts.js';
import { readLedger } from '../src/ledger/read.js';
import { verifyAnchor } from '../src/ledger/anchor.js';
import { setControl } from '../src/controls/store.js';
import { adminHandlers } from '../src/handlers/admin.js';

const LATER = NOW + 6 * DAY; // the planted number is 16 days old by now: callable
const admin = PEOPLE.ngozi;
const ages = async (db, vendorId, at) => callbackOptions(await listContacts(db, OWNER.VENDOR, vendorId), at);
const snapshot = (db) => Object.fromEntries(['accounts', 'cases', 'case_roles', 'approvals', 'callbacks', 'vendors', 'payment_runs', 'registry_meta'].map((t) => [t, db.raw.prepare(`SELECT * FROM ${t}`).all().map((r) => ({ ...r }))]));
const contactsBy = (db) => Object.fromEntries(db.raw.prepare('SELECT contact_id, on_file_since FROM contacts').all().map((r) => [r.contact_id, Number(r.on_file_since)]));

async function demoSite() {
  const db = makeDb();
  await loadDemoData(db, admin, { now: NOW, isAdmin: true });
  return db;
}

test('the targets are exactly the seeded cooling-off contacts: Acme\'s planted number (10 days) and Dormant Paper\'s phone (5 days)', () => {
  assert.deepEqual(DEMO_COOLING_CONTACTS.map((t) => [t.vendorId, t.contactId ?? 'phone', t.ageDays]), [['V-1001', 'demo-planted-V-1001', 10], ['V-1004', 'phone', 5]]);
});

test('six days later: the planted number is callable; after Refresh demo dates it is cooling off at 10 days again, Dormant Paper\'s at 5', async () => {
  const db = await demoSite();
  assert.equal((await ages(db, 'V-1001', LATER)).find((c) => c.contactId === 'demo-planted-V-1001').selectable, true, 'the problem: callable after 4+ days');
  const r = await refreshDemoDates(db, admin, { now: LATER, isAdmin: true });
  assert.deepEqual(r.moved.map((m) => [m.vendorId, m.ageDays]), [['V-1001', 10], ['V-1004', 5]]);
  const planted = (await ages(db, 'V-1001', LATER)).find((c) => c.contactId === 'demo-planted-V-1001');
  assert.deepEqual([planted.ageDays, planted.selectable, planted.reason], [10, false, 'on file 10 days, cooling off']);
  const dormant = await ages(db, 'V-1004', LATER);
  assert.deepEqual(dormant.map((c) => [c.ageDays, c.selectable]), [[5, false]]);
  // Pressing it again at once changes nothing.
  assert.deepEqual((await refreshDemoDates(db, admin, { now: LATER, isAdmin: true })).moved, []);
});

test('P258: no other contact moves: the old Acme number, every other demo vendor\'s, and a contact a case added', async () => {
  const db = await demoSite();
  await insertContact(db, { contactId: 'from-a-case', ownerType: OWNER.VENDOR, ownerId: 'V-1004', kind: 'PHONE', valueDisplay: '+44 20 7946 0999', valueMasked: '****0999', valueHash: 'h'.repeat(64), onFileSince: NOW - 2 * DAY, status: CONTACT_STATUS.ACTIVE, sourceCaseId: 'case-1' });
  const before = contactsBy(db);
  await refreshDemoDates(db, admin, { now: LATER, isAdmin: true });
  const after = contactsBy(db);
  const changed = Object.keys(after).filter((id) => after[id] !== before[id]);
  assert.equal(changed.length, 2);
  assert.ok(changed.includes('demo-planted-V-1001'));
  assert.ok(!changed.includes('from-a-case'), 'a contact added by a case never moves');
  const v1004 = db.raw.prepare("SELECT contact_id FROM contacts WHERE owner_id = 'V-1004' AND source_case_id IS NULL").all().map((r) => r.contact_id);
  assert.deepEqual(changed.filter((id) => id !== 'demo-planted-V-1001'), v1004);
});

test('P257: refused outside demo mode, and nothing changes', async () => {
  const db = await demoSite();
  await setControl(db, 'demo_mode', 'ENDED', NOW);
  const before = contactsBy(db);
  await assert.rejects(refreshDemoDates(db, admin, { now: LATER, isAdmin: true }), { code: 'DEMO_MODE_OFF' });
  assert.deepEqual(contactsBy(db), before);
  // A site that never had demo data, and a site where a real vendor appeared (demo mode can't be on).
  await assert.rejects(refreshDemoDates(makeDb(), admin, { now: LATER, isAdmin: true }), { code: 'DEMO_MODE_OFF' });
  const db2 = await demoSite();
  db2.raw.prepare("UPDATE vendors SET is_demo = 0 WHERE vendor_id = 'V-1004'").run();
  await assert.rejects(refreshDemoDates(db2, admin, { now: LATER, isAdmin: true }), { code: 'DEMO_MODE_OFF' });
});

test('P259: refused for non-admins and for agents, through the service and the admin page', async () => {
  const db = await demoSite();
  const before = contactsBy(db);
  await assert.rejects(refreshDemoDates(db, admin, { now: LATER, isAdmin: false }), { code: 'ADMIN_ONLY' });
  await assert.rejects(refreshDemoDates(db, { kind: 'AGENT_FOR', humanAccountId: admin.humanAccountId, agentId: 'rovo-action', via: 'action' }, { now: LATER, isAdmin: true }), { code: 'ADMIN_ONLY' });
  const req = { context: { accountId: 'u-ngozi', moduleKey: 'safi-admin', extension: { type: 'jira:adminPage' } } };
  const notAdmin = adminHandlers(db, { lookupUser: async () => ({ accountType: 'atlassian', displayName: 'Ngozi' }), isJiraAdmin: async () => false, now: LATER });
  await assert.rejects(notAdmin.refreshDemoDates(req), { code: 'NOT_ADMIN' });
  assert.deepEqual(contactsBy(db), before);
  const isAdmin = adminHandlers(db, { lookupUser: async () => ({ accountType: 'atlassian', displayName: 'Ngozi' }), isJiraAdmin: async () => true, now: LATER });
  assert.equal((await isAdmin.refreshDemoDates(req)).moved.length, 2);
});

test('P261: no account, case, role, approval, callback, vendor, payment run or registry version changes', async () => {
  const db = await demoSite();
  const before = snapshot(db);
  const version = await getRegistryVersion(db);
  await refreshDemoDates(db, admin, { now: LATER, isAdmin: true });
  assert.deepEqual(snapshot(db), before);
  assert.equal(await getRegistryVersion(db), version);
});

test('P260: each change is on that vendor\'s ledger as a demo action with the old and new dates, after its intent; the chain verifies', async () => {
  const db = await demoSite();
  await refreshDemoDates(db, admin, { now: LATER, isAdmin: true });
  const rows = await readLedger(db, 'vendor:V-1001');
  const i = rows.findIndex((r) => r.action === 'INTENT_REFRESH_DEMO_DATES');
  const done = rows.findIndex((r) => r.action === 'DEMO_DATES_REFRESHED');
  assert.ok(i >= 0 && done > i, 'intent first');
  const r = rows[done];
  assert.equal(r.old_value, new Date(NOW - 10 * DAY).toISOString());
  assert.equal(r.new_value, new Date(LATER - 10 * DAY).toISOString());
  assert.equal(r.human_account_id, admin.humanAccountId);
  assert.deepEqual(JSON.parse(r.evidence_ref), { demo: true, contactId: 'demo-planted-V-1001', ageDays: 10 });
  assert.match(r.reason, /^Demo data: /);
  assert.ok((await readLedger(db, 'vendor:V-1004')).some((x) => x.action === 'DEMO_DATES_REFRESHED'));
  assert.equal((await verifyAnchor(db)).ok, true);
});

test('the button: on the Judge demo card in demo mode, through the admin act (unknown-outcome handling), and in JUDGES.md', () => {
  const src = readFileSync(new URL('../src/frontend/admin.jsx', import.meta.url), 'utf8');
  assert.match(src, /\{c\.demo\.on && \(\s*<Inline[^]*act\('refreshDemoDates', \{\}\)[^]*Refresh demo dates/);
  assert.match(src, /const act = \(fn, payload, \{ inline = false \} = \{\}\) => call\(fn, payload\)[^]*isOutcomeUnknown\(e\)[^]*reportWriteError/);
  const judges = readFileSync(new URL('../../JUDGES.md', import.meta.url), 'utf8');
  assert.match(judges, /Back after a few days\? Press \*\*Refresh demo dates\*\* on the Judge demo card so the cooling-off contacts show as on day one\./);
});
