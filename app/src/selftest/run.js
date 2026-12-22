// Admin self-test: runs the migrations and the query shapes Safi depends on against the real
// database, so TiDB (Forge SQL) compatibility can be checked on a live site. The same function
// runs against SQLite in the tests.
// deps: { runMigrations(), listMigrations(), expectedMigrationNames, now, runId }
import { appendLedger, isDuplicate, describeDbError } from '../ledger/append.js';
import { compareMigrations } from '../db/migrationCheck.js';
import { verifyCaseChain } from '../ledger/read.js';
import { verifyAnchor } from '../ledger/anchor.js';
import { canonicalJson } from '../crypto/hash.js';

const TABLES = ['vendors', 'employees_payees', 'accounts', 'contacts', 'registry_meta', 'cases', 'case_roles', 'callbacks', 'approvals',
  'signals', 'payment_runs', 'payment_run_lines', 'invoice_scans', 'recovery_clocks', 'ledger', 'fraud_reviews', 'anchor_meta',
  'anchor_log', 'case_heads', 'selftest_scratch'];

const BIG = 1763112345678; // an epoch-ms value past 2^31, as every Safi timestamp is
const TEXT = 'naïve ✓ "quoted" \\ back\nline';

import { DRILL_TABLES, pickSample } from '../controls/drill.js';

