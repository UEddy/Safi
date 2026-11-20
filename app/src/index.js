// Forge entry points. Thin: each one wires Forge SQL and Jira into the handlers.
import Resolver from '@forge/resolver';
import { resolverResponse } from './platform/respond.js';
import { asEntry } from './platform/diag.js';
import { forgeDb, ensureSchema, runMigrations, listMigrations, expectedMigrationNames } from './platform/db.js';
import { lookupUser, getIssue, getRequestFields, getChannel, transitionTo, addComment, isJiraAdmin, getStatusName, getRunFile, listProjects, getProjectIssueTypes, createWorkItem, addAttachment, probeScopes, getUserGroups, canBrowseAsUser, groupExists } from './platform/jira.js';
import { validateTransition } from './payments/service.js';
import { CONFIG } from './config.js';
import { hourlyIntegrityCheck, independentCounts } from './controls/freeze.js';
import { verifyAnchor } from './ledger/anchor.js';
import { checkRecoveryClocks } from './recovery/service.js';
import { setControl } from './controls/store.js';
import { panelHandlers } from './handlers/panel.js';
import { callbackHandlers } from './handlers/callback.js';
import { adminHandlers } from './handlers/admin.js';
import { handleIssueCreated } from './handlers/issueCreated.js';
import { handleIssueUpdated } from './handlers/issueUpdated.js';

const deps = { lookupUser, getIssue, getRequestFields, getChannel, transitionTo, addComment };

// Expected refusals (SoD, UI-only, cooling-off) go back to the UI as data, not as crashes.
// Every refusal is ledgered on the daily refusals ledger first (review R12).
const safe = (name, fn) => asEntry(name, resolverResponse(forgeDb, name, fn, { ensureSchema, onError: (e) => console.error('Safi resolver error', e?.message) }));

const resolverFor = (handlers) => {
  const r = new Resolver();
  for (const [name, fn] of Object.entries(handlers)) r.define(name, safe(name, fn));
  return r.getDefinitions();
};

// Three resolvers, one per UI module. Only callbackResolver can reveal contact values.
export const panelResolver = resolverFor(panelHandlers(forgeDb, { ...deps, isJiraAdmin, getRunFile, getUserGroups }));
export const callbackResolver = resolverFor(callbackHandlers(forgeDb, { ...deps, canBrowse: canBrowseAsUser, isJiraAdmin, getUserGroups }));
export const adminResolver = resolverFor(adminHandlers(forgeDb, { ...deps, isJiraAdmin, runMigrations, listMigrations, expectedMigrationNames, getRunFile, listProjects, getProjectIssueTypes, createWorkItem, addAttachment, probeScopes, getUserGroups, groupExists }));

export const onIssueCreated = asEntry('onIssueCreated', async (event) => {
  await ensureSchema();
  const r = await handleIssueCreated(forgeDb, event, deps);
  console.log('Safi issue-created', JSON.stringify({ key: event?.issue?.key, ...r }));
  return r;
});

export const onIssueUpdated = asEntry('onIssueUpdated', async (event) => {
  await ensureSchema();
  const r = await handleIssueUpdated(forgeDb, event, { ...deps, getRunFile });
  if (r.action !== 'NONE') console.log('Safi in-code hold', JSON.stringify({ key: event?.issue?.key, ...r }));
  return r;
});

// Hourly: migrations, then the whole-ledger integrity check (backlog #7). A failed check raises an alarm
// and freezes releases automatically (SPEC.md 6.7).
export const hourly = asEntry('hourly', async () => {
  await ensureSchema();
  const r = await hourlyIntegrityCheck(forgeDb, verifyAnchor, { now: Date.now() });
  const overdue = await checkRecoveryClocks(forgeDb, Date.now());
  console.log('Safi hourly ledger check', JSON.stringify({ ok: r.ok, frozen: r.frozen, overdueRecoveries: overdue, message: r.message }));
  // 2026-11-15: the check once reported 0 entries on a non-empty ledger. Log what it read and an independent count.
  const counted = await independentCounts(forgeDb).catch((e) => ({ error: String(e?.message ?? e).slice(0, 80) }));
  console.log('Safi hourly ledger counts', JSON.stringify(counted));
  return r;
});

// jira:workflowValidator on the payment-run Approve and Release transitions. The payload carries the
// issue key and status ids (validator docs, VERIFIED). Any error fails closed: the transition is refused.
export const validatePaymentRun = asEntry('validatePaymentRun', async (args) => {
  try {
    await ensureSchema();
    const key = args?.issue?.key;
    const to = await getStatusName(args?.transition?.to?.id);
    const info = await getRunFile(key);
    // No work-type check: wherever an admin attached the validator, a transition to Approved or Released
    // needs Safi's matching payment-run record (fail closed).
    // Evidence for the health check: Forge can't read workflow configuration without manage:jira-configuration.
    await setControl(forgeDb, 'validator_last_seen', JSON.stringify({ at: Date.now(), issueKey: key, to }), Date.now()).catch(() => null);
    const r = await validateTransition(forgeDb, key, to, info.file?.text ?? '');
    if (!r.result) console.log('Safi validator refused', JSON.stringify({ key, to }));
    return r;
  } catch (e) {
    console.error('Safi validator error', e?.message);
    return { result: false, errorMessage: 'Safi could not check this payment run, so it stays where it is. Nothing was sent.' };
  }
});
