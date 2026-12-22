// Jira REST calls, as the app. Scopes: read:jira-work, write:jira-work, read:jira-user.
import api, { route } from '@forge/api';
import { timed } from './diag.js';
import { logLine } from './logLine.js';

async function json(res, what) {
  if (!res.ok) throw new Error(`${what} failed: ${res.status}`);
  return res.status === 204 ? null : res.json();
}

// Used by the actor engine. Returns { accountType, appType, displayName } or null.
export async function lookupUser(accountId) {
  const res = await timed('jira user lookup', () => api.asApp().requestJira(route`/rest/api/3/user?accountId=${accountId}`));
  if (res.status === 404) return null;
  const u = await json(res, 'User lookup');
  return { accountType: u.accountType, appType: u.appType ?? null, displayName: u.displayName ?? null };
}

// Groups one account belongs to (SPEC.md 4.2): GET /rest/api/3/user/groups, scope read:jira-user.
// Throws on any non-2xx or unreadable body, so callers fail closed. Never lists a group's members.
export async function getUserGroups(accountId) {
  const res = await timed('jira user groups', () => api.asApp().requestJira(route`/rest/api/3/user/groups?accountId=${accountId}`));
  const body = await json(res, 'Group lookup');
  if (!Array.isArray(body)) throw new Error('Group lookup returned an unreadable body');
  return body.map((g) => g?.name).filter((n) => typeof n === 'string');
}

// Settings: does a Jira group with exactly this name exist? GET /rest/api/3/groups/picker (scope read:jira-user,
// SPEC.md 4.2). The response shape (groups[].name) is UNVERIFIED on a live site; anything unreadable throws, so a
// proposal is refused rather than accepted with a group that may not exist.
export async function groupExists(name) {
  const res = await api.asApp().requestJira(route`/rest/api/3/groups/picker?query=${name}&maxResults=50`);
  const body = await json(res, 'Group search');
  if (!Array.isArray(body?.groups)) throw new Error('Group search returned an unreadable body');
  return body.groups.some((g) => g?.name === name);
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

// Status name for a status id (the validator receives ids). Scope read:jira-work (getStatus, VERIFIED).
export async function getStatusName(statusId) {
  const s = await json(await api.asApp().requestJira(route`/rest/api/3/status/${statusId}`), `Status ${statusId}`);
  return s?.name ?? null;
}

// The payment file: the newest .csv attachment on the work item, read as text.
// Attachment content needs read:jira-work (getAttachmentContent, VERIFIED). Max 1 MiB for a run file.
export async function getRunFile(issueKey) {
  const issue = await json(await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}?fields=attachment,issuetype,creator,reporter,labels`), `Read ${issueKey}`);
  const csv = (issue.fields?.attachment ?? []).filter((a) => /\.csv$/i.test(a.filename ?? '')).sort((a, b) => Date.parse(b.created) - Date.parse(a.created))[0];
  const meta = { issueType: issue.fields?.issuetype?.name ?? null, labels: issue.fields?.labels ?? [], creatorAccountId: issue.fields?.creator?.accountId ?? issue.fields?.reporter?.accountId ?? null };
  if (!csv) return { ...meta, file: null };
  if (Number(csv.size) > 1024 * 1024) return { ...meta, file: { name: csv.filename, size: Number(csv.size), text: null, tooLarge: true } };
  const res = await api.asApp().requestJira(route`/rest/api/3/attachment/content/${csv.id}`);
  if (!res.ok) throw new Error(`Attachment ${csv.id} failed: ${res.status}`);
  return { ...meta, file: { id: csv.id, name: csv.filename, size: Number(csv.size), created: csv.created, text: await res.text() } };
}

// D8 (THREAT-MODEL.md): can the invoking user see this work item? Asked as the user, so Jira's own
// permissions decide. Any error counts as "no" (fail closed). Whether asUser() is available inside a
// Rovo action invocation is UNVERIFIED until checked on the demo site.
// 2026-11-20 (AP-2): the status is logged, so a refusal can be told apart from a missing user permission (which
// throws before any status and is let through by the callers that can prompt; platform/authError.js).
export async function canBrowseAsUser(issueKey) {
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary`);
  console.log(logLine('Safi browse check', { status: res.status, ok: res.ok }));
  return res.ok;
}

