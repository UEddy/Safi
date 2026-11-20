// One block per row of the SPEC.md section 3 gate table.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDb, NOW, DAY, PEOPLE, agentFor } from './helpers/db.js';
import { seedAcme, openAcmeBankChange, verifyCall } from './helpers/fixtures.js';
import { GATE_TABLE, AUTHORITY, authorize, assertUiContext, draftLabel, startRecoveryClock } from '../src/gates/policy.js';
import { callbackOptions } from '../src/gates/contacts.js';
import { checkApprove, checkRelease, showReleaseTransition, BLOCKS } from '../src/gates/paymentRun.js';
import { decideInCodeHold } from '../src/gates/inCodeHold.js';
import { detectTamper } from '../src/gates/tamper.js';
import { isSafeToPay } from '../src/gates/safeToPay.js';
import { recordCallback, approve, reject, getCase, APPROVAL_MEANING } from '../src/cases/service.js';
import { nextState, canTransition, EVENTS, STATES } from '../src/cases/stateMachine.js';
import { getPayee, OWNER } from '../src/registry/repo.js';
import { readLedger } from '../src/ledger/read.js';
import { SAFI_ACTOR } from '../src/cases/hold.js';

const ok = { reconfirm: true, meaning: APPROVAL_MEANING, reason: 'ok' };
const confirmed = (contactId) => ({ contactId, outcome: 'CONFIRMED', reason: 'read back' });
const SYSTEM_FROM_EVENT = { kind: 'SYSTEM', via: 'event', displayName: 'Automation for Jira' }; // an app service account, not Safi
const ALL_NON_HUMANS = [SAFI_ACTOR, SYSTEM_FROM_EVENT, agentFor(PEOPLE.ngozi), { kind: 'AGENT', agentId: 'x', via: 'event' },
  PEOPLE.supplier, { kind: 'UNKNOWN', via: 'ui' }];

function specGateRows() {
  const spec = readFileSync(new URL('../../SPEC.md', import.meta.url), 'utf8');
  const section = spec.split('## 3. Gate table')[1].split('**Agent capability proof')[0];
  return section.split('\n').filter((l) => /^\| /.test(l) && !/^\| (Step|---)/.test(l))
    .map((l) => l.split('|').map((c) => c.trim())).map(([, step, who]) => ({ step, who }));
}

