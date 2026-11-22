// The role check's outcome in the case Activity (Eddy, 2026-11-22). A row "Checked who may take a role" used to show
// only "Role check for AP-2: approver1": who asked and as whose agent, not that the answer was no. The row now says
// the agent was refused (it counts as the person it acts for) and what the person checked got, read from the ledger
// entry Safi already writes (actor kind and evidence). Planted bugs: P265 the timeline shows the raw reason again;
// P266 the person's result is read the wrong way round.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, NOW, PEOPLE } from './helpers/db.js';
import { seedAcme, openAcmeBankChange, verifyCall } from './helpers/fixtures.js';
import { agentHandlers } from '../src/agent/handlers.js';
import { timeline } from '../src/handlers/panel.js';
import { roleCheckReason } from '../src/cases/view.js';
import { readLedger } from '../src/ledger/read.js';
import { appendLedger } from '../src/ledger/append.js';

const users = { 'u-tunde': { accountType: 'atlassian', displayName: 'Tunde Bello' }, 'u-amara': { accountType: 'atlassian', displayName: 'Amara Okafor' } };
const lookupUser = async (id) => users[id] ?? { accountType: 'atlassian', displayName: id };
const AGENT = 'refused: the agent counts as the person it acts for';

// AP-2 as recorded: callback done by Tunde (the verifier), 0 of 2 approvals.
async function ap2() {
  const db = makeDb();
  const { oldContactId } = await seedAcme(db);
  const c = await openAcmeBankChange(db, { issueKey: 'AP-2' });
  await verifyCall(db, c.case_id, PEOPLE.tunde, { contactId: oldContactId, outcome: 'CONFIRMED', reason: 'Read back', personReached: 'Jo' }, { now: NOW + 1 });
  const ask = (accountId, payload) => agentHandlers(db, { lookupUser, canBrowse: async () => true, now: NOW + 2 }).checkRoleEligibility({ issueKey: 'AP-2', ...payload }, { principal: { accountId } });
  const activity = async () => timeline(await readLedger(db, c.case_id)).filter((r) => r.action === 'ROLE_CHECKED');
  return { db, c, ask, activity };
}

test('P265: AP-2, the verifier\'s agent asks for approver1: the Activity row says the agent was refused, and the verifier is not eligible either', async () => {
  const { ask, activity } = await ap2();
  const out = await ask('u-tunde', { role: 'approver1' });
  assert.match(out.agentForYou, /counts as the person it acts for; an agent can never act as approver1/);
  assert.equal(out.you.eligible, false);
  const [row] = await activity();
  assert.equal(row.badge, 'Agent for person');
  assert.equal(row.text, 'Checked who may take a role');
  assert.equal(row.reason, `Role check for AP-2: approver1, ${AGENT}; the person it acts for is not eligible either.`);
});

test('P266: someone eligible asks through the agent: the agent is still refused; the person is eligible, in Safi\'s own screens', async () => {
  const { ask, activity } = await ap2();
  const out = await ask('u-amara', { role: 'approver1' });
  assert.equal(out.you.eligible, true);
  assert.equal((await activity())[0].reason, `Role check for AP-2: approver1, ${AGENT}; the person it acts for is eligible, in Safi's own screens.`);
});

test('asking about another person names them as the other person asked about, with that person\'s result', async () => {
  const { ask, activity } = await ap2();
  await ask('u-amara', { role: 'approver1', personAccountId: 'u-tunde' });
  assert.equal((await activity())[0].reason, `Role check for AP-2: approver1, ${AGENT}; the other person asked about is not eligible either.`);
});

test('every other row keeps its own reason: other actions, a check with no case, unreadable evidence, a non-agent actor', async () => {
  const { db, c, activity } = await ap2();
  const all = timeline(await readLedger(db, c.case_id));
  for (const r of all.filter((x) => x.action !== 'ROLE_CHECKED')) assert.doesNotMatch(String(r.reason ?? ''), /refused: the agent/);
  const base = { action: 'ROLE_CHECKED', actor_kind: 'AGENT_FOR', reason: 'Role check for AP-404: no Safi case' };
  assert.equal(roleCheckReason({ ...base, evidence_ref: JSON.stringify({ tool: 'check-role-eligibility', issueKey: 'AP-404', role: 'verifier' }) }), null);
  assert.equal(roleCheckReason({ ...base, evidence_ref: '{not json' }), null);
  assert.equal(roleCheckReason({ ...base, evidence_ref: null }), null);
  assert.equal(roleCheckReason({ ...base, actor_kind: 'HUMAN', evidence_ref: JSON.stringify({ checked: 'the person asking', eligible: false }) }), null);
  assert.equal(roleCheckReason({ ...base, action: 'CASE_STATUS_READ', evidence_ref: JSON.stringify({ checked: 'the person asking', eligible: false }) }), null);
  // A row written before 2.20.0 reads the same way: nothing new is stored, the outcome was already in the entry.
  await appendLedger(db, c.case_id, { actor: { kind: 'AGENT_FOR', humanAccountId: 'u-tunde', agentId: 'rovo-action', via: 'action', displayName: 'Tunde Bello' }, action: 'ROLE_CHECKED', reason: 'Role check for AP-2: approver2', evidenceRef: { tool: 'check-role-eligibility', issueKey: 'AP-2', role: 'approver2', checked: 'the person asking', personAccountId: null, eligible: false } }, { now: NOW + 9 });
  assert.equal((await activity())[0].reason, `Role check for AP-2: approver2, ${AGENT}; the person it acts for is not eligible either.`);
});
