// Case panel view model (src/cases/view.js). It only decides what to offer; the gates in
// cases/service.js check every action again. These tests pin the offers to the rules.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { progressStages, whyHeld, nextAction, actorBadge, actionText, formatWhen, ACTIONS } from '../src/cases/view.js';

const human = (id, displayName = id) => ({ kind: 'HUMAN', humanAccountId: id, displayName });
const agentFor = (id) => ({ kind: 'AGENT_FOR', humanAccountId: id, agentId: 'safi-analyst', displayName: id });
const roles = (r = {}) => ({ REQUESTER: 'req', VERIFIER: null, APPROVER1: null, APPROVER2: null, CONFLICTED: [], ...r });
const held = { state: 'HELD', type: 'VENDOR_BANK_CHANGE', owner_id: 'V-1' };
const awaiting = { ...held, state: 'AWAITING_APPROVAL' };

describe('nextAction: one primary action, never one the gate would refuse', () => {
  test('HELD with no verifier: anyone but the requester is offered "Assign verifier"', () => {
    assert.equal(nextAction(held, roles(), human('tunde')).primary, ACTIONS.ASSIGN_VERIFIER);
    const r = nextAction(held, roles(), human('req'));
    assert.equal(r.primary, null);
    assert.match(r.explanation, /requester/);
    assert.equal(r.canReject, false);
  });
  test('HELD with a verifier: only that verifier is offered the callback screen', () => {
    const rs = roles({ VERIFIER: 'tunde' });
    assert.equal(nextAction(held, rs, human('tunde')).primary, ACTIONS.OPEN_CALLBACK);
    const other = nextAction(held, rs, human('ngozi'), { people: { tunde: { displayName: 'Tunde Bello' } } });
    assert.equal(other.primary, null);
    assert.match(other.waiting, /Tunde Bello/);
  });
  test('AWAITING_APPROVAL: the requester, the verifier and the first approver are never offered an approval', () => {
    const rs = roles({ VERIFIER: 'tunde', APPROVER1: 'ngozi' });
    for (const id of ['req', 'tunde', 'ngozi']) assert.equal(nextAction(awaiting, rs, human(id), { approvals: 1 }).primary, null, id);
    const ayo = nextAction(awaiting, rs, human('ayo'), { approvals: 1 });
    assert.equal(ayo.primary, ACTIONS.APPROVE);
    assert.equal(ayo.label, 'Approve (2 of 2)');
  });
  test('agents, customers and unknown actors are offered nothing (R1, R2)', () => {
    for (const v of [agentFor('tunde'), agentFor('req'), { kind: 'EXTERNAL_CUSTOMER', humanAccountId: 'c' }, { kind: 'UNKNOWN' }, { kind: 'SYSTEM', via: 'system' }]) {
      for (const c of [held, awaiting]) {
        const r = nextAction(c, roles({ VERIFIER: c === awaiting ? 'tunde' : null }), v);
        assert.equal(r.primary, null, `${v.kind} on ${c.state}`);
        assert.equal(r.canReject, false);
      }
    }
  });
  test('fraud hold: reviewers who are neither requester nor verifier, and not twice', () => {
    const rej = { ...held, state: 'REJECTED', fraud_suspected: 1, fraud_review_state: 'OPEN' };
    const rs = roles({ VERIFIER: 'tunde' });
    assert.equal(nextAction(rej, rs, human('ngozi')).primary, ACTIONS.CLEAR_FRAUD_HOLD);
    assert.equal(nextAction(rej, rs, human('ngozi')).label, 'Clear fraud hold (1 of 2)');
    for (const id of ['req', 'tunde']) assert.equal(nextAction(rej, rs, human(id)).primary, null, id);
    assert.equal(nextAction(rej, rs, human('ngozi'), { fraudReviewers: ['ngozi'] }).primary, null);
    assert.equal(nextAction(rej, rs, human('ayo'), { fraudReviewers: ['ngozi'] }).label, 'Clear fraud hold (2 of 2)');
  });
  test('closed cases offer nothing', () => {
    for (const state of ['RELEASED', 'REJECTED']) assert.equal(nextAction({ ...held, state }, roles(), human('ngozi')).primary, null);
  });
});

describe('progress, sentences and badges', () => {
  test('stages follow the state; a rejected case greys out the remaining steps', () => {
    assert.deepEqual(progressStages(held, roles()).map((s) => s.status), ['visited', 'visited', 'current', 'unvisited', 'unvisited']);
    assert.equal(progressStages(awaiting, roles(), { approvals: 1 })[3].label, 'Approved 1 of 2');
    // Released: the last step is current; the line from the last step is never drawn (it overflowed the panel).
    const rel = progressStages({ state: 'RELEASED' }, roles());
    assert.deepEqual(rel.map((s) => s.status), ['visited', 'visited', 'visited', 'visited', 'current']);
    assert.deepEqual(rel.map((s) => s.percentageComplete), [100, 100, 100, 100, 0]);
    for (const state of ['HELD', 'AWAITING_APPROVAL', 'RELEASED', 'REJECTED', 'NEEDS_TRIAGE']) {
      const st = progressStages({ state }, roles());
      assert.equal(st.at(-1).percentageComplete, 0, state);
      assert.equal(st.length, 5, 'a dot for every step');
      assert.ok(st.every((s) => ['visited', 'current', 'unvisited', 'disabled'].includes(s.status)), state);
    }
    assert.deepEqual(progressStages({ state: 'REJECTED' }, roles()).map((s) => s.status), ['visited', 'current', 'disabled', 'disabled', 'disabled']);
  });
  test('the why line leads with the state and names the payee', () => {
    assert.match(whyHeld(held, { name: 'Acme Supplies Ltd' }), /^Held\. A bank change was requested for Acme Supplies Ltd\./);
    assert.match(whyHeld({ ...held, state: 'REJECTED', fraud_suspected: 1 }, { name: 'Acme' }), /^Rejected, fraud suspected/);
    assert.match(whyHeld({ state: 'NEEDS_TRIAGE' }, null), /nothing is held or released/);
  });
  test('people, agents and Safi get different badges; actions read as plain language', () => {
    assert.equal(actorBadge({ actor_kind: 'HUMAN' }).badge, 'Person');
    assert.equal(actorBadge({ actor_kind: 'AGENT_FOR' }).badge, 'Agent for person');
    assert.equal(actorBadge({ actor_kind: 'SYSTEM' }).badge, 'Safi');
    assert.equal(actionText('HOLD_PLACED'), 'Put the payee on hold');
    assert.equal(actionText('SOMETHING_NEW'), 'Something new');
    assert.equal(formatWhen(Date.UTC(2026, 10, 14, 10, 42)), '14 Nov 2026, 10:42 UTC');
  });
});
