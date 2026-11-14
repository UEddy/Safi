// Throwaway spike. Proves: issue panel + resolver, workflow validator (function),
// rovo:agent + GET action + rovo:skill + rovo:mcp, Forge SQL write and read.
import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { sql, migrationRunner } from '@forge/sql';

const CREATE_SPIKE_EVENTS = `CREATE TABLE IF NOT EXISTS spike_events (
  id INT PRIMARY KEY AUTO_INCREMENT,
  issue_key VARCHAR(64) NOT NULL,
  account_id VARCHAR(128) NOT NULL,
  note VARCHAR(255),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
)`;

const migrations = migrationRunner.enqueue('v001_create_spike_events', CREATE_SPIKE_EVENTS);

export const runMigrations = async () => {
  const applied = await migrations.run();
  console.log('Migrations applied:', applied);
  return applied;
};

const readStatus = async () => {
  const count = await sql.executeRaw('SELECT COUNT(*) AS n FROM spike_events');
  const latest = await sql.executeRaw(
    'SELECT id, issue_key, account_id, note, created_at FROM spike_events ORDER BY id DESC LIMIT 1'
  );
  return { rows: count.rows?.[0]?.n ?? 0, latest: latest.rows?.[0] ?? null };
};

// Issue panel resolver
const resolver = new Resolver();

resolver.define('status', async () => {
  await runMigrations(); // run on demand so the spike works without waiting for the hourly trigger
  return readStatus();
});

resolver.define('write', async ({ context }) => {
  await runMigrations();
  const issueKey = context?.extension?.issue?.key ?? 'unknown';
  await sql
    .prepare('INSERT INTO spike_events (issue_key, account_id, note) VALUES (?, ?, ?)')
    .bindParams(issueKey, context.accountId, 'written from issue panel')
    .execute();
  return readStatus();
});

export const panelHandler = resolver.getDefinitions();

// Workflow validator (function variant). Returns { result, errorMessage }.
export const validateHold = async (args) => {
  const key = args?.issue?.key;
  if (!key) return { result: false, errorMessage: 'Clearside spike: no work item key in payload.' };
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${key}?fields=summary`);
  if (!res.ok) return { result: false, errorMessage: `Clearside spike: could not read ${key} (${res.status}).` };
  const { fields } = await res.json();
  const held = (fields?.summary ?? '').includes('[HOLD]');
  return held
    ? { result: false, errorMessage: 'Clearside spike: blocked because the summary contains [HOLD].' }
    : { result: true };
};

// Rovo action (GET). Context carries the invoking user's accountId.
export const getSpikeStatus = async (payload, context) => {
  try {
    await runMigrations();
    const status = await readStatus();
    return {
      ok: true,
      invokedBy: context?.principal?.accountId ?? payload?.context?.accountId ?? 'unknown',
      echo: payload?.note ?? null,
      ...status
    };
  } catch (e) {
    return { ok: false, error: String(e?.message ?? e) };
  }
};
