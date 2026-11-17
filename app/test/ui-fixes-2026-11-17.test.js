// Fixes from Claude in Chrome's production run (2026-11-17, production 2.1.0). One test per fix; each was
// checked by planting the bug it guards against (P165 to P170).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { parse } from 'yaml';
import { ALARM_LABEL, alarmAppearance } from '../src/frontend/labels.js';
import { callbackPath, caseFromPath, LIST_PATH } from '../src/frontend/callbackRoute.js';

const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');

test('fix 1: Health checks again after every successful admin action, including Set up judge demo', () => {
  const admin = src('frontend/admin.jsx');
  assert.match(admin, /const act = \(fn, payload\) => call\(fn, payload\)\.then\(\(\) => \{[^}]*setHealthKey\(\(k\) => k \+ 1\)/);
  assert.match(admin, /<Health key=\{`health-\$\{healthKey\}`\} \/>/);
  assert.match(admin, /<JudgeDemo c=\{c\} act=\{act\} \/>/, 'Set up judge demo goes through act');
});

test('fix 3: demo history copy names Set up judge demo, never Load demo data', () => {
  for (const f of ['frontend/index.jsx', 'frontend/callback.jsx']) {
    assert.doesNotMatch(src(f), /set by Load demo data/, f);
    assert.match(src(f), /set by Set up judge demo/, f);
  }
});

test('fix 4: Open callback screen carries the case, and the callback screen opens it', () => {
  for (const id of ['case-1', 'c:42/x', 'MC-69 case']) assert.equal(caseFromPath(callbackPath(id)), id);
  assert.equal(caseFromPath(LIST_PATH), null);
  assert.equal(caseFromPath(''), null);
  assert.equal(caseFromPath(undefined), null);
  assert.equal(caseFromPath('/case/'), null);
  assert.equal(caseFromPath('/case/%E0%A4%A'), null, 'a malformed path opens nothing');
  assert.match(src('frontend/index.jsx'), /router\.navigate\(\{ target: 'module', moduleKey: c\.callbackModuleKey, path: callbackPath\(c\.caseId\) \}\)/);
  const cb = src('frontend/callback.jsx');
  assert.match(cb, /view\.createHistory\(\)\.then\(\(h\) => \{[^}]*caseFromPath\(h\.location\?\.pathname\)[^}]*setOpen\(id\)/);
});

test('fix 5: Releases unfrozen is green; every other alarm, and any unknown one, stays red', () => {
  assert.equal(alarmAppearance('FREEZE_LIFTED'), 'success');
  for (const k of Object.keys(ALARM_LABEL).filter((x) => x !== 'FREEZE_LIFTED')) assert.equal(alarmAppearance(k), 'removed', k);
  assert.equal(alarmAppearance('SOMETHING_NEW'), 'removed');
  assert.match(src('frontend/admin.jsx'), /<Lozenge appearance=\{alarmAppearance\(a\.kind\)\}>\{statusLabel\(ALARM_LABEL, a\.kind\)\}<\/Lozenge>/);
});

test('fix 6: the agent icon resolves to a file in a declared resource, with an explicit 256 px size', () => {
  const m = parse(readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8'));
  const agent = m.modules['rovo:agent'].find((a) => a.key === 'safi-analyst');
  const [, key, file] = agent.icon.match(/^resource:([^;]+);(.+)$/);
  const res = m.resources.find((r) => r.key === key);
  assert.ok(res, `resource ${key} is declared`);
  const path = new URL(`../${res.path}/${file}`, import.meta.url);
  assert.ok(existsSync(path), 'the icon file exists');
  const svg = readFileSync(path, 'utf8');
  if (file.endsWith('.svg')) {
    assert.match(svg, /^<svg [^>]*width="256"/);
    assert.match(svg, /^<svg [^>]*height="256"/);
  }
});
