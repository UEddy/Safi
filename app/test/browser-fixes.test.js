// Browser session 2026-11-15, fixes 3 and 6.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './helpers/db.js';
import { DEMO_VENDORS } from '../src/registry/demo.js';
import { hashAccount } from '../src/crypto/hash.js';
import { PANEL_HINT } from '../src/judge/seed.js';
import { buildHealth } from '../src/health/report.js';

const src = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');

test('6e: demo account masks are unique (Kestrel no longer shares ****6819 with Dormant Paper)', () => {
  const masks = DEMO_VENDORS.map((v) => hashAccount({ scheme: v.scheme, account: v.account, bankCode: v.bankCode }).accountMasked);
  const kestrel = masks[DEMO_VENDORS.findIndex((v) => v.vendorId === 'V-1005')];
  const dormant = masks[DEMO_VENDORS.findIndex((v) => v.vendorId === 'V-1004')];
  assert.notEqual(kestrel, dormant);
  // Lagos (NUBAN) and Northwind (US_ABA) both end 6789; they show with their scheme. Open for Eddy (report).
  const shown = DEMO_VENDORS.map((v, i) => `${v.scheme} ${masks[i]}`);
  assert.equal(new Set(shown).size, shown.length, 'scheme plus mask is unique');
  const last4 = masks.filter((m, i) => !['V-1002', 'V-1003'].includes(DEMO_VENDORS[i].vendorId));
  assert.equal(new Set(last4).size, last4.length, 'every other demo mask is unique');
});
test('3: every judge demo item description and the judge card tell people how to open the panel', () => {
  assert.equal(PANEL_HINT, 'Open the Safi panel: the apps icon under the title, then Safi.');
  assert.match(src('judge/seed.js'), /description: `Safi judge demo, item \$\{item\.n\}\. \$\{PANEL_HINT\} /);
  assert.match(src('frontend/admin.jsx'), /<Text>\{c\.panelHint\}<\/Text>/);
  assert.match(src('handlers/admin.js'), /panelHint: PANEL_HINT/);
});
test('6a: seeded groups do not say "Nobody can be a verifier"; empty groups do', () => {
  const base = { now: 0, hashKey: { ok: true, version: 1 }, migrations: { ok: true, expected: 1, present: 1, missing: [], extra: [], note: '' }, ledgerCheck: null, frozen: false, openAlarms: 0, overdueRecoveries: 0, scopeProbes: [], validatorLastSeen: null, agentLastSeen: null, demo: { on: true } };
  const seeded = buildHealth({ ...base, groups: { approver: ['g'], ap: ['g'], payroll: ['g'], team: [], seededForDemo: true } }).checks.find((c) => c.key === 'groups');
  assert.equal(seeded.status, 'WARN');
  assert.equal(seeded.whileNotOk, null);
  const empty = buildHealth({ ...base, groups: { approver: [], ap: [], payroll: [], team: [] } }).checks.find((c) => c.key === 'groups');
  assert.match(empty.whileNotOk, /^Nobody can be a verifier or an approver/);
});
test('6b, 6c, 6d: short lozenges with the full text beside; one Activity heading; demo people tagged "Demo person" everywhere', () => {
  const panel = src('frontend/index.jsx');
  assert.match(panel, /\{BLOCK_SHORT\[b\.code\] \?\? 'Blocked'\}<\/Lozenge><Text size="small">\{BLOCK_TEXT\[b\.code\] \?\? b\.code\}<\/Text>/);
  assert.doesNotMatch(panel, /caption="Activity"/);
  assert.equal((panel.match(/>Activity</g) ?? []).length, 2, 'one heading on the case panel, one on the payment-run panel');
  assert.doesNotMatch(panel, /isDemoPerson\) return[^\n]*Demo data/);
  assert.match(panel, /isDemoPerson\) return[^\n]*Demo person/);
  assert.match(src('cases/view.js'), /badge: 'Demo person'/);
  assert.doesNotMatch(src('frontend/admin.jsx'), /<Lozenge[^>]*>\{ledger\.message\}<\/Lozenge>/);
});
