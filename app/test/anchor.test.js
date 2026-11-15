// Global ledger anchor: a deleted, replaced or truncated ledger is detectable.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, NOW, PEOPLE } from './helpers/db.js';
import { seedAcme, openAcmeBankChange, verifyCall } from './helpers/fixtures.js';
import { appendLedger } from '../src/ledger/append.js';
import { verifyAnchor } from '../src/ledger/anchor.js';
import { buildNextRow } from '../src/ledger/chain.js';
import { readLedger } from '../src/ledger/read.js';

const SYS = { kind: 'SYSTEM', via: 'system', displayName: 'Safi' };
const codes = (v) => [...new Set(v.problems.map((p) => p.code))].sort();

async function threeCases() {
  const db = makeDb();
  for (const id of ['c-a', 'c-b', 'c-c']) for (let i = 0; i < 3; i++) await appendLedger(db, id, { actor: SYS, action: `STEP_${i}` }, { now: NOW + i });
  return db;
}

// Simulates an attacker with direct database access (admin script, compromised credentials).
const raw = (db, sql, ...p) => db.raw.prepare(sql).run(...p);

describe('anchor bookkeeping', () => {
  test('one monotonic counter across all cases; heads track each case', async () => {
    const db = await threeCases();
    const v = await verifyAnchor(db);
    assert.equal(v.ok, true, JSON.stringify(v.problems));
    assert.equal(v.counter, 9);
    assert.equal(v.message, 'Ledger intact: 9 entries across 3 ledgers');
    const heads = await db.query('SELECT case_id, head_seq, first_counter, last_counter FROM case_heads ORDER BY case_id');
    assert.deepEqual(heads.map((h) => [h.case_id, h.head_seq]), [['c-a', 3], ['c-b', 3], ['c-c', 3]]);
    assert.equal((await db.query('SELECT counter FROM anchor_meta WHERE id = 1'))[0].counter, 9);
  });

  test('a full real case lifecycle verifies end to end', async () => {
    const db = makeDb();
    const { oldContactId } = await seedAcme(db);
    const c = await openAcmeBankChange(db);
    await verifyCall(db, c.case_id, PEOPLE.tunde, { contactId: oldContactId, outcome: 'CONFIRMED', reason: 'ok' }, { now: NOW });
    assert.equal((await verifyAnchor(db)).ok, true);
  });
});

