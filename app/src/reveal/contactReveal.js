// The ONLY module that reads contacts.value_display (the dialable on-file number).
// Rules (SPEC.md 7.2):
//   - only on the callback screen (the jira:globalPage module, through callback-resolver);
//   - only to the case's assigned verifier, a resolved HUMAN, while the case is HELD;
//   - only for a contact that is selectable for a callback (ACTIVE, on file long enough);
//   - every reveal is a ledger event, written BEFORE the value is read;
//   - never reachable from a Rovo action, rovo:skill or MCP tool (contact-reveal.test.js).
import { assertUiContext, authorize } from '../gates/policy.js';
import { assertSelectableContact } from '../gates/contacts.js';
import { appendLedger } from '../ledger/append.js';
import { getCase, getRoles } from '../cases/service.js';
import { getContact } from '../registry/repo.js';
import { STATES } from '../cases/stateMachine.js';

export const CALLBACK_SCREEN_MODULE_KEY = 'safi-callback-screen';

const fail = (code, message) => Object.assign(new Error(message), { code });

export function assertCallbackScreen(context) {
  const ui = assertUiContext(context);
  if (ui.moduleType !== 'jira:globalPage' || context.moduleKey !== CALLBACK_SCREEN_MODULE_KEY) {
    throw fail('CALLBACK_SCREEN_ONLY', 'Contact values are shown only on the Safi callback screen.');
  }
  return ui;
}

async function refuse(db, caseId, actor, code, message, now) {
  await appendLedger(db, caseId, { actor, action: 'CONTACT_REVEAL_REFUSED', reason: message, evidenceRef: { code } }, { now });
  throw fail(code, message);
}

export async function revealContactForCallback(db, { context, actor, caseId, contactId, now = Date.now() }) {
  assertCallbackScreen(context);
  const c = await getCase(db, caseId);
  if (!c) throw fail('CASE_NOT_FOUND', 'Case not found');
  const auth = authorize('REVEAL_CONTACT', actor);
  if (!auth.ok) return refuse(db, caseId, actor, auth.code, auth.message, now);
  if (c.state !== STATES.HELD) return refuse(db, caseId, actor, 'WRONG_STATE', `Contacts are revealed only while the case is HELD (now ${c.state}).`, now);
  const roles = await getRoles(db, c);
  if (!roles.VERIFIER || roles.VERIFIER !== actor.humanAccountId) {
    return refuse(db, caseId, actor, 'NOT_ASSIGNED_VERIFIER', 'Only the assigned verifier can see on-file contact values.', now);
  }
  const contact = await getContact(db, contactId);
  const sel = assertSelectableContact(contact, { ownerType: c.owner_type, ownerId: c.owner_id }, now);
  if (!sel.ok) return refuse(db, caseId, actor, sel.code, `Contact not usable for a callback: ${sel.detail ?? sel.code}`, now);

  // Ledger first: if the reveal cannot be recorded, the value is not shown.
  await appendLedger(db, caseId, {
    actor, action: 'CONTACT_REVEALED', field: 'contact', newValue: contact.value_masked,
    reason: 'Shown on the callback screen to the assigned verifier', evidenceRef: { contactId, moduleKey: context.moduleKey, contactAgeDays: sel.ageDays }
  }, { now });
  const [row] = await db.query('SELECT value_display FROM contacts WHERE contact_id = ?', [contactId]);
  return { contactId, kind: contact.kind, value: row.value_display, ageDays: sel.ageDays };
}
