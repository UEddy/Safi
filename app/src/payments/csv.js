// Payment-run CSV parser (SPEC.md 2.3). Pure. Returns every problem with its line and column,
// so the panel can say exactly what is wrong; a file with any problem can't be approved.
//
// Checksums: IBAN mod-97 (ISO 13616) and US ABA routing 3-7-1 are implemented and tested against
// published valid examples. NUBAN and UK sort-code modulus checks are length checks only
// (UNVERIFIED: the CBN NUBAN and Vocalink modulus algorithms were not read from a primary source).

export const COLUMNS = Object.freeze(['payment_id', 'vendor_id', 'payee_name', 'account_scheme', 'account', 'bank_code', 'amount', 'currency', 'value_date']);
const REQUIRED = new Set(COLUMNS.filter((c) => c !== 'bank_code'));
const SCHEMES = new Set(['IBAN', 'NUBAN', 'US_ABA', 'UK_SORT']);
export const MAX_LINES = 5000;

/** RFC 4180-style split of one CSV record (quotes, doubled quotes, commas inside quotes). */
export function splitCsvLine(line) {
  return splitCsvLineChecked(line).cells;
}

/** Like splitCsvLine, and reports a quote left open at the end of the line (review R5). */
export function splitCsvLineChecked(line) {
  const out = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return { cells: out.map((s) => s.trim()), unterminated: q };
}

export function ibanValid(iban) {
  const s = String(iban).toUpperCase().replace(/[\s-]/g, '');
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  const moved = s.slice(4) + s.slice(0, 4);
  let rem = 0;
  for (const ch of moved) {
    const v = /\d/.test(ch) ? ch : String(ch.charCodeAt(0) - 55);
    for (const d of v) rem = (rem * 10 + Number(d)) % 97;
  }
  return rem === 1;
}

export function abaValid(routing) {
  const d = String(routing).replace(/\D/g, '');
  if (d.length !== 9) return false;
  const w = [3, 7, 1, 3, 7, 1, 3, 7, 1];
  return [...d].reduce((s, c, i) => s + Number(c) * w[i], 0) % 10 === 0;
}

export function accountProblem(scheme, account, bankCode) {
  const acct = String(account).toUpperCase().replace(/[\s-]/g, '');
  const code = String(bankCode ?? '').replace(/\D/g, '');
  switch (scheme) {
    case 'IBAN': return ibanValid(acct) ? null : ['account', 'IBAN check digits are wrong'];
    case 'NUBAN':
      if (!/^\d{10}$/.test(acct)) return ['account', 'NUBAN must be 10 digits'];
      return /^(\d{3}|\d{6})$/.test(code) ? null : ['bank_code', 'NUBAN needs a 3 or 6 digit bank code'];
    case 'US_ABA':
      if (!/^\d{4,17}$/.test(acct)) return ['account', 'US account must be 4 to 17 digits'];
      return abaValid(code) ? null : ['bank_code', 'ABA routing number check digit is wrong'];
    case 'UK_SORT':
      if (!/^\d{8}$/.test(acct)) return ['account', 'UK account must be 8 digits'];
      return /^\d{6}$/.test(code) ? null : ['bank_code', 'UK sort code must be 6 digits'];
    default: return ['account_scheme', `account_scheme must be IBAN, NUBAN, US_ABA or UK_SORT`];
  }
}

const isIsoDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);

/**
 * parseRunCsv(text) -> { lines, errors, totals }
 * lines: [{ line, payment_id, vendor_id, payee_name, account_scheme, account, bank_code, amount, currency, value_date }]
 * errors: [{ line, column, message }]; line 1 is the header.
 */
