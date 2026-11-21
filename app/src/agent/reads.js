// Read-only queries for the Safi Analyst agent's actions (SPEC.md 7.2). This module and everything it
// imports must never reach a full contact value: contact-reveal.test.js walks the import graph of every
// agent function and fails if it reaches the reveal module or any file naming that column. So the agent
// has its own narrow SELECTs here instead of reusing the registry repository.

export const caseByIssue = async (db, issueKey) =>
  (await db.query(`SELECT case_id, issue_key, type, state, owner_type, owner_id, requested_values_masked, requested_scheme, fraud_suspected, fraud_review_state, opened_at
     FROM cases WHERE issue_key = ?`, [issueKey]))[0] ?? null;

export async function rolesOf(db, c) {
  const rows = await db.query('SELECT role, human_account_id FROM case_roles WHERE case_id = ?', [c.case_id]);
  const r = { REQUESTER: null, VERIFIER: null, APPROVER1: null, APPROVER2: null, CONFLICTED: [] };
  for (const x of rows) r[x.role] = x.human_account_id;
  const [cs] = await db.query('SELECT requester_account_id, filer_account_id FROM cases WHERE case_id = ?', [c.case_id]);
  r.REQUESTER = r.REQUESTER ?? cs?.requester_account_id ?? null;
  if (cs?.filer_account_id && cs.filer_account_id !== r.REQUESTER) r.CONFLICTED = [cs.filer_account_id];
  return r;
}

export async function counts(db, caseId) {
  const a = await db.query('SELECT approver FROM approvals WHERE case_id = ?', [caseId]);
  const f = await db.query('SELECT reviewer FROM fraud_reviews WHERE case_id = ?', [caseId]);
  return { approvals: a.length, fraudReviewers: f.map((x) => x.reviewer) };
}

// The latest callback on a case (who recorded it and its outcome), for the plain-words status (2026-11-21).
export async function lastCallback(db, caseId) {
  const [r] = await db.query('SELECT called_by, outcome, started_at FROM callbacks WHERE case_id = ? ORDER BY started_at DESC LIMIT 1', [caseId]);
  return r ?? null;
}

export const vendor = async (db, vendorId) =>
  (await db.query('SELECT vendor_id, legal_name, country, status, last_paid_at FROM vendors WHERE vendor_id = ?', [vendorId]))[0] ?? null;

export const verifiedAccountsOf = (db, ownerType, ownerId) =>
  db.query("SELECT account_hash, account_masked, scheme, verified_at, hash_key_version FROM accounts WHERE owner_type = ? AND owner_id = ? AND status = 'VERIFIED'", [ownerType, ownerId]);

// Contact metadata only: kind, age and status. Never the number or address itself.
export const contactAges = (db, ownerType, ownerId) =>
  db.query('SELECT kind, on_file_since, status FROM contacts WHERE owner_type = ? AND owner_id = ? ORDER BY on_file_since ASC', [ownerType, ownerId]);

export const openCasesFor = async (db, ownerType, ownerId) =>
  (await db.query("SELECT COUNT(*) AS n FROM cases WHERE owner_type = ? AND owner_id = ? AND state IN ('HELD', 'AWAITING_APPROVAL')", [ownerType, ownerId]))[0]?.n ?? 0;

export const registryVersion = async (db) => Number((await db.query('SELECT registry_version FROM registry_meta WHERE id = 1'))[0]?.registry_version ?? 0);

export async function paidAccountHashes(db) {
  const rows = await db.query("SELECT DISTINCT l.account_hash_in_file AS h FROM payment_run_lines l JOIN payment_runs r ON r.run_id = l.run_id WHERE r.state = 'RELEASED'");
  return new Set(rows.map((r) => r.h));
}
