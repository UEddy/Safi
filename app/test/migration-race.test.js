// A new install (fresh-site test, 2026-11-20): two invocations ran the migrations at once on an empty database and the
// slower one failed on an index the other had just created. The schema gate now waits for the other run: it polls
// the migrations-done marker every 2 s for up to 18 s, and runs once more only if the marker never appears
// (Eddy, 2026-11-20). Planted bug P235: no wait (rerun at once).
// Time is simulated in ticks at the ratio seen live: 50 migrations took 14.4 s, so one migration step is about
// 10 ticks and 2 s is the share of a full run that 2 s is of 14.4 s.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS } from '../src/db/schema.js';
import { makeEnsureSchema, MIGRATION_POLL_MS, MIGRATION_WAIT_MS } from '../src/platform/schemaGate.js';
import { toSqlite } from './helpers/db.js';

const tick = () => new Promise((r) => setImmediate(r));
const ticks = async (n) => { for (let i = 0; i < n; i++) await tick(); };
const STEP_TICKS = 8; // a migration's DDL, plus one tick each to check and to record
const FULL_RUN_TICKS = MIGRATIONS.length * (STEP_TICKS + 2);
const TICKS_PER_MS = FULL_RUN_TICKS / 14400;

// An empty database and a runner shaped like Forge's: it skips migrations already recorded, executes the rest one by
// one and records each, yielding between steps so concurrent runs interleave as concurrent invocations do.
function emptySite() {
  const raw = new DatabaseSync(':memory:');
  raw.exec('CREATE TABLE IF NOT EXISTS __migrations (name TEXT PRIMARY KEY)');
  const db = {
    async query(sql, params = []) { await tick(); return raw.prepare(sql).all(...params).map((r) => ({ ...r })); },
    async exec(sql, params = []) { await tick(); return { affectedRows: Number(raw.prepare(sql).run(...params).changes) }; }
  };
  const runMigrations = async () => {
    for (const m of MIGRATIONS) {
      await tick();
      if (raw.prepare('SELECT name FROM __migrations WHERE name = ?').get(m.name)) continue;
      await ticks(STEP_TICKS);
      raw.exec(toSqlite(m.sql)); // throws on a duplicate index or a duplicate seed row, as TiDB does
      await tick();
      raw.prepare('INSERT OR IGNORE INTO __migrations (name) VALUES (?)').run(m.name);
    }
  };
  return { raw, db, runMigrations };
}
const gate = (site, extra = {}) => makeEnsureSchema({
  query: site.db.query, exec: site.db.exec, runMigrations: site.runMigrations, fingerprint: 'fp-1', now: () => 1,
  sleep: (ms) => ticks(Math.round(ms * TICKS_PER_MS)), ...extra
});
const race = async (site, starts, extra) => Promise.allSettled(starts.map(async (delay) => { await ticks(delay); return gate(site, extra)(); }));

test('a failed run that reruns at once (no wait) still loses the race (why the wait is needed)', async () => {
  let failed = 0;
  for (let k = 0; k < 10; k++) {
    const r = await race(emptySite(), [0, k % 7, (k * 3) % 11], { waitMs: 0 });
    if (r.some((x) => x.status === 'rejected')) failed += 1;
  }
  assert.ok(failed > 0, 'the session 11 race reproduces without a wait');
});

test('three-way race on an empty database: every run succeeds and every migration is recorded once', async () => {
  for (let k = 0; k < 20; k++) {
    const site = emptySite();
    const r = await race(site, [0, k % 9, (k * 7) % 13]);
    assert.deepEqual(r.map((x) => x.status), ['fulfilled', 'fulfilled', 'fulfilled'], `race ${k}: ${JSON.stringify(r.map((x) => x.reason?.message))}`);
    assert.equal(site.raw.prepare('SELECT COUNT(*) AS n FROM __migrations').get().n, MIGRATIONS.length);
    assert.equal(site.raw.prepare("SELECT v FROM controls WHERE k = 'schema_fingerprint'").get().v, 'fp-1');
    assert.equal(site.raw.prepare('SELECT COUNT(*) AS n FROM anchor_meta').get().n, 1, 'the seed row exists once');
  }
});

test('the wait fits inside Forge\'s 25 s limit, polls every 2 s, and a run that keeps failing still throws', async () => {
  assert.equal(MIGRATION_POLL_MS, 2000);
  assert.equal(MIGRATION_WAIT_MS, 18000);
  assert.ok(MIGRATION_WAIT_MS < 25000);
  let runs = 0; const slept = [];
  const ensure = makeEnsureSchema({ query: async () => { throw new Error('no table'); }, exec: async () => ({ affectedRows: 1 }),
    runMigrations: async () => { runs += 1; throw new Error('DDL refused'); }, fingerprint: 'x', now: () => 1, sleep: async (ms) => { slept.push(ms); } });
  await assert.rejects(ensure(), /DDL refused/);
  assert.equal(runs, 2, 'one run, the wait, then one more run');
  assert.equal(slept.length, MIGRATION_WAIT_MS / MIGRATION_POLL_MS);
  assert.ok(slept.every((ms) => ms === MIGRATION_POLL_MS));
});

test('a loser that sees the marker appear stops waiting and does not run again', async () => {
  let runs = 0; let ready = false;
  const ensure = makeEnsureSchema({
    query: async () => (ready ? [{ v: 'x' }] : []), exec: async () => ({ affectedRows: 1 }),
    runMigrations: async () => { runs += 1; throw new Error('index already exists'); }, fingerprint: 'x', now: () => 1,
    sleep: async () => { ready = true; }
  });
  assert.deepEqual(await ensure(), { ran: false, waitedForAnotherRun: true });
  assert.equal(runs, 1);
});
