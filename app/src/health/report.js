// Health check (SPEC.md 10, admin page tab "Health"). Pure: facts in, a list of checks out. Every check says
// what Safi refuses while it isn't OK (fail closed), and "check by hand" where Forge can't see the answer.
// Statuses: OK, WARN (works, needs attention), FAIL (Safi is refusing something), MANUAL (Safi can't tell),
// NOT_USED (the feature has nothing to do on this site; never counted in the overall status).
import { HOUR_MS } from '../config.js';

export const DECLARED_SCOPES = Object.freeze(['read:jira-work', 'write:jira-work', 'read:jira-user', 'read:servicedesk-request', 'read:chat:rovo']);
export const ago = (now, at) => {
  if (!at) return 'never';
  const h = Math.max(0, Math.round((now - at) / HOUR_MS));
  return h === 0 ? 'less than an hour ago' : h === 1 ? '1 hour ago' : `${h} hours ago`;
};

export function buildHealth(f) {
  const now = f.now;
  const out = [];
  const add = (key, label, status, detail, whileNotOk = null) => out.push({ key, label, status, detail, whileNotOk });

  // Hash key: without it Safi can't hash, so nothing can match or open.
  add('hash_key', 'Hash key', f.hashKey.ok ? 'OK' : 'FAIL',
    f.hashKey.ok ? `Configured, key version ${f.hashKey.version}.` : 'SAFI_HASH_SALT is missing or too short.',
    'Safi refuses to open cases or check payment files, so nothing can be released or paid through Safi.');

  // Migrations.
  // f.migrations: compareMigrations() (names, not counts).
  const m = f.migrations;
  add('migrations', 'Database schema', m.ok && m.expected > 0 ? 'OK' : 'FAIL', m.ok ? `All ${m.expected} migrations applied.${m.note}` : `${m.present} of ${m.expected} migrations applied; missing: ${m.missing.join(', ')}.${m.note}`,
    'Safi answers "Nothing was changed or released" to every action until the schema is complete.');

  // Ledger check (hourly).
  const lc = f.ledgerCheck;
  if (!lc) add('ledger_check', 'Hourly ledger check', 'WARN', 'Has not run yet. It runs every hour.', 'Tampering would not be noticed until the first check runs.');
  else if (!lc.ok && lc.blind) add('ledger_check', 'Hourly ledger check', 'FAIL', `Blind ${ago(now, lc.at)}: ${lc.message}`, 'Tampering would go unnoticed until the check can read the ledger again. Use Verify whole ledger on the Self-test tab meanwhile.');
  else if (!lc.ok) add('ledger_check', 'Hourly ledger check', 'FAIL', `Failed ${ago(now, lc.at)}: ${lc.message}`, 'Releases were frozen automatically. Follow the runbook in JUDGES.md.');
  else if (now - lc.at > 2 * HOUR_MS) add('ledger_check', 'Hourly ledger check', 'WARN', `Last passed ${ago(now, lc.at)}; it should run every hour.`, 'Tampering may go unnoticed until the next check.');
  else add('ledger_check', 'Hourly ledger check', 'OK', `Passed ${ago(now, lc.at)}: ${lc.message}`);

  // Freeze and alarms.
  add('freeze', 'Release freeze', f.frozen ? 'FAIL' : 'OK', f.frozen ? 'All releases are frozen.' : 'Releases are allowed.',
    'Nothing can be approved, released or paid; is_safe_to_pay answers DO_NOT_PAY. Two admins must lift the freeze.');
  add('alarms', 'Open alarms', f.openAlarms === 0 ? 'OK' : 'WARN', f.openAlarms === 0 ? 'None.' : `${f.openAlarms} open. Two admins acknowledge each one.`);
  if (f.overdueRecoveries > 0) add('recoveries', 'Recovery clocks', 'FAIL', `${f.overdueRecoveries} recovery deadline${f.overdueRecoveries === 1 ? '' : 's'} passed with steps open.`, 'The chance of getting the money back drops with every hour.');

  // Scopes: declared vs probed.
  for (const s of DECLARED_SCOPES) {
    const p = f.scopeProbes.find((x) => x.scope === s);
    if (!p) add(`scope_${s}`, `Scope ${s}`, 'MANUAL', 'Declared in the manifest; Safi has no safe read-only probe for it.');
    // A site without Jira Service Management (fresh-site test, 2026-11-20): the JSM probe answers 403 and Safi finds no
    // service projects. Then the scope has nothing to read: "Not used on this site", not counted as Refusing. If
    // service projects exist, or Safi couldn't count them (jsmProjects null), it stays Refusing (fail closed).
    else if (!p.ok && s === 'read:servicedesk-request' && p.status === 403 && p.jsmProjects === 0) add(`scope_${s}`, `Scope ${s}`, 'NOT_USED', 'Not used on this site: no Jira Service Management projects.');
    else add(`scope_${s}`, `Scope ${s}`, p.ok ? 'OK' : 'FAIL', p.ok ? `Granted (probe answered ${p.status}).` : `Probe failed (${p.status ?? p.error})${p.jsmProjects > 0 ? `, although this site has ${p.jsmProjects} Jira Service Management project${p.jsmProjects === 1 ? '' : 's'}` : ''}.`,
      'The features that need it refuse to work rather than guess.');
  }

  // Workflow validator: Forge can't read workflow configuration without manage:jira-configuration (kept out).
  const v = f.validatorLastSeen;
  add('validator', 'Workflow validator on Approved and Released', v ? 'OK' : 'MANUAL',
    v ? `Safi's validator last ran ${ago(now, v.at)} (${v.issueKey} to ${v.to}).` : "Safi can't read workflow settings without a scope it deliberately doesn't request. Check by hand: JUDGES.md, the 3-step validator guide.",
    'Without the validator, the in-code hold still moves any payment run that reaches Approved or Released without Safi\'s record, or with a file Safi didn\'t approve, back, within about 3 minutes.');

  // Rovo: Forge can't ask whether Rovo is on.
  const a = f.agentLastSeen;
  add('rovo', 'Rovo and Safi Analyst', a ? 'OK' : 'MANUAL',
    a ? `An agent using Safi's actions last answered ${ago(now, a.at)}.` : 'Safi can\'t tell whether Rovo is on for this site. Check by hand: open Rovo and look for Safi Analyst in the agent selector.',
    'Every gate works without Rovo; only explanations and the agent checks are unavailable.');

  // Groups (review R3): without approver and AP groups nobody can verify or approve.
  const g = f.groups;
  if (g) {
    const missing = ['approver', 'ap'].filter((k) => !(g[k] ?? []).length);
    add('groups', 'Approver and AP groups', missing.length ? 'FAIL' : g.seededForDemo ? 'WARN' : 'OK',
      missing.length ? `Not set: ${missing.map((k) => (k === 'ap' ? 'accounts payable' : 'approver')).join(' and ')} groups.` : g.seededForDemo ? `Seeded for the judge demo (${g.approver.join(', ')}). Cleared when demo mode ends.` : `Approver: ${g.approver.join(', ')}. AP: ${g.ap.join(', ')}.${(g.payroll ?? []).length ? '' : ' No payroll groups: payroll changes cannot be verified.'}`,
      missing.length ? 'Nobody can be a verifier or an approver, so no change can be released. Two Jira admins set the groups on the Settings tab.' : null);
    if (f.pendingSettings > 0) add('settings_pending', 'Pending settings changes', 'WARN', `${f.pendingSettings} change${f.pendingSettings === 1 ? '' : 's'} proposed or waiting for the delay.`);
  }

  // Demo mode.
  const d = f.demo;
  add('demo', 'Demo mode', d.on ? 'WARN' : 'OK',
    d.on ? 'On: the registry holds sample data. Safi\'s rules run exactly as they would for real.' : d.reason === 'DEMO_MODE_ENDED' ? 'Ended for good: real payees were imported.' : d.available ? 'Off; available while the site has no real Safi data.' : 'Off; the registry has real payees.');

  const worst = out.some((c) => c.status === 'FAIL') ? 'FAIL' : out.some((c) => c.status === 'WARN') ? 'WARN' : out.some((c) => c.status === 'MANUAL') ? 'MANUAL' : 'OK';
  return { status: worst, checks: out };
}
