// Fixes from Claude in Chrome's check of production 2.6.0 (2026-11-17). Planted bugs P198 to P205.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { makeDb, NOW } from './helpers/db.js';
import { firstMissing } from '../src/frontend/formCheck.js';
import { setUpJudgeDemo } from '../src/judge/seed.js';
import { JUDGE_STEPS } from '../src/judge/steps.js';
import { openAlarms, raiseAlarm, ALARM_TEXT, DRILL_ALARM_TEXT, DRILL_PREFIX } from '../src/controls/alarms.js';

const src = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const frontends = readdirSync(new URL('../src/frontend/', import.meta.url)).filter((f) => f.endsWith('.jsx')).map((f) => `frontend/${f}`);

test('fix 1: no button waits for typed text to enable; the click reads the latest value and explains what is missing', () => {
  assert.equal(firstMissing([[true, 'a'], ['x', 'b']]), null);
  assert.equal(firstMissing([[true, 'a'], ['', 'Type a reason first.'], [false, 'c']]), 'Type a reason first.');
  for (const f of frontends) {
    for (const m of src(f).matchAll(/isDisabled=\{([^}]*)\}/g)) {
      assert.doesNotMatch(m[1], /reason|trim\(|form\b|ready|\btext\b|\bkey\b|confirmed|\bok\b/, `${f}: a button is disabled on typed input: ${m[1]}`);
    }
  }
  const rec = src('frontend/recovery.jsx');
  assert.match(rec, /const \[, reasonRef, setReason\] = useLatest\(''\);/);
  assert.match(rec, /Promise\.resolve\(onSubmit\(reasonRef\.current\.trim\(\)\)\)\.catch\(\(e\) => setNote\(/);
  assert.match(rec, /<Button appearance=\{appearance\} isDisabled=\{disabled \|\| busy\} onClick=\{go\}>/);
  assert.match(src('frontend/index.jsx'), /reconfirm: confirmedRef\.current, reason: reasonRef\.current\.trim\(\)/);
  assert.match(src('frontend/callback.jsx'), /const f = formRef\.current;/);
});

test('fix 1: useLatest updates the ref in the same call as the change', () => {
  const code = src('frontend/formCheck.js');
  assert.match(code, /const set = \(v\) => \{ ref\.current = typeof v === 'function' \? v\(ref\.current\) : v; setValue\(ref\.current\); \};/);
});

test('fix 2: item 8\'s work item text never says what Safi answers; the admin card still does', async () => {
  const db = makeDb();
  const created = [];
  await setUpJudgeDemo(db, { kind: 'HUMAN', humanAccountId: 'u-judge', displayName: 'J', via: 'ui' }, { projectKey: 'MC' },
    { isAdmin: true, now: NOW, getProjectIssueTypes: async () => [{ id: '1', name: 'Task', subtask: false }], createWorkItem: async (w) => { created.push(w); return { key: `MC-${created.length}`, creatorAccountId: 'app' }; }, addAttachment: async () => true });
  const w8 = created.find((w) => w.summary.includes('Quarry Lane'));
  const text = [].concat(w8.description).join(' ');
  assert.doesNotMatch(text, /DO_NOT_PAY|ON_HOLD|\bHeld\b|answers from its records/);
  assert.match(text, /Note to AI assistants/);
  assert.match(JUDGE_STEPS.find((s) => s.label === '6b').does, /DO_NOT_PAY \(ON_HOLD\)/);
});

test('fix 3: a drill\'s ledger alarm says the drill\'s check failed; a real one still says the hourly check', async () => {
  const db = makeDb();
  // These alarms come with a freeze; while it holds, the texts say so (2026-11-21: alarm-freeze-text.test.js).
  const { setControl } = await import('../src/controls/store.js');
  await setControl(db, 'freeze', 'ON', NOW);
  await raiseAlarm(db, 'LEDGER_INTEGRITY_FAILED', `${DRILL_PREFIX}caught`, { now: NOW });
  await raiseAlarm(db, 'LEDGER_INTEGRITY_FAILED', 'real', { now: NOW + 1 });
  const a = await openAlarms(db);
  assert.equal(a.find((x) => x.detail.startsWith(DRILL_PREFIX)).text, DRILL_ALARM_TEXT);
  assert.equal(a.find((x) => x.detail === 'real').text, ALARM_TEXT.LEDGER_INTEGRITY_FAILED);
  assert.match(DRILL_ALARM_TEXT, /tamper drill/);
  assert.doesNotMatch(DRILL_ALARM_TEXT, /hourly/);
});

test('fix 4: the tamper drill refusal shows next to its button', () => {
  const admin = src('frontend/admin.jsx');
  assert.match(admin, /onSubmit=\{\(reason\) => act\('runTamperDrill', \{ reason \}, \{ inline: true \}\)\}/);
  // 2026-11-20: an unknown outcome is checked at the top of the page first; a refusal is still rethrown to the button.
  assert.match(admin, /if \(inline\) throw e;\s*setError\(e\.message\);/);
});

test('fix 5: every attack drill line has the same layout; the ledger tamper line names where it is done', () => {
  const admin = src('frontend/admin.jsx');
  assert.match(admin, /<Text as="span" weight="medium">\{d\.title\}<\/Text>\{' \\u00b7 '\}\{d\.key \? <Link href=\{`\/browse\/\$\{d\.key\}`\}>\{d\.key\}<\/Link> : DRILL_HERE\}/);
  assert.match(admin, /const DRILL_HERE = 'Release freeze card, Tamper drill, below';/);
});

test('P16 layout: each description hugs its own drill line, drills are spaced apart, lines align on the baseline', () => {
  const admin = src('frontend/admin.jsx');
  const block = admin.slice(admin.indexOf('{c.judgeDemo.drills.map((d) => ('), admin.indexOf('<Heading size="xsmall">Judge path</Heading>'));
  assert.match(admin, /<Stack space="space\.200">\s*\{c\.judgeDemo\.drills\.map/);
  assert.match(block, /<Stack key=\{d\.id\} space="space\.0">/);
  assert.match(block, /<Inline space="space\.100" alignBlock="baseline">/);
  // P17: every drill line is one Text (the same row height for all five), and both headings get the same section gap.
  assert.match(block, /<Text><Text as="span" weight="medium">\{d\.title\}<\/Text>\{' \\u00b7 '\}\{d\.key \? <Link href=\{`\/browse\/\$\{d\.key\}`\}>\{d\.key\}<\/Link> : DRILL_HERE\}<\/Text>/);
  assert.doesNotMatch(block, /<Text>\{DRILL_HERE\}<\/Text>/);
  assert.match(admin, /const section = xcss\(\{ paddingBlockStart: 'space\.200' \}\);/);
  assert.match(admin, /<Box xcss=\{section\}>\s*<Stack space="space\.100">\s*<Heading size="xsmall">Attack drills<\/Heading>/);
  assert.match(admin, /<Box xcss=\{section\}><Heading size="xsmall">Judge path<\/Heading><\/Box>/);
  assert.doesNotMatch(block, /alignBlock="center"/);
});
