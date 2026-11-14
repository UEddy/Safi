// Property tests for the three most important invariants (THREAT-MODEL.md section 5, backlog #5).
// A seeded generator (mulberry32) drives random sequences; every failure names its seed so it can be
// replayed with SAFI_PROP_SEED=<seed>. SAFI_PROP_RUNS scales the number of runs (default below).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, NOW, DAY, PEOPLE } from './helpers/db.js';
import { seedAcme, openAcmeBankChange } from './helpers/fixtures.js';
import { checkApprove, checkRelease } from '../src/gates/paymentRun.js';
import { assignVerifier, recordCallback, approve, reject, getCase, getRoles, APPROVAL_MEANING } from '../src/cases/service.js';
import { fourDistinctHumans } from '../src/actor/rules.js';
import { verifyAnchor } from '../src/ledger/anchor.js';

const RUNS = Number(process.env.SAFI_PROP_RUNS ?? 1);
const BASE_SEED = Number(process.env.SAFI_PROP_SEED ?? 20261114);

function rng(seed) {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, int: (n) => Math.floor(next() * n), pick: (xs) => xs[Math.floor(next() * xs.length)], bool: (p = 0.5) => next() < p };
}

// INV1: no payment to an account that doesn't match a verified registry record.
describe('INV1 (property): a release that passes only pays verified accounts of active payees, exactly as approved', () => {
  test(`${300 * RUNS} random registries, files and mutations between approve and release`, () => {
    let passed = 0;
    for (let run = 0; run < 300 * RUNS; run++) {
      const seed = BASE_SEED + run;
      const r = rng(seed);
      const H = (i) => `h${String(i).padStart(3, '0')}`;
      const vendors = new Map(); const verified = new Map(); const owners = new Map();
      const nV = 2 + r.int(4);
      for (let v = 0; v < nV; v++) {
        const id = `V-${v}`;
        vendors.set(id, { status: r.bool(0.85) ? 'ACTIVE' : r.pick(['HOLD', 'DORMANT', 'PENDING']) });
        const accts = [{ account_version_id: `a${v}`, account_hash: H(v), verified_at: NOW - (r.bool(0.9) ? 400 : 5) * DAY }];
        verified.set(id, accts);
        owners.set(H(v), new Set([id]));
      }
      const registry = () => ({ vendors: new Map([...vendors].map(([k, x]) => [k, { ...x }])), verified: new Map([...verified].map(([k, x]) => [k, x.map((a) => ({ ...a }))])), owners: new Map([...owners].map(([k, x]) => [k, new Set(x)])) });
      const lines = Array.from({ length: 1 + r.int(5) }, (_, i) => {
        const v = r.bool(0.05) ? nV : r.int(nV);
        return { payment_id: `P${i}`, vendor_id: v === nV ? 'V-unknown' : `V-${v}`, account_hash: r.bool(0.92) ? H(Math.min(v, nV - 1)) : H(900 + r.int(5)) };
      });
      const reg0 = registry();
      const a = checkApprove({ approver: PEOPLE.amara, creatorAccountId: 'u-ngozi', fileHash: 'F', lines, registry: reg0, registryVersion: 1 });
      // Mutate between approve and release.
      const reg1 = registry();
      let relLines = lines.map((l) => ({ ...l }));
      let fileHash = 'F';
      const m = r.int(7);
      if (m === 0 && relLines.length) relLines[r.int(relLines.length)].account_hash = H(950 + r.int(5)); // change-and-revert
      if (m === 1) { const v = r.pick(lines).vendor_id; reg1.verified.set(v, [{ account_version_id: 'new', account_hash: H(800 + r.int(5)), verified_at: NOW - 400 * DAY }]); }
      if (m === 2) { const x = reg1.vendors.get(r.pick(lines).vendor_id); if (x) x.status = r.pick(['HOLD', 'DORMANT', 'PENDING']); }
      if (m === 3) { relLines.push({ payment_id: 'PX', vendor_id: `V-${r.int(nV)}`, account_hash: H(r.int(nV)) }); fileHash = 'G'; }
      if (m === 4) fileHash = 'G';
      // Defence in depth: model a B1 bypass (same file hash) where a line switches to a second account verified
      // after approval. Only B2 (the approval snapshot) can stop this one.
      if (m === 5 && relLines.length) { const l = relLines[r.int(relLines.length)]; const second = { account_version_id: 'second', account_hash: H(700 + r.int(5)), verified_at: NOW - 400 * DAY };
        reg1.verified.set(l.vendor_id, [...(reg1.verified.get(l.vendor_id) ?? []), second]); reg1.owners.set(second.account_hash, new Set([l.vendor_id])); l.account_hash = second.account_hash; }
      const rel = checkRelease({ fileHash, approvedFileHash: a.ok ? 'F' : null, lines: relLines, snapshot: a.snapshot, registry: reg1, now: NOW, firstPayment: { confirmations: new Set(r.bool(0.8) ? relLines.map((l) => l.payment_id) : []) } });
      if (!rel.ok) continue;
      passed++;
      assert.ok(a.ok, `seed ${seed}: release passed although approval did not`);
      for (const l of relLines) {
        const snap = a.snapshot.find((s) => s.payment_id === l.payment_id);
        assert.equal(reg1.vendors.get(l.vendor_id)?.status, 'ACTIVE', `seed ${seed}: paid a payee that is not active`);
        assert.ok((reg1.verified.get(l.vendor_id) ?? []).some((x) => x.account_hash === l.account_hash), `seed ${seed}: paid an account not verified now`);
        assert.equal(snap?.verified_account_hash_at_approval, l.account_hash, `seed ${seed}: paid a line that differs from the approval snapshot`);
      }
    }
    assert.ok(passed >= 25 * RUNS, `only ${passed} releases passed; the generator is too strict for the property to mean much`);
  });
});

