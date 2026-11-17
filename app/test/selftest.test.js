import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { makeDb, NOW, PEOPLE } from './helpers/db.js';
import { adminHandlers } from '../src/handlers/admin.js';
import { MIGRATIONS } from '../src/db/schema.js';
import { readLedger } from '../src/ledger/read.js';
import { expectedMigrationNames } from '../src/db/migrationCheck.js';

const users = { 'u-admin': { accountType: 'atlassian', displayName: 'Site Admin' }, 'cust-x': { accountType: 'customer', displayName: 'C' } };
const deps = (over = {}) => ({
  lookupUser: async (id) => users[id] ?? null, isJiraAdmin: async () => true, now: NOW,
  runMigrations: async () => [], listMigrations: async () => expectedMigrationNames.map((name, i) => ({ id: i + 1, name })), expectedMigrationNames, ...over
});
const adminCtx = (accountId = 'u-admin', type = 'jira:adminPage') => ({ context: { accountId, moduleKey: 'safi-admin', extension: { type } } });

describe('admin self-test page', () => {
  test('runs every check against the database and they all pass on SQLite', async () => {
    const db = makeDb();
    const r = await adminHandlers(db, deps()).runSelfTest(adminCtx());
    assert.equal(r.ok, true, JSON.stringify(r.checks.filter((c) => !c.ok)));
    assert.equal(r.total, 12, 'eleven checks plus the tamper drill tables (2026-11-17)');
    assert.ok(r.checks.find((c) => c.name === 'tamper drill tables and sample query').ok);
    assert.ok(r.checks.find((c) => c.name.startsWith('duplicate key')).ok);
    assert.equal((await db.query('SELECT COUNT(*) AS n FROM selftest_scratch'))[0].n, 0); // scratch rows cleaned up
    const rows = await readLedger(db, `selftest:${r.runId}`);
    assert.equal(rows.at(-1).action, 'SELFTEST_RUN');
    assert.equal(rows.at(-1).new_value, '12/12');
    assert.equal(rows.at(-1).human_account_id, 'u-admin');
  });

  test('a failing check is reported, not thrown', async () => {
    const db = makeDb();
    const r = await adminHandlers(db, deps({ listMigrations: async () => [] })).runSelfTest(adminCtx());
    assert.equal(r.ok, false);
    assert.deepEqual(r.checks.filter((c) => !c.ok).map((c) => c.name), ['migrations recorded']);
  });

  test('only a Jira admin, only from the admin page, only a human', async () => {
    const db = makeDb();
    await assert.rejects(adminHandlers(db, deps({ isJiraAdmin: async () => false })).runSelfTest(adminCtx()), { code: 'NOT_ADMIN' });
    await assert.rejects(adminHandlers(db, deps()).runSelfTest(adminCtx('u-admin', 'jira:issuePanel')), { code: 'ADMIN_PAGE_ONLY' });
    await assert.rejects(adminHandlers(db, deps()).runSelfTest(adminCtx('cust-x')), { code: 'NOT_HUMAN' });
    await assert.rejects(adminHandlers(db, deps()).runSelfTest({ context: { accountId: 'u-admin', principal: { accountId: 'u-admin' }, extension: { type: 'jira:adminPage' } } }), { code: 'UI_ONLY' });
    assert.equal((await db.query('SELECT COUNT(*) AS n FROM ledger'))[0].n, 0);
  });

  test('whole-ledger verification is available to admins', async () => {
    const db = makeDb();
    const h = adminHandlers(db, deps());
    await h.runSelfTest(adminCtx());
    const v = await h.verifyLedger(adminCtx());
    assert.equal(v.ok, true, JSON.stringify(v.problems));
  });
});

describe('migrations are append-only', () => {
  // Migrations that may already have run on a site must never change; new ones go at the end.
  // To add a migration, append it; never edit or reorder the first FROZEN_COUNT entries.
  const FROZEN_COUNT = 25;
  const FROZEN_SHA256 = 'afd7984a6b625189102fa674d837717e0d6f5de9046f22450d924b8b4ed3a666';
  test('the week 1 migrations are byte for byte unchanged', () => {
    const h = createHash('sha256').update(JSON.stringify(MIGRATIONS.slice(0, FROZEN_COUNT))).digest('hex');
    assert.equal(h, FROZEN_SHA256);
  });
  test('the runner names are stable (index-based) and unique', () => {
    const names = MIGRATIONS.map((m, i) => `v${String(i + 1).padStart(3, '0')}_${m.name}`);
    assert.equal(new Set(names).size, names.length);
    assert.equal(names[0], 'v001_create_vendors');
  });
});
