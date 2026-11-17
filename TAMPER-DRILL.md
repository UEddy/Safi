# Tamper drill (GO from Eddy, 2026-11-16, option B; built 2026-11-17, production 2.5.0)

**Schedule:** build starts only after Claude in Chrome reports back on the production check and screenshots. It includes the demo admin rule with the fresh real-ledger check, all 13 tests with their planted bugs, and a deploy to development first.

**Goal.** Show README "What's new" item 3 live: the ledger freezes releases by itself when its integrity check fails. Today that is unit-tested only, so a judge can't see it. This is a proposal, not a decision; nothing here is built. Code references are to `app/src` at commit 94d4b84.

## 1. The choice: what gets edited

**Option A, edit a real sample entry, then put it back (not recommended).** Safi's ledger is insert-only, and a test enforces it: `ledger-insert-only` in `test/ledger.test.js` fails on any `UPDATE ledger` or `DELETE FROM ledger` in `src`. Option A would ship the first code path that edits a real ledger row. Even behind demo guards, one guard bug would turn it into a working tamper tool. Restoring the row would need a second edit, and a crash between the two would leave the real ledger broken.

**Option B, edit a copy (recommended).** The drill copies one demo case's ledger rows into separate drill tables, edits the copy, and runs Safi's real check (`verifyAnchor`) on the copy. On failure it takes Safi's real response: the `LEDGER_INTEGRITY_FAILED` alarm and the automatic freeze. The real ledger is only ever appended to, so there is nothing to restore. The screen says so: "Drill: a copy of one sample case's ledger was edited. Safi's real ledger was not changed."

The rest of this document is option B.

## 2. How it works

**Where:** admin page, card **Release freeze**, a button **Run tamper drill**, shown only while demo mode is on. It needs a reason, like every admin action.

1. **Guards** (each refusal is ledgered, like other refusals):
   - a real human Jira admin (`ADMIN_ONLY`);
   - demo mode on (`DEMO_MODE_OFF`);
   - releases not already frozen (`ALREADY_FROZEN`);
   - a sample exists: a case with `is_demo = 1` and at least 3 ledger rows (`NO_SAMPLE`);
   - at most one drill every 10 minutes (`DRILL_TOO_SOON`).
2. **Intent first:** a `DRILL_STARTED` row on `controls:global` before anything else: the admin, the reason, a new `drillId` and the sample case id.
3. **Copy:**
   - the sample case's ledger rows go into `drill_ledger` unchanged;
   - a fresh anchor log for just those rows, computed with the real `anchorHash`, goes into `drill_anchor_log`, `drill_anchor_meta` and `drill_case_heads`;
   - only a demo case is ever read, so no real case's data is copied.
4. **Baseline:** `verifyAnchor` on the drill tables must pass first. If it doesn't, the drill stops with `DRILL_BASELINE_FAILED`, ledgered, and freezes nothing. This proves the copy was intact, so the failure in step 6 comes from the edit.
5. **Edit the copy:** change the `reason` of the middle row in `drill_ledger`. A `DRILL_TAMPERED` row records which seq and field were changed.
6. **Check:** `verifyAnchor` on the drill tables. Expect `CASE_CHAIN_BROKEN`. (Built 2026-11-17: the design also expected `LEDGER_ROW_REPLACED`, but that code compares the stored row hash with its anchor, and the drill edits a field, not the stored hash. The edited field no longer matches its record hash, so the case chain breaks. T5 checks exactly `CASE_CHAIN_BROKEN`.) A `DRILL_CHECK_FAILED` row records the problem codes.
7. **Real response.** Today's tail of `hourlyIntegrityCheck` becomes `onIntegrityFailure(db, detail, { drillId })`, and both callers use it:
   - it raises `LEDGER_INTEGRITY_FAILED` with the detail "Drill: ..." and a **Drill** tag on the alarm;
   - it calls `engageFreeze(..., { auto: true })` with `evidenceRef { auto: true, drillId }`.

   The drill therefore runs the same failure code the hourly check runs, not a copy of it.
8. **Clean up:** in a `finally` block, every `drill_*` table is emptied, and again at the start of the next drill. Then a `DRILL_FINISHED` row with the result.
9. **Unfreeze:** two admins, as always. Today the demo admin skips automatic freezes (`approveFreezeLiftAsDemoAdmin`: "Only a freeze a real admin engaged"). Proposed change: the demo admin gives 1 of 2 on an automatic freeze only when all of these hold:
   - (a) its `FREEZE_ENGAGED` row carries a `drillId`;
   - (b) a `DRILL_STARTED` row with that `drillId` came from a real human admin inside the demo window;
   - (c) `verifyAnchor` on the **real** tables passes at that moment;
   - (d) there is no open `LEDGER_INTEGRITY_FAILED` or `LEDGER_CHECK_BLIND` alarm without the Drill tag.

   Closing the alarm works the same way (demo admin 1 of 2, judge 2 of 2).

