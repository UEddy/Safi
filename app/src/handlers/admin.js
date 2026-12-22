// Admin page resolver (jira:adminPage safi-admin). Jira shows admin pages only to admins; the resolver
// checks again (ADMINISTER permission of the calling user) before doing anything.
// Sections: self-test, freeze (kill switch), alarms, break-glass, payee import, demo mode.
// deps: { lookupUser, isJiraAdmin(), runMigrations, listMigrations, expectedMigrationNames, getRunFile, now }
import { randomUUID } from 'node:crypto';
import { assertUiContext } from '../gates/policy.js';
import { resolveActor, SOURCES, KINDS } from '../actor/resolve.js';
import { runSelfTest } from '../selftest/run.js';
import { verifyAnchor } from '../ledger/anchor.js';
import { engageFreeze, approveFreezeLift, freezeStatus } from '../controls/freeze.js';
import { liftStrandedHolds } from '../cases/hold.js';
import { openAlarms, acknowledgeAlarm } from '../controls/alarms.js';
import { requestBreakGlass, approveBreakGlass, listBreakGlass } from '../controls/breakGlass.js';
import { proposeImport, approveImport, rejectImport, listImports, IMPORT_COLUMNS } from '../registry/import.js';
import { demoModeState, refreshDemoDates } from '../registry/demo.js';
import { formatWhen } from '../cases/view.js';
import { setUpJudgeDemo, judgeDemoChecklist, PANEL_HINT, demoAdminAssist, FREEZE_STEP, addMissingJudgeItems, missingJudgeItems } from '../judge/seed.js';
import { judgeSteps } from '../judge/steps.js';
import { runTamperDrill, lastDrill } from '../controls/drill.js';
import { drillStatus } from '../judge/drills.js';
import { isDrillAlarm } from '../controls/alarms.js';
import { isDemoPersonId, demoPersonName } from '../actor/demoPeople.js';
import { CONFIG } from '../config.js';
import { startRecovery, markRecoveryStep, listRecoveries } from '../recovery/service.js';
import { buildHealth } from '../health/report.js';
import { getControl } from '../controls/store.js';
import { getSalt, currentKeyVersion } from '../crypto/hash.js';
import { isFrozen } from '../controls/freeze.js';
import { compareMigrations } from '../db/migrationCheck.js';
import { currentGroups, proposeGroupChange, approveGroupChange, cancelGroupChange, listGroupChanges, seedDemoGroups, LIST_LABEL, GROUP_LISTS, SETTINGS_DELAY_HOURS } from '../settings/groups.js';

const fail = (code, message) => Object.assign(new Error(message), { code });

