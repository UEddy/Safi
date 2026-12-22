// Payment-run gate (SPEC.md 2.3, gate rows 10 to 12). Approve and Release are Safi actions taken by
// a resolved human in the Safi panel (project rule: only Safi's own screens and actions move a gate).
// The workflow validator and the in-code hold then only let Jira's status follow what Safi recorded.
// A run's ledger case id is run:<issueKey>, shared with the in-code hold.
import { sha256Hex, hashAccount } from '../crypto/hash.js';
import { appendLedger, appendIntent, isDuplicate } from '../ledger/append.js';
import { readLedger } from '../ledger/read.js';
import { authorize } from '../gates/policy.js';
import { checkApprove, checkRelease, BLOCKS, formatBlocks } from '../gates/paymentRun.js';
import { runCaseId, RUN_ACTIONS } from '../gates/inCodeHold.js';
import { parseRunCsv } from './csv.js';
import { getRegistryVersion, ACCOUNT_STATUS, OWNER } from '../registry/repo.js';
import { KINDS, accountableHuman } from '../actor/resolve.js';
import { SAFI_ACTOR } from '../cases/hold.js';
import { isFrozen } from '../controls/freeze.js';
import { breakGlassFor, applyBreakGlass } from '../controls/breakGlass.js';
import { raiseAlarm } from '../controls/alarms.js';

const fail = (code, message, extra = {}) => Object.assign(new Error(message), { code, ...extra });
export const RUN_STATES = Object.freeze({ DRAFT: 'DRAFT', APPROVED: 'APPROVED', RELEASED: 'RELEASED' });
export const FIRST_PAYMENT_CONFIRMED = 'FIRST_PAYMENT_CONFIRMED';

/** Registry maps the pure gates expect. Vendors only (payroll runs are a later milestone). */
export async function registrySnapshot(db) {
  const vendors = new Map((await db.query('SELECT vendor_id, status FROM vendors')).map((v) => [v.vendor_id, { status: v.status }]));
  const verified = new Map();
  const owners = new Map();
  const rows = await db.query('SELECT account_version_id, owner_id, account_hash, verified_at, hash_key_version FROM accounts WHERE owner_type = ? AND status = ?', [OWNER.VENDOR, ACCOUNT_STATUS.VERIFIED]);
  for (const a of rows) {
    if (!verified.has(a.owner_id)) verified.set(a.owner_id, []);
    verified.get(a.owner_id).push({ account_version_id: a.account_version_id, account_hash: a.account_hash, verified_at: Number(a.verified_at), key_version: Number(a.hash_key_version ?? 0) });
    if (!owners.has(a.account_hash)) owners.set(a.account_hash, new Set());
    owners.get(a.account_hash).add(a.owner_id);
  }
  return { vendors, verified, owners };
}

/** Parse and hash a file. Lines carry only the keyed account hash and a mask, never the number. */
export function readFile(text) {
  const parsed = parseRunCsv(text);
  const fileHash = sha256Hex(String(text ?? ''));
  const lines = parsed.errors.length ? [] : parsed.lines.map((l) => {
    const h = hashAccount({ scheme: l.account_scheme, account: l.account, bankCode: l.bank_code });
    return { payment_id: l.payment_id, vendor_id: l.vendor_id, payee_name: l.payee_name, amount: l.amount, currency: l.currency, value_date: l.value_date, account_hash: h.accountHash, hashes: h.accountHashes, account_masked: h.accountMasked, scheme: h.scheme, line: l.line };
  });
  return { fileHash, lines, errors: parsed.errors, totals: parsed.totals };
}

export async function getRun(db, issueKey) {
  const [r] = await db.query('SELECT * FROM payment_runs WHERE issue_key = ?', [issueKey]);
  return r ?? null;
}
const isApprovedRun = (run) => Boolean(run) && run.state !== RUN_STATES.DRAFT;

/** Create Safi's payment-run record (state DRAFT) the first time Safi sees a work item as a payment run. Idempotent. */
export async function registerRun(db, issueKey, { now = Date.now(), source = 'work type or label' } = {}) {
  if (await getRun(db, issueKey)) return { registered: false };
  try {
    await db.exec('INSERT INTO payment_runs (run_id, issue_key, approved_file_hash, registry_version_at_approval, state, created_by, approved_by, released_by) VALUES (?, ?, NULL, NULL, ?, NULL, NULL, NULL)',
      [runCaseId(issueKey), issueKey, RUN_STATES.DRAFT]);
  } catch (e) {
    if (isDuplicate(e)) return { registered: false };
    throw e;
  }
  await appendLedger(db, runCaseId(issueKey), { actor: SAFI_ACTOR, action: 'RUN_REGISTERED', reason: `Safi now holds a payment-run record for ${issueKey} (seen by ${source})`, evidenceRef: { source } }, { now });
  return { registered: true };
}

