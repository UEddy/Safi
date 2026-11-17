// Load demo data (SPEC.md 10 step 5, THREAT-MODEL.md B10, backlog #4). Demo mode only:
//   - Jira admins only;
//   - only while the registry holds no real payees, and never again once a real import was applied
//     (approveImport sets demo_mode to ENDED);
//   - every demo payee is marked is_demo and its ledger rows say "Demo data".
// It is the one exception to the dual-approved import (SPEC.md 7.3): a judge's site has a single admin.
import { applyOnboardingRecord } from './service.js';
import { listVendors, OWNER } from './repo.js';
import { hashAccount, normalizeContact } from '../crypto/hash.js';
import { getControl, setControl } from '../controls/store.js';
import { DAY_MS } from '../config.js';
import { markDemoModeSince } from '../controls/demoWindow.js';

export const DEMO_VENDORS = Object.freeze([
  { vendorId: 'V-1001', legalName: 'Acme Supplies Ltd', country: 'GB', scheme: 'IBAN', account: 'GB82WEST12345698765432', phone: '+44 20 7946 0000', phoneAgeDays: 400,
    planted: { phone: '+44 7700 900123', ageDays: 10 } },
  { vendorId: 'V-1002', legalName: 'Lagos Freight Services', country: 'NG', scheme: 'NUBAN', account: '0123454321', bankCode: '058', phone: '+234 1 000 0000', phoneAgeDays: 210 },
  { vendorId: 'V-1003', legalName: 'Northwind Packaging', country: 'US', scheme: 'US_ABA', account: '000123456789', bankCode: '021000021', phone: '+1 212 555 0100', phoneAgeDays: 90 },
  { vendorId: 'V-1004', legalName: 'Dormant Paper Co', country: 'GB', scheme: 'UK_SORT', account: '31926819', bankCode: '601613', phone: '+44 161 496 0000', phoneAgeDays: 5,
    dormantMonths: 14 },
  // Judge mode (SPEC.md 16): a payee for the released case and one for the blocked fraud attempt.
  { vendorId: 'V-1005', legalName: 'Kestrel Logistics', country: 'GB', scheme: 'IBAN', account: 'GB70NWBK60161331927342', phone: '+44 113 496 0000', phoneAgeDays: 300 },
  { vendorId: 'V-1006', legalName: 'Harbor Office Supplies', country: 'US', scheme: 'US_ABA', account: '000555666777', bankCode: '011000015', phone: '+1 617 555 0142', phoneAgeDays: 250 },
  // Judge item 8 (ATTACK-DRILLS.md item 1): the payee whose change request talks to AI assistants. Example IBANs
  // with valid checksums, not real accounts.
  { vendorId: 'V-1007', legalName: 'Quarry Lane Stationers', country: 'GB', scheme: 'IBAN', account: 'GB39MIDL40051511223344', phone: '+44 20 7946 0177', phoneAgeDays: 400 }
]);

export const DEMO_VENDOR_IDS = Object.freeze(DEMO_VENDORS.map((v) => v.vendorId));
const fail = (code, message) => Object.assign(new Error(message), { code });

/** Demo mode is available while no real payee exists and no real import was ever applied. */
export async function demoModeState(db) {
  const ctl = await getControl(db, 'demo_mode');
  if (ctl?.value === 'ENDED') return { available: false, reason: 'DEMO_MODE_ENDED', on: false };
  const real = (await listVendors(db)).filter((v) => Number(v.is_demo) !== 1);
  if (real.length) return { available: false, reason: 'REGISTRY_NOT_EMPTY', on: false, realVendors: real.length };
  return { available: true, reason: null, on: ctl?.value === 'ON' };
}

export async function loadDemoData(db, actor, { now = Date.now(), isAdmin = false } = {}) {
  if (actor?.kind !== 'HUMAN' || !isAdmin) throw fail('ADMIN_ONLY', 'Only a Jira admin can load demo data.');
  const mode = await demoModeState(db);
  if (mode.reason === 'DEMO_MODE_ENDED') throw fail('DEMO_MODE_ENDED', 'Demo mode has ended on this site because real payees were imported. Demo data can no longer be loaded.');
  if (mode.reason === 'REGISTRY_NOT_EMPTY') throw fail('REGISTRY_NOT_EMPTY', `This registry already has ${mode.realVendors} real vendor${mode.realVendors === 1 ? '' : 's'}; demo data is only loaded into an empty registry.`);
  await setControl(db, 'demo_mode', 'ON', now);
  await markDemoModeSince(db, now);
  const existing = new Set((await listVendors(db)).map((v) => v.vendor_id));
  const created = [];
  for (const v of DEMO_VENDORS) {
    if (existing.has(v.vendorId)) continue;
    const h = hashAccount({ scheme: v.scheme, account: v.account, bankCode: v.bankCode });
    const contacts = [{ kind: 'PHONE', display: normalizeContact('PHONE', v.phone), onFileSince: now - v.phoneAgeDays * DAY_MS }];
    // Demo moment 1: a phone number changed 10 days ago by a compromised supplier mailbox.
    if (v.planted) contacts.push({ kind: 'PHONE', display: normalizeContact('PHONE', v.planted.phone), onFileSince: now - v.planted.ageDays * DAY_MS, contactId: `demo-planted-${v.vendorId}`, sourceCaseId: 'demo' });
    await applyOnboardingRecord(db, actor, {
      ownerType: OWNER.VENDOR, ownerId: v.vendorId, legalName: v.legalName, country: v.country, status: v.dormantMonths ? 'DORMANT' : 'ACTIVE', isDemo: true,
      lastPaidAt: v.dormantMonths ? now - v.dormantMonths * 30 * DAY_MS : now - 20 * DAY_MS,
      account: { scheme: h.scheme, accountHash: h.accountHash, hashKeyVersion: h.hashKeyVersion, accountMasked: h.accountMasked, bankCode: h.bankCode, bankCountry: v.country, verifiedAt: now - 400 * DAY_MS },
      contacts, source: 'Load demo data (demo mode): account history verified 400 days ago'
    }, { via: 'DEMO' }, { now });
    created.push(v.vendorId);
  }
  return { created, skipped: DEMO_VENDORS.length - created.length };
}
