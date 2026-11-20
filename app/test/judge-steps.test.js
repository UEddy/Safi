// One step number per judge moment in JUDGES.md, README "What's new" and the admin page's Judge demo card
// (Eddy, 2026-11-16). The card's numbers come from src/judge/steps.js; this checks them against both documents.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JUDGE_STEPS, judgeSteps } from '../src/judge/steps.js';
import { JUDGE_ITEMS } from '../src/judge/seed.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const judges = read('../../JUDGES.md');
const readme = read('../../README.md');

// The judge path table rows: | time | **N. Title** | Where | ...
const rows = new Map([...judges.matchAll(/^\|[^|]*\|\s*\*\*(\d+)\.\s*([^*]+)\*\*[^|]*\|([^|]*)\|/gm)].map((m) => [Number(m[1]), { title: m[2].trim(), where: m[3] }]));

test('JUDGES.md has judge path steps 1 to 8', () => {
  assert.deepEqual([...rows.keys()].sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test('the agent for the requester is step 4 on the card, in JUDGES.md and in README', () => {
  const s = JUDGE_STEPS.find((x) => x.item === 5);
  assert.equal(s.step, 4);
  assert.match(rows.get(4).title, /agent for the requester/i);
  assert.match(readme, /judge path, step 4 \(item 5, Dormant Paper/);
});

test('every card step names the same items as the JUDGES.md row with that number', () => {
  const byStep = new Map();
  for (const s of JUDGE_STEPS.filter((x) => x.step !== null)) byStep.set(s.step, [...(byStep.get(s.step) ?? []), s.item]);
  for (const [step, list] of byStep) {
    const row = rows.get(step);
    assert.ok(row, `JUDGES.md has no step ${step}`);
    const items = list.filter((i) => i !== null);
    if (items.length === 0) assert.doesNotMatch(row.where, /\bitem \d/i, `step ${step} has no item on the card`);
    for (const i of items) assert.match(row.where, new RegExp(`\\bitem ${i}\\b`, 'i'), `step ${step} should name item ${i}`);
  }
});

test('every seeded item appears on the card exactly once, in judge path order', () => {
  const items = JUDGE_ITEMS.map((i) => ({ ...i, key: `MC-${60 + i.n}` }));
  const lines = judgeSteps(items);
  const keyed = lines.filter((l) => l.key);
  assert.deepEqual(keyed.map((l) => l.key).sort(), items.map((i) => i.key).sort());
  const numbered = lines.filter((l) => l.step !== null).map((l) => l.step);
  assert.deepEqual(numbered, [...numbered].sort((a, b) => a - b));
  assert.deepEqual([...new Set(numbered)], [2, 3, 4, 5, 6, 7, 8]);
  assert.equal(lines.find((l) => l.key === 'MC-68').label, '6b', 'item 8 is step 6b');
  assert.equal(lines.find((l) => l.key === 'MC-65').step, 4);
});

test('the admin card renders the step numbers, not the seed numbers', () => {
  const src = read('../src/frontend/admin.jsx');
  assert.match(src, /c\.judgeDemo\.steps/);
  assert.doesNotMatch(src, /\{i\.n\}\./);
});

test('no number shows twice on the card: the clean run is 5b (Claude in Chrome, 2026-11-17)', () => {
  const items = JUDGE_ITEMS.map((i) => ({ ...i, key: `MC-${60 + i.n}` }));
  const labels = judgeSteps(items).filter((l) => l.step !== null).map((l) => l.label);
  assert.equal(new Set(labels).size, labels.length, `duplicate labels: ${labels}`);
  assert.equal(judgeSteps(items).find((l) => l.key === 'MC-66').label, '5b');
  assert.equal(judgeSteps(items).find((l) => l.key === 'MC-67').label, '5');
  assert.match(read('../src/frontend/admin.jsx'), /\$\{s\.label \?\? s\.step\}\./);
});

test('F5: every demo work item names the same step as the JUDGES.md row for its item (P232)', async () => {
  const { makeDb, NOW } = await import('./helpers/db.js');
  const { setUpJudgeDemo, stepLabel } = await import('../src/judge/seed.js');
  const created = [];
  await setUpJudgeDemo(makeDb(), { kind: 'HUMAN', humanAccountId: 'u-judge', displayName: 'J', via: 'ui' }, { projectKey: 'MC' },
    { isAdmin: true, now: NOW, getProjectIssueTypes: async () => [{ id: '1', name: 'Task', subtask: false }], createWorkItem: async (w) => { created.push(w); return { key: `MC-${created.length}`, creatorAccountId: 'app' }; }, addAttachment: async () => true });
  assert.equal(created.length, JUDGE_ITEMS.length);
  for (const [i, item] of JUDGE_ITEMS.entries()) {
    const text = [].concat(created[i].description).join(' ');
    assert.doesNotMatch(text, /\bitem \d/, `MC-${i + 1} still says "item N"`);
    const s = JUDGE_STEPS.find((x) => x.item === item.n);
    if (!s || s.step === null) { assert.match(text, /Safi judge demo, optional step\./); continue; }
    const label = s.label ?? String(s.step);
    assert.match(text, new RegExp(`Safi judge demo, step ${label}\\.`), `item ${item.n}`);
    const row = rows.get(s.step);
    assert.match(row.where, new RegExp(`\\bitem ${item.n}\\b`, 'i'), `JUDGES.md step ${s.step} names item ${item.n}`);
  }
  assert.equal(stepLabel(1), 'step 2');
  assert.equal(stepLabel(7), 'step 5');
  assert.equal(stepLabel(6), 'step 5b');
  assert.equal(stepLabel(8), 'step 6b');
  assert.equal(stepLabel(3), 'optional step');
});
