// Browser session 2026-11-15, fix 1: on Forge SQL a duplicate key arrives as ForgeSQLAPIError with the message
// "Unknown SQL execution error"; the details are in the response's `debug` (context.debug after @forge/sql 4.0.10
// copies the body). The ledger retry must recognise it, or concurrent writers on one case fail.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { makeDb, NOW, PEOPLE } from './helpers/db.js';
import { isDuplicate, appendLedger } from '../src/ledger/append.js';
import { readLedger } from '../src/ledger/read.js';
import { verifyAnchor } from '../src/ledger/anchor.js';

const { ForgeSQLAPIError } = createRequire(import.meta.url)('@forge/sql/out/errors.js');
const forgeError = (debug) => new ForgeSQLAPIError({ status: 400, statusText: 'Bad Request', traceId: 't' }, { code: 'SQL_EXECUTION_ERROR', message: 'Unknown SQL execution error', ...(debug ? { debug } : {}) });
const DUP = { code: 'ER_DUP_ENTRY', errno: 1062, sqlMessage: "Duplicate entry 'case-1-2' for key 'ux_ledger_case_seq'", sqlState: '23000' };

test('a Forge SQL duplicate-key error is recognised by errno, code or sqlMessage, whatever the message says', () => {
  const e = forgeError(DUP);
  assert.equal(e.message, 'Unknown SQL execution error');
  assert.equal(e.context.debug.errno, 1062, 'this is where @forge/sql puts the response body');
  assert.equal(isDuplicate(e), true);
  assert.equal(isDuplicate(forgeError({ errno: 1062 })), true);
  assert.equal(isDuplicate(forgeError({ code: 'ER_DUP_ENTRY' })), true);
  assert.equal(isDuplicate(forgeError({ sqlMessage: "Duplicate entry 'x' for key 'PRIMARY'" })), true);
  assert.equal(isDuplicate({ debug: DUP, message: 'x' }), true, 'debug on the error itself');
});
test('other Forge SQL errors are not duplicates (the write fails, closed)', () => {
  assert.equal(isDuplicate(forgeError({ code: 'ER_DATA_TOO_LONG', errno: 1406, sqlMessage: "Data too long for column 'case_id'", sqlState: '22001' })), false);
  assert.equal(isDuplicate(forgeError(null)), false, 'no debug at all: not treated as a duplicate');
  assert.equal(isDuplicate(new Error('QUERY_TIMED_OUT')), false);
});
test('SQLite fallback still works: "UNIQUE constraint failed"', () => {
  assert.equal(isDuplicate(new Error('UNIQUE constraint failed: ledger.case_id, ledger.seq')), true);
});
test('the ledger retries after a Forge-shaped duplicate (a concurrent writer took the seq) and the chain stays intact', async () => {
  const db = makeDb();
  await appendLedger(db, 'vendor:V-1', { actor: PEOPLE.ngozi, action: 'X', reason: 'r' }, { now: NOW });
  const exec = db.exec.bind(db);
  let raced = false;
  db.exec = async (sql, params = []) => {
    if (!raced && /INSERT INTO ledger/i.test(sql)) {
      raced = true;
      db.exec = exec;
      await appendLedger(db, 'vendor:V-1', { actor: PEOPLE.tunde, action: 'OTHER', reason: 'r' }, { now: NOW + 1 }); // the other writer wins seq 2
      db.exec = async (s, p) => exec(s, p);
      throw forgeError(DUP);
    }
    return exec(sql, params);
  };
  const row = await appendLedger(db, 'vendor:V-1', { actor: PEOPLE.ngozi, action: 'MINE', reason: 'r' }, { now: NOW + 2 });
  assert.ok(raced);
  assert.equal(row.seq, 3, 'retried onto the other writer\'s row');
  assert.deepEqual((await readLedger(db, 'vendor:V-1')).map((r) => r.action), ['X', 'OTHER', 'MINE']);
  assert.equal((await verifyAnchor(db)).ok, true);
});
