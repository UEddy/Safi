// Migrations are compared by name, not by count (browser session 2026-11-15: "47 recorded, 46 expected").
// Names are "v<index>_<name>". On 2026-11-14 `cases_add_is_demo` was inserted before `create_alarms`, so the demo
// site recorded both v044_create_alarms (old name) and v045_create_alarms; the table was created once (IF NOT
// EXISTS). New migrations are only ever appended (test/migrations.test.js pins the names).
import { MIGRATIONS } from './schema.js';

export const migrationName = (m, i) => `v${String(i + 1).padStart(3, '0')}_${m.name}`;
export const expectedMigrationNames = Object.freeze(MIGRATIONS.map(migrationName));

export const RETIRED_MIGRATIONS = Object.freeze({
  v044_create_alarms: 'renamed to v045_create_alarms when cases_add_is_demo was inserted on 2026-11-14; harmless'
});

export function compareMigrations(recorded, expected) {
  const names = new Set((recorded ?? []).map((m) => (typeof m === 'string' ? m : m?.name)).filter(Boolean));
  const missing = expected.filter((n) => !names.has(n));
  const extra = [...names].filter((n) => !expected.includes(n));
  const note = extra.length ? ` Also recorded from an earlier version: ${extra.map((n) => (RETIRED_MIGRATIONS[n] ? `${n} (${RETIRED_MIGRATIONS[n]})` : `${n} (unknown)`)).join('; ')}.` : '';
  return { ok: missing.length === 0, missing, extra, expected: expected.length, present: expected.length - missing.length, note };
}
