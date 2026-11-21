// A write Safi didn't confirm in time (2026-11-20, about 17:54 UTC, AP-2): "Assign me as verifier" said
// "That didn't go through... Nothing was changed" while Safi had assigned the verifier in 680 ms. Now a write whose
// answer never arrives (or that hit Safi's generic INTERNAL error) has an unknown outcome: the screen says so,
// reads the real state again and shows it. "Nothing was changed" stays only for reads and for refusals Safi returned.
// Planted bugs: P250 a write with no answer reads "Safi couldn't be reached" again; P251 the assign button sets the
// old error; P252 the unknown outcome isn't re-read; P253 INTERNAL on a write is treated as a refusal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  makeCallOnce, isRead, READS, OTHER_READS, OUTCOME_UNKNOWN, NO_CONFIRM, NO_CONFIRM_CHECKING, NO_CONFIRM_CHECKED, NO_CONFIRM_UNCHECKED,
  failureMessage, reportWriteError, UNREACHABLE
} from '../src/frontend/readRetry.js';
import { panelHandlers } from '../src/handlers/panel.js';
import { callbackHandlers } from '../src/handlers/callback.js';
import { adminHandlers } from '../src/handlers/admin.js';

const SERVER = [...new Set([...Object.keys(panelHandlers({}, {})), ...Object.keys(callbackHandlers({}, {})), ...Object.keys(adminHandlers({}, {}))])];
const WRITES = SERVER.filter((n) => !isRead(n));
const read = (p) => readFileSync(new URL(`../src/frontend/${p}`, import.meta.url), 'utf8');

test('every UI function is a read or a write; the writes are exactly the ones that change something', () => {
  for (const r of [...READS, ...OTHER_READS]) assert.ok(SERVER.includes(r), `${r} is a real function`);
  assert.deepEqual(WRITES.sort(), [
    'acknowledgeAlarm', 'addMissingJudgeItems', 'approve', 'approveBreakGlass', 'approveFraudReview', 'approveFreezeLift', 'approveGroupChange', 'approveImport',
    'approveRun', 'assignVerifier', 'cancelGroupChange', 'confirmFirstPayment', 'engageFreeze', 'loadDemoData', 'markRecoveryStep', 'proposeGroupChange',
    'proposeImport', 'recordCallback', 'refreshDemoDates', 'rejectImport', 'reject', 'releaseRun', 'requestBreakGlass', 'revealContact', 'runSelfTest', 'runTamperDrill',
    'setUpJudgeDemo', 'startRecovery'
  ].sort());
});

test('a write with no answer has an unknown outcome and never says "Nothing was changed"; a read with no answer is unreachable', async () => {
  const callOnce = makeCallOnce(async () => { throw new Error('Failed to fetch'); });
  for (const w of WRITES) await assert.rejects(callOnce(w, {}), (e) => e.code === OUTCOME_UNKNOWN && e.message === NO_CONFIRM, w);
  for (const r of [...READS, ...OTHER_READS]) await assert.rejects(callOnce(r, {}), (e) => e.code === 'UNREACHABLE' && e.message === UNREACHABLE, r);
  for (const t of [NO_CONFIRM, NO_CONFIRM_CHECKING, NO_CONFIRM_CHECKED, NO_CONFIRM_UNCHECKED]) assert.doesNotMatch(t, /Nothing was changed/);
});

test('Safi\'s generic INTERNAL error on a write is unknown; a refusal Safi returned keeps its reason and "Nothing was changed"', async () => {
  const internal = makeCallOnce(async () => ({ ok: false, error: { code: 'INTERNAL', message: 'Something went wrong. Nothing was changed or released.' } }));
  await assert.rejects(internal('approve', {}), { code: OUTCOME_UNKNOWN });
  await assert.rejects(internal('getPanel', {}), { code: 'INTERNAL' });
  const refused = makeCallOnce(async () => ({ ok: false, error: { code: 'IS_REQUESTER', message: 'Eddy Hamez is the requester and cannot act as verifier (R3)' } }));
  const e = await refused('assignVerifier', {}).catch((x) => x);
  assert.equal(e.code, 'IS_REQUESTER');
  assert.deepEqual(failureMessage(e), { appearance: 'error', title: "That didn't go through", text: 'Eddy Hamez is the requester and cannot act as verifier (R3). Nothing was changed.', unknown: false });
});

