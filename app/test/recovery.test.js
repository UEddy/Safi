// Recovery clock (SPEC.md 2.4, gate rows 15 and 16, THREAT-MODEL.md F42).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, NOW, PEOPLE } from './helpers/db.js';
import { startRecovery, markRecoveryStep, listRecoveries, checkRecoveryClocks, recoveryDrafts, RECOVERY_STEPS } from '../src/recovery/service.js';
import { openAlarms } from '../src/controls/alarms.js';
import { readLedger } from '../src/ledger/read.js';
import { verifyAnchor } from '../src/ledger/anchor.js';

const HOUR = 3600 * 1000;
const input = { reference: 'mc-42', amount: '48250.00', currency: 'GBP', sentOn: '2026-11-13', wrongAccountLast4: '5555', payeeName: 'Acme Supplies Ltd', reason: 'Acme says they never received it' };

describe('starting the clock (gate row 15)', () => {
  test('a named person starts a 72-hour clock; it is ledgered and raises an alarm', async () => {
    const db = makeDb();
    const r = await startRecovery(db, PEOPLE.ngozi, input, { now: NOW });
    assert.equal(r.deadline, NOW + 72 * HOUR);
    const rows = await readLedger(db, r.id);
    assert.deepEqual(rows.map((x) => x.action), ['INTENT_START_RECOVERY', 'RECOVERY_STARTED']);
    assert.equal(rows[1].human_account_id, 'u-ngozi');
    assert.ok((await openAlarms(db)).some((a) => a.kind === 'PAYMENT_SENT_TO_WRONG_ACCOUNT'));
    assert.equal((await verifyAnchor(db)).ok, true);
  });
  test('agents, customers and Safi itself cannot start it', async () => {
    const db = makeDb();
    for (const a of [{ kind: 'AGENT_FOR', humanAccountId: 'u-ngozi', agentId: 'safi-analyst' }, PEOPLE.supplier, { kind: 'SYSTEM', via: 'system' }, { kind: 'UNKNOWN' }]) {
      await assert.rejects(startRecovery(db, a, input, { now: NOW }), (e) => ['AGENT_CANNOT_ACT', 'NOT_HUMAN'].includes(e.code), a.kind);
    }
    assert.equal((await listRecoveries(db, NOW)).length, 0);
  });
  test('only the last four digits are ever accepted or shown; bad input is refused', async () => {
    const db = makeDb();
    await assert.rejects(startRecovery(db, PEOPLE.ngozi, { ...input, wrongAccountLast4: 'GB33BUKB20201555555555' }, { now: NOW }), { code: 'LAST4_ONLY' });
    await assert.rejects(startRecovery(db, PEOPLE.ngozi, { ...input, amount: 'lots' }, { now: NOW }), { code: 'BAD_AMOUNT' });
    await assert.rejects(startRecovery(db, PEOPLE.ngozi, { ...input, reason: ' ' }, { now: NOW }), { code: 'REASON_REQUIRED' });
    const r = await startRecovery(db, PEOPLE.ngozi, input, { now: NOW });
    const all = JSON.stringify({ list: await listRecoveries(db, NOW), ledger: await readLedger(db, r.id), drafts: r.drafts });
    assert.doesNotMatch(all, /GB33|20201555/);
    assert.match(all, /ending 5555/);
  });
});

describe('the drafts (no outbound calls; a human sends them)', () => {
  test('bank recall asks for a recall or reversal and a Hold Harmless Letter or Letter of Indemnity; the IC3 checklist asks for banking information and states thresholds are not published', () => {
    const d = recoveryDrafts({ ...input, reference: 'MC-42', deadlineText: '19 Nov 2026, 09:00 UTC' });
    assert.match(d.BANK_RECALL, /recall or reverse the payment of GBP 48250\.00 sent on 2026-11-13 to the account ending 5555/);
    assert.match(d.BANK_RECALL, /Hold Harmless Letter or Letter of Indemnity/);
    assert.match(d.BANK_RECALL, /not one from any email/);
    assert.match(d.IC3_COMPLAINT, /https:\/\/www\.ic3\.gov/);
    assert.match(d.IC3_COMPLAINT, /including banking information/);
    assert.match(d.IC3_COMPLAINT, /thresholds are not published/);
    assert.match(d.INTERNAL_NOTICE, /contact that was on file before the change/);
  });
});

describe('steps, closing and the overdue alarm', () => {
  test('each step is marked by a named person with a note; all three close the recovery', async () => {
    const db = makeDb();
    const { id } = await startRecovery(db, PEOPLE.ngozi, input, { now: NOW });
    await assert.rejects(markRecoveryStep(db, { kind: 'AGENT_FOR', humanAccountId: 'u-ngozi' }, id, 'BANK_RECALL', { note: 'x', now: NOW }), { code: 'AGENT_CANNOT_ACT' });
    await assert.rejects(markRecoveryStep(db, PEOPLE.tunde, id, 'BANK_RECALL', { note: '', now: NOW }), { code: 'REASON_REQUIRED' });
    for (const s of RECOVERY_STEPS) await markRecoveryStep(db, PEOPLE.tunde, id, s, { note: `done ${s}`, now: NOW + HOUR });
    const [r] = await listRecoveries(db, NOW + 2 * HOUR);
    assert.equal(r.closed, true);
    assert.ok(r.steps.every((s) => s.done));
    assert.equal((await readLedger(db, id)).at(-1).action, 'RECOVERY_CLOSED');
    await assert.rejects(markRecoveryStep(db, PEOPLE.tunde, id, 'BANK_RECALL', { note: 'again', now: NOW }), { code: 'CLOSED' });
  });
  test('an open recovery past 72 hours raises RECOVERY_CLOCK_OVERDUE once; a closed one never does', async () => {
    const db = makeDb();
    await startRecovery(db, PEOPLE.ngozi, input, { now: NOW });
    assert.equal(await checkRecoveryClocks(db, NOW + 71 * HOUR), 0);
    assert.equal(await checkRecoveryClocks(db, NOW + 73 * HOUR), 1);
    await checkRecoveryClocks(db, NOW + 74 * HOUR);
    assert.equal((await openAlarms(db)).filter((a) => a.kind === 'RECOVERY_CLOCK_OVERDUE').length, 1);
    const [r] = await listRecoveries(db, NOW + 73 * HOUR);
    assert.equal(r.overdue, true);
    assert.equal(r.hoursLeft, 0);
  });
});
