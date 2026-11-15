import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { makeDb, NOW, PEOPLE } from './helpers/db.js';
import { appendLedger } from '../src/ledger/append.js';
import { readLedger, verifyCaseChain } from '../src/ledger/read.js';
import { GENESIS_HASH, verifyChain, buildNextRow } from '../src/ledger/chain.js';

const SYS = { kind: 'SYSTEM', via: 'system', displayName: 'Safi' };

test('append builds a per-case hash chain from the genesis hash', async () => {
  const db = makeDb();
  const r1 = await appendLedger(db, 'c1', { actor: SYS, action: 'CASE_OPENED' }, { now: NOW });
  const r2 = await appendLedger(db, 'c1', { actor: PEOPLE.ngozi, action: 'APPROVED', reason: 'ok', meaning: 'Approved bank change' }, { now: NOW + 1 });
  await appendLedger(db, 'c2', { actor: SYS, action: 'CASE_OPENED' }, { now: NOW });
  assert.equal(r1.seq, 1);
  assert.equal(r1.prev_hash, GENESIS_HASH);
  assert.equal(r2.seq, 2);
  assert.equal(r2.prev_hash, r1.hash);
  assert.deepEqual(await verifyCaseChain(db, 'c1'), { ok: true, count: 2, message: 'Ledger intact (2 entries)' });
  assert.equal((await readLedger(db, 'c2')).length, 1);
});

test('human actions need a reason; entries need a resolved actor', async () => {
  const db = makeDb();
  await assert.rejects(appendLedger(db, 'c1', { actor: PEOPLE.ngozi, action: 'APPROVED' }), /needs a reason/);
  await assert.rejects(appendLedger(db, 'c1', { action: 'X' }), /resolved actor/);
});

test('F41: tampering with one row is reported at that row', async () => {
  const db = makeDb();
  for (let i = 0; i < 4; i++) await appendLedger(db, 'c1', { actor: SYS, action: `STEP_${i}` }, { now: NOW + i });
  db.raw.prepare("UPDATE ledger SET reason = 'edited by an admin' WHERE case_id = 'c1' AND seq = 3").run(); // simulating an out-of-band edit
  const v = await verifyCaseChain(db, 'c1');
  assert.equal(v.ok, false);
  assert.equal(v.brokenSeq, 3);
  assert.equal(v.reason, 'row content does not match its hash');
});

test('F41: deleting or reordering a row is detected', async () => {
  const db = makeDb();
  for (let i = 0; i < 3; i++) await appendLedger(db, 'c1', { actor: SYS, action: `STEP_${i}` }, { now: NOW + i });
  const rows = await readLedger(db, 'c1');
  assert.equal(verifyChain([rows[0], rows[2]]).brokenSeq, 2);
  const forged = { ...rows[2], prev_hash: rows[0].hash, seq: 2 };
  assert.equal(verifyChain([rows[0], forged]).ok, false);
});

test('a concurrent writer that takes the same seq makes append re-read and chain onto it', async () => {
  const db = makeDb();
  await appendLedger(db, 'c1', { actor: SYS, action: 'A' }, { now: NOW });
  const realQuery = db.query;
  let raced = false;
  db.query = async (sql, params) => {
    const rows = await realQuery(sql, params);
    if (!raced && /ORDER BY seq DESC LIMIT 1/.test(sql)) {
      raced = true; // another invocation inserts seq 2 between our read and our insert
      const competitor = buildNextRow(rows[0], 'c1', { actor: SYS, action: 'COMPETITOR' }, NOW + 1);
      const cols = Object.keys(competitor);
      db.raw.prepare(`INSERT INTO ledger (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(...cols.map((c) => competitor[c]));
    }
    return rows;
  };
  const mine = await appendLedger(db, 'c1', { actor: SYS, action: 'MINE' }, { now: NOW + 2 });
  assert.equal(mine.seq, 3);
  assert.equal((await verifyCaseChain(db, 'c1')).ok, true);
});

// ledger-insert-only.test (SPEC.md 5): no code path issues UPDATE or DELETE on ledger, and only
// src/ledger/append.js inserts into it.
function sourceFiles(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? sourceFiles(p) : /\.(js|jsx)$/.test(f) ? [p] : [];
  });
}

test('ledger-insert-only: no UPDATE, DELETE, TRUNCATE, DROP or ALTER on ledger anywhere in src', () => {
  const offenders = [];
  for (const file of sourceFiles(new URL('../src', import.meta.url).pathname)) {
    const text = readFileSync(file, 'utf8');
    if (/\b(UPDATE|DELETE\s+FROM|TRUNCATE(\s+TABLE)?|DROP\s+TABLE|ALTER\s+TABLE|REPLACE\s+INTO)\s+`?ledger\b/i.test(text)) offenders.push(file);
    if (/\bINSERT\s+INTO\s+`?ledger\b/i.test(text) && !file.endsWith(join('ledger', 'append.js'))) offenders.push(`${file} (insert outside append.js)`);
  }
  assert.deepEqual(offenders, []);
});

test('ledger-insert-only: anchor_log is insert-only; anchor_meta and case_heads are written only by append.js', () => {
  const offenders = [];
  for (const file of sourceFiles(new URL('../src', import.meta.url).pathname)) {
    const text = readFileSync(file, 'utf8');
    if (/\b(UPDATE|DELETE\s+FROM|TRUNCATE(\s+TABLE)?|DROP\s+TABLE|ALTER\s+TABLE|REPLACE\s+INTO)\s+`?anchor_log\b/i.test(text)) offenders.push(`${file} (anchor_log)`);
    const writes = /\b(UPDATE|DELETE\s+FROM)\s+`?(anchor_log|anchor_meta|case_heads)\b/i.test(text)
      // The one-time seed row in the migrations is the only insert allowed outside append.js.
      || (/\bINSERT\s+INTO\s+`?(anchor_log|anchor_meta|case_heads)\b/i.test(text) && !file.endsWith(join('db', 'schema.js')));
    if (writes && !file.endsWith(join('ledger', 'append.js'))) offenders.push(`${file} (anchor write outside append.js)`);
    if (/\bDELETE\s+FROM\s+`?(anchor_meta|case_heads)\b/i.test(text)) offenders.push(`${file} (anchor delete)`);
  }
  assert.deepEqual(offenders, []);
});

test('ledger-insert-only: the scan catches a planted UPDATE (negative control)', () => {
  assert.match('await db.exec("UPDATE ledger SET reason = ?")', /\bUPDATE\s+`?ledger\b/i);
  assert.match('DELETE FROM ledger WHERE 1', /\bDELETE\s+FROM\s+`?ledger\b/i);
});
