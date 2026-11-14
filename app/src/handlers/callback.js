// Callback screen resolver (jira:globalPage safi-callback-screen). The only resolver that can
// reveal an on-file contact value. Bound to callback-resolver in manifest.yml and nowhere else.
// deps: { lookupUser, now }
import { resolveActor, SOURCES } from '../actor/resolve.js';
import { getCase, getRoles, recordCallback } from '../cases/service.js';
import { listContacts } from '../registry/repo.js';
import { callbackOptions } from '../gates/contacts.js';
import { assertCallbackScreen, revealContactForCallback } from '../reveal/contactReveal.js';

export function callbackHandlers(db, deps) {
  const now = () => deps.now ?? Date.now();
  const caller = async (req) => {
    const { accountId } = assertCallbackScreen(req.context);
    return resolveActor({ type: SOURCES.UI, accountId }, deps.lookupUser);
  };
  return {
    // Masked list only. Values are fetched one at a time with revealContact.
    async getCallbackScreen(req) {
      const actor = await caller(req);
      const c = await getCase(db, req.payload?.caseId);
      if (!c) return { case: null };
      const roles = await getRoles(db, c);
      const isVerifier = actor.kind === 'HUMAN' && roles.VERIFIER === actor.humanAccountId;
      const contacts = c.owner_type ? callbackOptions(await listContacts(db, c.owner_type, c.owner_id), now()) : [];
      return { case: { caseId: c.case_id, issueKey: c.issue_key, state: c.state }, isAssignedVerifier: isVerifier, contacts };
    },
    async revealContact(req) {
      const actor = await caller(req);
      return revealContactForCallback(db, { context: req.context, actor, caseId: req.payload?.caseId, contactId: req.payload?.contactId, now: now() });
    },
    async recordCallback(req) {
      const actor = await caller(req);
      return recordCallback(db, req.payload.caseId, actor, req.payload, { now: now() });
    }
  };
}
