// Judge-time wording (Eddy, 2026-11-22): the judge path hasn't been timed on a fresh site, so every claim says
// "about 5 to 6 minutes", never "under 5 minutes" or "in 5 minutes", in the app and in the docs a judge reads.
// Planted bug P268: the admin page's Judge demo card says "under 5 minutes" again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const APP = new URL('..', import.meta.url).pathname;
const read = (p) => readFileSync(join(APP, p), 'utf8');
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const OLD = /\b(under|in|within) 5 minutes\b/i;

test('P268: the app\'s judge copy says "about 5 to 6 minutes" (admin Judge demo card, callback screen help)', () => {
  assert.match(read('src/frontend/admin.jsx'), /so you can try every Safi moment alone in about 5 to 6 minutes\. Only possible while this site has no real Safi data\./);
  assert.match(read('src/frontend/callback.jsx'), /It creates seven sample cases to try, alone, in about 5 to 6 minutes\./);
});

test('no app source file claims the judge path takes 5 minutes or less', () => {
  for (const f of walk(join(APP, 'src')).filter((x) => /\.(jsx?|txt)$/.test(x))) assert.doesNotMatch(readFileSync(f, 'utf8'), OLD, f);
  for (const f of walk(join(APP, 'resources')).filter((x) => /\.txt$/.test(x))) assert.doesNotMatch(readFileSync(f, 'utf8'), OLD, f);
});

test('the docs a judge reads say the same', () => {
  for (const f of ['README.md', 'DEVPOST.md', 'JUDGES.md']) {
    const t = read(`../${f}`);
    assert.doesNotMatch(t, OLD, f);
  }
  assert.match(read('../README.md'), /^## Try it in about 5 to 6 minutes$/m);
  assert.match(read('../JUDGES.md'), /^## Judge path: every core moment, alone, in about 5 to 6 minutes$/m);
  assert.equal((read('../DEVPOST.md').match(/about 5 to 6 minutes/g) ?? []).length, 2);
});
