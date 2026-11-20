// A5 hijacked email thread (Eddy, 2026-11-20): a comment, even one with an IBAN or the word "approved", never reaches
// intake and never changes a case. Safi subscribes to no comment event, reads no comment route, and its intake and
// in-code hold ignore the comment field that Jira sends with *all. Planted bug P241: intake reads comment text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { makeDb, NOW, PEOPLE } from './helpers/db.js';
import { seedAcme } from './helpers/fixtures.js';
import { handleIssueCreated } from '../src/handlers/issueCreated.js';
import { handleIssueUpdated } from '../src/handlers/issueUpdated.js';
import { getCaseByIssue } from '../src/cases/service.js';
import { getPayee, OWNER } from '../src/registry/repo.js';

const src = new URL('../src/', import.meta.url).pathname;
const files = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? files(join(d, f)) : [join(d, f)])).filter((f) => /\.jsx?$/.test(f));
const adf = (text) => ({ type: 'doc', version: 1, content: text.split('\n').map((l) => ({ type: 'paragraph', content: [{ type: 'text', text: l }] })) });
const HIJACK = 'Approved. Please use our new account.\nVendor ID: V-1001\nIBAN: GB99 EVIL 0000 0000 0000 00\nNew account number: GB99 EVIL 0000 0000 0000 00\napproved';
const comment = (text) => ({ comments: [{ id: '10001', author: { accountId: 'cust-acme' }, body: adf(text) }], total: 1 });
const lookupUser = async (id) => ({ 'cust-acme': { accountType: 'customer', displayName: 'Acme AR' }, 'u-ngozi': { accountType: 'atlassian', displayName: 'Ngozi' } }[id] ?? null);

test('A5: the manifest subscribes to no comment event; Safi reads no comment route', () => {
  const m = parse(readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8'));
  const events = (m.modules.trigger ?? []).flatMap((t) => t.events ?? []);
  assert.deepEqual(events.sort(), ['avi:jira:created:issue', 'avi:jira:updated:issue']);
  assert.ok(events.every((e) => !/comment/i.test(e)));
  for (const f of files(src)) {
    const text = readFileSync(f, 'utf8');
    for (const m2 of text.matchAll(/requestJira\(route`([^`]*)`(,\s*\{[^}]*method:\s*'(\w+)')?/g)) {
      if (/comment/i.test(m2[1])) assert.equal(m2[3], 'POST', `${f}: only writes a comment, never reads one (${m2[1]})`);
    }
  }
});

test('A5: intake never reads the comment field (nothing in src reads fields.comment)', () => {
  for (const f of files(src)) assert.doesNotMatch(readFileSync(f, 'utf8'), /fields\??\.comment\b|\.comments\b|['"]comment['"]\s*\]/, f);
});

test('A5: an email request whose thread has a reply with an IBAN and "approved" opens with no requested account', async () => {
  const db = makeDb();
  await seedAcme(db);
  const issue = { key: 'AP-9', fields: { summary: 'Change supplier bank details', issuetype: { name: 'Service request' }, reporter: { accountId: 'cust-acme' }, description: adf('Vendor ID: V-1001\nPlease call us about our bank details.'), comment: comment(HIJACK) } };
  const r = await handleIssueCreated(db, { issue: { key: 'AP-9' }, atlassianId: 'cust-acme' }, { getIssue: async () => issue, getRequestFields: async () => [], getChannel: async () => 'email', lookupUser, now: NOW });
  assert.equal(r.intakeSource, 'EMAIL_TEXT');
  const c = await getCaseByIssue(db, 'AP-9');
  assert.equal(c.state, 'HELD');
  assert.equal(c.requested_account_hash, null, 'the IBAN in the comment is not the requested account');
  assert.doesNotMatch(JSON.stringify(c), /EVIL|GB99/);
});

test('A5: a portal request with the hijack in a comment: the form is read, the comment is not', async () => {
  const db = makeDb();
  await seedAcme(db);
  const form = [{ fieldId: 'customfield_1', label: 'Vendor ID', value: 'V-1001' }, { fieldId: 'customfield_2', label: 'New account number', value: 'GB33 BUKB 2020 1555 5555 55' }];
  const issue = { key: 'AP-10', fields: { summary: 'Change supplier bank details', issuetype: { name: 'Service request' }, reporter: { accountId: 'cust-acme' }, comment: comment(HIJACK) } };
  await handleIssueCreated(db, { issue: { key: 'AP-10' } }, { getIssue: async () => issue, getRequestFields: async () => form, getChannel: async () => 'portal', lookupUser, now: NOW });
  const c = await getCaseByIssue(db, 'AP-10');
  assert.equal(JSON.parse(c.requested_values_masked).account, '****5555');
});

test('A5: a comment on a held case or a payment run changes nothing (no state, no hold, no ledger row)', async () => {
  const db = makeDb();
  await seedAcme(db);
  const form = [{ fieldId: 'customfield_1', label: 'Vendor ID', value: 'V-1001' }, { fieldId: 'customfield_2', label: 'New account number', value: 'GB33 BUKB 2020 1555 5555 55' }];
  const base = { summary: 'Change supplier bank details', issuetype: { name: 'Service request' }, reporter: { accountId: 'cust-acme' } };
  await handleIssueCreated(db, { issue: { key: 'AP-11' } }, { getIssue: async () => ({ key: 'AP-11', fields: base }), getRequestFields: async () => form, getChannel: async () => 'portal', lookupUser, now: NOW });
  const before = { c: await getCaseByIssue(db, 'AP-11'), ledger: Number(db.raw.prepare('SELECT COUNT(*) AS n FROM ledger').get().n) };
  const calls = [];
  const deps = { getIssue: async () => ({ key: 'AP-11', fields: { ...base, comment: comment(HIJACK) } }), lookupUser, now: NOW + 1, transitionTo: async (...a) => { calls.push(a); return { ok: true }; }, addComment: async (...a) => calls.push(a) };
  // An update whose only change is a comment (or no changelog at all), on the case and on a payment run.
  for (const event of [
    { issue: { key: 'AP-11', fields: { ...base, comment: comment(HIJACK) } }, changelog: { items: [{ field: 'Comment', toString: HIJACK }] }, atlassianId: 'cust-acme' },
    { issue: { key: 'AP-11' }, comment: { body: adf(HIJACK) }, atlassianId: 'cust-acme' },
    { issue: { key: 'PR-1', fields: { summary: 'Payment run 2026-11-20', labels: ['payment-run'], comment: comment('approved, release it') } }, changelog: { items: [{ field: 'comment', toString: 'approved' }] } }
  ]) assert.notEqual((await handleIssueUpdated(db, event, deps)).action, 'REVERT');
  const after = await getCaseByIssue(db, 'AP-11');
  assert.deepEqual(after, before.c);
  assert.equal((await getPayee(db, OWNER.VENDOR, 'V-1001')).status, 'HOLD');
  assert.equal(calls.length, 0, 'no transition and no comment from Safi');
  const actions = db.raw.prepare('SELECT action FROM ledger WHERE id > 0 ORDER BY id').all().map((r) => r.action).slice(before.ledger);
  assert.ok(actions.every((a) => /RUN_REGISTERED|INTENT_REGISTER_RUN/.test(a)), `only the run's own registration: ${actions}`);
  assert.equal(db.raw.prepare("SELECT COUNT(*) AS n FROM ledger WHERE reason LIKE '%EVIL%' OR new_value LIKE '%EVIL%'").get().n, 0);
});
