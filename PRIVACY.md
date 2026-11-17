# Safi: Payment Verification, privacy policy

Last updated 17 November 2026. This describes what the Safi app for Jira and Jira Service Management stores and does with data, based on its code (`app/` in this repository). Contact: eddyhamezz@gmail.com.

## Where Safi keeps data

Safi is a Forge app that runs on Atlassian's platform ("Runs on Atlassian"). Everything it stores is in Forge SQL, Atlassian's hosted database for the installation on your site. Each installation has its own database. Safi has:

- no outbound network calls of its own: the app declares no external hosts and no remote back end;
- no outside services or third-party processors;
- no AI model of its own and no AI spend.

Atlassian says Forge hosted storage, including Forge SQL, stays in the same location as the Atlassian app it is installed in ([Data lifecycle for Forge-hosted storage](https://developer.atlassian.com/platform/forge/storage-reference/hosted-storage-data-lifecycle/)).

## What Safi stores

**People**
- **Account IDs.** The Atlassian account IDs of the people who request, verify and approve payment-detail changes, and of the Jira admins who act on Safi's admin page (freeze, alarms, imports, settings, break-glass, recovery). For Jira Service Management requests raised by a customer, that customer's account ID.
- **Display names.** The display name a person had at the time of each action, recorded in the ledger so the history stays readable if a name later changes.
- **Free text you type.** The reasons people type for their decisions (for example an approval reason) and, on a callback, the name and role of the person reached. Callback notes are stored only as a hash, never as text.

**Payees and cases**
- **Payee registry.** Supplier names, country, status, and for payroll payees the employee's Atlassian account ID and display name.
- **Case records.** The Jira work item key, the type of change, its state, who holds each role, and when it opened and closed.
- **Payment-run records.** The work item key, a hash of the approved payment file, each line's payment ID and vendor ID with a hash of the account it pays, and who created, approved and released the run. Safi reads the payment file from the Jira attachment when it checks it; it does not keep a copy of the file.

**Bank account numbers**
- **Never stored in clear.** Only as a keyed hash (HMAC-SHA-256 with a secret key held as an encrypted Forge variable) plus a mask showing the last four characters (for example `****5555`).
- **What's kept beside them:** the account scheme, bank code and bank country are kept as given.
- **Imports:** account numbers are hashed when an import is proposed.

**Payee contact values (phone numbers and email addresses on file)**
- **Stored in clear, because a verifier must call them.** Safi also keeps a keyed hash and a mask of each one.
- **Who can see a full value:** only the verifier assigned to that case, only on Safi's callback screen, and only after the reveal has been written to the ledger. Everywhere else, including every answer to an AI agent, a contact appears only as its kind and how long it has been on file.
- **Requested contacts:** a contact value requested in a change is stored on its case the same way.
- **Imports:** in an admin import, contact values are masked in the stored import once it is applied or rejected.

**The ledger**
- **An insert-only, hash-chained record of every action and refusal:** who acted (or which agent acted for whom), what changed (masked, never a full account number or contact value), when, and the reason given.
- **Never edited or deleted by Safi.** An hourly check verifies it.
- **The tamper drill:** it edits a temporary copy of one demo case's ledger, and that copy is emptied as soon as the drill ends.

**Settings and controls**
- Group settings, alarms, release-freeze state, break-glass requests, recovery-clock records and import batches, each with the account IDs of the admins involved.

**Demo data**
- Set up judge demo and Load demo data add sample payees, sample cases and sample "demo people", all marked as demo.
- They are fictional; their account numbers and IBANs are examples, not real accounts.
- Demo mode ends for good once a real import is approved.

**Logs**
- Forge keeps the app's log lines for the developer, as for every Forge app.
- Safi's log lines record work item keys, timings and outcomes. They don't record account numbers or contact values.

## What Safi never does

- It never sends data outside Atlassian by itself.
- It never sells, rents or shares your data with anyone.
- It never uses your data to train or improve any AI model, Safi's or anyone else's.
- It never shows a full account number to anyone.

## Rovo and AI agents

- **Safi Analyst:** an agent that runs inside your site's Rovo, Atlassian's AI. Safi makes no AI model calls itself; your conversation with the agent is processed by Rovo under your Atlassian agreement.
- **What the agent can ask:** it uses Safi's read-only actions only. It can't approve, verify, release or change anything.
- **What Safi returns to it:**
  - a case's state, steps, reasons and the display names of the people in each role;
  - a payee's status, the masked account it is paid today, and how long each contact has been on file;
  - for "Is it safe to pay": PAY or DO_NOT_PAY with a reason code and the masked account that was asked about.
- **What Safi never returns:** a full account number or a contact value.
- **Every question is ledgered** with the person the agent acted for.
- **Other agents and outside AI clients:** agents your users build in Rovo Studio can use the same two read-only tools, "Is it safe to pay" and "Get Safi case status". These are offered to outside clients only if a site admin turns on external access in Atlassian Administration. If they do, the answers above go to the client the signed-in user connects; that is the customer's choice, not something Safi starts.

## Retention and deletion

- **While Safi is installed:** it keeps its records for the life of the installation. The ledger is never deleted, because its purpose is a permanent audit trail. Safi has no in-app way to delete individual records.
- **When an admin uninstalls Safi:** Atlassian's platform handles the data. Atlassian's documentation for Forge-hosted storage, which names Forge SQL, says:
  - data is first soft deleted, then retained for the rest of the retention period;
  - customers can retain access for 60 days after the end of a billing or trial period, or remove the app immediately;
  - a reinstall requested within 21 days of uninstalling can be relinked to the old data.

  UNVERIFIED: the exact number of days before permanent deletion for an app with no billing period, such as this one. Atlassian's page points to its SOC 2 report for the retention period rather than stating it.
- **Deletion requests:** to ask for your data to be deleted sooner, write to the contact below.

## Personal data

Yes, Safi stores personal data long term:
- Atlassian account IDs and display names in its records and ledger;
- the supplier and employee contact details on file, for callbacks.

It stores them only to run the payment-verification controls described here.

## Contact

Questions or requests about this policy or your data: eddyhamezz@gmail.com.
