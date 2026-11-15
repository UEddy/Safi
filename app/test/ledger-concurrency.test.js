// Review R6: two writers on the same case, anchored out of seq order, are not tampering.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, NOW, PEOPLE } from './helpers/db.js';
import { appendLedger } from '../src/ledger/append.js';
import { verifyAnchor } from '../src/ledger/anchor.js';
import { hourlyIntegrityCheck, isFrozen } from '../src/controls/freeze.js';

test('writer A inserts seq 2, writer B inserts seq 3 and anchors first: the ledger still verifies and nothing freezes', async () => {
  const db = makeDb();
  await appendLedger(db, 'vendor:V-1', { actor: PEOPLE.ngozi, action: 'X', reason: 'r' }, { now: NOW });
  const exec = db.exec.bind(db);
  let releaseA;
  const aWaits = new Promise((r) => { releaseA = r; });
  let paused = false;
  db.exec = async (sql, params = []) => {
    if (!paused && /INSERT INTO anchor_log/i.test(sql)) { paused = true; await aWaits; } // A stops before anchoring
    return exec(sql, params);
  };
  const a = appendLedger(db, 'vendor:V-1', { actor: PEOPLE.ngozi, action: 'A', reason: 'r' }, { now: NOW + 1 });
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  const b = await appendLedger(db, 'vendor:V-1', { actor: PEOPLE.tunde, action: 'B', reason: 'r' }, { now: NOW + 2 });
  releaseA();
  const ra = await a;
  db.exec = exec;
  assert.ok(paused, 'the interleaving happened');
  assert.equal(ra.seq, 2);
  assert.equal(b.seq, 3);
  assert.ok(b.anchor_counter < ra.anchor_counter, 'B was anchored before A');
  const v = await verifyAnchor(db);
  assert.equal(v.ok, true, JSON.stringify(v.problems));
  await hourlyIntegrityCheck(db, verifyAnchor, { now: NOW + 3600 * 1000 });
  assert.equal(await isFrozen(db), false);
});

test('control: deleting the newest row is still detected', async () => {
  const db = makeDb();
  for (const action of ['X', 'Y', 'Z']) await appendLedger(db, 'vendor:V-1', { actor: PEOPLE.ngozi, action, reason: 'r' }, { now: NOW });
  await db.exec('DELETE FROM ledger WHERE case_id = ? AND seq = 3', ['vendor:V-1']);
  await db.exec('UPDATE case_heads SET head_seq = 2 WHERE case_id = ?', ['vendor:V-1']);
  const v = await verifyAnchor(db);
  assert.equal(v.ok, false);
  assert.ok(v.problems.some((p) => p.code === 'LEDGER_ROW_DELETED'));
});
