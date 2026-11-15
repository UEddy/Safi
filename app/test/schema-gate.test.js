// The admin page hung 35 to 40 s (2026-11-15). Every resolver call sent two DDL requests to the migration runner;
// Forge SQL allows 25 DDL requests a minute per installation. The schema gate checks a marker with one query.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb } from './helpers/db.js';
import { makeEnsureSchema, schemaFingerprint, SCHEMA_MARKER } from '../src/platform/schemaGate.js';
import { expectedMigrationNames } from '../src/db/migrationCheck.js';
import { getControl } from '../src/controls/store.js';

const gate = (db, over = {}) => {
  const calls = { runs: 0 };
  const ensure = makeEnsureSchema({ query: (s, p) => db.query(s, p), exec: (s, p) => db.exec(s, p), runMigrations: async () => { calls.runs += 1; }, fingerprint: schemaFingerprint(expectedMigrationNames), now: () => 1, ...over });
  return { ensure, calls };
};

test('first call runs the migrations and writes the marker; later cold starts skip them (no DDL)', async () => {
  const db = makeDb();
  const a = gate(db);
  assert.deepEqual(await a.ensure(), { ran: true });
  assert.equal((await getControl(db, SCHEMA_MARKER)).value, schemaFingerprint(expectedMigrationNames));
  const b = gate(db); // a new invocation (cold start)
  assert.deepEqual(await b.ensure(), { ran: false });
  assert.equal(b.calls.runs, 0);
  await b.ensure();
  assert.equal(b.calls.runs, 0, 'cached per invocation');
});
test('a new migration (different names) runs the migrations again and updates the marker', async () => {
  const db = makeDb();
  await gate(db).ensure();
  const next = gate(db, { fingerprint: schemaFingerprint([...expectedMigrationNames, 'v999_new']) });
  assert.deepEqual(await next.ensure(), { ran: true });
  assert.equal(next.calls.runs, 1);
});
test('a brand new install (no controls table) runs the migrations', async () => {
  const db = makeDb();
  const r = gate({ query: async () => { throw new Error('no such table: controls'); }, exec: (s, p) => db.exec(s, p) });
  assert.deepEqual(await r.ensure(), { ran: true });
});
test('fails closed: a failed migration run throws, writes no marker, and is retried on the next call', async () => {
  const db = makeDb();
  let fail = true;
  const r = gate(db, { runMigrations: async () => { if (fail) throw new Error('DDL rate limited'); } });
  await assert.rejects(r.ensure(), /DDL rate limited/);
  assert.equal(await getControl(db, SCHEMA_MARKER), null);
  fail = false;
  assert.deepEqual(await r.ensure(), { ran: true });
});
