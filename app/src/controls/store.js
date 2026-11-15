// Install-level controls (SPEC.md 6.7): demo mode and the release freeze. One row per key in `controls`.
// Written only through this module; every change is also ledgered by the caller.
import { isDuplicate } from '../ledger/append.js';

export async function getControl(db, k) {
  const [r] = await db.query('SELECT v, updated_at FROM controls WHERE k = ?', [k]);
  return r ? { value: r.v, updatedAt: Number(r.updated_at) } : null;
}

export async function setControl(db, k, v, now) {
  const res = await db.exec('UPDATE controls SET v = ?, updated_at = ? WHERE k = ?', [v, now, k]);
  if (res.affectedRows === 1) return;
  try {
    await db.exec('INSERT INTO controls (k, v, updated_at) VALUES (?, ?, ?)', [k, v, now]);
  } catch (e) {
    if (!isDuplicate(e)) throw e;
    await db.exec('UPDATE controls SET v = ?, updated_at = ? WHERE k = ?', [v, now, k]);
  }
}
