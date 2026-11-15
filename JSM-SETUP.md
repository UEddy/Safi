# JSM setup on one-atlas-huex

Sets up a Jira Service Management space so a request raised on the portal is held by Safi (browser check B03, and VIDEO.md shots 4 to 8). About 20 minutes, as a Jira admin. Steps come from Atlassian Support (sources at the end), read on 2026-11-15. Atlassian now calls projects "spaces" in JSM, and several of these articles are a few years old, so if a menu name differs on screen, follow the nearest match and write it down. Anything marked UNVERIFIED wasn't confirmed in the docs or on this site.

## 0. Scopes: no change needed

Safi already holds the scopes this needs, and scopes apply to the whole site, not to one project:

- `read:jira-work`: the created-issue trigger and the issue read (summary, work type, the Request Type field, the channel property);
- `read:servicedesk-request`: the request's form fields (`GET /rest/servicedeskapi/request/{key}`, in `src/platform/jira.js`);
- `read:jira-user`: who raised it (a portal customer resolves as an external customer).

So a new JSM space needs no new scope. (Scopes are frozen; if this had needed one, this guide would stop here.)

## 1. Is Jira Service Management on the site?

1. Open https://one-atlas-huex.atlassian.net and the app switcher (top left).
2. If **Jira Service Management** is listed, go to step 2. If not, ask the site admin (you) to add it at https://admin.atlassian.com > **Apps** (or **Products**) > **Add product** > Jira Service Management, Free plan. UNVERIFIED: whether this developer site already includes JSM, and the exact admin menu name.

## 2. Create a service space (worked on 2026-11-15)

Only Jira admins can create spaces (VERIFIED).

1. In the Jira sidebar, select the **+** next to **Spaces** > category **Service management** > template **General service management** > **Use template** > **company-managed**.
2. On **Create space**: name **AP Requests**, key **AP**, then **Create space**.
3. Channel access: **Restricted** (only people you add can raise requests). This is the setting used on the demo site.

## 3. Create the two fields (worked on 2026-11-15)

Safi reads the form by **label**, case-insensitive, ignoring a trailing `?`, `:` or `*` (`src/intake/parse.js`):

| Customer-facing label | Also accepted |
|---|---|
| **Vendor ID** | vendor_id, vendor, supplier id |
| **New account number** | account, iban, account number, new account |

An account that starts with two letters and two digits (an IBAN) needs no other field. For a UK sort code, ABA or NUBAN account, also add **Account scheme** and **Bank code**.

1. Jira **Settings** (cog) > **Work items** > **Fields** > **Create new field**. This is the newer page; older Atlassian articles call it Custom fields > Create custom field. Choose a short text field and name it `Vendor ID`. On the demo site it became `customfield_10840`.
2. Repeat for `New account number` (`customfield_10841` on the demo site).
3. Add both fields to the space's field configuration scheme: **Jira Service Management Field Configuration Scheme for Space AP**. Without this step, they don't show in the request form's field panel.

## 4. Create the request type "Change supplier bank details" (worked on 2026-11-15)

The name must be exactly **Change supplier bank details**; that is how Safi recognises it (`src/config.js`, `requestTypes`).

1. In the AP space: **Space settings** > **Request management** > **Request types** > **Create request type** (blank). Name `Change supplier bank details`, portal group **General**, work type **Service request**; save. (On the demo site its id is 323.)
2. Open it > tab **Request form**. Drag **Vendor ID** and **New account number** in from the right-hand panel. Check each **Display name** reads exactly `Vendor ID` and `New account number`, then select **Save changes** (VERIFIED).

## 5. Raise the request on the portal (worked on 2026-11-15)

1. In the AP space: **Channels** > copy the portal URL (VERIFIED).
2. An agent can raise a request on their own behalf from the portal. On the demo site Eddy did this as himself, so the requester is Eddy Hamez. For the video (four different people), raise it instead as a customer you add under **Customers** > **Add customers**.
3. On the portal, choose **Change supplier bank details** and fill in **Vendor ID** `V-1001` and **New account number** `GB33 BUKB 2020 1555 5555 55`. Submit and note the key (AP-1 on the demo site).
4. Open the request in Jira. In the JSM agent view the Safi panel shows as a button: press it (or the apps icon under the title, then Safi). "Show for all work items" did not open it by default in the JSM view (P02, 2026-11-15).

## 6. What Safi shows within 3 minutes

Open the request in Jira (agent view) and the Safi panel (the apps icon under the title, then Safi):

- a red **Held** lozenge, "Supplier bank change", heading **Acme Supplies Ltd**;
- the banner "Held. A bank change was requested for Acme Supplies Ltd. Nothing can be paid to Acme Supplies Ltd until a person who is not the requester calls a contact on file and two others approve.";
- Paid today `IBAN ****5432`; Requested `IBAN ****5555`; Payee status **On hold**;
- People: Requester is the portal customer;
- Activity: "Opened the case" and "Put the payee on hold" by **Safi**.

**Seen on 2026-11-15:** AP-1 was held in the same minute it was raised (16:03 UTC), with exactly the items above and Verify ledger "Intact, Ledger intact (3 entries)" (B03 PASS).

**Fail if** nothing appears after 3 minutes. Note the request key and the time, and tell Claude: the trigger logs (`forge logs -e development`) show whether the request was classified.

Both assumptions the tests made (the request type in the issue's fields as `requestType.name`, and the form labels from the request API) held on the demo site on 2026-11-15 (B03).

## Sources

- Create a service space: https://support.atlassian.com/jira-service-management-cloud/docs/create-a-service-project/
- Create request types in company-managed spaces: https://support.atlassian.com/jira-service-management-cloud/docs/create-request-types-in-company-managed-projects/
- Customize a request type (Request form, Display name, Save changes): https://support.atlassian.com/jira-service-management-cloud/docs/customize-the-fields-of-a-request-type/
- Add a new custom field to a service space: https://support.atlassian.com/jira-service-management-cloud/docs/add-a-new-custom-field-to-a-project/
- Field not in the request form panel: https://support.atlassian.com/jira/kb/unable-to-add-find-a-field-in-request-form-under-request-types-setting/
- Short text field type: https://support.atlassian.com/jira-cloud-administration/docs/custom-fields-types-in-company-managed-projects/
- Portal link (Channels) and access: https://support.atlassian.com/jira-service-management-cloud/docs/receive-requests-from-an-online-portal/
- Add a customer to a service space: https://support.atlassian.com/jira-service-management-cloud/docs/add-a-customer-to-a-service-project/