// Judge mode setup (SPEC.md 16.1). Scopes VERIFIED on the REST pages: searchProjects read:jira-work,
// createIssue and addAttachment write:jira-work.
export async function listProjects() {
  const r = await json(await api.asApp().requestJira(route`/rest/api/3/project/search?maxResults=50&orderBy=name`), 'Projects');
  return (r.values ?? []).map((p) => ({ key: p.key, name: p.name, style: p.style ?? null }));
}

export async function getProjectIssueTypes(projectKey) {
  const p = await json(await api.asApp().requestJira(route`/rest/api/3/project/${projectKey}`), `Project ${projectKey}`);
  return (p.issueTypes ?? []).map((t) => ({ id: t.id, name: t.name, subtask: Boolean(t.subtask) }));
}

export async function createWorkItem({ projectKey, issueTypeId, summary, labels, description }) {
  const body = { fields: { project: { key: projectKey }, issuetype: { id: issueTypeId }, summary, labels,
    // description: one string, or several strings, one paragraph each (judge item 8's request text).
    description: { type: 'doc', version: 1, content: [].concat(description).map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })) } } };
  const r = await json(await api.asApp().requestJira(route`/rest/api/3/issue`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), 'Create work item');
  const created = await getIssue(r.key);
  return { key: r.key, creatorAccountId: created?.fields?.creator?.accountId ?? created?.fields?.reporter?.accountId ?? null };
}

// Multipart upload from a Forge function: UNVERIFIED until tried on the demo site (FormData and Blob are Node globals).
export async function addAttachment(issueKey, filename, text) {
  const form = new FormData();
  form.append('file', new Blob([text], { type: 'text/csv' }), filename);
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/attachments`, { method: 'POST', headers: { 'X-Atlassian-Token': 'no-check' }, body: form });
  return res.ok;
}

// Health check scope probes (read-only). A 2xx or 404 means the scope is granted; 401 or 403 means it isn't.
export async function probeScopes() {
  const probe = async (scope, path) => {
    try {
      const res = await api.asApp().requestJira(path);
      return { scope, ok: res.ok || res.status === 404, status: res.status };
    } catch (e) {
      return { scope, ok: false, status: null, error: e?.message ?? 'error' };
    }
  };
  const jsm = await probe('read:servicedesk-request', route`/rest/servicedeskapi/servicedesk?limit=1`);
  // A 403 here can mean "this site has no Jira Service Management" or "the scope is missing"; the docs give no code
  // that tells them apart (fresh-site test, 2026-11-20). So count service projects with read:jira-work: none means JSM is
  // not used on this site. The typeKey filter is documented as a parameter; each project's type is checked here
  // too, in case the filter is ignored. Any failure leaves jsmProjects null, which Health treats as Refusing.
  if (!jsm.ok && jsm.status === 403) jsm.jsmProjects = await countServiceProjects();
  return [await probe('read:jira-work', route`/rest/api/3/project/search?maxResults=1`), jsm];
}

/** Service projects in a project search page; null if the answer can't be read (Health then stays Refusing). */
export const serviceProjectCount = (body) => (Array.isArray(body?.values) ? body.values.filter((p) => p?.projectTypeKey === 'service_desk').length : null);

export async function countServiceProjects() {
  try {
    const res = await api.asApp().requestJira(route`/rest/api/3/project/search?typeKey=service_desk&maxResults=50`);
    if (!res.ok) return null;
    return serviceProjectCount(await res.json());
  } catch {
    return null;
  }
}
