// The Safi page's Try again and reload-on-reopen (Eddy, 2026-11-20). Reads only; the same retry as 4.13.0.
// Planted bugs P225 to P227.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runRead, readOnly } from '../src/frontend/useRead.js';
import { withReadRetry, READS } from '../src/frontend/readRetry.js';

const WRITES = ['recordCallback', 'revealContact', 'approve', 'reject', 'startRecovery', 'markRecoveryStep', 'engageFreeze', 'runTamperDrill', 'releaseRun'];

test('Try again never repeats a write: runRead refuses every non-read without calling anything', async () => {
  for (const w of WRITES) {
    assert.ok(!READS.includes(w), `${w} must not be a read`);
    let calls = 0;
    await assert.rejects(runRead(async () => { calls += 1; }, w), { code: 'NOT_A_READ' });
    assert.equal(calls, 0, `${w} was sent`);
  }
  assert.equal(readOnly('listRegistry'), 'listRegistry');
});

test('a read through Try again gets the same retry as every read: one retry after a timeout, then a clear error', async () => {
  let calls = 0;
  const hang = () => new Promise(() => { calls += 1; });
  const call = withReadRetry(hang, { timeoutMs: 20, attempts: 2 });
  await assert.rejects(runRead(call, 'listRegistry'), (e) => e.code === 'READ_TIMEOUT' && /^Safi didn't answer within \d+ seconds\.$/.test(e.message));
  assert.equal(calls, 2);
  let n = 0;
  assert.deepEqual(await runRead(withReadRetry(async () => ({ vendors: [n += 1] })), 'listRegistry'), { vendors: [1] });
});

test('the three tabs use useRead, show Try again bound to the read, and reload when reopened', () => {
  const src = readFileSync(new URL('../src/frontend/callback.jsx', import.meta.url), 'utf8');
  assert.match(src, /const call = withReadRetry\(callOnce\);\nconst useRead = makeUseRead\(call\);/);
  assert.match(src, /const \{ data: r, error, reload \} = useRead\('listRegistry', \{ reloadKey \}\);\n  if \(error\) return <ReadError what="the registry" message=\{error\} onRetry=\{reload\} \/>;/);
  assert.match(src, /const \{ data: list, error, reload: load \} = useRead\('listMyCallbacks', \{ reloadKey \}\);/);
  assert.match(src, /<ReadError what="your callbacks" message=\{error\} onRetry=\{load\} \/>/);
  assert.match(src, /const \{ data: r, error, reload: load \} = useRead\('getRecoveries', \{ reloadKey \}\);/);
  assert.match(src, /<ReadError what="recoveries" message=\{error\} onRetry=\{load\} \/>/);
  assert.match(src, /<Tabs id="safi-tabs" onChange=\{\(i\) => setVisits\(\(v\) => \(\{ \.\.\.v, \[i\]: \(v\[i\] \?\? 0\) \+ 1 \}\)\)\}>/);
  for (const [comp, i] of [['MyCallbacks', 0], ['Registry', 1], ['RecoveryTab', 2]]) assert.match(src, new RegExp(`<${comp} reloadKey=\\{visits\\[${i}\\]\\} />`));
  assert.match(src, /<Text>\{nothingChanged\(message\)\}<\/Text>/); // never twice (2026-11-20)
  assert.equal((src.match(/onRetry=\{/g) ?? []).length, 3, 'only the three read errors offer Try again');
});

test('admin page (session 11): Health waits for the first controls read; the controls error offers Try again, reads only', () => {
  const src = readFileSync(new URL('../src/frontend/admin.jsx', import.meta.url), 'utf8');
  assert.match(src, /\.finally\(\(\) => setFirstSettled\(true\)\);/);
  assert.match(src, /\{firstSettled \? <Health key=\{`health-\$\{healthKey\}`\} \/> : loading\}/);
  assert.match(src, /readWithRetry\(\(\) => callOnce\(readOnly\('getControls'\)\)/);
  assert.match(src, /const retry = \(\) => \{ setError\(null\); setSlow\(false\); load\(\); \};/);
  assert.match(src, /title="Safi controls could not load"><Stack space="space\.100"><Text>\{nothingChanged\(error\)\}<\/Text><Inline><Button onClick=\{retry\}>Try again<\/Button><\/Inline><\/Stack>/);
});
