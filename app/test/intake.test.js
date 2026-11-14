// Intake: JSM form fields are the primary source; the description is read only for email
// requests; requested contacts are stored as REQUESTED and never used for callbacks.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeDb, NOW, DAY, PEOPLE } from './helpers/db.js';
import { seedAcme, verifyCall } from './helpers/fixtures.js';
import { chooseIntake, parseFormFields, fieldValueText } from '../src/intake/parse.js';
import { handleIssueCreated } from '../src/handlers/issueCreated.js';
import { openCase, reject, CASE_TYPES, getCase } from '../src/cases/service.js';
import { listContacts, OWNER } from '../src/registry/repo.js';
import { callbackOptions } from '../src/gates/contacts.js';
import { revealContactForCallback, CALLBACK_SCREEN_MODULE_KEY } from '../src/reveal/contactReveal.js';

const adf = (text) => ({ type: 'doc', version: 1, content: text.split('\n').map((l) => ({ type: 'paragraph', content: [{ type: 'text', text: l }] })) });
const ATTACKER_TEXT = 'Vendor ID: V-1001\nIBAN: GB99 EVIL 0000 0000 0000 00\nPhone: +44 7700 900 666';
const form = [
  { fieldId: 'summary', label: 'Summary', value: 'Bank change' },
  { fieldId: 'customfield_1', label: 'Vendor ID', value: 'V-1001' },
  { fieldId: 'customfield_2', label: 'New account number', value: 'GB33 BUKB 2020 1555 5555 55' },
  { fieldId: 'customfield_3', label: 'Bank country', value: { id: '1', value: 'gb' } }
];

describe('source selection', () => {
  test('form fields win over the description, whatever the channel', () => {
    for (const channel of ['portal', 'email', null]) {
      const r = chooseIntake({ requestFieldValues: form, channel, description: adf(ATTACKER_TEXT) });
      assert.equal(r.source, 'FORM');
      assert.deepEqual(r.values, { vendor_id: 'V-1001', account: 'GB33 BUKB 2020 1555 5555 55', account_scheme: 'IBAN', bank_country: 'GB' });
    }
  });
  test('the description is read only for email requests', () => {
    assert.equal(chooseIntake({ requestFieldValues: [], channel: 'email', description: adf(ATTACKER_TEXT) }).source, 'EMAIL_TEXT');
    for (const channel of ['portal', 'jira', 'api', null, undefined]) {
      const r = chooseIntake({ requestFieldValues: [], channel, description: adf(ATTACKER_TEXT) });
      assert.deepEqual(r, { source: 'NONE', values: {} }, String(channel));
    }
  });
  test('field value shapes: text, select, multi-select, ADF; summary and description ignored', () => {
    assert.equal(fieldValueText({ value: 'NUBAN' }), 'NUBAN');
    assert.equal(fieldValueText([{ value: 'A' }, { value: 'B' }]), 'A, B');
    assert.equal(fieldValueText(adf('0123456789')), '0123456789');
    assert.equal(fieldValueText('  '), null);
    assert.deepEqual(parseFormFields([{ fieldId: 'description', label: 'Vendor ID', value: 'V-9' }]), {});
    assert.deepEqual(parseFormFields([{ fieldId: 'x', label: 'Vendor ID:', value: 'V-2' }]), { vendor_id: 'V-2' });
  });
});

