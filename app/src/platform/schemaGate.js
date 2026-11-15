// Schema gate (2026-11-15: the admin page hung 35 to 40 s). Every resolver call ran migrationRunner.run(), which
// sends two DDL requests (CREATE TABLE IF NOT EXISTS __migrations, then the list) even when nothing is pending.
// Forge SQL allows "25 DDL requests per minute" per installation (VERIFIED, SQL API schema page), and one admin
// page load made at least three calls. Now one ordinary query reads a marker holding a fingerprint of the expected
// migration names; only a missing or different marker runs the migrations, and the marker is written only after
// they all succeed (fail closed: a failed run throws and leaves no marker).
import { sha256Hex } from '../crypto/hash.js';

export const schemaFingerprint = (names) => sha256Hex(names.join('\n'));
export const SCHEMA_MARKER = 'schema_fingerprint';

/** deps: { query(sql, params), exec(sql, params), runMigrations(), fingerprint, now() } */
export function makeEnsureSchema(deps) {
  let ready = null;
  const check = async () => {
    try {
      const [row] = await deps.query('SELECT v FROM controls WHERE k = ?', [SCHEMA_MARKER]);
      if (row?.v === deps.fingerprint) return { ran: false };
    } catch { /* no controls table yet: a new install; run the migrations */ }
    await deps.runMigrations();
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