export function adminHandlers(db, deps) {
  const now = () => deps.now ?? Date.now();
  const admin = async (req) => {
    const { accountId, moduleType } = assertUiContext(req.context);
    if (moduleType !== 'jira:adminPage') throw fail('ADMIN_PAGE_ONLY', 'Available only on the Safi admin page.');
    const actor = await resolveActor({ type: SOURCES.UI, accountId }, deps.lookupUser);
    if (actor.kind !== KINDS.HUMAN) throw fail('NOT_HUMAN', 'Needs a named human.');
    if (!(await deps.isJiraAdmin())) throw fail('NOT_ADMIN', 'Only Jira administrators can use the Safi admin page.');
    return actor;
  };
  const recoveryDeps = async () => ({ isJiraAdmin: deps.isJiraAdmin, getUserGroups: deps.getUserGroups, groups: deps.groups ?? (await currentGroups(db, now())) });
  const opts = (extra = {}) => ({ now: now(), isAdmin: true, ...extra });
  const creatorOf = async (issueKey) => (deps.getRunFile ? (await deps.getRunFile(issueKey).catch(() => null))?.creatorAccountId ?? null : null);
  const name = async (id) => (id ? (isDemoPersonId(id) ? demoPersonName(id) : (await deps.lookupUser(id).catch(() => null))?.displayName ?? 'someone') : null);
  return {
    async runSelfTest(req) {
      const actor = await admin(req);
      return runSelfTest(db, { ...deps, now: now(), runId: randomUUID() }, actor);
    },
    async verifyLedger(req) {
      await admin(req);
      return verifyAnchor(db);
    },
    // One read for the whole page.
    async getControls(req) {
      const actor = await admin(req);
      // Judge mode: the demo admin gives 1 of 2 on a freeze and on open alarms (demo mode only).
      await demoAdminAssist(db, { now: now() });
      // Independent reads in parallel (2026-11-15: each is a separate Forge SQL round trip).
      const [f, alarms, bg, imports, demo, judge, recoveries] = await Promise.all([
        freezeStatus(db), openAlarms(db), listBreakGlass(db), listImports(db), demoModeState(db), judgeDemoChecklist(db), listRecoveries(db, now())
      ]);
      return {
        viewer: actor.humanAccountId,
        freeze: { ...f, since: f.since ? formatWhen(f.since) : null, engagedByName: f.engagedBy === 'Safi' ? 'Safi (automatic)' : await name(f.engagedBy), liftApprovedByMe: f.liftApprovals.includes(actor.humanAccountId), liftApprovals: f.liftApprovals.length, liftApprovers: await Promise.all(f.liftApprovals.map(async (id) => ({ name: await name(id), demo: isDemoPersonId(id) }))) },
        alarms: await Promise.all(alarms.map(async (a) => ({ ...a, drill: isDrillAlarm(a), raisedAt: formatWhen(a.raisedAt), acknowledgedByName: await name(a.acknowledgedBy), acknowledgedByDemo: isDemoPersonId(a.acknowledgedBy), mine: a.acknowledgedBy === actor.humanAccountId }))),
        breakGlass: await Promise.all(bg.slice(0, 20).map(async (b) => ({ ...b, requestedAt: formatWhen(b.requestedAt), expiresAt: b.expiresAt ? formatWhen(b.expiresAt) : null, requestedByName: await name(b.requestedBy), mine: b.requestedBy === actor.humanAccountId }))),
        imports: await Promise.all(imports.slice(0, 20).map(async (i) => ({ ...i, proposedAt: formatWhen(i.proposedAt), proposedByName: await name(i.proposedBy), mine: i.proposedBy === actor.humanAccountId, records: i.records.map((r) => ({ ...r, accountVerifiedOn: r.accountVerifiedOn ? formatWhen(r.accountVerifiedOn).split(',')[0] : null, contacts: r.contacts.map((c) => ({ ...c, onFileSince: formatWhen(c.onFileSince).split(',')[0] })) })) }))),
        importColumns: IMPORT_COLUMNS,
        demo,
        demoBanner: CONFIG.demoBanner,
        lastDrill: demo.on ? await lastDrill(db).then((d) => (d ? { ...d, at: formatWhen(d.at) } : null)) : null,
        judgeDemo: judge ? { ...judge, items: [...judge.items, FREEZE_STEP], steps: judgeSteps(judge.items), missing: missingJudgeItems(judge), drills: demo.on ? await drillStatus(db, judge, actor.humanAccountId) : [] } : null,
        panelHint: PANEL_HINT,
        recoveries
      };
    },
    async engageFreeze(req) {
      const r = await engageFreeze(db, await admin(req), opts({ reason: req.payload?.reason }));
      await demoAdminAssist(db, { now: now() });
      return r;
    },
    // Tamper drill (tamper drill design): demo mode only; the demo admin then gives 1 of 2 on its freeze and alarm.
    async runTamperDrill(req) {
      const r = await runTamperDrill(db, await admin(req), opts({ reason: req.payload?.reason }));
      await demoAdminAssist(db, { now: now() });
      return r;
    },
    async approveFreezeLift(req) { return approveFreezeLift(db, await admin(req), opts({ reason: req.payload?.reason, liftHeldPayees: liftStrandedHolds })); },
    async acknowledgeAlarm(req) { return acknowledgeAlarm(db, await admin(req), req.payload?.alarmId, opts({ note: req.payload?.note })); },
    async requestBreakGlass(req) {
      const actor = await admin(req);
      const key = String(req.payload?.issueKey ?? '').trim().toUpperCase();
      if (!key) throw fail('NO_ISSUE', 'Give the payment run work item key.');
      return requestBreakGlass(db, actor, key, opts({ reason: req.payload?.reason, creatorAccountId: await creatorOf(key) }));
    },
    async approveBreakGlass(req) {
      const actor = await admin(req);
      const [bg] = await db.query('SELECT issue_key FROM break_glass WHERE bg_id = ?', [req.payload?.bgId]);
      return approveBreakGlass(db, actor, req.payload?.bgId, opts({ reason: req.payload?.reason, creatorAccountId: bg ? await creatorOf(bg.issue_key) : null }));
    },
    // Health tab (SPEC.md 10). Gathers facts; buildHealth decides and words them.
    async getHealth(req) {
      await admin(req);
      const t = now();
      const json = async (k) => { const c = await getControl(db, k); try { return c?.value ? JSON.parse(c.value) : null; } catch { return null; } };
      let hashKey;
      try { getSalt(); hashKey = { ok: true, version: currentKeyVersion() }; } catch { hashKey = { ok: false }; }
      let migrations;
      try { migrations = compareMigrations(await deps.listMigrations(), deps.expectedMigrationNames ?? []); } catch { migrations = compareMigrations([], deps.expectedMigrationNames ?? []); }
      return buildHealth({
        now: t, hashKey, migrations,
        ledgerCheck: await json('ledger_check'), frozen: await isFrozen(db), openAlarms: (await openAlarms(db)).length,
        overdueRecoveries: (await listRecoveries(db, t)).filter((r) => r.overdue).length,
        scopeProbes: deps.probeScopes ? await deps.probeScopes().catch(() => []) : [],
        validatorLastSeen: await json('validator_last_seen'), agentLastSeen: await json('agent_last_seen'), demo: await demoModeState(db),
        groups: await currentGroups(db, now()), pendingSettings: (await listGroupChanges(db)).filter((c) => c.state === 'PROPOSED' || c.state === 'APPROVED').length
      });
    },
    async startRecovery(req) { return startRecovery(db, await admin(req), req.payload ?? {}, { now: now(), access: await recoveryDeps() }); },
    async markRecoveryStep(req) { return markRecoveryStep(db, await admin(req), req.payload?.id, req.payload?.step, { note: req.payload?.note, now: now(), access: await recoveryDeps() }); },
    async listProjects(req) {
      await admin(req);
      return deps.listProjects ? deps.listProjects() : [];
    },
    async setUpJudgeDemo(req) {
      const actor = await admin(req);
      const r = await setUpJudgeDemo(db, actor, { projectKey: String(req.payload?.projectKey ?? '').trim().toUpperCase() },
        { isAdmin: true, now: now(), getProjectIssueTypes: deps.getProjectIssueTypes, createWorkItem: deps.createWorkItem, addAttachment: deps.addAttachment });
      // Judge mode: seed the approver, AP and payroll groups with one of the admin's groups (demo mode only, never
      // over groups already set). Pressing the button again retries this if the group lookup failed.
      await seedDemoGroups(db, actor, { getUserGroups: deps.getUserGroups, now: now() });
      return r;
    },

    // Back after a few days: the cooling-off sample contacts go back to their day-one ages (registry/demo.js).
    async refreshDemoDates(req) {
      return refreshDemoDates(db, await admin(req), { now: now(), isAdmin: true });
    },

    // A judge demo set up before an item existed gets it here (demo mode only; seed.js addMissingJudgeItems).
    async addMissingJudgeItems(req) {
      const actor = await admin(req);
      return addMissingJudgeItems(db, actor, { isAdmin: true, now: now(), getProjectIssueTypes: deps.getProjectIssueTypes, createWorkItem: deps.createWorkItem });
    },

    async proposeImport(req) { return proposeImport(db, await admin(req), { text: req.payload?.text, source: req.payload?.source }, opts()); },
    async approveImport(req) { return approveImport(db, await admin(req), req.payload?.importId, opts({ reason: req.payload?.reason })); },
    // Group settings (review R3; THREAT-MODEL.md B5, backlog #10): dual control with a delay.
    async getSettings(req) {
      const actor = await admin(req);
      const groups = await currentGroups(db, now());
      const changes = await Promise.all((await listGroupChanges(db)).map(async (ch) => ({ ...ch, proposedAt: formatWhen(ch.proposedAt), effectiveAt: ch.effectiveAt ? formatWhen(ch.effectiveAt) : null, proposedByName: await name(ch.proposedBy), mine: ch.proposedBy === actor.humanAccountId })));
      return { lists: GROUP_LISTS.map((k) => ({ key: k, label: LIST_LABEL[k], groups: groups[k] ?? [] })), seededForDemo: Boolean(groups.seededForDemo), delayHours: SETTINGS_DELAY_HOURS, changes };
    },
    async proposeGroupChange(req) { return proposeGroupChange(db, await admin(req), { setting: req.payload?.setting, groups: req.payload?.groups, reason: req.payload?.reason }, opts({ groupExists: deps.groupExists })); },
    async approveGroupChange(req) { return approveGroupChange(db, await admin(req), req.payload?.changeId, opts({ reason: req.payload?.reason })); },
    async cancelGroupChange(req) { return cancelGroupChange(db, await admin(req), req.payload?.changeId, opts({ reason: req.payload?.reason })); },
    async rejectImport(req) { return rejectImport(db, await admin(req), req.payload?.importId, opts({ reason: req.payload?.reason })); }
  };
}
