// Pending-only onboarding and the dual-approved admin import (SPEC.md 7.3; THREAT-MODEL.md A13, B10,
// F48, F49, F57; backlog #1 and #4).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { makeDb, NOW, DAY, PEOPLE } from './helpers/db.js';
import { createVendor, createEmployeePayee, seedInitialAccount, seedInitialContact, applyOnboardingRecord } from '../src/registry/service.js';
import { proposeImport, approveImport, rejectImport, listImports, parseImportCsv } from '../src/registry/import.js';
import { loadDemoData, demoModeState } from '../src/registry/demo.js';
import { getPayee, listContacts, OWNER } from '../src/registry/repo.js';
import { callbackOptions } from '../src/gates/contacts.js';
import { readLedger } from '../src/ledger/read.js';
import { getControl } from '../src/controls/store.js';

const HEADER = 'vendor_id,legal_name,country,status,account_scheme,account,bank_code,account_verified_on,phone,phone_on_file_since,email,email_on_file_since,source';
const csv = (...rows) => [HEADER, ...rows].join('\n');
const ACME = 'V-1,Acme Ltd,GB,active,IBAN,GB82WEST12345698765432,,2025-01-10,+44 20 7946 0000,2025-01-10,ap@acme.example,2025-06-01,Contract 2025-118';
const admin = { now: NOW, isAdmin: true };

describe('one person can never make a payee payable (A13, F48)', () => {
  test('vendors, payroll payees, accounts and contacts created by one person are all PENDING', async () => {
    const db = makeDb();
    await createVendor(db, PEOPLE.ngozi, { vendorId: 'V-9', legalName: 'Shell Co', country: 'GB' }, { now: NOW });
    await createEmployeePayee(db, PEOPLE.hr, { payeeId: 'E-9', accountId: 'u-emp', displayName: 'Efe' }, { now: NOW });
    await seedInitialAccount(db, PEOPLE.ngozi, { ownerType: OWNER.VENDOR, ownerId: 'V-9', scheme: 'IBAN', account: 'GB33BUKB20201555555555' }, { now: NOW });
    await seedInitialContact(db, PEOPLE.ngozi, { ownerType: OWNER.VENDOR, ownerId: 'V-9', kind: 'PHONE', value: '+44 7700 900999', onFileSince: NOW - 400 * DAY }, { now: NOW });
    assert.equal((await getPayee(db, OWNER.VENDOR, 'V-9')).status, 'PENDING');
    assert.equal((await getPayee(db, OWNER.EMPLOYEE, 'E-9')).status, 'PENDING');
    assert.equal((await db.query("SELECT status FROM accounts WHERE owner_id = 'V-9'"))[0].status, 'PENDING');
    const [c] = await listContacts(db, OWNER.VENDOR, 'V-9');
    assert.equal(c.status, 'PENDING');
    assert.equal(Number(c.on_file_since), NOW, 'an on-file date can never be back-dated outside an approved import (F49)');
    assert.equal(callbackOptions([c], NOW + 400 * DAY)[0].selectable, false, 'a pending contact is never callable');
    const actions = (await readLedger(db, 'vendor:V-9')).map((r) => r.action);
    assert.equal(actions[0], 'INTENT_CREATE_VENDOR', 'the intent row comes before the change (backlog #6)');
  });
});

