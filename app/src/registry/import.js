// Dual-approved admin import (SPEC.md 7.3, backlog #1). The only way real payees become payable and the
// only way a contact may carry an earlier on-file date. Two distinct Jira admins: one proposes a batch with
// a source for each record, another approves it. Account numbers are hashed at proposal time and never
// stored in clear; contact values are kept only until the batch is applied or rejected, then masked.
import { randomUUID } from 'node:crypto';
import { appendLedger, appendIntent } from '../ledger/append.js';
import { hashAccount, maskTail, normalizeContact } from '../crypto/hash.js';
import { KINDS } from '../actor/resolve.js';
import { splitCsvLine, accountProblem } from '../payments/csv.js';
import { getPayee, OWNER, PAYEE_STATUS } from './repo.js';
import { applyOnboardingRecord, validateVendorFields, isValidPayeeId, MAX_PAYEE_ID } from './service.js';
import { setControl } from '../controls/store.js';
import { clearDemoGroups } from '../settings/groups.js';

const fail = (code, message, extra = {}) => Object.assign(new Error(message), { code, ...extra });
export const IMPORT_STATES = Object.freeze({ PROPOSED: 'PROPOSED', APPLYING: 'APPLYING', APPLIED: 'APPLIED', REJECTED: 'REJECTED', FAILED: 'FAILED' });
export const IMPORT_COLUMNS = Object.freeze(['vendor_id', 'legal_name', 'country', 'status', 'account_scheme', 'account', 'bank_code', 'account_verified_on', 'phone', 'phone_on_file_since', 'email', 'email_on_file_since', 'source']);
const importCaseId = (id) => `import:${id}`;
const isoDay = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(s ?? '') && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) ? Date.parse(`${s}T00:00:00Z`) : null);

function requireAdmin(actor, isAdmin) {
  if (actor?.kind !== KINDS.HUMAN || !actor.humanAccountId) throw fail('NOT_HUMAN', 'Imports need a named person.');
  if (!isAdmin) throw fail('ADMIN_ONLY', 'Only a Jira admin can propose or approve an import.');
}

/** CSV to records. Every problem has a line and a column. Dates in the future are refused. */
export function parseImportCsv(text, now) {
  const rows = String(text ?? '').replace(/^﻿/, '').split(/\r?\n/).filter((r) => r.trim());
  const header = splitCsvLine(rows[0] ?? '').map((h) => h.toLowerCase());
  const errors = [];
  const missing = ['vendor_id', 'legal_name', 'country', 'account_scheme', 'account', 'source'].filter((c) => !header.includes(c));
  if (missing.length) return { records: [], errors: [{ line: 1, column: missing.join(', '), message: `Missing columns: ${missing.join(', ')}` }] };
  const records = [];
  rows.slice(1).forEach((row, i) => {
    const line = i + 2;
    const cells = splitCsvLine(row);
    const r = Object.fromEntries(header.map((h, j) => [h, cells[j] ?? '']));
    const err = (column, message) => errors.push({ line, column, message });
    try { validateVendorFields({ vendorId: r.vendor_id, country: r.country.toUpperCase(), legalName: r.legal_name }); } catch (e) { err('vendor_id', e.message); return; }
    if (!r.source.trim()) err('source', 'every record needs a source, for example a contract number');
    const status = (r.status || 'active').toUpperCase();
    if (!['ACTIVE', 'DORMANT'].includes(status)) err('status', 'status must be active or dormant');
    let account = null;
    const bad = accountProblem(String(r.account_scheme).toUpperCase(), r.account, r.bank_code);
    if (bad) { err(...bad); return; }
    try {
      const h = hashAccount({ scheme: r.account_scheme, account: r.account, bankCode: r.bank_code });
      const verifiedAt = r.account_verified_on ? isoDay(r.account_verified_on) : now;
      if (verifiedAt === null || verifiedAt > now) err('account_verified_on', 'account_verified_on must be a past date (YYYY-MM-DD)');
      account = { scheme: h.scheme, accountHash: h.accountHash, hashKeyVersion: h.hashKeyVersion, accountMasked: h.accountMasked, bankCode: h.bankCode, bankCountry: r.country.toUpperCase(), verifiedAt };
    } catch (e) { err('account', e.message); }
    const contacts = [];
    for (const [kind, col, since] of [['PHONE', 'phone', 'phone_on_file_since'], ['EMAIL', 'email', 'email_on_file_since']]) {
      if (!r[col]) continue;
      const onFileSince = r[since] ? isoDay(r[since]) : now;
      if (onFileSince === null || onFileSince > now) { err(since, `${since} must be a past date (YYYY-MM-DD)`); continue; }
      contacts.push({ kind, display: normalizeContact(kind, r[col]), onFileSince });
    }
    records.push({ ownerType: OWNER.VENDOR, ownerId: r.vendor_id, legalName: r.legal_name, country: r.country.toUpperCase(), status, account, contacts, source: r.source.trim() });
  });
  if (!records.length && !errors.length) errors.push({ line: 2, column: 'vendor_id', message: 'The file has no records' });
  return { records, errors };
}

