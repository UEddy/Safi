# Safi: Payment Verification

**For judges and site admins.** Draft, 2026-11-14. The full judge walkthrough (install link, setup, five demo moments) is written at the Dec 17 milestone; the incident runbook below is final for what is built.

## Start here (draft)

1. Use a **desktop browser**. Forge panels don't render in the Jira mobile app.
2. Install Safi from the install link (added with the production deploy).
3. As a Jira admin, open any work item, open the **Safi** panel and press **Load demo data**. Demo data loads only in demo mode: into a registry with no real payees, and never after a real import was approved. Demo payees are marked **Demo**.
4. Follow the browser checks in [app/README.md](app/README.md).

## Judge path, under 5 minutes (design, pending Eddy's approval; SPEC.md section 16)

1. **Install** from the link (production, later) on any Jira site with a company-managed project. Use a desktop browser.
2. **Set up (30 seconds):** Jira settings > Apps > **Safi** > **Set up judge demo**, pick a project. Safi creates seven "[Safi demo]" work items and shows a checklist.
3. **Moment 1, the planted number (60 seconds):** open item 1, **Assign me as verifier**, **Open callback screen**. The 10-day number is greyed out; call the 400-day number, record **Confirmed**.
4. **Core path (30 seconds):** open item 2, **Approve (2 of 2)**. Released; the activity shows four different people.
5. **Moment 2, the agent for the requester (45 seconds):** open item 5 (you are its requester), open Rovo, pick **Safi Analyst**, ask "Can I be the verifier on this case?". It refuses: it counts as you, the requester.
6. **Moment 3, change and revert (30 seconds):** open item 7. Line P-1002 is blocked; Approve is disabled. Open item 6 and release the clean run as the third person.
7. **Moment 4, ask before paying (30 seconds):** in Rovo, "Is it safe to pay V-1001 account GB33 BUKB 2020 1555 5555 55?": **DO_NOT_PAY, ON_HOLD**.
8. **Moment 5, the blocked fraud attempt and the freeze (45 seconds):** open item 4 (fraud suspected, payee held). On the admin page press **Freeze all releases**; every panel shows the banner.

### Optional: see Jira itself refuse a transition (the workflow validator, 3 steps)

1. In the demo project, open **Project settings > Workflows** and edit the workflow in the **new workflow editor**. Add the statuses **Approved** and **Released** with a transition into each, if the workflow doesn't have them.
2. Select the transition into **Approved**, add the rule **Safi payment run check**; do the same for the transition into **Released**.
3. **Publish** the workflow. Moving a payment run to Approved with Jira's own status button now fails with "Safi: approve this payment run in the Safi panel first."

## Incident runbook: what an admin does when Safi raises an alarm

Safi shows alarms as a red banner on every Safi panel and on the Safi admin page (**Jira settings > Apps > Safi**). An alarm stays until **two different Jira admins** acknowledge it there, each saying what they checked.

**First, for every alarm:**

1. **Freeze.** On the Safi admin page press **Freeze all releases**, with a reason. One admin is enough. Don't wait to understand the alarm first. (Safi has already frozen releases by itself if the alarm is `LEDGER_INTEGRITY_FAILED`.) While frozen, nothing can be approved, released or paid through Safi, the workflow validator refuses Approved and Released, and `is_safe_to_pay` answers `DO_NOT_PAY` / `FROZEN`.
2. **Stop outgoing money.** Tell accounts payable not to upload any payment file approved since the last good ledger check. If a file is already at the bank, ask the bank to hold it.
3. **Read the alarm.** Its type and detail name the case, payee or payment run.
4. **Check the ledger.** Admin page, tab **Self-test**, press **Verify whole ledger**. Write down the result. (A ledger CSV export for an outside copy is a later milestone.)
5. **Find the scope.** List the cases, payees and payment runs changed since the last time the ledger verified clean (the alarm time is the latest bound).
6. **Check with payees out of band.** For each affected payee, call the contact that was on file **before** the alarm window, using Safi's callback screen.
7. **If money went to an account Safi didn't verify:** contact the originating bank at once and ask for a recall. The FBI says "time is of the essence. Immediately, contact your financial institution and request a recall of the funds" (2025 IC3 report, p. 18). File a complaint at ic3.gov. Safi's 72-hour recovery clock is a later milestone.
8. **Look for the entry point.** In Jira's admin audit log, check changes to groups, workflows, apps and Automation rules in the window. If you develop Safi, check the developer console's deployment history (who deployed and when).
9. **Rotate credentials** if code or tokens may be compromised: the Forge deploy token, affected users' API tokens, and the hash key (see "Rotating the hash key" below) if a copy of the database may have left.
10. **Unfreeze with two admins.** Admin page: one admin presses **Approve unfreezing (1 of 2)**, a different admin presses **Unfreeze (2 of 2)**, each with what they checked. Holds that couldn't be lifted during the freeze are re-checked automatically.
11. **Close the alarm** with two acknowledgements, and write the review: entry point, impact, what Safi caught, what it missed, follow-ups.

