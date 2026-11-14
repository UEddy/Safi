// Forge entry points. Thin: each one wires Forge SQL and Jira into the handlers.
import Resolver from '@forge/resolver';
import { forgeDb, ensureSchema } from './platform/db.js';
import { lookupUser, getIssue, transitionTo, addComment } from './platform/jira.js';
import { panelHandlers } from './handlers/panel.js';
import { handleIssueCreated } from './handlers/issueCreated.js';
import { handleIssueUpdated } from './handlers/issueUpdated.js';

const deps = { lookupUser, getIssue, transitionTo, addComment };

// Expected refusals (SoD, UI-only, cooling-off) go back to the UI as data, not as crashes.
const safe = (fn) => async (req) => {
  try {
    await ensureSchema();
    return { ok: true, data: await fn(req) };
  } catch (e) {
    if (e?.code) return { ok: false, error: { code: e.code, message: e.message } };
    console.error('Safi resolver error', e?.message);
    return { ok: false, error: { code: 'INTERNAL', message: 'Something went wrong. Nothing was changed or released.' } };
  }
};

const resolver = new Resolver();
const handlers = panelHandlers(forgeDb, deps);
for (const [name, fn] of Object.entries(handlers)) resolver.define(name, safe(fn));
export const panelResolver = resolver.getDefinitions();

export const onIssueCreated = async (event) => {
  await ensureSchema();
  const r = await handleIssueCreated(forgeDb, event, deps);
  console.log('Safi issue-created', JSON.stringify({ key: event?.issue?.key, ...r }));
  return r;
};

export const onIssueUpdated = async (event) => {
  await ensureSchema();
  const r = await handleIssueUpdated(forgeDb, event, deps);
  if (r.action !== 'NONE') console.log('Safi in-code hold', JSON.stringify({ key: event?.issue?.key, ...r }));
  return r;
};

// Hourly: migrations (week 1). Cooling-off, recovery clocks and run checks join later.
export const hourly = async () => {
  const applied = await ensureSchema();
  console.log('Safi migrations applied', JSON.stringify(applied));
};
