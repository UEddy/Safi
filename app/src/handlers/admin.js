// Admin page resolver (jira:adminPage safi-admin). Jira shows admin pages only to admins; the resolver
// checks again (ADMINISTER permission of the calling user) before doing anything.
// Sections: self-test, freeze (kill switch), alarms, break-glass, payee import, demo mode.
// deps: { lookupUser, isJiraAdmin(), runMigrations, listMigrations, expectedMigrations, getRunFile, now }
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
import { demoModeState } from '../registry/demo.js';
import { formatWhen } from '../cases/view.js';
import { setUpJudgeDemo, judgeDemoChecklist } from '../judge/seed.js';
import { CONFIG } from '../config.js';
import { startRecovery, markRecoveryStep, listRecoveries } from '../recovery/service.js';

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
  const opts = (extra = {}) => ({ now: now(), isAdmin: true, ...extra });
  const creatorOf = async (issueKey) => (deps.getRunFile ? (await deps.getRunFile(issueKey).catch(() => null))?.creatorAccountId ?? null : null);
  const name = async (id) => (id ? (await deps.lookupUser(id).catch(() => null))?.displayName ?? 'someone' : null);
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
      const f = await freezeStatus(db);
      const alarms = await openAlarms(db);
      const bg = await listBreakGlass(db);
      const imports = await listImports(db);
      return {
        viewer: actor.humanAccountId,
        freeze: { ...f, since: f.since ? formatWhen(f.since) : null, engagedByName: f.engagedBy === 'Safi' ? 'Safi (automatic)' : await name(f.engagedBy), liftApprovedByMe: f.liftApprovals.includes(actor.humanAccountId), liftApprovals: f.liftApprovals.length },
        alarms: await Promise.all(alarms.map(async (a) => ({ ...a, raisedAt: formatWhen(a.raisedAt), acknowledgedByName: await name(a.acknowledgedBy), mine: a.acknowledgedBy === actor.humanAccountId }))),
        breakGlass: await Promise.all(bg.slice(0, 20).map(async (b) => ({ ...b, requestedAt: formatWhen(b.requestedAt), expiresAt: b.expiresAt ? formatWhen(b.expiresAt) : null, requestedByName: await name(b.requestedBy), mine: b.requestedBy === actor.humanAccountId }))),
        imports: await Promise.all(imports.slice(0, 20).map(async (i) => ({ ...i, proposedAt: formatWhen(i.proposedAt), proposedByName: await name(i.proposedBy), mine: i.proposedBy === actor.humanAccountId, records: i.records.map((r) => ({ ...r, accountVerifiedOn: r.accountVerifiedOn ? formatWhen(r.accountVerifiedOn).split(',')[0] : null, contacts: r.contacts.map((c) => ({ ...c, onFileSince: formatWhen(c.onFileSince).split(',')[0] })) })) }))),
        importColumns: IMPORT_COLUMNS,
        demo: await demoModeState(db),
        demoBanner: CONFIG.demoBanner,
        judgeDemo: await judgeDemoChecklist(db),
        recoveries: await listRecoveries(db, now())
      };
    },
    async engageFreeze(req) { return engageFreeze(db, await admin(req), opts({ reason: req.payload?.reason })); },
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
    async startRecovery(req) { return startRecovery(db, await admin(req), req.payload ?? {}, { now: now() }); },
    async markRecoveryStep(req) { return markRecoveryStep(db, await admin(req), req.payload?.id, req.payload?.step, { note: req.payload?.note, now: now() }); },
    async listProjects(req) {
      await admin(req);
      return deps.listProjects ? deps.listProjects() : [];
    },
    async setUpJudgeDemo(req) {
      const actor = await admin(req);
      return setUpJudgeDemo(db, actor, { projectKey: String(req.payload?.projectKey ?? '').trim().toUpperCase() },
        { isAdmin: true, now: now(), getProjectIssueTypes: deps.getProjectIssueTypes, createWorkItem: deps.createWorkItem, addAttachment: deps.addAttachment });
    },
    async proposeImport(req) { return proposeImport(db, await admin(req), { text: req.payload?.text, source: req.payload?.source }, opts()); },
    async approveImport(req) { return approveImport(db, await admin(req), req.payload?.importId, opts({ reason: req.payload?.reason })); },
    async rejectImport(req) { return rejectImport(db, await admin(req), req.payload?.importId, opts({ reason: req.payload?.reason })); }
  };
}
