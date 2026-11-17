// Experiment (Eddy, 2026-11-17; remove once read): does a Rovo action invocation say which agent called it? The
// four Safi Analyst action functions log only the NAMES of the fields they receive, never a value, so Safi
// Analyst's call can be compared with a Rovo Studio agent's call. Arrays show as name[], depth is capped.
export function fieldNames(obj, prefix = '', depth = 0, out = []) {
  if (!obj || typeof obj !== 'object' || depth > 4) return out;
  for (const k of Object.keys(obj).sort()) {
    const path = prefix ? `${prefix}.${k}` : k;
    const v = obj[k];
    if (Array.isArray(v)) { out.push(`${path}[]`); if (v[0] && typeof v[0] === 'object') fieldNames(v[0], `${path}[]`, depth + 1, out); }
    else if (v && typeof v === 'object') { out.push(`${path}{}`); fieldNames(v, path, depth + 1, out); }
    else out.push(path);
  }
  return out;
}

export const fieldNameLine = (fn, payload, context) => `Safi action field names ${JSON.stringify({ fn, payload: fieldNames(payload), context: fieldNames(context) })}`;