describe('dual-approved admin import (SPEC.md 7.3)', () => {
  test('CSV problems have a line and a column; future dates and missing sources are refused', () => {
    const r = parseImportCsv(csv('V-2,Two,GB,active,IBAN,GB82WEST12345698765433,,2025-01-10,,,,,x', 'V-3,Three,GB,active,IBAN,GB82WEST12345698765432,,2099-01-01,+44 1,2099-01-01,,,'), NOW);
    const got = r.errors.map((e) => `${e.line}:${e.column}`);
    for (const want of ['2:account', '3:account_verified_on', '3:phone_on_file_since', '3:source']) assert.ok(got.includes(want), want);
  });
  test('propose then approve by a different admin: payee ACTIVE, account VERIFIED on its source date, contacts ACTIVE with their on-file dates', async () => {
    const db = makeDb();
    const { importId, records } = await proposeImport(db, PEOPLE.ngozi, { text: csv(ACME), source: 'Vendor master export' }, admin);
    assert.equal(records[0].account, '****5432');
    assert.equal(await getPayee(db, OWNER.VENDOR, 'V-1'), null, 'nothing changes on proposal');
    await approveImport(db, PEOPLE.amara, importId, { ...admin, reason: 'Checked against the signed contracts' });
    assert.equal((await getPayee(db, OWNER.VENDOR, 'V-1')).status, 'ACTIVE');
    const [a] = await db.query("SELECT status, verified_at, hash_key_version FROM accounts WHERE owner_id = 'V-1'");
    assert.deepEqual([a.status, Number(a.verified_at), Number(a.hash_key_version)], ['VERIFIED', Date.parse('2025-01-10T00:00:00Z'), 1]);
    const contacts = await listContacts(db, OWNER.VENDOR, 'V-1');
    assert.deepEqual(contacts.map((c) => [c.kind, c.status, Number(c.on_file_since)]), [['PHONE', 'ACTIVE', Date.parse('2025-01-10T00:00:00Z')], ['EMAIL', 'ACTIVE', Date.parse('2025-06-01T00:00:00Z')]]);
    const ledger = await readLedger(db, `import:${importId}`);
    assert.deepEqual(ledger.map((r) => r.action), ['IMPORT_PROPOSED', 'INTENT_APPLY_IMPORT', 'IMPORT_APPROVED']);
    assert.match((await readLedger(db, 'vendor:V-1')).at(-1).reason, /Approved import: Contract 2025-118/);
  });
  test('the proposer cannot approve; non-admins, agents and customers cannot propose or approve; a reason is required', async () => {
    const db = makeDb();
    const { importId } = await proposeImport(db, PEOPLE.ngozi, { text: csv(ACME) }, admin);
    await assert.rejects(approveImport(db, PEOPLE.ngozi, importId, { ...admin, reason: 'mine' }), { code: 'SAME_PERSON' });
    assert.equal((await readLedger(db, `import:${importId}`)).at(-1).action, 'IMPORT_REFUSED');
    await assert.rejects(approveImport(db, PEOPLE.amara, importId, { now: NOW, isAdmin: false, reason: 'x' }), { code: 'ADMIN_ONLY' });
    await assert.rejects(approveImport(db, { kind: 'AGENT_FOR', humanAccountId: 'u-amara' }, importId, { ...admin, reason: 'x' }), { code: 'NOT_HUMAN' });
    await assert.rejects(proposeImport(db, PEOPLE.supplier, { text: csv(ACME) }, admin), { code: 'NOT_HUMAN' });
    await assert.rejects(approveImport(db, PEOPLE.amara, importId, { ...admin, reason: ' ' }), { code: 'REASON_REQUIRED' });
    assert.equal(await getPayee(db, OWNER.VENDOR, 'V-1'), null);
    await approveImport(db, PEOPLE.amara, importId, { ...admin, reason: 'ok' });
    await assert.rejects(approveImport(db, PEOPLE.tunde, importId, { ...admin, reason: 'again' }), { code: 'NOT_PROPOSED' });
  });
  test('account numbers are never stored in clear, and contact values are masked once a batch is applied or rejected', async () => {
    const db = makeDb();
    const { importId } = await proposeImport(db, PEOPLE.ngozi, { text: csv(ACME) }, admin);
    const raw = JSON.stringify(await db.query('SELECT * FROM imports'));
    assert.doesNotMatch(raw, /GB82WEST12345698765432|12345698765432/);
    await approveImport(db, PEOPLE.amara, importId, { ...admin, reason: 'ok' });
    assert.doesNotMatch(JSON.stringify(await db.query('SELECT * FROM imports')), /442079460000|ap@acme/);
    assert.doesNotMatch(JSON.stringify(await listImports(db)), /442079460000|ap@acme|GB82WEST/);
    const second = await proposeImport(db, PEOPLE.ngozi, { text: csv('V-5,Five,GB,active,IBAN,GB33BUKB20201555555555,,,+44 161 496 0111,,,,Contract 9') }, admin);
    await rejectImport(db, PEOPLE.amara, second.importId, { ...admin, reason: 'Wrong file' });
    assert.doesNotMatch(JSON.stringify(await db.query('SELECT * FROM imports')), /441610001111/);
  });
  test('an import may not overwrite an existing payee', async () => {
    const db = makeDb();
    await createVendor(db, PEOPLE.ngozi, { vendorId: 'V-1', legalName: 'Acme', country: 'GB' }, { now: NOW });
    await assert.rejects(proposeImport(db, PEOPLE.ngozi, { text: csv(ACME) }, admin), { code: 'EXISTS' });
  });
});

