// avi:jira:created:issue -> open a case and hold the payee (gate rows 1 and 2).
// deps: { getIssue(key), getRequestFields(key), getChannel(key), lookupUser(accountId), now }
import { classifyIssue, chooseIntake } from '../intake/parse.js';
import { resolveActor, SOURCES } from '../actor/resolve.js';
import { openCase, CASE_TYPES } from '../cases/service.js';
import { hashAccount } from '../crypto/hash.js';
import { OWNER } from '../registry/repo.js';
import { looksLikeRun } from '../gates/inCodeHold.js';
import { registerRun } from '../payments/service.js';

async function employeePayeeFor(db, accountId) {
  if (!accountId) return null;
  const rows = await db.query('SELECT payee_id FROM employees_payees WHERE account_id = ?', [accountId]);
  return rows[0]?.payee_id ?? null;
}

export async function handleIssueCreated(db, event, deps) {
  const key = event?.issue?.key;
  if (!key) return { skipped: 'no issue key' };
  const issue = await deps.getIssue(key);
  // A work item created as a payment run (work type or label): Safi records it now, so it stays gated.
  if (looksLikeRun(issue.fields)) return { ...(await registerRun(db, key, { now: deps.now ?? Date.now(), source: 'work type or label at creation' })), paymentRun: true };
  const type = classifyIssue(issue);
  if (!type) return { skipped: 'not a Safi request' };

  const fields = issue.fields ?? {};
  const requestFieldValues = deps.getRequestFields ? await deps.getRequestFields(key) : null;
  const channel = deps.getChannel ? await deps.getChannel(key) : null;
  const { source, values } = chooseIntake({ requestFieldValues, channel, description: fields.description });
  const reporterId = fields.reporter?.accountId ?? null;
  const requester = await resolveActor({ type: SOURCES.JSM_REPORTER, accountId: reporterId }, deps.lookupUser);
  const filer = await resolveActor({ type: SOURCES.EVENT, accountId: event.atlassianId ?? reporterId }, deps.lookupUser);

  let ownerType = OWNER.VENDOR;
  let ownerId = values.vendor_id ?? null;
  if (type === CASE_TYPES.PAYROLL_BANK_CHANGE) {
    ownerType = OWNER.EMPLOYEE;
    ownerId = values.payee_id ?? (await employeePayeeFor(db, reporterId));
  }

  let requestedAccount = null;
  let accountError = null;
  if (values.account) {
    try {
      requestedAccount = { ...hashAccount({ scheme: values.account_scheme, account: values.account, bankCode: values.bank_code }), bankCountry: values.bank_country ?? null };
    } catch (e) {
      accountError = e.message; // the case still opens and holds; it cannot be released (no readable account)
    }
  }
  const requestedContact = type === CASE_TYPES.VENDOR_CONTACT_CHANGE && (values.phone || values.email)
    ? { kind: values.phone ? 'PHONE' : 'EMAIL', value: values.phone ?? values.email } : null;

  const c = await openCase(db, { issueKey: key, type, ownerType, ownerId, requester, filer, requestedAccount, requestedContact, intakeSource: source }, { now: deps.now ?? Date.now() });
  return { caseId: c.case_id, state: c.state, type, accountError, intakeSource: source, channel };
}
