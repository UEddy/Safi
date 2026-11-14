// Jira REST calls, as the app. Scopes: read:jira-work, write:jira-work, read:jira-user.
import api, { route } from '@forge/api';

async function json(res, what) {
  if (!res.ok) throw new Error(`${what} failed: ${res.status}`);
  return res.status === 204 ? null : res.json();
}

// Used by the actor engine. Returns { accountType, appType, displayName } or null.
export async function lookupUser(accountId) {
  const res = await api.asApp().requestJira(route`/rest/api/3/user?accountId=${accountId}`);
  if (res.status === 404) return null;
  const u = await json(res, 'User lookup');
  return { accountType: u.accountType, appType: u.appType ?? null, displayName: u.displayName ?? null };
}

// Admin page check: does the calling user hold the global ADMINISTER permission?
export async function isJiraAdmin() {
  const res = await api.asUser().requestJira(route`/rest/api/3/mypermissions?permissions=ADMINISTER`);
  if (!res.ok) return false;
  const p = await res.json();
  return p?.permissions?.ADMINISTER?.havePermission === true;
}

export async function getIssue(issueKey) {
  return json(await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}?fields=*all`), `Read ${issueKey}`);
}

// JSM request form values (needs read:servicedesk-request). null when the issue is not a JSM request.
export async function getRequestFields(issueKey) {
  const res = await api.asApp().requestJira(route`/rest/servicedeskapi/request/${issueKey}`, { headers: { Accept: 'application/json' } });
  if (res.status === 404 || res.status === 400) return null;
  const r = await json(res, `Request ${issueKey}`);
  return (r.requestFieldValues ?? []).map((f) => ({ fieldId: f.fieldId, label: f.label, value: f.value }));
}

// How the request arrived. JSM stores it in the request.channel.type issue property
// (values like email, portal, jira, api). UNVERIFIED on a live site; see the self-test page.
export async function getChannel(issueKey) {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/properties/request.channel.type`);
  if (res.status === 404) return null;
  const p = await json(res, `Channel of ${issueKey}`);
  const v = p?.value;
  return (typeof v === 'string' ? v : v?.value ?? null)?.toLowerCase() ?? null;
}

export async function transitionTo(issueKey, statusName) {
  const { transitions } = await json(await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/transitions`), `Transitions of ${issueKey}`);
  const t = (transitions ?? []).find((x) => x.to?.name === statusName);
  if (!t) return { ok: false, reason: `no transition to ${statusName}` };
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/transitions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ transition: { id: t.id } })
  });
  return res.ok ? { ok: true } : { ok: false, reason: `transition failed: ${res.status}` };
}

export async function addComment(issueKey, text) {
  const body = { body: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] } };
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  return res.ok;
}
