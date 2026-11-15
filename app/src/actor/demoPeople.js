// Demo people (SPEC.md 16, judge mode). Sample people who did the earlier steps of the seeded demo cases,
// so a judge can do each later step alone, as themselves. Rules:
//   - kind DEMO_PERSON, never HUMAN; ids start with "demo-person:"; display names end "(demo person)";
//   - they exist only as objects issued by issueDemoPerson(); resolveActor never produces one, so nothing a
//     user, an agent or an event sends can become a demo person;
//   - only the judge-demo seeder (src/judge/seed.js) may issue them (registry.test.js checks this), and it
//     runs only in demo mode, only on the cases it creates (marked is_demo).
import { KINDS } from './resolve.js';

const issued = new WeakSet();

// The sample people. Names only; none of them is an Atlassian account.
export const DEMO_PEOPLE = Object.freeze({ supplier: 'Jo Okeke, supplier', tunde: 'Tunde Bello', ngozi: 'Ngozi Adeyemi', amara: 'Amara Okafor', admin: 'Bisi Lawal, Jira admin' });
export const DEMO_PREFIX = 'demo-person:';
export const isDemoPersonId = (id) => String(id ?? '').startsWith(DEMO_PREFIX);
export const demoPersonName = (id) => (isDemoPersonId(id) ? `${DEMO_PEOPLE[String(id).slice(DEMO_PREFIX.length)] ?? 'Sample person'} (demo person)` : null);

export function issueDemoPerson(key) {
  if (!DEMO_PEOPLE[key]) throw new Error(`Unknown demo person ${key}`);
  const a = Object.freeze({ kind: KINDS.DEMO_PERSON, humanAccountId: `${DEMO_PREFIX}${key}`, agentId: null, via: 'demo', displayName: demoPersonName(`${DEMO_PREFIX}${key}`) });
  issued.add(a);
  return a;
}

/** True only for an object issued above; a lookalike with the same fields is not a demo person. */
export const isIssuedDemoPerson = (a) => Boolean(a) && a.kind === KINDS.DEMO_PERSON && issued.has(a);
