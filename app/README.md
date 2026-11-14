# Safi: Payment Verification

The Forge app, week 1. `spike/` stays as it was. Spec: [../SPEC.md](../SPEC.md). Threat model: [../THREAT-MODEL.md](../THREAT-MODEL.md).

## What week 1 contains

| Area | Where | Notes |
|---|---|---|
| Forge SQL schema and migrations | `src/db/schema.js`, `src/platform/db.js` | SPEC.md section 7 tables, one statement per migration, no foreign keys, BIGINT epoch ms timestamps. Migrations run on first use and hourly |
| Vendor and payee registry | `src/registry/` | Masked values plus salted SHA-256 hashes. Onboarding may seed a payee's first verified account and contacts; later changes need a case. Every write bumps `registry_version` and is ledgered |
| Actor engine | `src/actor/` | `resolveActor` (UI, Rovo action, MCP, Jira event, JSM reporter, system) and rules R1 to R3. Lookup failures fail closed to UNKNOWN |
| Attribution ledger | `src/ledger/` | Insert-only from `append.js`, per-case SHA-256 chain, retry when two writers race for a `seq`, `verifyChain` reports the first broken row |
| Hold state machine | `src/cases/` | HELD, AWAITING_APPROVAL, RELEASED, REJECTED, NEEDS_TRIAGE. Hold placed on case open, lifted only when no other case on the payee is open |
| Gate table | `src/gates/policy.js` and `src/gates/*` | SPEC.md section 3 as data; pure gates for contacts, payment-run approve and release (B1 to B7), condition, tamper, `is_safe_to_pay`, recovery clock |
| In-code hold | `src/handlers/issueUpdated.js` | A "Payment run" that reaches Approved or Released without the matching Safi ledger row is moved back and the move is logged with who did it |
| Intake | `src/handlers/issueCreated.js`, `src/intake/` | Created work item classified by JSM request type, issue type or summary; `Key: value` lines read from the description |
| Issue panel skeleton | `src/frontend/index.jsx` | Case state, payee, callback contacts (cooling-off shown), ledger timeline, Verify chain, Load demo data. No callback or approval forms yet |

Not in week 1, by the build plan: CSV parser and checksums (Nov 22), validator and condition modules (Nov 23 and 24), tamper wiring for Jira mirrors (Nov 25), callback screen (Nov 26), Rovo modules (Dec 3 onward), R4 group conflicts.

## Tests

```bash
npm install
npm test
```

`node --test` with Node's built-in SQLite as a stand-in for Forge SQL, running the real migrations. The only dialect change is `AUTO_INCREMENT` (see `test/helpers/db.js`). 103 tests, including one block per gate-table row (`test/gate-table.test.js`, which also checks the table still matches SPEC.md), `manifest-authority`, `resolver-authority` (UI-only contexts) and `ledger-insert-only`.

## Deployed (2026-11-14)

- Registered as `safi` in the Safi Developer Space. App id in `manifest.yml`.
- Encrypted Forge variable `SAFI_HASH_SALT` set on `development` (random, never printed or stored anywhere else). Hashes on this site depend on it: if it is lost, hashed values cannot be matched again and the demo data must be reloaded. Set a new one per environment with `forge variables set --encrypt -e <env> SAFI_HASH_SALT <value>`.
- `forge lint`: no issues. Deployed to `development` (version 2.0.0), installed in Jira on one-atlas-huex.atlassian.net. `forge eligibility`: eligible for Runs on Atlassian.

## Live checks for Eddy (browser, desktop)

1. Open any work item: the "Safi" panel says "No Safi case" and offers **Load demo data**. Press it: 4 vendors added.
2. Create a work item with summary `Change supplier bank details` and description lines `Vendor ID: V-1001` and `IBAN: GB33 BUKB 2020 1555 5555 55`. Within a few minutes (trigger delivery can take up to 3) the panel shows **HELD**, payee V-1001 on HOLD, requested `****5555`, contacts "on file 400 days" and "(on file 10 days, cooling off)".
3. Press **Verify chain**: "Ledger intact (2 entries)".
4. Caution: until the validator lands, any work item of type "Payment run" moved to Approved or Released is moved back by the in-code hold. That is the intended fail-closed behaviour.
