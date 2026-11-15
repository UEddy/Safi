// Forge SQL adapter. Every other module talks to `db` = { query(sql, params), exec(sql, params) }
// so tests can run the same SQL against SQLite.
import { sql, migrationRunner } from '@forge/sql';
import { MIGRATIONS } from '../db/schema.js';
import { migrationName, expectedMigrationNames } from '../db/migrationCheck.js';

export const forgeDb = Object.freeze({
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
let migrated = null;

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

// Run pending migrations once per warm invocation.
export async function ensureSchema() {
  if (!migrated) migrated = migrations().run().catch((e) => { migrated = null; throw e; });
  return migrated;
}
