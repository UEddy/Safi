// Keyed hashing with key versions (SPEC.md 7; THREAT-MODEL.md F3, F64 and 6.4 option 1; backlog #8).
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { makeDb, NOW, DAY, PEOPLE } from './helpers/db.js';
import { keyedHash, hashAccount, currentKeyVersion, keyVersionsInUse, matchesStored, getSalt } from '../src/crypto/hash.js';
import { createVendor, seedInitialAccount } from '../src/registry/service.js';
import { OWNER } from '../src/registry/repo.js';
import { previewRun } from '../src/payments/service.js';
import { isSafeToPay } from '../src/gates/safeToPay.js';

const KEY = 'safi-test-key-0123456789abcdef0123456789';
const MSG = 'IBAN||GB82WEST12345698765432';
const env = (extra = {}) => ({ SAFI_HASH_SALT: KEY, ...extra });

describe('the hash is keyed with the secret (F3, F64)', () => {
  test('version 1 is HMAC-SHA-256 with SAFI_HASH_SALT (value computed independently with Python hmac)', () => {
    assert.equal(keyedHash(MSG, 1, env()), 'c20c016bd7127b1e5b377176f412f19846e0b50cd0f73e3888c30733c7e43f0d');
  });
  test('version 0 is the legacy salted SHA-256, still readable for rows written before HMAC', () => {
    assert.equal(keyedHash(MSG, 0, env()), 'a0576d3495c0c9f74eec3b3e8f463aea102571018dd5ca308615d1551ab7f7a0');
  });
  test('a different key, plain SHA-256 and the legacy hash all differ', () => {
    const a = keyedHash(MSG, 1, env());
    const b = keyedHash(MSG, 1, env({ SAFI_HASH_SALT: 'another-key-0123456789abcdef0123456789' }));
    const plain = createHash('sha256').update(MSG).digest('hex');
    assert.equal(new Set([a, b, plain, keyedHash(MSG, 0, env())]).size, 4);
  });
  test('a missing or short key fails closed; a version without its key fails closed', () => {
    assert.throws(() => getSalt({}), /not configured/);
    assert.throws(() => keyedHash(MSG, 1, { SAFI_HASH_SALT: 'short' }), /not configured/);
    assert.throws(() => keyedHash(MSG, 2, env()), /SAFI_HASH_KEY_2 is not configured/);
    assert.throws(() => currentKeyVersion({ SAFI_HASH_KEY_VERSION: '0' }), /at least 1/);
  });
  test('hashAccount gives the current version and the hash under every version in use', () => {
    const h = hashAccount({ scheme: 'IBAN', account: 'GB82 WEST 1234 5698 7654 32' }, env({ SAFI_HASH_KEY_VERSION: '2', SAFI_HASH_KEY_2: 'v2-key-0123456789abcdef0123456789abcd' }));
    assert.equal(h.hashKeyVersion, 2);
    assert.deepEqual(Object.keys(h.accountHashes), ['0', '1', '2']);
    assert.equal(h.accountHash, h.accountHashes[2]);
    assert.equal(matchesStored(h.accountHashes, h.accountHashes[1], 1), true);
    assert.equal(matchesStored(h.accountHashes, h.accountHashes[1], 2), false);
    assert.equal(matchesStored(h.accountHashes, h.accountHashes[0], null), true); // NULL version means legacy
    assert.deepEqual(keyVersionsInUse(env({ SAFI_HASH_KEY_VERSION: '3', SAFI_HASH_KEY_3: 'x'.repeat(40) })), [0, 1, 3]);
  });
});

describe('rotation by key versioning keeps matching (6.4 option 1)', () => {
  const saved = { v: process.env.SAFI_HASH_KEY_VERSION, k: process.env.SAFI_HASH_KEY_2 };
  after(() => {
    if (saved.v === undefined) delete process.env.SAFI_HASH_KEY_VERSION; else process.env.SAFI_HASH_KEY_VERSION = saved.v;
    if (saved.k === undefined) delete process.env.SAFI_HASH_KEY_2; else process.env.SAFI_HASH_KEY_2 = saved.k;
  });
  test('an account stored under v1 still matches after the current key moves to v2; new accounts are stored under v2', async () => {
    delete process.env.SAFI_HASH_KEY_VERSION;
    const db = makeDb();
    await createVendor(db, PEOPLE.ngozi, { vendorId: 'V-1', legalName: 'One Ltd', country: 'GB' }, { now: NOW - 500 * DAY });
    await db.exec("UPDATE vendors SET status = 'ACTIVE' WHERE vendor_id = 'V-1'");
    await seedInitialAccount(db, PEOPLE.ngozi, { ownerType: OWNER.VENDOR, ownerId: 'V-1', scheme: 'IBAN', account: 'GB82WEST12345698765432' }, { now: NOW - 400 * DAY });
    await db.exec("UPDATE accounts SET status = 'VERIFIED', verified_at = ? WHERE owner_id = 'V-1'", [NOW - 400 * DAY]);
    assert.equal((await db.query("SELECT hash_key_version AS v FROM accounts WHERE owner_id = 'V-1'"))[0].v, 1);

    process.env.SAFI_HASH_KEY_2 = 'v2-key-0123456789abcdef0123456789abcd';
    process.env.SAFI_HASH_KEY_VERSION = '2';
    const file = 'payment_id,vendor_id,payee_name,account_scheme,account,bank_code,amount,currency,value_date\nP1,V-1,One Ltd,IBAN,GB82WEST12345698765432,,10.00,GBP,2026-11-20';
    assert.equal((await previewRun(db, 'PAY-R', file, { now: NOW, creatorAccountId: 'u-x' })).ok, true, 'v1 account matches a v2-era file');
    const [acct] = await db.query("SELECT account_hash, hash_key_version FROM accounts WHERE owner_id = 'V-1'");
    const h = hashAccount({ scheme: 'IBAN', account: 'GB82WEST12345698765432' });
    assert.equal(isSafeToPay({ vendor: { status: 'ACTIVE' }, verifiedAccounts: [{ ...acct, verified_at: NOW - 400 * DAY }], accountHash: h.accountHash, accountHashes: h.accountHashes, registryVersion: 1, now: NOW }).decision, 'PAY');
    assert.notEqual(h.accountHash, acct.account_hash, 'the new current hash differs from the stored v1 hash');

    await createVendor(db, PEOPLE.ngozi, { vendorId: 'V-2', legalName: 'Two Ltd', country: 'GB' }, { now: NOW });
    await seedInitialAccount(db, PEOPLE.ngozi, { ownerType: OWNER.VENDOR, ownerId: 'V-2', scheme: 'IBAN', account: 'GB33BUKB20201555555555' }, { now: NOW });
    assert.equal((await db.query("SELECT hash_key_version AS v FROM accounts WHERE owner_id = 'V-2'"))[0].v, 2);
  });
  test('legacy rows (no key version) written with salted SHA-256 still match', async () => {
    delete process.env.SAFI_HASH_KEY_VERSION;
    const h = hashAccount({ scheme: 'IBAN', account: 'GB82WEST12345698765432' });
    const legacy = { account_hash: h.accountHashes[0], hash_key_version: null, verified_at: NOW - 400 * DAY };
    assert.equal(isSafeToPay({ vendor: { status: 'ACTIVE' }, verifiedAccounts: [legacy], accountHash: h.accountHash, accountHashes: h.accountHashes, registryVersion: 1, now: NOW }).decision, 'PAY');
  });
});
