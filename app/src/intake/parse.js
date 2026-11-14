// Intake: classify a created work item and read the requested values. Pure.
// Week 1 reads "Key: value" lines from the request description. Proper JSM request-type
// fields come with the setup wizard (Dec 10).
import { CONFIG } from '../config.js';

// Find the JSM request type name. The Request Type field is a custom field whose value has
// requestType.name; its field id differs per site, so scan the fields.
export function requestTypeName(fields = {}) {
  for (const v of Object.values(fields)) {
    if (v && typeof v === 'object' && v.requestType?.name) return v.requestType.name;
  }
  return null;
}

export function classifyIssue(issue, map = CONFIG.requestTypes) {
  const fields = issue?.fields ?? {};
  const candidates = [requestTypeName(fields), fields.issuetype?.name, fields.summary];
  for (const c of candidates) {
    if (!c) continue;
    const hit = Object.keys(map).find((name) => c === name || String(c).toLowerCase().startsWith(name.toLowerCase()));
    if (hit) return map[hit];
  }
  return null;
}

export function adfToText(node) {
  if (node == null) return '';
  if (typeof node === 'string') return node;
  if (node.type === 'text') return node.text ?? '';
  const inner = (node.content ?? []).map(adfToText).join('');
  return ['paragraph', 'heading', 'listItem', 'hardBreak'].includes(node.type) ? `${inner}\n` : inner;
}

const KEYS = {
  vendor_id: ['vendor_id', 'vendor id', 'vendor', 'supplier id'],
  payee_id: ['payee_id', 'payee id', 'employee payee id'],
  account_scheme: ['account_scheme', 'account scheme', 'scheme'],
  account: ['account', 'iban', 'account number', 'new account'],
  bank_code: ['bank_code', 'bank code', 'sort code', 'routing number'],
  bank_country: ['bank_country', 'bank country'],
  phone: ['phone', 'new phone'],
  email: ['email', 'new email']
};

export function parseRequestText(text) {
  const out = {};
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z _]+?)\s*[:=]\s*(.+?)\s*$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    for (const [canon, aliases] of Object.entries(KEYS)) {
      if (aliases.includes(key) && out[canon] === undefined) out[canon] = m[2];
    }
  }
  if (out.account && !out.account_scheme && /^[A-Za-z]{2}\d{2}/.test(out.account.replace(/\s/g, ''))) out.account_scheme = 'IBAN';
  if (out.bank_country) out.bank_country = out.bank_country.toUpperCase().slice(0, 2);
  return out;
}
