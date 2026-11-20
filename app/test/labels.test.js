// Browser review 2026-11-15: one casing rule, written labels instead of codes, content-width lozenges, amounts
// on one line, and demo tags that say what is sample data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PAYEE_STATUS, CASE_STATE, RUN_STAGE, ALARM_LABEL, BREAK_GLASS_STATE, IMPORT_STATE, label, sentence, demoTags, money } from '../src/frontend/labels.js';
import { ALARM_TEXT } from '../src/controls/alarms.js';

const src = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
const SENTENCE = /^[A-Z][a-z0-9-]*( [a-z0-9-]+)*$/;
const all = () => [
  ...Object.values(PAYEE_STATUS).map((v) => v[1]), ...Object.values(CASE_STATE).map((v) => v.label), ...Object.values(RUN_STAGE).map((v) => v[1]),
  ...Object.values(ALARM_LABEL), ...Object.values(BREAK_GLASS_STATE), ...Object.values(IMPORT_STATE)
];

test('3: every status label is sentence case ("Active", "On hold"), never lower case or a code', () => {
  for (const l of all()) assert.match(l, SENTENCE, l);
  assert.equal(label(PAYEE_STATUS, 'ACTIVE'), 'Active');
  assert.equal(label(PAYEE_STATUS, 'HOLD'), 'On hold');
  assert.equal(sentence('SOME_NEW_CODE'), 'Some new code', 'an unknown code still reads as a sentence');
});
test('5: every alarm kind has a written label; no screen shows a raw code', () => {
  for (const kind of Object.keys(ALARM_TEXT)) assert.ok(ALARM_LABEL[kind], kind);
  assert.equal(label(ALARM_LABEL, 'FREEZE_ENGAGED'), 'Releases frozen');
  assert.equal(label(ALARM_LABEL, 'FREEZE_LIFTED'), 'Releases unfrozen');
  for (const f of ['frontend/admin.jsx', 'frontend/index.jsx', 'frontend/callback.jsx']) {
    assert.doesNotMatch(src(f), /\.toLowerCase\(\)\}<\/Lozenge>/, f);
    assert.doesNotMatch(src(f), /replaceAll\('_', ' '\)/, f);
  }
});
test('9: amounts keep the currency and number together (no-break space)', () => {
  assert.equal(money('2310.5', 'USD'), 'USD 2,310.50');
  assert.doesNotMatch(src('frontend/index.jsx'), /const money = /, 'the panel uses the shared money()');
});
test('8: a real case with a sample payee is not tagged as demo; only the payee is', () => {
  assert.deepEqual(demoTags({ caseIsDemo: false, payeeIsDemo: true }), { header: null, payee: 'Sample payee' });
  assert.deepEqual(demoTags({ caseIsDemo: true, payeeIsDemo: true }), { header: 'Demo case', payee: 'Sample payee' });
  assert.deepEqual(demoTags({ caseIsDemo: false, payeeIsDemo: false }), { header: null, payee: null });
  assert.match(src('handlers/panel.js'), /isDemoCase: Number\(c\.is_demo\) === 1/);
  assert.doesNotMatch(src('frontend/index.jsx'), /Demo data/);
});
test('4 and 6: registry lozenges are content width; judge checklist line 8 uses the same text style as lines 1 to 7', () => {
  assert.match(src('frontend/callback.jsx'), /<Stack space="space\.050" alignInline="start"><Lozenge appearance=\{\(STATUS\[v\.status\]/);
  assert.doesNotMatch(src('frontend/admin.jsx'), /<Text weight="medium">\{`\$\{i\.title\}/);
});
test('1: the admin page renders before the controls arrive and loads Settings only when opened', () => {
  const a = src('frontend/admin.jsx');
  assert.doesNotMatch(a, /if \(!c && !error\) return/, 'no full-page wait');
  assert.match(a, /\{visited\[1\] \? <Settings \/> : loading\}/);
  assert.match(a, /<TabPanel><Box xcss=\{pad\}>\{firstSettled \? <Health key=\{`health-\$\{healthKey\}`\} \/> : loading\}<\/Box><\/TabPanel>/, 'Health starts once the first controls read has settled (success or failure), never alongside it (session 11)');
});