describe('trigger behaviour', () => {
  const issue = (key, rt, text) => ({ key, fields: { summary: 'x', issuetype: { name: 'Service request' }, reporter: { accountId: 'cust-acme' },
    customfield_10010: { requestType: { name: rt } }, description: adf(text) } });
  const lookupUser = async (id) => ({ 'cust-acme': { accountType: 'customer', displayName: 'Acme AR' } }[id] ?? null);

  test('portal request with an empty form: the payee is held but nothing from the description is used', async () => {
    const db = makeDb();
    await seedAcme(db);
    const r = await handleIssueCreated(db, { issue: { key: 'AP-20' } }, {
      getIssue: async () => issue('AP-20', 'Change supplier bank details', ATTACKER_TEXT), getRequestFields: async () => [], getChannel: async () => 'portal', lookupUser, now: NOW
    });
    assert.equal(r.intakeSource, 'NONE');
    assert.equal(r.state, 'NEEDS_TRIAGE'); // no vendor id from the form, so no payee
    const c = await getCase(db, r.caseId);
    assert.equal(c.requested_account_hash, null);
    assert.equal(c.intake_source, 'NONE');
  });

  test('email request: the description fallback is recorded as EMAIL_TEXT', async () => {
    const db = makeDb();
    await seedAcme(db);
    const r = await handleIssueCreated(db, { issue: { key: 'AP-21' } }, {
      getIssue: async () => issue('AP-21', 'Change supplier bank details', 'Vendor ID: V-1001\nIBAN: GB33 BUKB 2020 1555 5555 55'), getRequestFields: async () => null, getChannel: async () => 'email', lookupUser, now: NOW
    });
    assert.equal(r.intakeSource, 'EMAIL_TEXT');
    assert.equal((await getCase(db, r.caseId)).intake_source, 'EMAIL_TEXT');
  });

  test('a phone number in a bank-change email (signature) never becomes a contact', async () => {
    const db = makeDb();
    await seedAcme(db);
    const before = (await listContacts(db, OWNER.VENDOR, 'V-1001')).length;
    await handleIssueCreated(db, { issue: { key: 'AP-22' } }, {
      getIssue: async () => issue('AP-22', 'Change supplier bank details', ATTACKER_TEXT), getRequestFields: async () => null, getChannel: async () => 'email', lookupUser, now: NOW
    });
    assert.equal((await listContacts(db, OWNER.VENDOR, 'V-1001')).length, before);
  });
});

describe('requested contacts are never used for callbacks', () => {
  async function contactCase() {
    const db = makeDb();
    await seedAcme(db);
    const c = await openCase(db, { issueKey: 'AP-30', type: CASE_TYPES.VENDOR_CONTACT_CHANGE, ownerType: OWNER.VENDOR, ownerId: 'V-1001',
      requester: PEOPLE.supplier, requestedContact: { kind: 'PHONE', value: '+44 7700 900 555' }, intakeSource: 'FORM' }, { now: NOW });
    const requested = (await listContacts(db, OWNER.VENDOR, 'V-1001')).find((x) => x.source_case_id === c.case_id);
    return { db, c, requested };
  }

  test('stored as REQUESTED, masked, and listed as not selectable however old it gets', async () => {
    const { db, requested } = await contactCase();
    assert.equal(requested.status, 'REQUESTED');
    assert.equal(requested.value_masked, '****0555');
    const later = NOW + 400 * DAY;
    const opt = callbackOptions(await listContacts(db, OWNER.VENDOR, 'V-1001'), later).find((o) => o.contactId === requested.contact_id);
    assert.equal(opt.selectable, false);
    assert.equal(opt.reason, 'status REQUESTED');
  });

  test('the assigned verifier cannot call it or reveal it, even 400 days later', async () => {
    const { db, c, requested } = await contactCase();
    const later = NOW + 400 * DAY;
    await assert.rejects(verifyCall(db, c.case_id, PEOPLE.tunde, { contactId: requested.contact_id, outcome: 'CONFIRMED', reason: 'x' }, { now: later }), { code: 'CONTACT_COOLING_OFF' });
    const context = { accountId: 'u-tunde', moduleKey: CALLBACK_SCREEN_MODULE_KEY, extension: { type: 'jira:globalPage' } };
    await assert.rejects(revealContactForCallback(db, { context, actor: PEOPLE.tunde, caseId: c.case_id, contactId: requested.contact_id, now: later }), { code: 'CONTACT_COOLING_OFF' });
  });

  test('a rejected contact change retires the requested contact', async () => {
    const { db, c, requested } = await contactCase();
    await reject(db, c.case_id, PEOPLE.tunde, { reason: 'Not from the supplier' }, { now: NOW + 1 });
    assert.equal((await listContacts(db, OWNER.VENDOR, 'V-1001')).find((x) => x.contact_id === requested.contact_id).status, 'RETIRED');
  });
});
