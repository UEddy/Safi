// "Load demo data" v1 (SPEC.md build plan Nov 19). Vendors with contacts aged 5 to 400 days.
// Payroll payees and the payment-run CSV come with their milestones.
import { createVendor, seedInitialAccount, seedInitialContact } from './service.js';
import { insertContact, listVendors, OWNER, CONTACT_STATUS } from './repo.js';
import { appendLedger } from '../ledger/append.js';
import { maskTail, saltedHash, normalizeContact } from '../crypto/hash.js';
import { DAY_MS } from '../config.js';

export const DEMO_VENDORS = Object.freeze([
  { vendorId: 'V-1001', legalName: 'Acme Supplies Ltd', country: 'GB', scheme: 'IBAN', account: 'GB82WEST12345698765432', phone: '+44 20 7946 0000', phoneAgeDays: 400,
    planted: { phone: '+44 7700 900123', ageDays: 10 } },
  { vendorId: 'V-1002', legalName: 'Lagos Freight Services', country: 'NG', scheme: 'NUBAN', account: '0123456789', bankCode: '058', phone: '+234 1 270 0000', phoneAgeDays: 210 },
  { vendorId: 'V-1003', legalName: 'Northwind Packaging', country: 'US', scheme: 'US_ABA', account: '000123456789', bankCode: '021000021', phone: '+1 212 555 0100', phoneAgeDays: 90 },
  { vendorId: 'V-1004', legalName: 'Dormant Paper Co', country: 'GB', scheme: 'UK_SORT', account: '31926819', bankCode: '601613', phone: '+44 161 496 0000', phoneAgeDays: 5,
    dormantMonths: 14 }
]);

export const DEMO_VENDOR_IDS = Object.freeze(DEMO_VENDORS.map((v) => v.vendorId));
const fail = (code, message) => Object.assign(new Error(message), { code });

// Admins only, and only into a registry that holds nothing but demo vendors (THREAT-MODEL.md B10),
// so demo records can never mix with real, verified payees.
export async function loadDemoData(db, actor, { now = Date.now(), isAdmin = false } = {}) {
  if (actor?.kind !== 'HUMAN' || !isAdmin) throw fail('ADMIN_ONLY', 'Only a Jira admin can load demo data.');
  const vendors = await listVendors(db);
  const real = vendors.filter((v) => !DEMO_VENDOR_IDS.includes(v.vendor_id));
  if (real.length) throw fail('REGISTRY_NOT_EMPTY', `This registry already has ${real.length} real vendor${real.length === 1 ? '' : 's'}; demo data is only loaded into an empty registry.`);
  const existing = new Set(vendors.map((v) => v.vendor_id));
  const created = [];
  for (const v of DEMO_VENDORS) {
    if (existing.has(v.vendorId)) continue;
    await createVendor(db, actor, {
      vendorId: v.vendorId, legalName: v.legalName, country: v.country, dormant: Boolean(v.dormantMonths),
      lastPaidAt: v.dormantMonths ? now - v.dormantMonths * 30 * DAY_MS : now - 20 * DAY_MS, reason: 'Load demo data'
    }, { now });
    await seedInitialAccount(db, actor, { ownerType: OWNER.VENDOR, ownerId: v.vendorId, scheme: v.scheme, account: v.account, bankCode: v.bankCode, bankCountry: v.country, reason: 'Load demo data (account history: verified 400 days ago)', verifiedAt: now - 400 * DAY_MS }, { now });
    await seedInitialContact(db, actor, { ownerType: OWNER.VENDOR, ownerId: v.vendorId, kind: 'PHONE', value: v.phone, onFileSince: now - v.phoneAgeDays * DAY_MS, reason: 'Load demo data' }, { now });
    if (v.planted) {
      // Demo moment 1: a phone number changed 10 days ago by a compromised supplier mailbox.
      const display = normalizeContact('PHONE', v.planted.phone);
      const contactId = `demo-planted-${v.vendorId}`;
      await insertContact(db, { contactId, ownerType: OWNER.VENDOR, ownerId: v.vendorId, kind: 'PHONE', valueDisplay: display, valueMasked: maskTail(display),
        valueHash: saltedHash(`PHONE|${display}`), onFileSince: now - v.planted.ageDays * DAY_MS, status: CONTACT_STATUS.ACTIVE, sourceCaseId: 'demo' });
      await appendLedger(db, `vendor:${v.vendorId}`, { actor, action: 'DEMO_CONTACT_PLANTED', field: 'contact', newValue: maskTail(display), reason: 'Load demo data: planted contact for demo moment 1' }, { now });
    }
    created.push(v.vendorId);
  }
  return { created, skipped: DEMO_VENDORS.length - created.length };
}
