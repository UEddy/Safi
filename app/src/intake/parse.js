// Intake: classify a created work item and read the requested values. Pure.
// Primary source: the JSM request form fields (requestFieldValues). The description parser is a
// fallback for requests that arrived by email only (SPEC.md 2.2 step 1).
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
  account: ['account', 'iban', 'account number', 'new account', 'new account number'],
  bank_code: ['bank_code', 'bank code', 'sort code', 'routing number'],
  bank_country: ['bank_country', 'bank country'],
  phone: ['phone', 'new phone', 'new phone number'],
  email: ['email', 'new email', 'new email address']
};

const canonicalKey = (label) => {
  const key = String(label ?? '').trim().toLowerCase().replace(/[?:*]+$/, '').trim();
  return Object.entries(KEYS).find(([, aliases]) => aliases.includes(key))?.[0] ?? null;
};

function finish(out) {
  if (out.account && !out.account_scheme && /^[A-Za-z]{2}\d{2}/.test(out.account.replace(/\s/g, ''))) out.account_scheme = 'IBAN';
  if (out.bank_country) out.bank_country = out.bank_country.toUpperCase().slice(0, 2);
  return out;
}

// Email fallback: "Key: value" lines in the request description.
export function parseRequestText(text) {
  const out = {};
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z _]+?)\s*[:=]\s*(.+?)\s*$/);
    if (!m) continue;
    const key = canonicalKey(m[1]);
    if (key && out[key] === undefined) out[key] = m[2];
  }
  return finish(out);
}

// JSM field values come as strings, select options ({ value }), lists of options, or ADF.
export function fieldValueText(v) {
  if (v == null) return null;
  if (typeof v === 'string' || typeof v === 'number') return String(v).trim() || null;
  if (Array.isArray(v)) return v.map(fieldValueText).filter(Boolean).join(', ') || null;
  if (typeof v === 'object') {
    if (v.type === 'doc') return adfToText(v).trim() || null;
    return fieldValueText(v.value ?? v.name ?? null);
  }
  return null;
}

// requestFieldValues: [{ fieldId, label, value }] from the JSM request API.
export function parseFormFields(requestFieldValues) {
  const out = {};
  for (const f of requestFieldValues ?? []) {
    if (f.fieldId === 'summary' || f.fieldId === 'description') continue;
    const key = canonicalKey(f.label);
    const text = fieldValueText(f.value);
    if (key && text && out[key] === undefined) out[key] = text;
  }
  return finish(out);
}

/**
 * Choose the source of the requested values.
 * - FORM: any recognised form field has a value.
 * - EMAIL_TEXT: no form values and the request came in by email; read the description.
 * - NONE: anything else. The description of a portal, agent or API request is not read.
 */
export function chooseIntake({ requestFieldValues, channel, description }) {
  const form = parseFormFields(requestFieldValues);
  if (Object.keys(form).length > 0) return { source: 'FORM', values: form };
  if (channel === 'email') return { source: 'EMAIL_TEXT', values: parseRequestText(adfToText(description)) };
  return { source: 'NONE', values: {} };
}