// INV2: no release without two distinct human approvers, neither of them the requester, and a verifier who is neither.
describe('INV2 (property): whatever sequence of actions by whoever, a released case has four distinct humans and a confirmed callback', () => {
  const pool = [
    { kind: 'HUMAN', humanAccountId: 'u-req', displayName: 'Rita Requester', via: 'ui' }, PEOPLE.tunde, PEOPLE.ngozi, PEOPLE.amara,
    { kind: 'HUMAN', humanAccountId: 'u-kemi', displayName: 'Kemi', via: 'ui' },
    { kind: 'AGENT_FOR', humanAccountId: 'u-tunde', agentId: 'safi-analyst', displayName: 'Tunde', via: 'action' },
    { kind: 'AGENT_FOR', humanAccountId: 'u-req', agentId: 'safi-analyst', displayName: 'Rita', via: 'action' },
    PEOPLE.supplier, { kind: 'SYSTEM', via: 'system', displayName: 'Safi' }, { kind: 'UNKNOWN', via: 'ui' }
  ];
  test(`${150 * RUNS} random sequences of up to 16 actions`, async () => {
    let released = 0;
    for (let run = 0; run < 150 * RUNS; run++) {
      const seed = BASE_SEED + 10000 + run;
      const r = rng(seed);
      const db = makeDb();
      const { oldContactId, plantedContactId } = await seedAcme(db);
      const c = await openAcmeBankChange(db, { requester: pool[0] });
      for (let step = 0; step < 16; step++) {
        const a = r.bool(0.6) ? r.pick(pool.slice(1, 5)) : r.pick(pool); // staff 60%; agents, customers, the requester, unknown otherwise
        // Weighted toward the case's current step so sequences reach RELEASED, still with random actors and inputs.
        const state = (await getCase(db, c.case_id)).state;
        const op = state === 'HELD' ? r.pick([0, 0, 1, 1, 1, 2, 4]) : r.pick([1, 2, 3, 3, 4]);
        const t = { now: NOW + step * 1000 };
        try {
          if (op === 0) await assignVerifier(db, c.case_id, a, r.bool(0.6) ? a : r.pick(pool), t);
          else if (op === 1) await recordCallback(db, c.case_id, a, { contactId: r.bool(0.8) ? oldContactId : plantedContactId, outcome: r.pick(['CONFIRMED', 'CONFIRMED', 'UNREACHABLE', 'DENIED']), reason: 'r' }, t);
          else if (op <= 3) await approve(db, c.case_id, a, { reconfirm: r.bool(0.9), meaning: APPROVAL_MEANING, reason: 'r' }, t);
          else if (r.bool(0.15)) await reject(db, c.case_id, a, { reason: 'r', fraudSuspected: r.bool() }, t);
        } catch { /* refusals are expected; the property is checked below */ }
        const now = await getCase(db, c.case_id);
        if (now.state !== 'RELEASED') continue;
        released++;
        const roles = await getRoles(db, now);
        assert.ok(fourDistinctHumans(roles), `seed ${seed}: released without four distinct humans`);
        assert.ok(![roles.VERIFIER, roles.APPROVER1, roles.APPROVER2].includes(roles.REQUESTER), `seed ${seed}: the requester took a deciding role`);
        const approvals = await db.query('SELECT approver FROM approvals WHERE case_id = ?', [c.case_id]);
        assert.equal(approvals.length, 2, `seed ${seed}`);
        const cbs = await db.query("SELECT called_by, contact_id FROM callbacks WHERE case_id = ? AND outcome = 'CONFIRMED'", [c.case_id]);
        assert.ok(cbs.some((x) => x.called_by === roles.VERIFIER && x.contact_id === oldContactId), `seed ${seed}: no confirmed callback by the verifier on the on-file contact`);
        for (const id of [roles.VERIFIER, roles.APPROVER1, roles.APPROVER2]) assert.ok(['u-tunde', 'u-ngozi', 'u-amara', 'u-kemi'].includes(id), `seed ${seed}: ${id} is not a resolved staff human`);
        break;
      }
    }
    assert.ok(released > 0, 'the generator should reach RELEASED at least once (otherwise the property is vacuous)');
  });
});