const summary = (records) => records.map((r) => ({
  vendorId: r.ownerId, name: r.legalName, status: r.status, account: r.account?.accountMasked ?? null,
  accountVerifiedOn: r.account?.verifiedAt ?? null, contacts: r.contacts.map((c) => ({ kind: c.kind, masked: maskTail(c.display), onFileSince: c.onFileSince })), source: r.source
}));

/** Step 1: a Jira admin proposes a batch. Nothing in the registry changes. */
export async function proposeImport(db, actor, { text, records: given, source }, { now = Date.now(), isAdmin = false } = {}) {
  requireAdmin(actor, isAdmin);
  const parsed = given ? { records: given, errors: [] } : parseImportCsv(text, now);
  if (parsed.errors.length) throw fail('IMPORT_INVALID', `The import has ${parsed.errors.length} problem${parsed.errors.length === 1 ? '' : 's'}: ${parsed.errors.slice(0, 5).map((e) => `line ${e.line}, ${e.column}: ${e.message}`).join('; ')}.`, { errors: parsed.errors });
  for (const r of parsed.records) if (await getPayee(db, r.ownerType, r.ownerId)) throw fail('EXISTS', `${r.ownerId} is already in the registry; changes go through a case.`);
  const ids = parsed.records.map((r) => r.ownerId);
  if (new Set(ids).size !== ids.length) throw fail('DUPLICATE', 'The import names the same payee twice.');
  const importId = randomUUID();
  await db.exec('INSERT INTO imports (import_id, state, proposed_by, proposed_at, approved_by, approved_at, source, payload) VALUES (?, ?, ?, ?, NULL, NULL, ?, ?)',
    [importId, IMPORT_STATES.PROPOSED, actor.humanAccountId, now, source ?? 'CSV import', JSON.stringify(parsed.records)]);
  await appendLedger(db, importCaseId(importId), { actor, action: 'IMPORT_PROPOSED', reason: `Proposed ${parsed.records.length} payee${parsed.records.length === 1 ? '' : 's'} for import`, evidenceRef: { importId, records: summary(parsed.records) } }, { now });
  return { importId, records: summary(parsed.records) };
}

async function getImport(db, importId) {
  const [r] = await db.query('SELECT * FROM imports WHERE import_id = ?', [importId]);
  return r ?? null;
}

// After a batch is applied or rejected, contact values are masked in the stored payload.
async function maskPayload(db, imp) {
  const records = JSON.parse(imp.payload).map((r) => ({ ...r, contacts: r.contacts.map((c) => ({ kind: c.kind, display: maskTail(c.display), onFileSince: c.onFileSince })) }));
  await db.exec('UPDATE imports SET payload = ? WHERE import_id = ?', [JSON.stringify(records), imp.import_id]);
}