describe('demo mode (B10, F57, backlog #4)', () => {
  test('a Jira admin loads demo data into an empty registry; demo payees are marked; a real import ends demo mode for good', async () => {
    const db = makeDb();
    assert.deepEqual(await demoModeState(db), { available: true, reason: null, on: false });
    await loadDemoData(db, PEOPLE.ngozi, admin);
    assert.equal((await demoModeState(db)).on, true);
    assert.ok((await db.query('SELECT is_demo FROM vendors')).every((v) => Number(v.is_demo) === 1));
    const last = (await readLedger(db, 'vendor:V-1001')).at(-1);
    assert.equal(last.action, 'DEMO_IMPORT');
    assert.match(last.reason, /^Demo data/);
    const { importId } = await proposeImport(db, PEOPLE.ngozi, { text: csv(ACME) }, admin);
    await approveImport(db, PEOPLE.amara, importId, { ...admin, reason: 'ok' });
    assert.equal((await getControl(db, 'demo_mode')).value, 'ENDED');
    await assert.rejects(loadDemoData(db, PEOPLE.ngozi, admin), { code: 'DEMO_MODE_ENDED' });
  });
  test('non-admins, agents and customers cannot load demo data', async () => {
    const db = makeDb();
    for (const a of [PEOPLE.tunde, { kind: 'AGENT_FOR', humanAccountId: 'u-ngozi' }, PEOPLE.supplier]) {
      await assert.rejects(loadDemoData(db, a, { now: NOW, isAdmin: a === PEOPLE.tunde ? false : true }), { code: 'ADMIN_ONLY' });
    }
  });
});

const files = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? files(join(d, f)) : f.endsWith('.js') ? [join(d, f)] : []));
describe('only the import and the demo loader can write a payable payee (static check)', () => {
  const SRC = new URL('../src/', import.meta.url).pathname;
  const _files = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? files(join(d, f)) : f.endsWith('.js') ? [join(d, f)] : []));
  test('applyOnboardingRecord is called only from registry/import.js and registry/demo.js', () => {
    const callers = files(SRC).filter((f) => /applyOnboardingRecord\(/.test(readFileSync(f, 'utf8')) && !f.endsWith(join('registry', 'service.js')));
    assert.deepEqual(callers.map((f) => f.slice(SRC.length)).sort(), ['registry/demo.js', 'registry/import.js']);
  });
  test('no other module inserts a VERIFIED account or an ACTIVE vendor', () => {
    const bad = files(SRC).filter((f) => /INSERT INTO (accounts|vendors|employees_payees)/.test(readFileSync(f, 'utf8')) && !f.endsWith(join('registry', 'repo.js')));
    assert.deepEqual(bad, []);
  });
  test('demo history can only be written while demo mode is on, and only the demo loader asks for it', async () => {
    const db = makeDb();
    const rec = { ownerType: OWNER.VENDOR, ownerId: 'V-X', legalName: 'X', country: 'GB', status: 'ACTIVE', contacts: [{ kind: 'PHONE', display: '+441', onFileSince: NOW - 400 * DAY }], source: 'x' };
    await assert.rejects(applyOnboardingRecord(db, PEOPLE.ngozi, rec, { via: 'DEMO' }, { now: NOW }), { code: 'DEMO_MODE_OFF' });
    assert.equal(await getPayee(db, OWNER.VENDOR, 'V-X'), null);
    const SRC = new URL('../src/', import.meta.url).pathname;
    const users = files(SRC).filter((f) => /via: 'DEMO'/.test(readFileSync(f, 'utf8')));
    assert.deepEqual(users.map((f) => f.slice(SRC.length)), ['registry/demo.js']);
  });
});
