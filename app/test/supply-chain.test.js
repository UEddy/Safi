// E1 malicious npm packages (Eddy, 2026-11-20): dependency install scripts never run (app/.npmrc ignore-scripts).
// The lockfile's packages with an install script are a known list, so a new one is noticed in review.
// Planted bug P248: the .npmrc line removed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('E1: app/.npmrc turns install scripts off', () => {
  const rc = read('../.npmrc').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  assert.ok(rc.includes('ignore-scripts=true'), rc.join(' | '));
  assert.ok(!rc.some((l) => /^ignore-scripts\s*=\s*false/.test(l)));
});

test('E1: the only lockfile package with an install script is iframe-resizer (a banner), via @forge/bridge', () => {
  const lock = JSON.parse(read('../package-lock.json'));
  const withScripts = Object.entries(lock.packages).filter(([, v]) => v.hasInstallScript).map(([k]) => k);
  assert.deepEqual(withScripts, ['node_modules/iframe-resizer']);
});

test('E1: Safi itself has no install-time scripts; npm test still runs its own script', () => {
  const pkg = JSON.parse(read('../package.json'));
  for (const s of ['preinstall', 'install', 'postinstall', 'prepare', 'pretest', 'posttest']) assert.equal(pkg.scripts?.[s], undefined, s);
  assert.match(pkg.scripts.test, /^node --test/);
});
