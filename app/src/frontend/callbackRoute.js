// The callback screen's route for one case (jira:globalPage path, VERIFIED: router.navigate target "module"
// takes an optional path "appended to the module route"; view.createHistory works on Jira global pages in UI Kit).
// Only the case id travels in the URL; the server decides whether you may open it.
export const LIST_PATH = '/';
const PREFIX = '/case/';
export const callbackPath = (caseId) => `${PREFIX}${encodeURIComponent(String(caseId))}`;
export function caseFromPath(pathname) {
  const p = String(pathname ?? '');
  const at = p.lastIndexOf(PREFIX);
  if (at < 0) return null;
  const raw = p.slice(at + PREFIX.length).split('/')[0];
  if (!raw) return null;
  try { return decodeURIComponent(raw); } catch { return null; }
}