export function parseRunCsv(text) {
  const errors = [];
  const rows = String(text ?? '').replace(/^﻿/, '').split(/\r?\n/);
  const head = splitCsvLineChecked(rows[0] ?? '');
  const header = head.cells.map((h) => h.toLowerCase());
  const missing = COLUMNS.filter((c) => !header.includes(c) && REQUIRED.has(c));
  if (!rows[0]?.trim() || missing.length) {
    return { lines: [], errors: [{ line: 1, column: missing.join(', ') || 'header', message: missing.length ? `Missing column${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}` : 'The file has no header row' }], totals: {} };
  }
  // Review R5: Safi must check exactly what the bank will read. A column named twice (a bank may read the first,
  // Safi the last), a column Safi doesn't know (a bank may read it), or a broken quote refuses the whole file.
  const headerErrors = [];
  if (head.unterminated) headerErrors.push({ line: 1, column: 'header', message: 'The header has a quote that is never closed' });
  const dupes = [...new Set(header.filter((h, i) => header.indexOf(h) !== i))];
  if (dupes.length) headerErrors.push({ line: 1, column: dupes.join(', '), message: `Column named more than once: ${dupes.join(', ')}. A bank may read a different one than Safi checks.` });
  const unknown = header.filter((h) => !COLUMNS.includes(h));
  if (unknown.length) headerErrors.push({ line: 1, column: unknown.map((h) => h || '(empty)').join(', '), message: `Column${unknown.length > 1 ? 's' : ''} Safi doesn't check: ${unknown.map((h) => h || '(empty)').join(', ')}. Remove ${unknown.length > 1 ? 'them' : 'it'}; Safi only approves files it can check in full.` });
  if (headerErrors.length) return { lines: [], errors: headerErrors, totals: {} };
  const lines = [];
  for (let i = 1; i < rows.length; i++) {
    if (!rows[i].trim()) continue;
    const { cells, unterminated } = splitCsvLineChecked(rows[i]);
    const rec = { line: i + 1 };
    header.forEach((h, j) => { rec[h] = cells[j] ?? ''; });
    const err = (column, message) => errors.push({ line: i + 1, column, message });
    if (unterminated) err('line', 'A quote on this line is never closed (a value may run onto the next line)');
    if (cells.length !== header.length) err('line', `This line has ${cells.length} values but the header has ${header.length} columns`);
    for (const c of REQUIRED) if (!rec[c]) err(c, `${c} is empty`);
    rec.account_scheme = String(rec.account_scheme ?? '').toUpperCase();
    if (rec.account_scheme && !SCHEMES.has(rec.account_scheme)) err('account_scheme', 'account_scheme must be IBAN, NUBAN, US_ABA or UK_SORT');
    else if (rec.account_scheme && rec.account) { const p = accountProblem(rec.account_scheme, rec.account, rec.bank_code); if (p) err(...p); }
    if (rec.amount && !/^\d+(\.\d{1,2})?$/.test(rec.amount)) err('amount', 'amount must be a positive decimal with at most 2 places');
    if (rec.currency && !/^[A-Z]{3}$/.test(rec.currency)) err('currency', 'currency must be a 3-letter ISO 4217 code');
    if (rec.value_date && !isIsoDate(rec.value_date)) err('value_date', 'value_date must be an ISO date (YYYY-MM-DD)');
    lines.push(rec);
    if (lines.length > MAX_LINES) { err('payment_id', `A run can have at most ${MAX_LINES} lines; split the file`); break; }
  }
  if (!lines.length && !errors.length) errors.push({ line: 2, column: 'payment_id', message: 'The file has no payment lines' });
  // Control totals per currency, for the releaser to match in the bank portal (THREAT-MODEL.md H2).
  const totals = {};
  for (const l of lines) if (/^\d+(\.\d{1,2})?$/.test(l.amount ?? '') && /^[A-Z]{3}$/.test(l.currency ?? '')) {
    totals[l.currency] = (totals[l.currency] ?? 0) + Math.round(Number(l.amount) * 100);
  }
  return { lines, errors, totals: Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, (v / 100).toFixed(2)])) };
}
