// Cold first load (2026-11-16): reads that don't answer within the timeout are tried once more, then fail with
// a clear message; actions are never retried.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readWithRetry, withReadRetry, READS } from '../src/frontend/readRetry.js';

const hang = () => new Promise(() => {});
const T = { timeoutMs: 30 };

test('an answer on the first try is returned at once', async () => {
  assert.equal(await readWithRetry(async () => 'ok', T), 'ok');
});
test('a read that hangs is tried once more and the screen is told it is still loading', async () => {
  let n = 0;
  const slow = [];
  const r = await readWithRetry(() => (++n === 1 ? hang() : Promise.resolve('second')), { ...T, onSlow: (i) => slow.push(i) });
  assert.equal(r, 'second');
  assert.equal(n, 2);
  assert.deepEqual(slow, [1]);
});
test('if every try hangs, it fails with a clear message instead of waiting forever', async () => {
  const t0 = Date.now();
  await assert.rejects(readWithRetry(hang, T), (e) => e.code === 'READ_TIMEOUT' && /didn't answer within .* seconds\. Nothing was changed\. Reload the page to try again\./.test(e.message));
  assert.ok(Date.now() - t0 < 1000, 'bounded by the timeouts');
});
test('a real error answer is never retried', async () => {
  let n = 0;
  await assert.rejects(readWithRetry(async () => { n += 1; throw Object.assign(new Error('NOT_ADMIN'), { code: 'NOT_ADMIN' }); }, T), { code: 'NOT_ADMIN' });
  assert.equal(n, 1);
});
test('only reads are retried; an action that hangs is passed through untouched', async () => {
  const calls = [];
  const call = withReadRetry(async (name) => { calls.push(name); return name === 'getControls' && calls.length === 1 ? hang() : name; }, T);
  assert.equal(await call('getControls'), 'getControls');
  assert.deepEqual(calls, ['getControls', 'getControls']);
  for (const action of ['approve', 'releaseRun', 'engageFreeze', 'approveFreezeLift', 'recordCallback', 'revealContact']) assert.ok(!READS.includes(action), action);
  // A slow action is waited for, never cut off or sent twice (it may already have changed something).
  let sent = 0;
  const act = withReadRetry(async (name) => { sent += 1; await new Promise((r) => setTimeout(r, 80)); return `${name} done`; }, T);
  assert.equal(await act('approve'), 'approve done');
  assert.equal(sent, 1);
});
test('the admin page, the panel and the Safi page all use it', () => {
  for (const f of ['admin.jsx', 'index.jsx', 'callback.jsx']) assert.match(readFileSync(new URL(`../src/frontend/${f}`, import.meta.url), 'utf8'), /const call = withReadRetry\(callOnce\);/, f);
  assert.match(readFileSync(new URL('../src/frontend/admin.jsx', import.meta.url), 'utf8'), /readWithRetry\(\(\) => callOnce\('getControls'\), \{ onSlow/);
});
