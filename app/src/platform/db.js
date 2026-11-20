// Forge SQL adapter. Every other module talks to `db` = { query(sql, params), exec(sql, params) }
// so tests can run the same SQL against SQLite.
import { sql, migrationRunner } from '@forge/sql';
import { MIGRATIONS } from '../db/schema.js';
import { migrationName, expectedMigrationNames } from '../db/migrationCheck.js';
import { makeEnsureSchema, schemaFingerprint } from './schemaGate.js';
import { timedDb } from './diag.js';

// Every statement is timed; one slower than 5 seconds is logged by step name only (diag.js).
export const forgeDb = timedDb({
  async query(statement, params = []) {
    const res = await sql.prepare(statement).bindParams(...params).execute();
    return Array.isArray(res.rows) ? res.rows : [];
  },
  async exec(statement, params = []) {
    const res = await sql.prepare(statement).bindParams(...params).execute();
    return { affectedRows: Number(res.rows?.affectedRows ?? 0) };
  }
});

let runner = null;

export function migrations() {
  if (!runner) {
    runner = MIGRATIONS.reduce((r, m, i) => r.enqueue(migrationName(m, i), m.sql), migrationRunner);
  }
  return runner;
}

export const runMigrations = () => migrations().run();
export const listMigrations = () => migrations().list();
export const expectedMigrations = MIGRATIONS.length;
export { expectedMigrationNames };

// Once per warm invocation: one ordinary query checks the schema marker; migrations (DDL) run only when the
// expected migration names changed or the marker is missing (src/platform/schemaGate.js).
export const ensureSchema = makeEnsureSchema({
  query: (s, p) => forgeDb.query(s, p), exec: (s, p) => forgeDb.exec(s, p),
  runMigrations: () => migrations().run(), fingerprint: schemaFingerprint(expectedMigrationNames), now: () => Date.now()
});
