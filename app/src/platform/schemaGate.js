// Schema gate (2026-11-15: the admin page hung 35 to 40 s). Every resolver call ran migrationRunner.run(), which
// sends two DDL requests (CREATE TABLE IF NOT EXISTS __migrations, then the list) even when nothing is pending.
// Forge SQL allows "25 DDL requests per minute" per installation (VERIFIED, SQL API schema page), and one admin
// page load made at least three calls. Now one ordinary query reads a marker holding a fingerprint of the expected
// migration names; only a missing or different marker runs the migrations, and the marker is written only after
// they all succeed (fail closed: a failed run throws and leaves no marker).
import { sha256Hex } from '../crypto/hash.js';

export const schemaFingerprint = (names) => sha256Hex(names.join('\n'));
export const SCHEMA_MARKER = 'schema_fingerprint';

// A new install (2026-11-20, PC-SESSION session 11): two invocations ran the migrations at once on an empty
// database and the slower one failed on an index the other had just created. A run that fails waits for the other
// run to finish: it polls the migrations-done marker every 2 s for up to 18 s and runs once more only if the marker
// never appears (Eddy, 2026-11-20). Retrying at once does not work: a 50-migration run took 14.4 s, and the
// loser skips the recorded migrations, catches up and collides again (simulated: 0 of 30 races succeed).
export const MIGRATION_POLL_MS = 2000;
export const MIGRATION_WAIT_MS = 18000;

/** deps: { query, exec, runMigrations(), fingerprint, now(), sleep(ms)?, pollMs?, waitMs? } */
export function makeEnsureSchema(deps) {
  let ready = null;
  const markerReady = async () => {
    try {
      const [row] = await deps.query('SELECT v FROM controls WHERE k = ?', [SCHEMA_MARKER]);
      return row?.v === deps.fingerprint;
    } catch { return false; } // no controls table yet: a new install
  };
  const check = async () => {
    if (await markerReady()) return { ran: false };
    try {
      await deps.runMigrations();
    } catch (first) {
      const sleep = deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
      const pollMs = deps.pollMs ?? MIGRATION_POLL_MS;
      for (let waited = 0; waited < (deps.waitMs ?? MIGRATION_WAIT_MS); waited += pollMs) {
        await sleep(pollMs);
        if (await markerReady()) return { ran: false, waitedForAnotherRun: true };
      }
      await deps.runMigrations(); // still no marker: run once more; a failure here throws (fail closed)
    }
    const now = deps.now();
    const res = await deps.exec('UPDATE controls SET v = ?, updated_at = ? WHERE k = ?', [deps.fingerprint, now, SCHEMA_MARKER]);
    if (Number(res?.affectedRows ?? 0) !== 1) await deps.exec('INSERT INTO controls (k, v, updated_at) VALUES (?, ?, ?)', [SCHEMA_MARKER, deps.fingerprint, now]).catch(() => {});
    return { ran: true };
  };
  return () => {
    if (!ready) ready = check().catch((e) => { ready = null; throw e; });
    return ready;
  };
}
