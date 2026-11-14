// Admin page resolver (jira:adminPage safi-admin). Jira shows admin pages only to admins; the
// resolver checks again (ADMINISTER permission of the calling user) before doing anything.
// deps: { lookupUser, isJiraAdmin(), runMigrations, listMigrations, expectedMigrations, now }
import { randomUUID } from 'node:crypto';
import { assertUiContext } from '../gates/policy.js';
import { resolveActor, SOURCES, KINDS } from '../actor/resolve.js';
import { runSelfTest } from '../selftest/run.js';
import { verifyAnchor } from '../ledger/anchor.js';

const fail = (code, message) => Object.assign(new Error(message), { code });

export function adminHandlers(db, deps) {
  const admin = async (req) => {
    const { accountId, moduleType } = assertUiContext(req.context);
    if (moduleType !== 'jira:adminPage') throw fail('ADMIN_PAGE_ONLY', 'Available only on the Safi admin page.');
    const actor = await resolveActor({ type: SOURCES.UI, accountId }, deps.lookupUser);
    if (actor.kind !== KINDS.HUMAN) throw fail('NOT_HUMAN', 'Needs a named human.');
    if (!(await deps.isJiraAdmin())) throw fail('NOT_ADMIN', 'Only Jira administrators can run the self-test.');
    return actor;
  };
  return {
    async runSelfTest(req) {
      const actor = await admin(req);
      const now = deps.now ?? Date.now();
      return runSelfTest(db, { ...deps, now, runId: randomUUID() }, actor);
    },
    async verifyLedger(req) {
      await admin(req);
      return verifyAnchor(db);
    }
  };
}
