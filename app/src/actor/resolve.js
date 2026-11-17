// Actor engine, resolution half (SPEC.md 4.1). Pure: the user lookup is injected.
export const KINDS = Object.freeze({
  HUMAN: 'HUMAN',
  AGENT: 'AGENT',
  AGENT_FOR: 'AGENT_FOR',
  EXTERNAL_CUSTOMER: 'EXTERNAL_CUSTOMER',
  SYSTEM: 'SYSTEM',
  UNKNOWN: 'UNKNOWN',
  DEMO_PERSON: 'DEMO_PERSON' // judge-mode sample person; only src/actor/demoPeople.js issues one
});

export const SOURCES = Object.freeze({
  UI: 'ui', // Safi UI resolver
  ACTION: 'action', // Safi Rovo action
  MCP: 'mcp', // Safi MCP tool from an external client
  EVENT: 'event', // Jira event (trigger), atlassianId
  JSM_REPORTER: 'jsm-reporter',
  SYSTEM: 'system' // Safi itself (scheduled trigger, in-code hold)
});

export const SAFI_AGENT_ID = 'safi-analyst';
// Calls through Safi's rovo:mcp tools (a Rovo Studio agent or an external MCP client). Safi can't tell which
// agent made them (the docs don't confirm a caller field on MCP invocations), so they are never labelled as
// Safi Analyst (Eddy, 2026-11-16). They reach Safi through their own functions (src/agent.js, mcp*).
export const MCP_AGENT_ID = 'mcp-client';
// Calls through the four Safi Analyst actions (Eddy, 2026-11-17). Rovo Studio lets any custom agent attach those
// actions, and no documented field says which agent called (PC-SESSION P19; THREAT-MODEL.md D11), so records name
// them generically. SAFI_AGENT_ID stays only to read older ledger rows, which are named the same way.
export const ACTION_AGENT_ID = 'rovo-action';
const DEFAULT_AGENT = (via) => (via === SOURCES.MCP ? MCP_AGENT_ID : ACTION_AGENT_ID);

const actor = (kind, { humanAccountId = null, agentId = null, via, displayName = null }) =>
  Object.freeze({ kind, humanAccountId, agentId, via, displayName });

// lookupUser(accountId) -> { accountType: 'atlassian'|'app'|'customer', appType?, displayName } or null.
async function lookup(lookupUser, accountId) {
  if (!accountId) return null;
  try {
    return (await lookupUser(accountId)) ?? null;
  } catch {
    return null; // lookup failure resolves to UNKNOWN below: fail closed
  }
}

export async function resolveActor(source, lookupUser) {
  const via = source?.type;
  const accountId = source?.accountId ?? null;

  if (via === SOURCES.SYSTEM) return actor(KINDS.SYSTEM, { via, displayName: 'Safi' });

  const user = await lookup(lookupUser, accountId);
  const displayName = user?.displayName ?? null;

  switch (via) {
    case SOURCES.UI:
      if (user?.accountType === 'atlassian') return actor(KINDS.HUMAN, { humanAccountId: accountId, via, displayName });
      if (user?.accountType === 'customer') return actor(KINDS.EXTERNAL_CUSTOMER, { humanAccountId: accountId, via, displayName });
      return actor(KINDS.UNKNOWN, { via, displayName });

    case SOURCES.ACTION:
    case SOURCES.MCP:
      // R1: an agent invoked by X acts for X. Without a resolvable human it is a bare AGENT.
      if (user?.accountType === 'atlassian')
        return actor(KINDS.AGENT_FOR, { humanAccountId: accountId, agentId: source.agentId ?? DEFAULT_AGENT(via), via, displayName });
      return actor(KINDS.AGENT, { agentId: source.agentId ?? DEFAULT_AGENT(via), via });

    case SOURCES.EVENT:
      if (!user) return actor(KINDS.UNKNOWN, { via });
      if (user.accountType === 'atlassian') return actor(KINDS.HUMAN, { humanAccountId: accountId, via, displayName });
      if (user.accountType === 'customer') return actor(KINDS.EXTERNAL_CUSTOMER, { humanAccountId: accountId, via, displayName });
      if (user.accountType === 'app') {
        if (user.appType === 'agent') return actor(KINDS.AGENT, { agentId: accountId, via, displayName });
        if (user.appType === 'service') return actor(KINDS.SYSTEM, { agentId: accountId, via, displayName });
      }
      return actor(KINDS.UNKNOWN, { agentId: accountId, via, displayName });

    case SOURCES.JSM_REPORTER:
      if (user?.accountType === 'customer') return actor(KINDS.EXTERNAL_CUSTOMER, { humanAccountId: accountId, via, displayName });
      if (user?.accountType === 'atlassian') return actor(KINDS.HUMAN, { humanAccountId: accountId, via, displayName });
      return actor(KINDS.UNKNOWN, { via, displayName });

    default:
      return actor(KINDS.UNKNOWN, { via: via ?? 'unknown' });
  }
}

// The accountable human for SoD (R1): AGENT_FOR(X) counts as X.
export const accountableHuman = (a) =>
  a && (a.kind === KINDS.HUMAN || a.kind === KINDS.AGENT_FOR || a.kind === KINDS.EXTERNAL_CUSTOMER || a.kind === KINDS.DEMO_PERSON) ? a.humanAccountId : null;

const agentLabel = (agentId) => (agentId === MCP_AGENT_ID ? 'an AI agent over MCP' : agentId === ACTION_AGENT_ID || agentId === SAFI_AGENT_ID ? 'a Rovo agent using Safi\'s actions' : 'an AI agent');

export function describeActor(a) {
  if (!a) return 'unknown actor';
  const who = a.displayName ?? a.humanAccountId ?? 'unknown';
  // A record never names a specific agent: Safi can't tell which agent called (P19). It names how the call arrived.
  if (a.kind === KINDS.AGENT_FOR) return `${agentLabel(a.agentId)}, for ${who}`;
  if (a.kind === KINDS.AGENT) return agentLabel(a.agentId);
  if (a.kind === KINDS.SYSTEM) return a.displayName ?? 'Safi';
  if (a.kind === KINDS.EXTERNAL_CUSTOMER) return `${who} (customer)`;
  if (a.kind === KINDS.UNKNOWN) return 'unknown actor';
  if (a.kind === KINDS.DEMO_PERSON) return a.displayName ?? 'demo person';
  return who;
}
