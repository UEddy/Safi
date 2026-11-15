// Fixes for the independent review (2026-11-14), HIGH findings R1 and R2, plus the index.js import check.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDb, NOW, PEOPLE, GROUPS } from './helpers/db.js';
import { seedAcme, seedEmployee, openAcmeBankChange, requestedIban, verifyCall, ACME_NEW_IBAN } from './helpers/fixtures.js';
import { openCase, approve, getCase, CASE_TYPES, APPROVAL_MEANING } from '../src/cases/service.js';
import { getPayee, verifiedAccounts, OWNER } from '../src/registry/repo.js';
import { STATES } from '../src/cases/stateMachine.js';
import { panelHandlers } from '../src/handlers/panel.js';
import { callbackHandlers } from '../src/handlers/callback.js';
import { readLedger } from '../src/ledger/read.js';

const ok = { reconfirm: true, meaning: APPROVAL_MEANING, reason: 'Matches callback' };
const confirmed = (contactId) => ({ contactId, outcome: 'CONFIRMED', durationS: 180, personReached: 'Jo at Acme AR', reason: 'Read back last four and new details' });

async function readyForSecondApproval() {
  const db = makeDb();
  const { oldContactId } = await seedAcme(db);
  const c = await openAcmeBankChange(db);
  await verifyCall(db, c.case_id, PEOPLE.tunde, confirmed(oldContactId), { now: NOW + 1000 });
  await approve(db, c.case_id, PEOPLE.amara, ok, { now: NOW + 2000 });
  return { db, c };
}

describe('R1: a reject that lands during the release never leaves a verified account', () => {
  test('the case state is claimed before the registry write', async () => {
    const { db, c } = await readyForSecondApproval();
    // Simulate a concurrent reject: right after the release intent row is written, another resolver moves the case.
    const exec = db.exec.bind(db);
    db.exec = async (sql, params = []) => {
      const r = await exec(sql, params);
      if (/INSERT INTO ledger/i.test(sql) && params.includes('INTENT_RELEASE_CASE')) await exec('UPDATE cases SET state = ? WHERE case_id = ?', [STATES.REJECTED, c.case_id]);
      return r;
    };
    await assert.rejects(approve(db, c.case_id, PEOPLE.kemi, ok, { now: NOW + 3000 }), { code: 'CONCURRENT_UPDATE' });
    db.exec = exec;
    const accts = await verifiedAccounts(db, OWNER.VENDOR, 'V-1001');
    assert.ok(!accts.some((a) => a.account_hash === requestedIban(ACME_NEW_IBAN).accountHash), 'the rejected account was not verified');
    assert.equal((await getPayee(db, OWNER.VENDOR, 'V-1001')).status, 'HOLD', 'the hold stays');
    assert.ok(!(await readLedger(db, c.case_id)).some((r) => r.action === 'ACCOUNT_VERIFIED'));
  });
  test('control: without a race the release still verifies the account', async () => {
    const { db, c } = await readyForSecondApproval();
    const done = await approve(db, c.case_id, PEOPLE.kemi, ok, { now: NOW + 3000 });
    assert.equal(done.state, STATES.RELEASED);
    assert.equal((await verifiedAccounts(db, OWNER.VENDOR, 'V-1001'))[0].account_hash, requestedIban(ACME_NEW_IBAN).accountHash);
  });
});