describe('tamper detection', () => {
  test('a whole case ledger deleted', async () => {
    const db = await threeCases();
    raw(db, "DELETE FROM ledger WHERE case_id = 'c-b'");
    assert.deepEqual(codes(await verifyAnchor(db)), ['CASE_LEDGER_DELETED']);
  });

  test('a case deleted with its ledger and head, anchor kept', async () => {
    const db = await threeCases();
    raw(db, "DELETE FROM ledger WHERE case_id = 'c-b'");
    raw(db, "DELETE FROM case_heads WHERE case_id = 'c-b'");
    assert.deepEqual(codes(await verifyAnchor(db)), ['CASE_HEAD_DELETED', 'CASE_LEDGER_DELETED']);
  });

  test('a case deleted everywhere, including its anchor rows in the middle of the log', async () => {
    const db = await threeCases();
    for (const t of ['ledger', 'case_heads', 'anchor_log']) raw(db, `DELETE FROM ${t} WHERE case_id = 'c-b'`);
    const c = codes(await verifyAnchor(db));
    assert.ok(c.includes('ANCHOR_GAP') && c.includes('ANCHOR_CHAIN_BROKEN'), c.join());
  });

  test('the newest case deleted everywhere (tail of the log): the monotonic counter shows it', async () => {
    const db = await threeCases();
    for (const t of ['ledger', 'case_heads', 'anchor_log']) raw(db, `DELETE FROM ${t} WHERE case_id = 'c-c'`);
    assert.deepEqual(codes(await verifyAnchor(db)), ['ANCHOR_TAIL_DELETED']);
  });

  test('one ledger row deleted', async () => {
    const db = await threeCases();
    raw(db, "DELETE FROM ledger WHERE case_id = 'c-a' AND seq = 2");
    const c = codes(await verifyAnchor(db));
    assert.ok(c.includes('LEDGER_ROW_DELETED'), c.join());
  });

  test('a case chain rewritten consistently (every hash recomputed) is still caught by the anchor', async () => {
    const db = await threeCases();
    const rows = await readLedger(db, 'c-a');
    raw(db, "DELETE FROM ledger WHERE case_id = 'c-a'");
    let prev = null;
    for (const r of rows) {
      const forged = buildNextRow(prev, 'c-a', { actor: SYS, action: r.seq === 2 ? 'FORGED' : r.action }, Number(r.ts));
      const cols = Object.keys(forged);
      db.raw.prepare(`INSERT INTO ledger (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(...cols.map((k) => forged[k]));
      prev = forged;
    }
    const v = await verifyAnchor(db);
    assert.ok(codes(v).includes('LEDGER_ROW_REPLACED'), codes(v).join());
    assert.equal(v.problems.find((p) => p.code === 'LEDGER_ROW_REPLACED').seq, 2);
  });

  test('a forged row inserted straight into the ledger is unanchored', async () => {
    const db = await threeCases();
    const [last] = await db.query("SELECT * FROM ledger WHERE case_id = 'c-a' ORDER BY seq DESC LIMIT 1");
    const forged = buildNextRow(last, 'c-a', { actor: SYS, action: 'FORGED' }, NOW + 9);
    const cols = Object.keys(forged);
    db.raw.prepare(`INSERT INTO ledger (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(...cols.map((k) => forged[k]));
    assert.deepEqual(codes(await verifyAnchor(db)), ['UNANCHORED_ROW']);
  });

  test('an anchor row edited', async () => {
    const db = await threeCases();
    raw(db, "UPDATE anchor_log SET seq = 9 WHERE counter = 4");
    assert.ok(codes(await verifyAnchor(db)).includes('ANCHOR_ROW_CHANGED'));
  });

  test('a case record deleted while its ledger survives', async () => {
    const db = makeDb();
    await seedAcme(db);
    const c = await openAcmeBankChange(db);
    raw(db, 'DELETE FROM cases WHERE case_id = ?', c.case_id);
    assert.deepEqual(codes(await verifyAnchor(db)), ['CASE_RECORD_DELETED']);
  });

  test('negative control: verifyAnchor is ok on an untouched ledger after all the above setups', async () => {
    assert.equal((await verifyAnchor(await threeCases())).ok, true);
  });
});

describe('failure and concurrency', () => {
  test('a crash after the ledger insert leaves an unanchored row, and later appends still work', async () => {
    const db = await threeCases();
    const exec = db.exec;
    db.exec = async (sql, p) => { if (/INSERT INTO anchor_log/.test(sql)) throw new Error('function timed out'); return exec(sql, p); };
    await assert.rejects(appendLedger(db, 'c-a', { actor: SYS, action: 'HALF_WRITTEN' }, { now: NOW + 10 }), /timed out/);
    db.exec = exec;
    assert.deepEqual(codes(await verifyAnchor(db)), ['UNANCHORED_ROW']); // the head stayed on the last anchored row
    const next = await appendLedger(db, 'c-b', { actor: SYS, action: 'AFTER' }, { now: NOW + 11 });
    assert.equal(next.anchor_counter, 10);
  });

  test('two writers racing for the same counter: the loser re-reads and takes the next one', async () => {
    const db = await threeCases();
    const query = db.query;
    let raced = false;
    db.query = async (sql, p) => {
      const rows = await query(sql, p);
      if (!raced && /FROM anchor_log ORDER BY counter DESC LIMIT 1/.test(sql)) {
        raced = true;
        await appendLedger({ ...db, query }, 'c-c', { actor: SYS, action: 'COMPETITOR' }, { now: NOW + 20 });
      }
      return rows;
    };
    const mine = await appendLedger(db, 'c-a', { actor: SYS, action: 'MINE' }, { now: NOW + 21 });
    db.query = query;
    assert.equal(mine.anchor_counter, 11);
    assert.equal((await verifyAnchor(db)).ok, true);
  });
});