async function firstPaymentContext(db, issueKey) {
  const rows = await readLedger(db, runCaseId(issueKey));
  const confirmations = new Set(rows.filter((r) => r.action === FIRST_PAYMENT_CONFIRMED).map((r) => JSON.parse(r.evidence_ref ?? '{}').paymentId));
  const paid = await db.query(
    `SELECT DISTINCT l.account_hash_in_file AS h FROM payment_run_lines l JOIN payment_runs r ON r.run_id = l.run_id WHERE r.state = ? AND r.issue_key <> ?`,
    [RUN_STATES.RELEASED, issueKey]
  );
  return { confirmations, paidAccountHashes: new Set(paid.map((p) => p.h)) };
}

async function snapshotOf(db, run) {
  return run ? db.query('SELECT * FROM payment_run_lines WHERE run_id = ?', [run.run_id]) : [];
}

const lineResults = (lines, blocks) => lines.map((l) => {
  const mine = blocks.filter((b) => b.paymentId === l.payment_id);
  return { ...l, account_hash: undefined, hashes: undefined, ok: mine.length === 0, blocks: mine.map((b) => ({ code: b.code, detail: b.detail })) };
});

/** Read-only check for the panel: what Approve (or Release, once approved) would say right now. */
export async function previewRun(db, issueKey, fileText, { now = Date.now(), creatorAccountId = null } = {}) {
  const f = readFile(fileText);
  const found = await getRun(db, issueKey);
  const run = isApprovedRun(found) ? found : null;
  if (f.errors.length) return { stage: run?.state ?? 'DRAFT', parseErrors: f.errors, lines: [], runBlocks: [], fileHash: f.fileHash, totals: f.totals, ok: false };
  const registry = await registrySnapshot(db);
  let res;
  if (!run) {
    const r = checkApprove({ approver: { kind: KINDS.HUMAN, humanAccountId: '__preview__' }, creatorAccountId, fileHash: f.fileHash, lines: f.lines, registry, registryVersion: await getRegistryVersion(db) });
    res = { ok: r.ok, blocks: r.blocks };
  } else {
    res = checkRelease({ fileHash: f.fileHash, approvedFileHash: run.approved_file_hash, lines: f.lines, snapshot: await snapshotOf(db, run), registry, now, firstPayment: await firstPaymentContext(db, issueKey) });
  }
  const runBlocks = res.blocks.filter((b) => !b.paymentId);
  return { stage: run?.state ?? 'DRAFT', parseErrors: [], lines: lineResults(f.lines, res.blocks), runBlocks, fileHash: f.fileHash, totals: f.totals, ok: res.ok && (run?.state !== RUN_STATES.RELEASED) };
}

/**
 * Attack drill 3 (attack drills plan item 2, Eddy 2026-11-17): when a person views a payment file Safi blocks, record
 * it once per person per file hash, so the judge's attempt and Safi's refusal are in the ledger. Approve stays
 * disabled; nothing else changes. Returns true when a row was written.
 */
export async function recordBlockedView(db, issueKey, actor, check, { now = Date.now(), priorRows = [] } = {}) {
  if (actor?.kind !== KINDS.HUMAN || !actor.humanAccountId || !check || check.parseErrors?.length) return false;
  const codes = [...new Set([...(check.runBlocks ?? []).map((b) => b.code), ...(check.lines ?? []).flatMap((l) => (l.blocks ?? []).map((b) => b.code))])];
  if (codes.length === 0) return false;
  const seen = priorRows.some((r) => {
    if (r.action !== 'RUN_CHECKED' || r.human_account_id !== actor.humanAccountId) return false;
    try { return JSON.parse(r.evidence_ref ?? '{}').fileHash === check.fileHash; } catch { return false; }
  });
  if (seen) return false;
  await appendLedger(db, runCaseId(issueKey), { actor, action: 'RUN_CHECKED', reason: `Viewed a payment file Safi blocks: ${codes.join(', ')}`, evidenceRef: { fileHash: check.fileHash, codes, viewed: true } }, { now });
  return true;
}

