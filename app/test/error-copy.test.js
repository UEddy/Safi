// Error copy (P21 step 2, 2026-11-20): offline, the Registry printed "Failed to fetch Nothing was changed.".
// Planted bugs P233 (raw browser text shown) and P234 (no full stop added).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeCallOnce, readableReason, UNREACHABLE, withReadRetry } from '../src/frontend/readRetry.js';
import { runRead } from '../src/frontend/useRead.js';

const browserErrors = [new TypeError('Failed to fetch'), new TypeError('NetworkError when attempting to fetch resource.'), new TypeError('Load failed'), new Error('bridge closed')];

test('when Safi can\'t be reached, the reason is plain words, never browser text', async () => {
  for (const err of browserErrors) {
    const call = makeCallOnce(async () => { throw err; });
    await assert.rejects(call('listRegistry'), (e) => e.message === UNREACHABLE && e.code === 'UNREACHABLE' && !e.message.includes(err.message));
    await assert.rejects(runRead(withReadRetry(call), 'listRegistry'), (e) => e.message === "Safi couldn't be reached.", 'the same through Try again');
  }
  assert.equal(`${UNREACHABLE} Nothing was changed.`, "Safi couldn't be reached. Nothing was changed.");
});

test('every reason ends with a full stop; Safi\'s own refusals keep their words', async () => {
  assert.equal(readableReason('Only the assigned verifier can see this number'), 'Only the assigned verifier can see this number.');
  assert.equal(readableReason('Releases are frozen.'), 'Releases are frozen.');
  assert.equal(readableReason('Is it you?'), 'Is it you?');
  for (const empty of [undefined, null, '', '  ']) assert.equal(readableReason(empty), 'Something went wrong.');
  const refused = makeCallOnce(async () => ({ ok: false, error: { code: 'NOT_VERIFIER', message: 'Only the assigned verifier can do this' } }));
  await assert.rejects(refused('recordCallback'), (e) => e.message === 'Only the assigned verifier can do this.' && e.code === 'NOT_VERIFIER');
  const ok = makeCallOnce(async () => ({ ok: true, data: { vendors: [] } }));
  assert.deepEqual(await ok('listRegistry'), { vendors: [] });
  const timeout = withReadRetry(() => new Promise(() => {}), { timeoutMs: 10, attempts: 1 });
  await assert.rejects(timeout('listRegistry'), (e) => /\.$/.test(e.message));
});

test('all three screens build callOnce the same way, and no fallback says "Nothing was changed." twice', () => {
  for (const f of ['admin.jsx', 'index.jsx', 'callback.jsx']) {
    const src = readFileSync(new URL(`../src/frontend/${f}`, import.meta.url), 'utf8');
    assert.match(src, /const callOnce = makeCallOnce\(invoke\);/, f);
    assert.doesNotMatch(src, /'Something went wrong\. Nothing was changed\.'/, f);
  }
});