describe('R2: case actions act only on the case of the work item the panel is on', () => {
  const lookupUser = async (id) => ({ accountType: 'atlassian', displayName: id });
  const panel = (accountId, key) => ({ context: { accountId, extension: { type: 'jira:issuePanel', issue: { key } } } });
  test('approve, reject, assign and fraud review refuse a case id from another work item; nothing changes', async () => {
    const { db, c } = await readyForSecondApproval();
    await seedEmployee(db);
    await openCase(db, { issueKey: 'HR-1', type: CASE_TYPES.PAYROLL_BANK_CHANGE, ownerType: OWNER.EMPLOYEE, ownerId: 'E-77', requester: PEOPLE.hr,
      requestedAccount: { accountHash: 'b'.repeat(64), accountMasked: '****9999', scheme: 'NUBAN', bankCode: '044', bankCountry: 'NG' } }, { now: NOW });
    const h = panelHandlers(db, { ...GROUPS, lookupUser, now: NOW + 3000 });
    for (const fn of ['approve', 'reject', 'assignVerifier', 'approveFraudReview']) {
      await assert.rejects(h[fn]({ ...panel('u-kemi', 'HR-1'), payload: { caseId: c.case_id, ...ok, reason: 'x' } }), { code: 'CASE_MISMATCH' }, fn);
      await assert.rejects(h[fn]({ ...panel('u-kemi', 'MC-404'), payload: { caseId: c.case_id, ...ok, reason: 'x' } }), { code: 'NO_CASE_HERE' }, fn);
    }
    assert.equal((await db.query('SELECT approver FROM approvals WHERE case_id = ?', [c.case_id])).length, 1);
    assert.equal((await getCase(db, c.case_id)).state, STATES.AWAITING_APPROVAL);
    // Control: on its own work item the approval goes through.
    const done = await h.approve({ ...panel('u-kemi', 'AP-1'), payload: { caseId: c.case_id, ...ok } });
    assert.equal(done.state, STATES.RELEASED);
  });
  test('the callback screen refuses a case whose work item the person cannot browse (fail closed)', async () => {
    const db = makeDb();
    const { oldContactId } = await seedAcme(db);
    const c = await openAcmeBankChange(db);
    await verifyCall(db, c.case_id, PEOPLE.tunde, confirmed(oldContactId), { now: NOW + 1000 }).catch(() => {});
    const screen = { context: { accountId: 'u-tunde', moduleKey: 'safi-callback-screen', extension: { type: 'jira:globalPage' } } };
    for (const canBrowse of [async () => false, async () => { throw new Error('403'); }, undefined]) {
      const cb = callbackHandlers(db, { ...GROUPS, lookupUser, canBrowse, now: NOW });
      for (const fn of ['getCallbackScreen', 'revealContact', 'recordCallback']) {
        await assert.rejects(cb[fn]({ ...screen, payload: { caseId: c.case_id, contactId: oldContactId, outcome: 'CONFIRMED', reason: 'x' } }), { code: 'NO_ISSUE_ACCESS' }, fn);
      }
    }
    assert.ok(!(await readLedger(db, c.case_id)).some((r) => r.action === 'CONTACT_REVEALED'), 'no reveal happened');
    const seen = [];
    const cb = callbackHandlers(db, { ...GROUPS, lookupUser, canBrowse: async (k) => { seen.push(k); return true; }, now: NOW });
    assert.ok((await cb.getCallbackScreen({ ...screen, payload: { caseId: c.case_id } })).case);
    assert.deepEqual(seen, ['AP-1'], 'checked against the case\'s own work item');
  });
});

describe('index.js and agent.js import every platform function they use', () => {
  test('no platform/jira.js export is referenced without being imported (Node cannot load index.js outside Forge)', () => {
    const platform = readFileSync(new URL('../src/platform/jira.js', import.meta.url), 'utf8');
    const exported = [...platform.matchAll(/export async function (\w+)/g)].map((m) => m[1]);
    for (const f of ['index.js', 'agent.js']) {
      const src = readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
      const line = src.split('\n').find((l) => l.includes("from './platform/jira.js'")) ?? '';
      const imported = new Set([...(line.match(/\{([^}]*)\}/)?.[1] ?? '').split(',')].map((s) => s.trim()).filter(Boolean));
      const body = src.split('\n').filter((l) => !l.includes("from './platform/jira.js'")).join('\n');
      for (const name of exported) {
        if (new RegExp(`\\b${name}\\b`).test(body)) assert.ok(imported.has(name), `${f} uses ${name} without importing it`);
      }
    }
  });
});