/** Step 2: a different Jira admin approves. Only now do the payees become payable. Applying a real import ends demo mode. */
export async function approveImport(db, actor, importId, { now = Date.now(), isAdmin = false, reason } = {}) {
  requireAdmin(actor, isAdmin);
  const imp = await getImport(db, importId);
  if (!imp) throw fail('NOT_FOUND', 'Import not found');
  if (imp.state !== IMPORT_STATES.PROPOSED) throw fail('NOT_PROPOSED', `This import is ${imp.state.toLowerCase()}.`);
  if (imp.proposed_by === actor.humanAccountId) {
    await appendLedger(db, importCaseId(importId), { actor, action: 'IMPORT_REFUSED', reason: 'The proposer cannot approve their own import', evidenceRef: { code: 'SAME_PERSON' } }, { now });
    throw fail('SAME_PERSON', 'A different Jira admin must approve this import.');
  }
  if (!String(reason ?? '').trim()) throw fail('REASON_REQUIRED', 'Say how you checked the import, for example against the contracts.');
  // Review R8: check every record before writing anything; mark APPLIED only after every record applied.
  const records = JSON.parse(imp.payload);
  for (const r of records) {
    if (!isValidPayeeId(r.ownerId)) throw fail('BAD_VENDOR_ID', `${String(r.ownerId).slice(0, 20)}... is not a valid payee id (at most ${MAX_PAYEE_ID} letters, digits, _ or -). Nothing was changed.`);
    if (await getPayee(db, r.ownerType, r.ownerId)) throw fail('EXISTS', `${r.ownerId} was added since the import was proposed. Nothing was changed.`);
  }
  await appendIntent(db, importCaseId(importId), actor, 'APPLY_IMPORT', { importId }, { now });
  const res = await db.exec('UPDATE imports SET state = ?, approved_by = ?, approved_at = ? WHERE import_id = ? AND state = ?', [IMPORT_STATES.APPLYING, actor.humanAccountId, now, importId, IMPORT_STATES.PROPOSED]);
  if (res.affectedRows !== 1) throw fail('CONCURRENT_UPDATE', 'The import changed while you were working on it.');
  const applied = [];
  try {
    // Real payees are about to exist: demo mode ends before the first one is written (fail closed).
    await setControl(db, 'demo_mode', 'ENDED', now);
    await clearDemoGroups(db, now);
    for (const r of records) {
      await applyOnboardingRecord(db, actor, r, { via: 'IMPORT', importId }, { now });
      applied.push(r.ownerId);
    }
  } catch (e) {
    await db.exec('UPDATE imports SET state = ? WHERE import_id = ? AND state = ?', [IMPORT_STATES.FAILED, importId, IMPORT_STATES.APPLYING]).catch(() => {});
    await appendLedger(db, importCaseId(importId), { actor, action: 'IMPORT_FAILED', reason: `Stopped after ${applied.length} of ${records.length} payees: ${String(e?.code ?? 'error')}`, evidenceRef: { importId, applied, failedAt: records[applied.length]?.ownerId ?? null } }, { now }).catch(() => {});
    throw fail('IMPORT_FAILED', `The import stopped after ${applied.length} of ${records.length} payees. Those ${applied.length} are in the registry; the rest are not. Propose the rest again.`);
  } finally {
    // Contact values never stay in clear in the import, whatever happened above.
    await maskPayload(db, imp);
  }
  await db.exec('UPDATE imports SET state = ? WHERE import_id = ? AND state = ?', [IMPORT_STATES.APPLIED, importId, IMPORT_STATES.APPLYING]);
  await appendLedger(db, importCaseId(importId), { actor, action: 'IMPORT_APPROVED', meaning: 'Approved import', reason, evidenceRef: { importId, payees: records.length, proposedBy: imp.proposed_by } }, { now });
  return { importId, applied: records.length };
}

export async function rejectImport(db, actor, importId, { now = Date.now(), isAdmin = false, reason } = {}) {
  requireAdmin(actor, isAdmin);
  const imp = await getImport(db, importId);
  if (!imp || imp.state !== IMPORT_STATES.PROPOSED) throw fail('NOT_PROPOSED', 'Only a proposed import can be rejected.');
  if (!String(reason ?? '').trim()) throw fail('REASON_REQUIRED', 'A reason is required.');
  // Mask first: a rejected import never keeps contact values in clear, even if the state update then fails.
  await maskPayload(db, imp);
  const res = await db.exec('UPDATE imports SET state = ? WHERE import_id = ? AND state = ?', [IMPORT_STATES.REJECTED, importId, IMPORT_STATES.PROPOSED]);
  if (res.affectedRows !== 1) throw fail('CONCURRENT_UPDATE', 'The import changed while you were working on it.');
  await appendLedger(db, importCaseId(importId), { actor, action: 'IMPORT_REJECTED', reason, evidenceRef: { importId } }, { now });
  return { importId };
}

/** For the admin page: masked summaries only. */
export async function listImports(db) {
  const rows = await db.query('SELECT import_id, state, proposed_by, proposed_at, approved_by, approved_at, source, payload FROM imports ORDER BY proposed_at DESC');
  return rows.map((r) => ({ importId: r.import_id, state: r.state, proposedBy: r.proposed_by, proposedAt: Number(r.proposed_at), approvedBy: r.approved_by, approvedAt: r.approved_at ? Number(r.approved_at) : null, source: r.source, records: summary(JSON.parse(r.payload)) }));
}

export { PAYEE_STATUS };