**Then, by alarm type:**

| Alarm | What it means | Extra first step |
|---|---|---|
| `LEDGER_INTEGRITY_FAILED` | The hourly whole-ledger check found a deleted, edited, forged or missing entry. Safi froze releases automatically | Treat it as a possible code-level compromise: check the deployment history first (step 8). Don't unfreeze until you know why the check failed |
| `INCODE_HOLD_REVERT_FAILED` | A payment run reached Approved or Released without Safi's record, and Safi could not move it back | Move the run back by hand and tell accounts payable not to send it |
| `BREAK_GLASS_USED` | Two admins used break-glass to release one payment run | Confirm with both admins why; check the run paid only accounts Safi verified (break-glass can't pay any other) |
| `FREEZE_ENGAGED` / `FREEZE_LIFTED` | Someone (or Safi) froze or unfroze releases | Confirm it was intended |

## Break-glass: paying one run that Safi is blocking

For a legitimate, urgent run (payroll due today) blocked only because a payee is on hold or a first payment needs its confirmation:

1. Admin page, tab **Break-glass**: an admin who didn't create the run enters the run's key and a reason, and presses **Request break-glass**.
2. A **different** admin, also not the run's creator, presses **Approve (2 of 2)** with a reason. It is valid for 24 hours, for that one run.
3. Release the run from its Safi panel as usual.

Break-glass never overrides a changed file (B1, B2), an account Safi didn't verify (B3), an unknown vendor (B5), a shared account (B6) or a payee that isn't active (B8), and never works while releases are frozen. It can pay a held payee's **old verified** account, never a new one. Every use raises an alarm.

## Setting the production hash key (Eddy, on your own machine, once, before the first production deploy)

Safi hashes account numbers with HMAC-SHA-256. In production the key is generated and set by Eddy only, so he keeps the only offline copy. Claude never generates or sees it. Without it, Safi refuses to hash anything (fail closed).

1. Open a terminal on your own computer, in the repository's `app/` folder, and sign in to Forge: `forge login` (if `forge whoami` doesn't already show your account).
2. Generate a random key of 48 bytes and read it into a shell variable without it appearing in your shell history or on screen:
   ```bash
   SAFI_KEY="$(openssl rand -base64 48)"
   ```
3. Save it offline before anything else: copy it into your password manager as "Safi production SAFI_HASH_SALT (key version 1)". To copy it once: `printf '%s' "$SAFI_KEY" | pbcopy` on macOS, or `printf '%s' "$SAFI_KEY" | clip.exe` in WSL. Clear the clipboard afterwards.
4. Set it as an encrypted Forge variable for production:
   ```bash
   forge variables set --encrypt -e production SAFI_HASH_SALT "$SAFI_KEY"
   unset SAFI_KEY
   ```
5. Check it is there (the value stays hidden): `forge variables list -e production` should list `SAFI_HASH_SALT`. (Whether `list` shows encrypted values masked is UNVERIFIED; it must never print the value.)
6. Don't set `SAFI_HASH_KEY_VERSION` now: it defaults to 1, which uses `SAFI_HASH_SALT`.
7. Only then deploy to production (after Eddy approves the production deploy).

## Rotating the hash key

Account numbers are stored only as a mask and a keyed hash (HMAC-SHA-256), each with the version of the key that made it.

1. Generate a new random key of at least 32 characters and keep an offline copy (a password manager).
2. `forge variables set --encrypt -e <environment> SAFI_HASH_KEY_2 <new key>`, then `forge variables set -e <environment> SAFI_HASH_KEY_VERSION 2`, then deploy.
3. New hashes use version 2. Existing accounts keep matching under version 1 and move to version 2 the next time they are verified or imported. Keep version 1 (`SAFI_HASH_SALT`) until no account uses it.
4. If a key leaked together with a database copy, rotation alone doesn't revoke it: also re-verify the affected payees.

## Rolling back a bad version

1. Freeze releases (above) if Safi still runs.
2. Check out the last good release tag, run `npm test` in `app/`, and run `forge deploy -e production`. Forge applies a new minor version to every install automatically.
3. Migrations are additive only, so the older code runs on the newer schema. Never edit or remove a migration.
4. Run the self-test and **Verify whole ledger** on the admin page, then unfreeze with two admins.