describe('gate table matches SPEC.md section 3', () => {
  test('same steps, same order, same authority', () => {
    const spec = specGateRows();
    assert.equal(spec.length, GATE_TABLE.length);
    const expectAuthority = (who) => who.startsWith('HUMAN + CODE') ? AUTHORITY.HUMAN_CODE
      : who.startsWith('HUMAN, outside') ? AUTHORITY.OUTSIDE : who.startsWith('HUMAN') ? AUTHORITY.HUMAN
      : who.startsWith('AGENT') ? AUTHORITY.AGENT : AUTHORITY.CODE;
    spec.forEach((row, i) => {
      assert.ok(row.step.replace(/`/g, '').startsWith(GATE_TABLE[i].step), `${row.step} vs ${GATE_TABLE[i].step}`);
      assert.equal(GATE_TABLE[i].authority, expectAuthority(row.who), row.step);
    });
  });
});

describe('row 1: Open case from request (CODE, trigger)', () => {
  test('a request opens a case automatically and only Safi code may open one', async () => {
    const db = makeDb();
    await seedAcme(db);
    const c = await openAcmeBankChange(db);
    assert.equal(c.state, STATES.HELD);
    assert.equal((await readLedger(db, c.case_id))[0].actor_kind, 'SYSTEM');
    for (const a of [PEOPLE.ngozi, ...ALL_NON_HUMANS.filter((x) => x !== SAFI_ACTOR)]) assert.equal(authorize('OPEN_CASE', a).ok, false);
  });
});

describe('row 2: Place hold (CODE, Safi-only write)', () => {
  test('opening a case puts the payee on HOLD with a Safi ledger row', async () => {
    const db = makeDb();
    await seedAcme(db);
    const c = await openAcmeBankChange(db);
    assert.equal((await getPayee(db, OWNER.VENDOR, 'V-1001')).status, 'HOLD');
    const hold = (await readLedger(db, c.case_id)).find((r) => r.action === 'HOLD_PLACED');
    assert.equal(hold.actor_kind, 'SYSTEM');
    assert.equal(hold.old_value, 'ACTIVE');
  });
  test('no human, agent or other app may place or lift a hold directly', () => {
    for (const a of [PEOPLE.ngozi, ...ALL_NON_HUMANS.filter((x) => x !== SAFI_ACTOR)]) assert.equal(authorize('PLACE_HOLD', a).ok, false);
  });
});

describe('row 3: Compute risk signals (CODE, advisory only)', () => {
  test('signals are not an input to any transition', () => {
    // The state machine takes (state, event) only; there is no event a signal can raise.
    for (const e of Object.values(EVENTS)) assert.doesNotMatch(e, /SIGNAL/);
    assert.equal(canTransition(STATES.HELD, EVENTS.APPROVED_SECOND), false);
    assert.throws(() => nextState(STATES.HELD, EVENTS.APPROVED_FIRST), { code: 'ILLEGAL_TRANSITION' });
  });
  test('a case with zero signals is held exactly like one with many (F03)', async () => {
    const db = makeDb();
    await seedAcme(db);
    const c = await openAcmeBankChange(db);
    assert.equal((await db.query('SELECT COUNT(*) AS n FROM signals'))[0].n, 0);
    assert.equal(c.state, STATES.HELD);
  });
});

describe('row 4: Explain / draft (AGENT, drafts only)', () => {
  test('drafts are labelled with the human the agent acts for', () => {
    assert.equal(draftLabel(agentFor(PEOPLE.ngozi)), 'Drafted by a Rovo agent using Safi\'s actions, for Ngozi Adeyemi');
    assert.throws(() => draftLabel({ kind: 'AGENT', agentId: 'x' }), /named human/);
  });
  test('drafting is allowed for AGENT_FOR, but no deciding step is', () => {
    const a = agentFor(PEOPLE.ngozi);
    assert.equal(authorize('DRAFT_TEXT', a).ok, true);
    assert.equal(authorize('DRAFT_TEXT', { kind: 'AGENT', agentId: 'x' }).ok, false);
    for (const op of ['RECORD_CALLBACK', 'APPROVE', 'REJECT', 'RUN_APPROVE', 'RUN_RELEASE', 'START_RECOVERY_CLOCK', 'WRITE_VERIFIED_ACCOUNT', 'PLACE_HOLD']) {
      assert.equal(authorize(op, a).ok, false, op);
    }
  });
});

describe('row 5: Choose callback contact (CODE, on file at least N days)', () => {
  test('contacts under 14 days are listed but not selectable, with the reason', () => {
    const opts = callbackOptions([
      { contact_id: 'old', kind: 'PHONE', on_file_since: NOW - 400 * DAY, status: 'ACTIVE' },
      { contact_id: 'new', kind: 'PHONE', on_file_since: NOW - 10 * DAY, status: 'ACTIVE' },
      { contact_id: 'edge', kind: 'PHONE', on_file_since: NOW - 14 * DAY, status: 'ACTIVE' },
      { contact_id: 'gone', kind: 'PHONE', on_file_since: NOW - 900 * DAY, status: 'RETIRED' }
    ], NOW);
    assert.deepEqual(opts.map((o) => [o.contactId, o.selectable]), [['old', true], ['new', false], ['edge', true], ['gone', false]]);
    assert.equal(opts[1].reason, 'on file 10 days, cooling off');
  });
  test('a contact that belongs to another payee is refused', async () => {
    const db = makeDb();
    const { oldContactId } = await seedAcme(db);
    await db.exec("UPDATE contacts SET owner_id = 'V-2002' WHERE contact_id = ?", [oldContactId]);
    const c = await openAcmeBankChange(db);
    await assert.rejects(verifyCall(db, c.case_id, PEOPLE.tunde, confirmed(oldContactId), { now: NOW }), { code: 'CONTACT_NOT_ON_FILE_FOR_PAYEE' });
  });
});

describe('row 6: Make callback and record outcome (HUMAN verifier, UI-only, verifier != requester)', () => {
  test('only a resolved human who is not the requester', async () => {
    const db = makeDb();
    const { oldContactId } = await seedAcme(db);
    const c = await openAcmeBankChange(db, { requester: PEOPLE.buyer });
    for (const a of ALL_NON_HUMANS) await assert.rejects(verifyCall(db, c.case_id, a, confirmed(oldContactId), { now: NOW }));
    await assert.rejects(verifyCall(db, c.case_id, PEOPLE.buyer, confirmed(oldContactId), { now: NOW }), { code: 'IS_REQUESTER' });
    const r = await verifyCall(db, c.case_id, PEOPLE.tunde, confirmed(oldContactId), { now: NOW });
    assert.equal(r.state, STATES.AWAITING_APPROVAL);
  });
  test('the gate is UI-only', () => assert.equal(GATE_TABLE.find((g) => g.op === 'RECORD_CALLBACK').uiOnly, true));
});

describe('row 7: Approve x2 (HUMAN, UI-only, re-confirmation, distinct people)', () => {
  test('distinct from requester, verifier and each other; re-confirmed', async () => {
    const db = makeDb();
    const { oldContactId } = await seedAcme(db);
    const c = await openAcmeBankChange(db, { requester: PEOPLE.buyer });
    await verifyCall(db, c.case_id, PEOPLE.tunde, confirmed(oldContactId), { now: NOW });
    await assert.rejects(approve(db, c.case_id, PEOPLE.buyer, ok, { now: NOW }), { code: 'IS_REQUESTER' });
    await assert.rejects(approve(db, c.case_id, PEOPLE.tunde, ok, { now: NOW }), { code: 'IS_VERIFIER' });
    await assert.rejects(approve(db, c.case_id, PEOPLE.amara, { ...ok, reconfirm: false }, { now: NOW }), { code: 'NOT_RECONFIRMED' });
    for (const a of ALL_NON_HUMANS) await assert.rejects(approve(db, c.case_id, a, ok, { now: NOW }));
    await approve(db, c.case_id, PEOPLE.amara, ok, { now: NOW });
    // H3: amara again counts once (no second slot), so the release still needs kemi.
    assert.equal((await approve(db, c.case_id, PEOPLE.amara, ok, { now: NOW })).state, STATES.AWAITING_APPROVAL);
    assert.equal((await approve(db, c.case_id, PEOPLE.kemi, ok, { now: NOW })).state, STATES.RELEASED);
  });
});

describe('row 8: Write verified account, lift hold (CODE, only after CODE checks on HUMAN inputs)', () => {
  test('no actor but Safi itself may write a verified account', () => {
    for (const a of [PEOPLE.ngozi, ...ALL_NON_HUMANS.filter((x) => x !== SAFI_ACTOR)]) assert.equal(authorize('WRITE_VERIFIED_ACCOUNT', a).ok, false);
    assert.equal(authorize('WRITE_VERIFIED_ACCOUNT', SAFI_ACTOR).ok, true);
  });
  test('release is refused if the stored roles are not four distinct humans, even with two approvals', async () => {
    const db = makeDb();
    const { oldContactId } = await seedAcme(db);
    const c = await openAcmeBankChange(db);
    await verifyCall(db, c.case_id, PEOPLE.tunde, confirmed(oldContactId), { now: NOW });
    await approve(db, c.case_id, PEOPLE.amara, ok, { now: NOW });
    // Out-of-band edit: someone rewrites the verifier role to the first approver.
    await db.exec("UPDATE case_roles SET human_account_id = 'u-amara' WHERE case_id = ? AND role = 'VERIFIER'", [c.case_id]);
    await assert.rejects(approve(db, c.case_id, PEOPLE.kemi, ok, { now: NOW }));
    assert.notEqual((await getCase(db, c.case_id)).state, STATES.RELEASED);
    assert.equal((await getPayee(db, OWNER.VENDOR, 'V-1001')).status, 'HOLD');
  });
});

describe('row 9: Reject / escalate fraud (HUMAN, any verifier or approver)', () => {
  test('a verifier or approver may reject with a reason; agents and the requester may not', async () => {
    const db = makeDb();
    const { oldContactId } = await seedAcme(db);
    const c = await openAcmeBankChange(db, { requester: PEOPLE.buyer });
    await verifyCall(db, c.case_id, PEOPLE.tunde, confirmed(oldContactId), { now: NOW });
    await assert.rejects(reject(db, c.case_id, agentFor(PEOPLE.tunde), { reason: 'x' }, { now: NOW }), { code: 'AGENT_CANNOT_ACT' });
    await assert.rejects(reject(db, c.case_id, PEOPLE.buyer, { reason: 'x' }, { now: NOW }), { code: 'IS_REQUESTER' });
    const r = await reject(db, c.case_id, PEOPLE.tunde, { reason: 'Fraud suspected', fraudSuspected: true }, { now: NOW });
    assert.equal(r.state, STATES.REJECTED);
    assert.equal(r.fraud_suspected, 1);
  });
});

// Payment-run fixtures for rows 10 to 12.
const H = (x) => 'h'.repeat(63) + x;
const registry = (over = {}) => ({
  vendors: new Map([['V-1', { status: 'ACTIVE' }], ['V-2', { status: 'ACTIVE' }], ['V-3', { status: 'HOLD' }]]),
  verified: new Map([['V-1', [{ account_version_id: 'a1', account_hash: H('1'), verified_at: NOW - 400 * DAY }]],
    ['V-2', [{ account_version_id: 'a2', account_hash: H('2'), verified_at: NOW - 400 * DAY }]],
    ['V-3', [{ account_version_id: 'a3', account_hash: H('3'), verified_at: NOW - 400 * DAY }]]]),
  owners: new Map([[H('1'), new Set(['V-1'])], [H('2'), new Set(['V-2'])], [H('3'), new Set(['V-3'])]]),
  ...over
});
const lines = [{ payment_id: 'P1', vendor_id: 'V-1', account_hash: H('1') }, { payment_id: 'P2', vendor_id: 'V-2', account_hash: H('2') }];
const codes = (r) => r.blocks.map((b) => b.code);
const approved = () => checkApprove({ approver: PEOPLE.amara, creatorAccountId: PEOPLE.ngozi.humanAccountId, fileHash: 'F', lines, registry: registry(), registryVersion: 7 });
const releaseInput = (over = {}) => ({ fileHash: 'F', approvedFileHash: 'F', lines, snapshot: approved().snapshot, registry: registry(), now: NOW, ...over });

describe('row 10: Payment run Draft -> Approved (HUMAN + CODE)', () => {
  test('a human who is not the creator approves a clean file; snapshot and hash are kept', () => {
    const r = approved();
    assert.equal(r.ok, true);
    assert.equal(r.approvedFileHash, 'F');
    assert.equal(r.registryVersionAtApproval, 7);
    assert.deepEqual(r.snapshot.map((s) => s.verified_account_version_at_approval), ['a1', 'a2']);
  });
  test('creator, agents and non-humans cannot approve; held payees block approval', () => {
    const base = { creatorAccountId: PEOPLE.ngozi.humanAccountId, fileHash: 'F', lines, registry: registry(), registryVersion: 7 };
    assert.deepEqual(codes(checkApprove({ ...base, approver: PEOPLE.ngozi })), [BLOCKS.SELF_APPROVAL]);
    assert.deepEqual(codes(checkApprove({ ...base, approver: agentFor(PEOPLE.amara) })), [BLOCKS.NOT_HUMAN]);
    const held = checkApprove({ ...base, approver: PEOPLE.amara, lines: [{ payment_id: 'P3', vendor_id: 'V-3', account_hash: H('3') }] });
    assert.deepEqual(codes(held), [BLOCKS.B4]);
  });
});

describe('row 11: Payment run Approved -> Released (HUMAN + CODE, B1 to B7)', () => {
  test('clean release passes', () => assert.equal(checkRelease(releaseInput()).ok, true));
  test('F21 B1: file replaced after approval', () => assert.deepEqual(codes(checkRelease(releaseInput({ fileHash: 'G' }))), [BLOCKS.B1]));
  test('F20 B2: change-and-revert, line differs from the approval snapshot', () => {
    const swapped = [lines[0], { ...lines[1], account_hash: H('9') }];
    const r = checkRelease(releaseInput({ lines: swapped }));
    assert.ok(codes(r).includes(BLOCKS.B2));
    assert.equal(r.blocks.find((b) => b.code === BLOCKS.B2).paymentId, 'P2');
  });
  test('F22 B3: registry changed since approval', () => {
    const reg = registry();
    reg.verified.set('V-2', [{ account_version_id: 'a2b', account_hash: H('8'), verified_at: NOW - 100 * DAY }]);
    assert.deepEqual(codes(checkRelease(releaseInput({ registry: reg }))), [BLOCKS.B3]);
  });
  test('F08 B4: payee on hold now', () => {
    const reg = registry();
    reg.vendors.set('V-2', { status: 'HOLD' });
    assert.deepEqual(codes(checkRelease(releaseInput({ registry: reg }))), [BLOCKS.B4]);
  });
  test('F24 B5: unknown vendor', () => {
    const r = checkRelease(releaseInput({ lines: [...lines, { payment_id: 'P9', vendor_id: 'V-404', account_hash: H('1') }] }));
    assert.ok(codes(r).includes(BLOCKS.B5));
  });
  test('F23 B6: one account under two vendor IDs', () => {
    const reg = registry();
    reg.owners.set(H('2'), new Set(['V-2', 'V-1']));
    assert.ok(codes(checkRelease(releaseInput({ registry: reg }))).includes(BLOCKS.B6));
  });
  test('B7: first payment to a newly verified account needs its extra confirmation', () => {
    const reg = registry();
    reg.verified.set('V-2', [{ account_version_id: 'a2', account_hash: H('2'), verified_at: NOW - 5 * DAY }]);
    assert.deepEqual(codes(checkRelease(releaseInput({ registry: reg }))), [BLOCKS.B7]);
    assert.equal(checkRelease(releaseInput({ registry: reg, firstPayment: { confirmations: new Set(['P2']) } })).ok, true);
    assert.equal(checkRelease(releaseInput({ registry: reg, firstPayment: { paidAccountHashes: new Set([H('2')]) } })).ok, true);
  });
  test('F50 B8: a DORMANT or PENDING payee is blocked at approve and release, even with a matching account (THREAT-MODEL.md A14)', () => {
    for (const status of ['DORMANT', 'PENDING']) {
      const reg = registry();
      reg.vendors.set('V-2', { status });
      assert.deepEqual(codes(checkRelease(releaseInput({ registry: reg }))), [BLOCKS.B8], status);
      const a = checkApprove({ approver: PEOPLE.amara, creatorAccountId: PEOPLE.ngozi.humanAccountId, fileHash: 'F', lines, registry: reg, registryVersion: 7 });
      assert.deepEqual(codes(a), [BLOCKS.B8], status);
      assert.equal(a.blocks[0].paymentId, 'P2');
    }
  });
  test('a release with no approval record at all is blocked', () => {
    assert.ok(codes(checkRelease(releaseInput({ approvedFileHash: null, snapshot: [] }))).includes(BLOCKS.B1));
  });
  test('the in-code hold backs the validator (see row 10 and 11 backstop)', () => {
    const r = decideInCodeHold({ issueTypeName: 'Payment run', change: { from: 'Approved', to: 'Released' }, ledger: { hasApproved: true, hasReleased: false } });
    assert.deepEqual(r, { action: 'REVERT', to: 'Approved', reason: 'Payment run reached Released without a Safi release record.' });
  });
});

describe('row 12: Hide release while blocked (CODE, cosmetic)', () => {
  test('the condition gives the same answer as the release gate', () => {
    assert.equal(showReleaseTransition(releaseInput()), true);
    assert.equal(showReleaseTransition(releaseInput({ fileHash: 'G' })), false);
  });
});

describe('row 13: Detect tampering (CODE, re-hold, flag, log)', () => {
  test('F25 / F30: a protected change with no matching Safi ledger row is tampering, whoever did it', () => {
    const change = { field: 'verified_account', newValue: '****9999', at: NOW };
    for (const by of [PEOPLE.ngozi, SYSTEM_FROM_EVENT, { kind: 'AGENT', agentId: 'remote' }]) {
      const r = detectTamper({ change, safiWrites: [], changedBy: by });
      assert.equal(r.tamper, true);
      assert.deepEqual(r.actions, ['REHOLD', 'FLAG', 'LOG']);
    }
  });
  test('a change Safi itself wrote (same field, value, time window) is not tampering', () => {
    const change = { field: 'verified_account', newValue: '****9999', at: NOW };
    assert.equal(detectTamper({ change, safiWrites: [{ field: 'verified_account', new_value: '****9999', ts: NOW - 1000 }], changedBy: SAFI_ACTOR }).tamper, false);
    assert.equal(detectTamper({ change, safiWrites: [{ field: 'verified_account', new_value: '****1111', ts: NOW }], changedBy: SAFI_ACTOR }).tamper, true);
  });
});

describe('row 14: is_safe_to_pay answers (CODE, read-only)', () => {
  const vendor = { status: 'ACTIVE' };
  const accts = [{ account_hash: H('1'), verified_at: NOW - 400 * DAY }];
  test('F34 verified account: PAY, VERIFIED_MATCH, registry_version', () => {
    const r = isSafeToPay({ vendor, verifiedAccounts: accts, accountHash: H('1'), registryVersion: 7, now: NOW });
    assert.equal(r.decision, 'PAY');
    assert.equal(r.reason_code, 'VERIFIED_MATCH');
    assert.equal(r.registry_version, 7);
  });
  test('F32 held vendor: DO_NOT_PAY, ON_HOLD', () => {
    assert.equal(isSafeToPay({ vendor: { status: 'HOLD' }, verifiedAccounts: accts, accountHash: H('1'), registryVersion: 7, now: NOW }).reason_code, 'ON_HOLD');
  });
  test('F33 non-registry account: DO_NOT_PAY, ACCOUNT_MISMATCH, account never revealed', () => {
    const r = isSafeToPay({ vendor, verifiedAccounts: accts, accountHash: H('9'), registryVersion: 7, now: NOW });
    assert.equal(r.reason_code, 'ACCOUNT_MISMATCH');
    assert.doesNotMatch(JSON.stringify(r), new RegExp(H('1')));
  });
  test('F50 B8: a DORMANT, PENDING or otherwise not-ACTIVE payee never gets PAY, even with the matching account; a freeze makes everything DO_NOT_PAY', () => {
    const acct = [{ account_hash: 'h1', verified_at: NOW - 400 * DAY }];
    for (const [status, code] of [['DORMANT', 'NOT_ACTIVE'], ['PENDING', 'PENDING_VERIFICATION'], ['RETIRED', 'NOT_ACTIVE'], ['HOLD', 'ON_HOLD']]) {
      const r = isSafeToPay({ vendor: { status }, verifiedAccounts: acct, accountHash: 'h1', registryVersion: 3, now: NOW });
      assert.equal(r.decision, 'DO_NOT_PAY', status);
      assert.equal(r.reason_code, code, status);
    }
    assert.equal(isSafeToPay({ vendor: { status: 'ACTIVE' }, verifiedAccounts: acct, accountHash: 'h1', registryVersion: 3, now: NOW }).decision, 'PAY');
    assert.equal(isSafeToPay({ vendor: { status: 'ACTIVE' }, verifiedAccounts: acct, accountHash: 'h1', registryVersion: 3, now: NOW, frozen: true }).reason_code, 'FROZEN');
  });
  test('unknown vendor, pending vendor, first-payment watch', () => {
    assert.equal(isSafeToPay({ vendor: null, verifiedAccounts: [], accountHash: H('1'), registryVersion: 7, now: NOW }).decision, 'UNKNOWN_VENDOR');
    assert.equal(isSafeToPay({ vendor: { status: 'PENDING' }, verifiedAccounts: accts, accountHash: H('1'), registryVersion: 7, now: NOW }).reason_code, 'PENDING_VERIFICATION');
    const fresh = [{ account_hash: H('1'), verified_at: NOW - 2 * DAY }];
    assert.equal(isSafeToPay({ vendor, verifiedAccounts: fresh, accountHash: H('1'), registryVersion: 7, now: NOW }).reason_code, 'FIRST_PAYMENT_WATCH');
  });
  test('it is a CODE, read-only gate', () => assert.equal(GATE_TABLE.find((g) => g.op === 'IS_SAFE_TO_PAY').readOnly, true));
});

describe('row 15: Start recovery clock (HUMAN, UI action)', () => {
  test('a named human starts a 72-hour clock; agents and code cannot', () => {
    const r = startRecoveryClock(PEOPLE.ngozi, NOW);
    assert.equal(r.ok, true);
    assert.equal(r.deadline - r.startedAt, 72 * 60 * 60 * 1000);
    for (const a of ALL_NON_HUMANS) assert.equal(startRecoveryClock(a, NOW).ok, false);
  });
});

describe('row 16: Send recall / file IC3 (HUMAN, outside the app)', () => {
  test('no in-app actor can send; the app has no path for it', () => {
    for (const a of [PEOPLE.ngozi, ...ALL_NON_HUMANS]) assert.equal(authorize('SEND_RECALL', a).code, 'OUTSIDE_APP');
  });
});

describe('UI-only gates reject non-UI contexts (resolver-authority, F40)', () => {
  test('issue panel and global page contexts pass', () => {
    assert.deepEqual(assertUiContext({ accountId: 'u-1', extension: { type: 'jira:issuePanel' } }), { accountId: 'u-1', moduleType: 'jira:issuePanel' });
    assert.equal(assertUiContext({ accountId: 'u-1', extension: { type: 'jira:globalPage' } }).moduleType, 'jira:globalPage');
  });
  test('action, agent, trigger and anonymous contexts are rejected', () => {
    const bad = [
      { accountId: 'u-1', principal: { accountId: 'u-1' }, extension: { type: 'jira:issuePanel' } },
      { accountId: 'u-1', extension: { type: 'rovo:agent' } },
      { accountId: 'u-1', extension: { type: 'action' } },
      { accountId: 'u-1', extension: { type: 'jira:issuePanel', action: 'get-case' } },
      { accountId: 'u-1', extension: { type: 'avi:jira:updated:issue' } },
      { extension: { type: 'jira:issuePanel' } },
      undefined
    ];
    for (const ctx of bad) assert.throws(() => assertUiContext(ctx), { code: 'UI_ONLY' });
  });
});
