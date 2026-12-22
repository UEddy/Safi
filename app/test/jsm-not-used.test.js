// Health on a site without Jira Service Management (fresh-site test 2026-11-20, F3). Planted bugs P229 to P231.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildHealth } from '../src/health/report.js';
import { serviceProjectCount } from '../src/platform/jira.js';

const base = (jsm) => ({
  now: 0, hashKey: { ok: true, version: 1 }, migrations: { ok: true, expected: 50, present: 50, missing: [], extra: [], note: '' },
  ledgerCheck: { ok: true, at: 0, message: 'ok' }, frozen: false, openAlarms: 0, overdueRecoveries: 0,
  scopeProbes: [{ scope: 'read:jira-work', ok: true, status: 200 }, { scope: 'read:servicedesk-request', ...jsm }],
  validatorLastSeen: null, agentLastSeen: null, demo: { on: false }, groups: { approver: ['g'], ap: ['g'], payroll: ['g'], team: [], seededForDemo: false }, pendingSettings: 0
});
const jsmCheck = (r) => r.checks.find((c) => c.key === 'scope_read:servicedesk-request');

test('no JSM projects: "Not used on this site", and not counted as Refusing', () => {
  const r = buildHealth(base({ ok: false, status: 403, jsmProjects: 0 }));
  assert.equal(jsmCheck(r).status, 'NOT_USED');
  assert.equal(jsmCheck(r).detail, 'Not used on this site: no Jira Service Management projects.');
  assert.notEqual(r.status, 'FAIL');
});

test('JSM projects exist but the probe fails: still Refusing (fail closed)', () => {
  const r = buildHealth(base({ ok: false, status: 403, jsmProjects: 2 }));
  assert.equal(jsmCheck(r).status, 'FAIL');
  assert.match(jsmCheck(r).detail, /although this site has 2 Jira Service Management projects/);
  assert.equal(r.status, 'FAIL');
});

test('Safi could not count the projects, or the probe failed another way: still Refusing', () => {
  for (const p of [{ ok: false, status: 403, jsmProjects: null }, { ok: false, status: 403 }, { ok: false, status: 500, jsmProjects: 0 }, { ok: false, status: null, error: 'x', jsmProjects: 0 }]) {
    assert.equal(jsmCheck(buildHealth(base(p))).status, 'FAIL', JSON.stringify(p));
  }
  assert.equal(jsmCheck(buildHealth(base({ ok: true, status: 200 }))).status, 'OK');
});

test('only service projects are counted, even if the typeKey filter were ignored; an unreadable answer is null', () => {
  assert.equal(serviceProjectCount({ values: [{ projectTypeKey: 'software' }, { projectTypeKey: 'business' }] }), 0);
  assert.equal(serviceProjectCount({ values: [{ projectTypeKey: 'service_desk' }, { projectTypeKey: 'software' }] }), 1);
  assert.equal(serviceProjectCount({ values: [] }), 0);
  for (const bad of [null, {}, { values: 'x' }]) assert.equal(serviceProjectCount(bad), null);
  const jira = readFileSync(new URL('../src/platform/jira.js', import.meta.url), 'utf8');
  assert.match(jira, /if \(!jsm\.ok && jsm\.status === 403\) jsm\.jsmProjects = await countServiceProjects\(\);/);
  assert.match(jira, /route`\/rest\/api\/3\/project\/search\?typeKey=service_desk&maxResults=50`/);
  assert.match(readFileSync(new URL('../src/frontend/admin.jsx', import.meta.url), 'utf8'), /NOT_USED: \['default', 'Not used on this site'\]/);
});
