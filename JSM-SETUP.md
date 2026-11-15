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

## 2. Create a service space

Only Jira admins can create spaces (VERIFIED).

1. In the Jira sidebar, select the **+** next to **Spaces** (the docs say "select next to Spaces"; the icon isn't named).
2. Open the **Service management** category, choose a template (for example **General service management**), check its details and select **Use template**. If offered, choose **company-managed**.
3. On **Create space**:
   - name it `AP Requests`;
   - keep or set the key `AP`;
   - choose the type of team (for example Finance).

   Then select **Create space**.
4. A company-managed space shows a welcome screen with the template's request types; you can remove the ones you don't need.

## 3. Create the two fields

Safi reads the form by **label**, case-insensitive, ignoring a trailing `?`, `:` or `*` (`src/intake/parse.js`):

| Customer-facing label | Also accepted |
|---|---|
| **Vendor ID** | vendor_id, vendor, supplier id |
| **New account number** | account, iban, account number, new account |

An account that starts with two letters and two digits (an IBAN) needs no other field. For a UK sort code, ABA or NUBAN account, add **Account scheme** and **Bank code** the same way.

1. Jira **Settings** (cog) > **Work items** > **Custom fields** > **Create custom field** > **All** > **Short text** (VERIFIED: short text holds up to 255 characters).
2. Name it `Vendor ID`, select **Create**, add it to the **AP: Jira Service Management Screen** (the docs say "<yourprojectkey> Jira Service Desk (or Management) Screen"), and select **Update**.
3. Repeat for `New account number`.

## 4. Create the request type "Change supplier bank details"

The name must be exactly **Change supplier bank details**; that is how Safi recognises it (`src/config.js`, `requestTypes`).

1. In the AP space: **Space settings** > **Request management** > **Request types** > **Create request type**.
2. Choose blank, then fill in:
   - name `Change supplier bank details`;
   - a description, for example "Ask accounts payable to change the bank account we pay you";
   - an icon;
   - a portal group;
   - a work type (for example **Service request**).

   Save.
3. Open the new request type > tab **Request form**. Drag **Vendor ID** and **New account number** from the right-hand panel into the form. Check each field's **Display name** reads exactly `Vendor ID` and `New account number`. Select **Save changes** (VERIFIED for all of step 3).
4. If a field doesn't appear in the panel: it is missing from the space's field configuration, from the create screen, or excluded by its context. Add it in each place (VERIFIED, Atlassian KB).

## 5. A customer raises the request on the portal

1. In the AP space: **Channels** > copy the portal URL (VERIFIED).
2. **Customers** > **Add customers** > enter an email address you can read (VERIFIED). The customer gets an invitation, sets a password, and can then sign in to the help center. Use a different address from your Jira login: the customer is the requester and can't be the verifier.
3. As the customer, in a private window: open the portal URL > **Change supplier bank details**. Fill in:
   - **Vendor ID** `V-1001`;
   - **New account number** `GB33 BUKB 2020 1555 5555 55`.

   Submit.

## 6. What Safi shows within 3 minutes

Open the request in Jira (agent view) and the Safi panel (the apps icon under the title, then Safi):

- a red **Held** lozenge, "Supplier bank change", heading **Acme Supplies Ltd**;
- the banner "Held. A bank change was requested for Acme Supplies Ltd. Nothing can be paid to Acme Supplies Ltd until a person who is not the requester calls a contact on file and two others approve.";
- Paid today `IBAN ****5432`; Requested `IBAN ****5555`; Payee status **On hold**;
- People: Requester is the portal customer;
- Activity: "Opened the case" and "Put the payee on hold" by **Safi**.

**Fail if** nothing appears after 3 minutes. Note the request key and the time, and tell Claude: the trigger logs (`forge logs -e development`) show whether the request was classified.

UNVERIFIED until seen:
- that a portal request on this site carries the request type in the issue's fields the way the tests assume (`requestType.name`);
- that the form fields come back from the request API with these labels.

This is browser check B03.

## Sources

- Create a service space: https://support.atlassian.com/jira-service-management-cloud/docs/create-a-service-project/
- Create request types in company-managed spaces: https://support.atlassian.com/jira-service-management-cloud/docs/create-request-types-in-company-managed-projects/
- Customize a request type (Request form, Display name, Save changes): https://support.atlassian.com/jira-service-management-cloud/docs/customize-the-fields-of-a-request-type/
- Add a new custom field to a service space: https://support.atlassian.com/jira-service-management-cloud/docs/add-a-new-custom-field-to-a-project/
- Field not in the request form panel: https://support.atlassian.com/jira/kb/unable-to-add-find-a-field-in-request-form-under-request-types-setting/
- Short text field type: https://support.atlassian.com/jira-cloud-administration/docs/custom-fields-types-in-company-managed-projects/
- Portal link (Channels) and access: https://support.atlassian.com/jira-service-management-cloud/docs/receive-requests-from-an-online-portal/
- Add a customer to a service space: https://support.atlassian.com/jira-service-management-cloud/docs/add-a-customer-to-a-service-project/
