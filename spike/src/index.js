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

// Prior-contact notice spike (SPEC.md 2.2 step 13; PC-SESSION.md P00). On a JSM request: find the old contact's
// account by email, add it as a request participant, and post a public comment, so JSM's own customer
// notifications email them ("Participant added", "Public comment added"). No egress: Atlassian sends the mail.
// Scopes (VERIFIED, JSM REST spec 2026-11-15): participant and comment need write:servicedesk-request;
// the user search needs read:jira-user. Run as the app (how Safi would do it) or as the signed-in user.
export const NOTICE = 'Safi: a change to your payment details was requested on this request. If this was not you, reply to this email.';
const jira = (asUser) => (asUser ? api.asUser() : api.asApp());
const step = async (name, res) => {
  const text = await res.text().catch(() => '');
  return { step: name, status: res.status, ok: res.ok, detail: res.ok ? null : text.slice(0, 300) };
};

resolver.define('notifyPriorContact', async ({ payload, context }) => {
  const key = context?.extension?.issue?.key;
  const email = String(payload?.email ?? '').trim();
  const asUser = payload?.asUser === true;
  const out = { issueKey: key, runAs: asUser ? 'user' : 'app', steps: [] };
  if (!key) return { ...out, error: 'No work item key in the panel context.' };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ...out, error: 'Give the old contact\'s email address.' };
  // 1. Find the account (the old contact must already exist, for example as a JSM customer).
  const found = await jira(asUser).requestJira(route`/rest/api/3/user/search?query=${email}&maxResults=10`);
  const users = found.ok ? await found.json().catch(() => []) : [];
  out.steps.push({ step: 'user search', status: found.status, ok: found.ok, matches: Array.isArray(users) ? users.map((u) => ({ accountId: u.accountId, accountType: u.accountType, emailShown: Boolean(u.emailAddress) })) : [] });
  const exact = Array.isArray(users) ? (users.find((u) => String(u.emailAddress ?? '').toLowerCase() === email.toLowerCase()) ?? (users.length === 1 ? users[0] : null)) : null;
  if (!exact) return { ...out, error: 'No single account found for that email. Add the old contact as a customer of the space first (JSM-SETUP.md step 5).' };
  out.accountId = exact.accountId;
  // 2. Add as a request participant.
  if (payload?.participant !== false) {
    out.steps.push(await step('add participant', await jira(asUser).requestJira(route`/rest/servicedeskapi/request/${key}/participant`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ accountIds: [exact.accountId] })
    })));
  }
  // 3. Public comment: JSM emails the reporter and the participants.
  if (payload?.comment !== false) {
    out.steps.push(await step('public comment', await jira(asUser).requestJira(route`/rest/servicedeskapi/request/${key}/comment`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ body: NOTICE, public: true })
    })));
  }
  console.log('Spike prior-contact notice', JSON.stringify({ key, runAs: out.runAs, steps: out.steps.map((s) => `${s.step}:${s.status}`) }));
  return out;
});

export const panelHandler = resolver.getDefinitions();

// Workflow validator (function variant). Returns { result, errorMessage }.
export const validateHold = async (args) => {
  const key = args?.issue?.key;
  if (!key) return { result: false, errorMessage: 'Safi spike: no work item key in payload.' };
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${key}?fields=summary`);
  if (!res.ok) return { result: false, errorMessage: `Safi spike: could not read ${key} (${res.status}).` };
  const { fields } = await res.json();
  const held = (fields?.summary ?? '').includes('[HOLD]');
  return held
    ? { result: false, errorMessage: 'Safi spike: blocked because the summary contains [HOLD].' }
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