// INV4: every change is in the ledger, and any ledger gap or tamper is detected.
describe('INV4 (property): any single tampering with the ledger is detected; an untouched ledger verifies', () => {
  const mutations = [
    ['delete a row', async (db, r) => { const rows = await db.query('SELECT id FROM ledger'); await db.exec('DELETE FROM ledger WHERE id = ?', [r.pick(rows).id]); }],
    ['edit a reason', async (db, r) => { const rows = await db.query('SELECT id FROM ledger'); await db.exec("UPDATE ledger SET reason = 'edited' WHERE id = ?", [r.pick(rows).id]); }],
    ['edit an actor', async (db, r) => { const rows = await db.query('SELECT id FROM ledger'); await db.exec("UPDATE ledger SET human_account_id = 'u-mallory' WHERE id = ?", [r.pick(rows).id]); }],
    ['forge a row', async (db) => { const [l] = await db.query('SELECT * FROM ledger ORDER BY id DESC LIMIT 1');
      await db.exec(`INSERT INTO ledger (case_id, seq, ts, actor_kind, human_account_id, agent_id, display_name_at_time, action, field, old_value, new_value, reason, evidence_ref, meaning, record_hash, prev_hash, hash)
        VALUES (?, ?, ?, 'HUMAN', 'u-mallory', NULL, 'Mallory', 'APPROVED', NULL, NULL, NULL, 'forged', NULL, NULL, NULL, ?, ?)`, [l.case_id, Number(l.seq) + 1, Number(l.ts) + 1, l.hash, 'f'.repeat(64)]); }],
    ['delete an anchor row', async (db, r) => { const rows = await db.query('SELECT counter FROM anchor_log'); await db.exec('DELETE FROM anchor_log WHERE counter = ?', [r.pick(rows).counter]); }],
    ['edit an anchor row', async (db, r) => { const rows = await db.query('SELECT counter FROM anchor_log'); await db.exec("UPDATE anchor_log SET row_hash = ? WHERE counter = ?", ['e'.repeat(64), r.pick(rows).counter]); }],
    ['delete a case head', async (db, r) => { const rows = await db.query('SELECT case_id FROM case_heads'); await db.exec('DELETE FROM case_heads WHERE case_id = ?', [r.pick(rows).case_id]); }],
    ['truncate the tail', async (db) => { const [last] = await db.query('SELECT counter, case_id, seq FROM anchor_log ORDER BY counter DESC LIMIT 1');
      await db.exec('DELETE FROM anchor_log WHERE counter = ?', [last.counter]); await db.exec('DELETE FROM ledger WHERE case_id = ? AND seq = ?', [last.case_id, last.seq]); }],
    ['delete a whole case ledger', async (db, r) => { const rows = await db.query('SELECT DISTINCT case_id FROM ledger'); await db.exec('DELETE FROM ledger WHERE case_id = ?', [r.pick(rows).case_id]); }]
  ];
  test(`${45 * RUNS} random lifecycles, each with one random tampering, plus untouched controls`, async () => {
    for (let run = 0; run < 45 * RUNS; run++) {
      const seed = BASE_SEED + 20000 + run;
      const r = rng(seed);
      const db = makeDb();
      const { oldContactId } = await seedAcme(db);
      const c = await openAcmeBankChange(db);
      const steps = r.int(4);
      try {
        if (steps > 0) await assignVerifier(db, c.case_id, PEOPLE.tunde, PEOPLE.tunde, { now: NOW });
        if (steps > 1) await recordCallback(db, c.case_id, PEOPLE.tunde, { contactId: oldContactId, outcome: 'CONFIRMED', reason: 'ok' }, { now: NOW });
        if (steps > 2) await approve(db, c.case_id, PEOPLE.ngozi, { reconfirm: true, meaning: APPROVAL_MEANING, reason: 'ok' }, { now: NOW });
      } catch { /* not expected */ }
      assert.equal((await verifyAnchor(db)).ok, true, `seed ${seed}: an untouched ledger must verify`);
      const [name, mutate] = r.pick(mutations);
      await mutate(db, r);
      const v = await verifyAnchor(db);
      assert.equal(v.ok, false, `seed ${seed}: "${name}" was not detected`);
    }
  });
});