export async function runSelfTest(db, deps, actor) {
  const runId = deps.runId;
  const checks = [];
  const check = async (name, fn) => {
    const t0 = Date.now();
    try {
      const r = await fn();
      checks.push({ name, ok: r.ok !== false, detail: r.detail ?? '', ms: Date.now() - t0 });
    } catch (e) {
      checks.push({ name, ok: false, detail: `threw: ${String(e?.message ?? e).slice(0, 300)}`, ms: Date.now() - t0 });
    }
  };

  await check('migrations run', async () => {
    const applied = await deps.runMigrations();
    return { detail: `applied this run: ${applied.length}` };
  });
  await check('migrations recorded', async () => {
    const c = compareMigrations(await deps.listMigrations(), deps.expectedMigrationNames ?? []);
    return { ok: c.ok && c.expected > 0, detail: c.ok ? `All ${c.expected} expected migrations recorded.${c.note}` : `${c.present} of ${c.expected} recorded; missing: ${c.missing.join(', ')}.${c.note}` };
  });
  await check('all tables queryable', async () => {
    const counts = {};
    for (const t of TABLES) counts[t] = (await db.query(`SELECT COUNT(*) AS n FROM ${t}`))[0]?.n;
    const types = [...new Set(Object.values(counts).map((n) => typeof n))];
    return { detail: `COUNT(*) type: ${types.join('/')}; ${TABLES.length} tables` };
  });
  await check('BIGINT and TEXT round trip', async () => {
    await db.exec('INSERT INTO selftest_scratch (run_id, k, big, txt) VALUES (?, ?, ?, ?)', [runId, 'a', BIG, TEXT]);
    const [r] = await db.query('SELECT big, txt FROM selftest_scratch WHERE run_id = ? AND k = ?', [runId, 'a']);
    const ok = Number(r.big) === BIG && r.txt === TEXT;
    return { ok, detail: `big returned as ${typeof r.big}${ok ? '' : ` (${r.big}, ${JSON.stringify(r.txt)})`}` };
  });
  await check('NULL round trip', async () => {
    await db.exec('INSERT INTO selftest_scratch (run_id, k, big, txt) VALUES (?, ?, ?, ?)', [runId, 'n', null, null]);
    const [r] = await db.query('SELECT big, txt FROM selftest_scratch WHERE run_id = ? AND k = ?', [runId, 'n']);
    return { ok: r.big === null && r.txt === null, detail: `big=${r.big} txt=${r.txt}` };
  });
  await check('UPDATE affectedRows (optimistic writes)', async () => {
    const hit = await db.exec('UPDATE selftest_scratch SET txt = ? WHERE run_id = ? AND k = ? AND txt = ?', ['b', runId, 'a', TEXT]);
    const miss = await db.exec('UPDATE selftest_scratch SET txt = ? WHERE run_id = ? AND k = ? AND txt = ?', ['c', runId, 'a', TEXT]);
    return { ok: hit.affectedRows === 1 && miss.affectedRows === 0, detail: `match ${hit.affectedRows}, no match ${miss.affectedRows}` };
  });
  await check('duplicate key error is recognised (ledger retry)', async () => {
    try {
      await db.exec('INSERT INTO selftest_scratch (run_id, k, big, txt) VALUES (?, ?, ?, ?)', [runId, 'a', 1, 'dup']);
      return { ok: false, detail: 'second insert with the same key succeeded' };
    } catch (e) {
      return { ok: isDuplicate(e), detail: `${String(e?.message ?? e).slice(0, 120)} (${describeDbError(e)})` };
    }
  });
  await check('IN list, ORDER BY and LIMIT', async () => {
    const rows = await db.query('SELECT k FROM selftest_scratch WHERE run_id = ? AND k IN (?, ?, ?) ORDER BY k DESC LIMIT 1', [runId, 'a', 'n', 'zz']);
    return { ok: rows.length === 1 && rows[0].k === 'n', detail: JSON.stringify(rows) };
  });
  await check('registry version readable', async () => {
    const [r] = await db.query('SELECT registry_version FROM registry_meta WHERE id = 1');
    return { ok: Number(r?.registry_version) >= 1, detail: `registry_version ${r?.registry_version} (${typeof r?.registry_version})` };
  });
  const caseId = `selftest:${runId}`;
  await check('ledger append, case chain and anchor', async () => {
    const r1 = await appendLedger(db, caseId, { actor, action: 'SELFTEST_STEP', reason: 'self-test row 1' }, { now: deps.now });
    const r2 = await appendLedger(db, caseId, { actor, action: 'SELFTEST_STEP', reason: 'self-test row 2', evidenceRef: { text: TEXT } }, { now: deps.now + 1 });
    const v = await verifyCaseChain(db, caseId);
    const [head] = await db.query('SELECT head_seq, head_hash FROM case_heads WHERE case_id = ?', [caseId]);
    const ok = v.ok && r2.anchor_counter === r1.anchor_counter + 1 && Number(head?.head_seq) === 2 && head.head_hash === r2.hash;
    return { ok, detail: `${v.message ?? v.reason}; anchor ${r1.anchor_counter} -> ${r2.anchor_counter}` };
  });
  // Tamper drill (tamper drill design T13): its four tables exist and are empty outside a drill, and the query that picks
  // the demo case to copy (a JOIN with GROUP BY) runs on this site's Forge SQL. Reads only.
  await check('tamper drill tables and sample query', async () => {
    const counts = [];
    for (const t of Object.values(DRILL_TABLES)) counts.push(Number((await db.query(`SELECT COUNT(*) AS n FROM ${t}`))[0]?.n ?? -1));
    const sample = await pickSample(db);
    return { ok: counts.every((n) => n === 0), detail: `rows ${counts.join('/')}; sample ${sample ? 'a demo case' : 'none (no demo cases yet)'}` };
  });
  await check('whole-ledger anchor verification', async () => {
    const v = await verifyAnchor(db);
    return { ok: v.ok, detail: v.ok ? v.message : `${v.message}: ${canonicalJson(v.problems.slice(0, 3))}` };
  });

  await db.exec('DELETE FROM selftest_scratch WHERE run_id = ?', [runId]);
  const passed = checks.filter((c) => c.ok).length;
  await appendLedger(db, caseId, {
    actor, action: 'SELFTEST_RUN', newValue: `${passed}/${checks.length}`, reason: 'Admin self-test',
    evidenceRef: { failed: checks.filter((c) => !c.ok).map((c) => c.name) }
  }, { now: deps.now + 2 });
  return { runId, passed, total: checks.length, ok: passed === checks.length, checks };
}
