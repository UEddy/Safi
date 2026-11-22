// "Choose callback contact" gate (SPEC.md 3, rule 4): only contacts on file at least N days.
import { CONFIG, DAY_MS } from '../config.js';

/** "1 day", "2 days" (third re-score, 2026-11-22: the screen said "1 days left"). */
export const days = (n) => `${n} day${Number(n) === 1 ? '' : 's'}`;

export const contactAgeDays = (contact, now) => Math.floor((now - Number(contact.on_file_since)) / DAY_MS);

// Returns every contact with a `selectable` flag and the reason, so the UI can grey out
// cooling-off contacts ("on file 10 days, cooling off") instead of hiding them.
export function callbackOptions(contacts, now, minAgeDays = CONFIG.contactMinAgeDays) {
  return contacts.map((c) => {
    const age = contactAgeDays(c, now);
    let reason = null;
    if (c.status !== 'ACTIVE') reason = `status ${c.status}`;
    else if (age < minAgeDays) reason = `on file ${days(age)}, cooling off`;
    return { contactId: c.contact_id, kind: c.kind, ageDays: age, selectable: reason === null, reason };
  });
}

export function assertSelectableContact(contact, { ownerType, ownerId }, now, minAgeDays = CONFIG.contactMinAgeDays) {
  if (!contact) return { ok: false, code: 'CONTACT_NOT_FOUND' };
  if (contact.owner_type !== ownerType || contact.owner_id !== ownerId) return { ok: false, code: 'CONTACT_NOT_ON_FILE_FOR_PAYEE' };
  const [opt] = callbackOptions([contact], now, minAgeDays);
  return opt.selectable ? { ok: true, ageDays: opt.ageDays } : { ok: false, code: 'CONTACT_COOLING_OFF', detail: opt.reason };
}
