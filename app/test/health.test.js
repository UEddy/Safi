// Health check (SPEC.md 10, admin page tab Health). Fail-closed wording; "check by hand" where Forge can't see.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { buildHealth, DECLARED_SCOPES } from '../src/health/report.js';
import { compareMigrations } from '../src/db/migrationCheck.js';
const NAMES = ['v001_a', 'v002_b', 'v003_c', 'v004_d', 'v005_e'];
import { adminHandlers } from '../src/handlers/admin.js';
import { hourlyIntegrityCheck, engageFreeze } from '../src/controls/freeze.js';
import { verifyAnchor } from '../src/ledger/anchor.js';
import { makeDb, NOW, PEOPLE } from './helpers/db.js';
import { seedAcme } from './helpers/fixtures.js';

const HOUR = 3600 * 1000;
const good = (over = {}) => ({
  now: NOW, hashKey: { ok: true, version: 1 }, migrations: compareMigrations(NAMES, NAMES), ledgerCheck: { ok: true, at: NOW - HOUR, message: 'Ledger intact' },
  frozen: false, openAlarms: 0, overdueRecoveries: 0, scopeProbes: [{ scope: 'read:jira-work', ok: true, status: 200 }, { scope: 'read:servicedesk-request', ok: true, status: 200 }],
  validatorLastSeen: { at: NOW - 3 * HOUR, issueKey: 'MC-6', to: 'Released' }, agentLastSeen: { at: NOW - HOUR }, demo: { on: false, available: true, reason: null }, ...over
});
const byKey = (r, k) => r.checks.find((c) => c.key === k);

describe('buildHealth', () => {
  test('a healthy site has no FAIL; scopes without a safe probe are "check by hand"', () => {
    const r = buildHealth(good());
    assert.ok(!r.checks.some((c) => c.status === 'FAIL'));
    assert.equal(byKey(r, 'scope_write:jira-work').status, 'MANUAL');
    assert.equal(byKey(r, 'validator').status, 'OK');
  });
  test('every FAIL says what Safi refuses while it is red (fail closed)', () => {
    const r = buildHealth(good({ hashKey: { ok: false }, migrations: compareMigrations(NAMES.slice(0, 3), NAMES), ledgerCheck: { ok: false, at: NOW - HOUR, message: '1 problem(s) found' }, frozen: true, overdueRecoveries: 1,
      scopeProbes: [{ scope: 'read:jira-work', ok: false, status: 403 }] }));
    const fails = r.checks.filter((c) => c.status === 'FAIL');
    assert.deepEqual(fails.map((c) => c.key).sort(), ['freeze', 'hash_key', 'ledger_check', 'migrations', 'recoveries', 'scope_read:jira-work'].sort());
    for (const c of fails) assert.ok(c.whileNotOk && c.whileNotOk.length > 20, c.key);
    assert.match(byKey(r, 'hash_key').whileNotOk, /nothing can be released or paid/);
    assert.match(byKey(r, 'freeze').whileNotOk, /DO_NOT_PAY/);
    assert.equal(r.status, 'FAIL');
  });
  test('an old ledger check warns; a missing one warns; the validator and Rovo say "check by hand" when Safi has never seen them', () => {
    assert.equal(byKey(buildHealth(good({ ledgerCheck: { ok: true, at: NOW - 5 * HOUR, message: 'x' } })), 'ledger_check').status, 'WARN');
    assert.equal(byKey(buildHealth(good({ ledgerCheck: null })), 'ledger_check').status, 'WARN');
    const r = buildHealth(good({ validatorLastSeen: null, agentLastSeen: null }));
    assert.equal(byKey(r, 'validator').status, 'MANUAL');
    assert.match(byKey(r, 'validator').detail, /3-step validator guide/);
    assert.match(byKey(r, 'validator').whileNotOk, /in-code hold/);
    assert.equal(byKey(r, 'rovo').status, 'MANUAL');
    assert.match(byKey(r, 'rovo').whileNotOk, /Every gate works without Rovo/);
  });
  test('the scope list matches the manifest exactly', () => {
    const manifest = parse(readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8'));
    assert.deepEqual([...DECLARED_SCOPES], manifest.permissions.scopes);
  });
});

describe('getHealth through the admin resolver', () => {
  test('reads the last hourly ledger check and the freeze from Safi itself', async () => {
    const db = makeDb();
    await seedAcme(db);
    await hourlyIntegrityCheck(db, verifyAnchor, { now: NOW });
    const ctx = { context: { accountId: 'u-ngozi', extension: { type: 'jira:adminPage' } } };
    const h = adminHandlers(db, { lookupUser: async () => ({ accountType: 'atlassian', displayName: 'Ngozi' }), isJiraAdmin: async () => true, listMigrations: async () => NAMES.map((name) => ({ name })), expectedMigrationNames: NAMES,
      probeScopes: async () => [{ scope: 'read:jira-work', ok: true, status: 200 }], now: NOW + HOUR });
    let r = await h.getHealth(ctx);
    assert.equal(byKey(r, 'ledger_check').status, 'OK');
    assert.equal(byKey(r, 'freeze').status, 'OK');
    assert.equal(byKey(r, 'hash_key').status, 'OK');
    await engageFreeze(db, PEOPLE.ngozi, { reason: 'test', now: NOW, isAdmin: true });
    r = await h.getHealth(ctx);
    assert.equal(byKey(r, 'freeze').status, 'FAIL');
    assert.equal(byKey(r, 'alarms').status, 'WARN');
    await assert.rejects(adminHandlers(db, { lookupUser: async () => ({ accountType: 'atlassian' }), isJiraAdmin: async () => false }).getHealth(ctx), { code: 'NOT_ADMIN' });
  });
});
