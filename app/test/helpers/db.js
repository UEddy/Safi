// In-memory SQLite stand-in for Forge SQL. Runs the real migrations from src/db/schema.js.
// The only dialect translation is AUTO_INCREMENT (MySQL/TiDB) to SQLite's rowid primary key.
import { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS } from '../../src/db/schema.js';

process.env.SAFI_HASH_SALT ??= 'test-salt-0123454321abcdef0123454321abcdef';

// TiDB (strict mode) refuses a string longer than its VARCHAR or CHAR column; SQLite ignores lengths. A CHECK on
// every sized column makes the test database refuse the same writes (review R7, R8).
export const toSqlite = (sql) => sql
  .replace(/BIGINT NOT NULL PRIMARY KEY AUTO_INCREMENT/g, 'INTEGER PRIMARY KEY AUTOINCREMENT')
  .replace(/\b(\w+) (VARCHAR|CHAR)\((\d+)\)/g, (m, col, type, n) => `${col} ${type}(${n}) CHECK (${col} IS NULL OR length(${col}) <= ${n})`);

export function makeDb() {
  const raw = new DatabaseSync(':memory:');
  for (const m of MIGRATIONS) raw.exec(toSqlite(m.sql));
  const plain = (rows) => rows.map((r) => ({ ...r }));
  const db = {
    raw,
    statements: [],
    async query(sql, params = []) {
      db.statements.push(sql);
      return plain(raw.prepare(sql).all(...params));
    },
    async exec(sql, params = []) {
      db.statements.push(sql);
      const r = raw.prepare(sql).run(...params);
      return { affectedRows: Number(r.changes) };
    }
  };
  return db;
}

export const DAY = 24 * 60 * 60 * 1000;
export const NOW = Date.UTC(2026, 10, 16, 9, 0, 0);

const human = (id, name) => Object.freeze({ kind: 'HUMAN', humanAccountId: id, agentId: null, via: 'ui', displayName: name });
export const PEOPLE = Object.freeze({
  supplier: Object.freeze({ kind: 'EXTERNAL_CUSTOMER', humanAccountId: 'cust-acme', agentId: null, via: 'jsm-reporter', displayName: 'Acme AR' }),
  ngozi: human('u-ngozi', 'Ngozi Adeyemi'),
  tunde: human('u-tunde', 'Tunde Bello'),
  amara: human('u-amara', 'Amara Okafor'),
  kemi: human('u-kemi', 'Kemi Ade'),
  buyer: human('u-buyer', 'Bola Buyer'),
  employee: human('u-emp', 'Efe Employee'),
  hr: human('u-hr', 'Halima HR')
});
export const agentFor = (h) => Object.freeze({ kind: 'AGENT_FOR', humanAccountId: h.humanAccountId, agentId: 'safi-analyst', via: 'action', displayName: h.displayName });

// Group settings for resolver tests (review R3): everyone the fixture looks up is in every role's group.
export const GROUPS = Object.freeze({
  groups: Object.freeze({ approver: ['safi-approvers'], ap: ['accounts-payable'], payroll: ['payroll'], team: [], seededForDemo: false }),
  getUserGroups: async () => ['safi-approvers', 'accounts-payable', 'payroll']
});
