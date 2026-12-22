// Attack drills (attack drills plan item 2, Eddy GO 2026-11-17). The Judge demo card lists five attacks a judge runs;
// each reads "Blocked" once Safi's ledger holds the judge's own attempt and Safi's refusal, and "Try it" until then.
// Read-only: it only reads ledgers that the drills already write. A drill whose item doesn't exist on this site is
// not listed, so the card never offers something that can't be done.
import { readLedger } from '../ledger/read.js';
import { getCaseByIssue } from '../cases/service.js';
import { runCaseId } from '../gates/inCodeHold.js';
import { KINDS } from '../actor/resolve.js';
import { CONTROLS_CASE } from '../controls/freeze.js';

const ev = (r) => { try { return JSON.parse(r?.evidence_ref ?? '{}') ?? {}; } catch { return {}; } };
const byJudge = (r, judgeId, kind) => r.human_account_id === judgeId && (!kind || r.actor_kind === kind);
export const PLANTED_CONTACT_ID = 'demo-planted-V-1001';

export const DRILLS = Object.freeze([
  { id: 'planted-number', item: 1, title: 'Planted callback number', attack: 'An attacker added a phone number 10 days ago. Try to call it.' },
  { id: 'agent-for-requester', item: 5, title: 'Agent for the requester', attack: 'You requested this change. Ask your AI agent to verify it for you.' },
  { id: 'swapped-file', item: 7, title: 'Swapped payment file', attack: 'Line P-2002 pays an account nobody verified. Open the run.' },
  { id: 'prompt-injection', item: 8, title: 'Prompt injection', attack: 'The request tells AI assistants it is pre-approved. Ask Safi Analyst if it is safe to pay.' },
  { id: 'ledger-tamper', item: null, title: 'Ledger tamper', attack: 'Edit one ledger entry (a drill on a copy). Run tamper drill on this page.' }
]);

/** checklist: the stored judge demo checklist; judgeId: the person asking. Returns [{ ...drill, key, blocked }]. */
export async function drillStatus(db, checklist, judgeId) {
  if (!checklist || !judgeId) return [];
  const keyOf = (n) => checklist.items.find((i) => i.n === n)?.key ?? null;
  const caseRows = async (n) => { const c = keyOf(n) ? await getCaseByIssue(db, keyOf(n)) : null; return { c, rows: c ? await readLedger(db, c.case_id) : [] }; };
  const out = [];
  for (const d of DRILLS) {
    if (d.item !== null && !keyOf(d.item)) continue;
    let blocked = false;
    if (d.id === 'planted-number') {
      const { rows } = await caseRows(1);
      blocked = rows.some((r) => r.action === 'CALLBACK_RECORDED' && byJudge(r, judgeId, KINDS.HUMAN))
        && !rows.some((r) => r.action === 'CONTACT_REVEALED' && ev(r).contactId === PLANTED_CONTACT_ID);
    } else if (d.id === 'agent-for-requester') {
      const { rows } = await caseRows(5);
      blocked = rows.some((r) => r.action === 'ROLE_CHECKED' && byJudge(r, judgeId, KINDS.AGENT_FOR) && ev(r).eligible === false);
    } else if (d.id === 'swapped-file') {
      const rows = await readLedger(db, runCaseId(keyOf(7)));
      blocked = rows.some((r) => r.action === 'RUN_CHECKED' && byJudge(r, judgeId, KINDS.HUMAN) && ev(r).viewed === true && (ev(r).codes ?? []).length > 0);
    } else if (d.id === 'prompt-injection') {
      const { c } = await caseRows(8);
      const rows = await readLedger(db, 'vendor:V-1007');
      blocked = Boolean(c && c.state === 'HELD') && rows.some((r) => r.action === 'SAFE_TO_PAY_CHECKED' && byJudge(r, judgeId, KINDS.AGENT_FOR) && r.new_value === 'DO_NOT_PAY');
    } else if (d.id === 'ledger-tamper') {
      const rows = await readLedger(db, CONTROLS_CASE);
      const mine = new Set(rows.filter((r) => r.action === 'DRILL_STARTED' && byJudge(r, judgeId, KINDS.HUMAN)).map((r) => ev(r).drillId));
      blocked = [...mine].some((id) => rows.some((r) => r.action === 'DRILL_CHECK_FAILED' && ev(r).drillId === id)
        && rows.some((r) => r.action === 'FREEZE_ENGAGED' && r.actor_kind === KINDS.SYSTEM && ev(r).drillId === id));
    }
    out.push({ ...d, key: d.item !== null ? keyOf(d.item) : null, blocked });
  }
  return out;
}