test('an unknown outcome says "Checking what happened...", re-reads, then shows what Safi recorded', async () => {
  const shown = [];
  let rereads = 0;
  const e = Object.assign(new Error(NO_CONFIRM), { code: OUTCOME_UNKNOWN });
  await reportWriteError(e, { show: (f) => shown.push(f.text), reread: async () => { rereads += 1; return { case: { state: 'HELD' } }; } });
  assert.deepEqual(shown, [NO_CONFIRM_CHECKING, NO_CONFIRM_CHECKED]);
  assert.equal(rereads, 1);
  // A screen can word what it found.
  const worded = [];
  await reportWriteError(e, { show: (f) => worded.push(f.text), reread: async () => ({ case: { state: 'AWAITING_APPROVAL' } }), checked: (d) => `now ${d.case.state}` });
  assert.deepEqual(worded, [NO_CONFIRM_CHECKING, 'now AWAITING_APPROVAL']);
  // The re-read failed too: say it may have gone through.
  const failed = [];
  await reportWriteError(e, { show: (f) => failed.push(f.text), reread: async () => { throw new Error('offline'); } });
  assert.deepEqual(failed, [NO_CONFIRM_CHECKING, NO_CONFIRM_UNCHECKED]);
  // A refusal is shown once and nothing is re-read.
  let called = 0;
  const once = [];
  await reportWriteError(Object.assign(new Error('Refused.'), { code: 'FROZEN' }), { show: (f) => once.push(f.text), reread: async () => { called += 1; } });
  assert.deepEqual(once, ['Refused. Nothing was changed.']);
  assert.equal(called, 0);
});

// Every write call site in the four screens handles an unknown outcome (audit, 2026-11-20).
const SITES = Object.freeze({
  // A dynamic call whose rejection is handled by the component that awaits it.
  "index.jsx|const act = (fn, extra = {}) => call(fn, extra)": 'RunConfirm awaits it and routes an unknown outcome to onUnknown',
  "index.jsx|call(cfg.fn,": 'Decision routes an unknown outcome to onUnknown'
});
test('every write call in the panel, callback screen, admin page and recovery handles an unknown outcome', () => {
  let writes = 0;
  for (const f of ['index.jsx', 'callback.jsx', 'admin.jsx', 'recovery.jsx']) {
    const src = read(f);
    for (const m of src.matchAll(/\bcall\(\s*('([A-Za-z]+)'|[A-Za-z.]+)/g)) {
      const name = m[2];
      if (name && isRead(name)) continue;
      writes += 1;
      const line = src.slice(src.lastIndexOf('\n', m.index) + 1, src.indexOf('\n', m.index));
      const stmt = src.slice(m.index, m.index + 700).split(/;\n/)[0];
      const known = Object.keys(SITES).find((k) => k.startsWith(`${f}|`) && line.includes(k.split('|')[1]));
      if (known) continue;
      assert.match(stmt, /isOutcomeUnknown|reportWriteError|\.catch\(fail\)|unknown\(/, `${f}: ${line.trim().slice(0, 140)}`);
    }
  }
  assert.ok(writes >= 10, `${writes} write call sites`);
  const panel = read('index.jsx');
  assert.equal((panel.match(/isOutcomeUnknown\(e\) \? onUnknown\(e\)/g) ?? []).length, 2, 'Decision and RunConfirm route unknown outcomes');
  assert.equal((panel.match(/onUnknown=\{\(e\) => \{ setDialog\(null\); fail\(e\); \}\}/g) ?? []).length, 4, 'every dialog closes and checks');
  // The admin page's inline actions (the tamper drill) don't rethrow an unknown outcome to the button.
  assert.match(read('admin.jsx'), /if \(isOutcomeUnknown\(e\)\) \{[^}]*reportWriteError[^\n]*\n\s*if \(inline\) throw e;/);
});

test('the AP-2 case: the assign button, no answer, then the panel re-read shows the verifier assigned', async () => {
  const panel = read('index.jsx');
  assert.match(panel, /call\('assignVerifier', \{ caseId: c\.caseId, verifierAccountId \}\)\.then\(reload\)\.catch\(fail\)/);
  assert.match(panel, /const fail = \(e\) => reportWriteError\(e, \{ show: setNotice, reread: \(\) => load\(\)\.then/);
  // Simulate it: assign rejects (the bridge lost the answer), the re-read returns the case with the verifier set.
  let state = { verifier: null };
  const invoke = async (name) => {
    if (name === 'assignVerifier') { state = { verifier: 'Eddy Hamez' }; throw new Error('timed out'); }
    return { ok: true, data: { case: state } };
  };
  const callOnce = makeCallOnce(invoke);
  const shown = [];
  let seen = null;
  await callOnce('assignVerifier', {}).catch((e) => reportWriteError(e, { show: (f) => shown.push(f), reread: async () => { seen = await callOnce('getPanel'); } }));
  assert.equal(seen.case.verifier, 'Eddy Hamez');
  assert.equal(shown.at(-1).title, "Safi didn't confirm in time");
  assert.equal(shown.at(-1).text, NO_CONFIRM_CHECKED);
  assert.ok(shown.every((s) => !/Nothing was changed/.test(s.text)));
});