**What the judge sees:**
- the button;
- then **Frozen**, engaged by "Safi (automatic)";
- tab **Alarms**: **Ledger check failed** with a **Drill** tag;
- "Approved unfreezing: Bisi Lawal, Jira admin (demo person)";
- **Unfreeze (2 of 2)**;
- **Verify ledger**: "Ledger intact", with the drill's own rows added.

## 3. Threat-model impact

| Change | Risk | Control |
|---|---|---|
| A new admin action that freezes | Releases stop (availability) | Nothing new: one admin can already freeze. Demo mode only |
| A drill freeze could hide a real failure: while frozen, `engageFreeze` returns "already" and writes no new row, so a real auto freeze during a drill freeze would ride on the drill's | A demo admin plus one judge could lift a freeze a real failure needs | Condition (c), a fresh real-ledger check before the demo admin acts, and (d): the hourly check still raises its own untagged alarm, which blocks the demo admin |
| An `UPDATE` in shipped code (on `drill_ledger`) | It could be pointed at `ledger` | Static test: `UPDATE` allowed only as `UPDATE drill_ledger`, only in `src/controls/drill.js`; `UPDATE ledger` still fails everywhere |
| Drill tables hold copied rows | A gate reading them by mistake | Static test: no file except `drill.js` and the parametrised `verifyAnchor` names a `drill_` table; tables emptied after each drill |
| The demo admin exception widens | One more case where a demo person gives 1 of 2 | Only with conditions (a) to (d), only in demo mode; ledgered as demo. THREAT-MODEL.md demo admin section gains these four conditions |
| `verifyAnchor` gets a table-name parameter | A wrong default breaks the real check | The default is the real tables; existing anchor and hourly tests run unchanged |

INV3 and INV4 are unchanged: the real ledger stays insert-only, and every drill step is in it.

**DDL.** One migration adds 4 tables, so the schema fingerprint changes. The first load after deploy runs that DDL once per install, well under 25 a minute.

## 4. Tests, each with a planted bug

| # | Test | Planted bug it must catch |
|---|---|---|
| T1 | Refused with `DEMO_MODE_OFF` when demo mode is off, and ledgered | Remove the demo mode guard |
| T2 | Refused for a non-admin and for a demo person | Drop `requireAdmin` |
| T3 | With only non-demo cases, `NO_SAMPLE`; never copies a non-demo case | Drop the `is_demo = 1` filter |
| T4 | The real `ledger`, `anchor_log`, `anchor_meta` and `case_heads` hold the same rows before and after, except rows the drill appended | Edit the real `ledger` instead of `drill_ledger` |
| T5 | Baseline passes before the edit; the check after the edit reports `LEDGER_ROW_REPLACED` | Skip the edit |
| T6 | Freeze on, engaged by Safi with `drillId`; alarm `LEDGER_INTEGRITY_FAILED` with the Drill tag | The drill freezes by its own code instead of `onIntegrityFailure` |
| T7 | Demo admin gives 1 of 2 on a drill freeze; refuses on a plain automatic freeze | Drop condition (a) |
| T8 | Demo admin refuses while the real ledger fails during a drill freeze | Drop condition (c) |
| T9 | Static: `UPDATE` only on `drill_ledger` in `drill.js`; no gate names a `drill_` table | Add a `drill_ledger` read to `gates/safeToPay.js` |
| T10 | Drill tables are empty afterwards, also when the drill throws midway | Remove the `finally` clean-up |
| T11 | `DRILL_STARTED` has a lower seq than any drill table write | Append it after the copy |
| T12 | Existing `hourly-check` and `anchor` tests pass after the refactor | none (regression) |
| T13 | In-app self-test on the demo site (TiDB): the drill runs and cleans up | none; SQL isn't proven until this passes (CLAUDE.md) |

## 5. Estimate and rubric

- **Hours: about 15.**
  - 2: migration and table parameter;
  - 3: drill service and guards;
  - 1: shared failure handler;
  - 1.5: demo admin rule;
  - 2: admin button, labels and Drill tag;
  - 3: tests and plants;
  - 1.5: THREAT-MODEL, JUDGES, PC-SESSION step, deploy and self-test on TiDB.
- **Rubric gain (estimate, UNVERIFIED until the next independent re-score):**
  - Innovation +0.5 to +0.8 on the lower (independent) 6.0, because the third new idea becomes visible in the judge path and in video shot 11 instead of only said;
  - Technological Implementation +0.2, for live tamper detection.

  That is about 1.4 to 2.0 points of the total.
- **Without it:** video shot 11 uses the fallback (NARRATION.md), and item 3 stays "unit-tested only".