async function block(db, issueKey, actor, step, blocks, now) {
  await appendLedger(db, runCaseId(issueKey), { actor, action: 'RUN_BLOCKED', reason: `${step} blocked: ${formatBlocks(blocks)}`.slice(0, 2000), evidenceRef: { step, codes: [...new Set(blocks.map((b) => b.code))] } }, { now });
  throw fail('RUN_BLOCKED', `${step} blocked. ${blocks.length} problem${blocks.length === 1 ? '' : 's'}: ${formatBlocks(blocks.slice(0, 5)).replaceAll('\n', '; ')}`, { blocks });
}

/** Gate row 10: Draft -> Approved, by a human who is not the run's creator. */
export async function approveRun(db, issueKey, actor, fileText, { creatorAccountId, now = Date.now() } = {}) {
  const auth = authorize('RUN_APPROVE', actor);
  if (!creatorAccountId) throw fail('CREATOR_UNKNOWN', "Safi couldn't tell who created this payment run, so it can't check that the approver is someone else.");
  if (!auth.ok) { await appendLedger(db, runCaseId(issueKey), { actor, action: 'RUN_BLOCKED', reason: auth.message, evidenceRef: { step: 'Approve', codes: [auth.code] } }, { now }); throw fail(auth.code, auth.message); }
  if (await isFrozen(db)) return block(db, issueKey, actor, 'Approve', [{ code: 'FROZEN', paymentId: null, detail: 'Safi has frozen all releases while an alarm is investigated' }], now);
  const existing = await getRun(db, issueKey);
  if (isApprovedRun(existing)) throw fail('ALREADY_APPROVED', 'This payment run was already approved. A changed file needs a new payment run.');
  const f = readFile(fileText);
  if (f.errors.length) throw fail('FILE_INVALID', `The payment file has ${f.errors.length} problem${f.errors.length === 1 ? '' : 's'}; fix them and attach it again.`, { parseErrors: f.errors });
  const registryVersion = await getRegistryVersion(db);
  const r = checkApprove({ approver: actor, creatorAccountId, fileHash: f.fileHash, lines: f.lines, registry: await registrySnapshot(db), registryVersion });
  if (!r.ok) return block(db, issueKey, actor, 'Approve', r.blocks, now);
  const runId = runCaseId(issueKey);
  await appendIntent(db, runId, actor, 'APPROVE_RUN', { fileHash: f.fileHash }, { now });
  if (existing) {
    const res = await db.exec('UPDATE payment_runs SET approved_file_hash = ?, registry_version_at_approval = ?, state = ?, created_by = ?, approved_by = ? WHERE run_id = ? AND state = ?',
      [f.fileHash, registryVersion, RUN_STATES.APPROVED, creatorAccountId, accountableHuman(actor), runId, RUN_STATES.DRAFT]);
    if (res.affectedRows !== 1) throw fail('CONCURRENT_UPDATE', 'The payment run changed while you were working on it.');
  } else {
    await db.exec('INSERT INTO payment_runs (run_id, issue_key, approved_file_hash, registry_version_at_approval, state, created_by, approved_by, released_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [runId, issueKey, f.fileHash, registryVersion, RUN_STATES.APPROVED, creatorAccountId ?? null, accountableHuman(actor), null]);
  }
  for (const s of r.snapshot) {
    await db.exec(`INSERT INTO payment_run_lines (run_id, payment_id, vendor_id, account_hash_in_file, verified_account_version_at_approval, verified_account_hash_at_approval, result_code, hash_key_version)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [runId, s.payment_id, s.vendor_id, s.account_hash_in_file, s.verified_account_version_at_approval, s.verified_account_hash_at_approval, 'APPROVED', s.hash_key_version]);
  }
  await appendLedger(db, runId, { actor, action: RUN_ACTIONS.APPROVED, meaning: 'Approved payment run', reason: `Approved ${f.lines.length} lines`,
    evidenceRef: { fileHash: f.fileHash, registryVersion, lines: f.lines.length, totals: f.totals } }, { now });
  return getRun(db, issueKey);
}

/** Gate row 11: Approved -> Released, rules B1 to B8. */
export async function releaseRun(db, issueKey, actor, fileText, { now = Date.now() } = {}) {
  const auth = authorize('RUN_RELEASE', actor);
  if (!auth.ok) { await appendLedger(db, runCaseId(issueKey), { actor, action: 'RUN_BLOCKED', reason: auth.message, evidenceRef: { step: 'Release', codes: [auth.code] } }, { now }); throw fail(auth.code, auth.message); }
  const run = await getRun(db, issueKey);
  if (!run || run.state !== RUN_STATES.APPROVED) throw fail('NOT_APPROVED', 'Only an approved payment run can be released.');
  // Eddy's decision (2026-11-14): initiator, approver and releaser are three different people.
  const me = accountableHuman(actor);
  if (me === run.created_by || me === run.approved_by) {
    const code = me === run.created_by ? 'RELEASER_IS_CREATOR' : 'RELEASER_IS_APPROVER';
    const msg = me === run.created_by ? 'The person who created this payment run cannot release it.' : 'The person who approved this payment run cannot also release it.';
    await appendLedger(db, runCaseId(issueKey), { actor, action: 'RUN_BLOCKED', reason: msg, evidenceRef: { step: 'Release', codes: [code] } }, { now });
    throw fail(code, msg);
  }
  if (await isFrozen(db)) return block(db, issueKey, actor, 'Release', [{ code: 'FROZEN', paymentId: null, detail: 'Safi has frozen all releases while an alarm is investigated' }], now);
  const f = readFile(fileText);
  if (f.errors.length) return block(db, issueKey, actor, 'Release', [{ code: BLOCKS.B1, paymentId: null, detail: 'the attached file no longer parses' }], now);
  const r = checkRelease({ fileHash: f.fileHash, approvedFileHash: run.approved_file_hash, lines: f.lines, snapshot: await snapshotOf(db, run), registry: await registrySnapshot(db), now, firstPayment: await firstPaymentContext(db, issueKey) });
  // Break-glass (SPEC.md 6.7) may override only B4 and B7; anything else still blocks.
  const bg = r.ok ? null : await breakGlassFor(db, issueKey, now);
  const { blocks, overridden } = applyBreakGlass(r.blocks, bg?.state === 'ACTIVE' ? bg : null);
  if (blocks.length) return block(db, issueKey, actor, 'Release', blocks, now);
  if (overridden.length) {
    await appendLedger(db, runCaseId(issueKey), { actor, action: 'BREAK_GLASS_USED', reason: `Break-glass overrode: ${formatBlocks(overridden)}`.slice(0, 2000), evidenceRef: { bgId: bg.bg_id, codes: [...new Set(overridden.map((b) => b.code))] } }, { now });
    await db.exec("UPDATE break_glass SET state = 'USED' WHERE bg_id = ? AND state = 'ACTIVE'", [bg.bg_id]);
    await raiseAlarm(db, 'BREAK_GLASS_USED', `Payment run ${issueKey}: ${[...new Set(overridden.map((b) => b.code))].join(', ')}`, { now });
  }
  await appendIntent(db, run.run_id, actor, 'RELEASE_RUN', { fileHash: f.fileHash }, { now });
  const res = await db.exec('UPDATE payment_runs SET state = ?, released_by = ? WHERE run_id = ? AND state = ?', [RUN_STATES.RELEASED, accountableHuman(actor), run.run_id, RUN_STATES.APPROVED]);
  if (res.affectedRows !== 1) throw fail('CONCURRENT_UPDATE', 'The payment run changed while you were working on it.');
  await appendLedger(db, run.run_id, { actor, action: RUN_ACTIONS.RELEASED, meaning: 'Released payment run', reason: `Released ${f.lines.length} lines`, evidenceRef: { fileHash: f.fileHash, totals: f.totals } }, { now });
  return getRun(db, issueKey);
}

/** B7: the first payment to a newly verified account needs one extra confirmation by a human who is not the run's creator. */
/**
 * Who may not confirm the first payment on a line (Eddy's decision, 2026-11-14): the run's creator, the
 * verifier of the case that verified the payee's account, and for an imported account both import admins.
 */
export async function firstPaymentExclusions(db, issueKey, paymentId, creatorAccountId) {
  const out = new Set(creatorAccountId ? [creatorAccountId] : []);
  const run = await getRun(db, issueKey);
  const [line] = run ? await db.query('SELECT verified_account_version_at_approval AS v FROM payment_run_lines WHERE run_id = ? AND payment_id = ?', [run.run_id, paymentId]) : [];
  const [acct] = line?.v ? await db.query('SELECT verified_case_id FROM accounts WHERE account_version_id = ?', [line.v]) : [];
  const source = acct?.verified_case_id ?? null;
  if (source?.startsWith('import:')) {
    const [imp] = await db.query('SELECT proposed_by, approved_by FROM imports WHERE import_id = ?', [source.slice(7)]);
    for (const id of [imp?.proposed_by, imp?.approved_by]) if (id) out.add(id);
  } else if (source && source !== 'demo') {
    for (const r of await db.query("SELECT human_account_id FROM case_roles WHERE case_id = ? AND role = 'VERIFIER'", [source])) out.add(r.human_account_id);
  }
  return { excluded: out, found: Boolean(line) };
}

export async function confirmFirstPayment(db, issueKey, actor, paymentId, { creatorAccountId, reason, now = Date.now() } = {}) {
  const auth = authorize('RUN_RELEASE', actor);
  if (!auth.ok) throw fail(auth.code, auth.message);
  const { excluded, found } = await firstPaymentExclusions(db, issueKey, paymentId, creatorAccountId);
  if (!found) throw fail('NOT_APPROVED', 'Approve the payment run first; a first payment is confirmed on an approved line.');
  if (excluded.has(accountableHuman(actor))) {
    const msg = accountableHuman(actor) === creatorAccountId ? 'The person who created the payment run cannot confirm its first payments.' : "Whoever verified this payee's account cannot also confirm its first payment.";
    await appendLedger(db, runCaseId(issueKey), { actor, action: 'FIRST_PAYMENT_REFUSED', reason: msg, evidenceRef: { paymentId } }, { now });
    throw fail('SELF_CONFIRM', msg);
  }
  if (!String(reason ?? '').trim()) throw fail('REASON_REQUIRED', 'A reason is required, for example how the new account was checked.');
  await appendLedger(db, runCaseId(issueKey), { actor, action: FIRST_PAYMENT_CONFIRMED, meaning: 'Confirmed first payment', reason, evidenceRef: { paymentId } }, { now });
  return { paymentId };
}

/**
 * The workflow validator's decision (jira:workflowValidator). Jira's status may follow only what Safi
 * recorded: Approved needs RUN_APPROVED for this exact file, Released needs RUN_RELEASED and a clean
 * B1 to B8 recheck of the file attached now. Any error fails closed.
 */
export async function validateTransition(db, issueKey, toStatus, fileText, { now = Date.now(), statuses = { approved: 'Approved', released: 'Released' } } = {}) {
  try {
    if (toStatus !== statuses.approved && toStatus !== statuses.released) return { result: true };
    if (await isFrozen(db)) return { result: false, errorMessage: 'Safi has frozen all releases while an alarm is investigated. Nothing can be approved or released until two admins lift the freeze.' };
    const run = await getRun(db, issueKey);
    const f = readFile(fileText);
    if (!isApprovedRun(run)) return { result: false, errorMessage: 'Safi: approve this payment run in the Safi panel first. Only Safi can approve a run.' };
    if (f.fileHash !== run.approved_file_hash) return { result: false, errorMessage: 'Safi: the attached payment file is not the file that was approved (B1). Do not send it to the bank.' };
    if (toStatus === statuses.approved) return { result: true };
    if (run.state !== RUN_STATES.RELEASED) return { result: false, errorMessage: 'Safi: release this payment run in the Safi panel first. Only Safi can release a run.' };
    const r = checkRelease({ fileHash: f.fileHash, approvedFileHash: run.approved_file_hash, lines: f.lines, snapshot: await snapshotOf(db, run), registry: await registrySnapshot(db), now, firstPayment: await firstPaymentContext(db, issueKey) });
    const used = r.ok ? null : await breakGlassFor(db, issueKey, now);
    const left = applyBreakGlass(r.blocks, used?.state === 'USED' ? used : null).blocks;
    if (left.length) {
      r.blocks = left;
      await appendLedger(db, run.run_id, { actor: SAFI_ACTOR, action: 'RUN_BLOCKED', reason: `Release transition blocked: ${formatBlocks(r.blocks)}`.slice(0, 2000), evidenceRef: { step: 'Validator', codes: [...new Set(r.blocks.map((b) => b.code))] } }, { now });
      return { result: false, errorMessage: `Safi blocked this release: ${formatBlocks(r.blocks.slice(0, 3)).replaceAll('\n', '; ')}` };
    }
    return { result: true };
  } catch (e) {
    return { result: false, errorMessage: `Safi could not check this payment run (${e.code ?? 'error'}), so it stays where it is. Nothing was sent.` };
  }
}
