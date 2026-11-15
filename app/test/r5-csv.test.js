// Review R5: Safi refuses a payment file it can't check exactly as a bank would read it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRunCsv, COLUMNS } from '../src/payments/csv.js';

const H = COLUMNS.join(',');
const L = 'P-1,V-1001,Acme Supplies Ltd,IBAN,GB82WEST12345698765432,,48250.00,GBP,2026-11-20';
const codes = (text) => parseRunCsv(text).errors.map((e) => `${e.line}:${e.column}`);

test('control: a well-formed file parses with no errors', () => {
  const r = parseRunCsv([H, L].join('\n'));
  assert.deepEqual(r.errors, []);
  assert.equal(r.lines[0].account, 'GB82WEST12345698765432');
});
test('a column named twice is refused, whichever value comes first', () => {
  const r = parseRunCsv([`${H},account`, `${L},GB33BUKB20201555555555`].join('\n'));
  assert.equal(r.lines.length, 0);
  assert.match(r.errors[0].message, /named more than once: account/);
});
test('a column Safi does not know is refused (a bank may read it)', () => {
  const r = parseRunCsv([`${H},beneficiary_iban`, `${L},GB33BUKB20201555555555`].join('\n'));
  assert.equal(r.lines.length, 0);
  assert.match(r.errors[0].message, /doesn't check: beneficiary_iban/);
  assert.match(parseRunCsv([`${H},`, `${L},x`].join('\n')).errors[0].message, /\(empty\)/, 'an empty header name is unknown too');
});
test('a line with more or fewer values than the header is refused', () => {
  assert.deepEqual(codes([H, `${L},GB33BUKB20201555555555`].join('\n')), ['2:line']);
  assert.ok(codes([H, L.split(',').slice(0, 8).join(',')].join('\n')).includes('2:line'));
});
test('a quote never closed is refused, on a line or in the header', () => {
  assert.deepEqual(codes([H, 'P-1,V-1001,Acme Supplies Ltd,IBAN,GB82WEST12345698765432,,48250.00,GBP,"2026-11-20'].join('\n')).filter((c) => c === '2:line'), ['2:line'], 'an open quote in the last cell keeps the cell count but is still refused');
  assert.ok(codes([H, 'P-1,V-1001,"Acme Supplies Ltd,IBAN,GB82WEST12345698765432,,48250.00,GBP,2026-11-20'].join('\n')).includes('2:line'));
  const r = parseRunCsv([`${H.replace('payee_name', '"payee_name')}`, L].join('\n'));
  assert.equal(r.lines.length, 0, 'an open quote in the header refuses the whole file');
  assert.ok(r.errors.length > 0);
});
