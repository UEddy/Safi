// Forge entry points for Safi Analyst's actions (rovo:agent, action, rovo:skill). Served from this file,
// apart from the UI resolvers in index.js, so the agent's import graph can be checked on its own
// (contact-reveal.test.js). It uses its own SQL adapter: the migration module names columns the agent
// must never reach, and the UI and triggers run migrations anyway.
import { sql } from '@forge/sql';
import { lookupUser, canBrowseAsUser } from './platform/jira.js';
import { agentHandlers, asAction } from './agent/handlers.js';
import { SOURCES } from './actor/resolve.js';
import { timedDb, asEntry } from './platform/diag.js';
import { setControl } from './controls/store.js';

const db = timedDb({
  async query(statement, params = []) {
    const res = await sql.prepare(statement).bindParams(...params).execute();
    return Array.isArray(res.rows) ? res.rows : [];
  },
  async exec(statement, params = []) {
    const res = await sql.prepare(statement).bindParams(...params).execute();
    return { affectedRows: Number(res.rows?.affectedRows ?? 0) };
  }
});

const h = agentHandlers(db, { lookupUser, canBrowse: canBrowseAsUser });
// Evidence for the health check that Rovo reaches Safi: the last time any agent action ran.
const seen = (fn) => async (payload, context) => { await setControl(db, 'agent_last_seen', JSON.stringify({ at: Date.now() }), Date.now()).catch(() => null); return fn(payload, context); };

// The four Safi Analyst actions. Any Rovo agent can attach them in Studio, so their calls are recorded as
// "a Rovo agent using Safi's actions, for <person>" (src/actor/resolve.js). The experiment logging is removed.
export const getCaseStatus = asEntry('getCaseStatus', seen(asAction(h.getCaseStatus, { db, name: 'getCaseStatus' })));
export const checkRoleEligibility = asEntry('checkRoleEligibility', seen(asAction(h.checkRoleEligibility, { db, name: 'checkRoleEligibility' })));
export const getVendorStatus = asEntry('getVendorStatus', seen(asAction(h.getVendorStatus, { db, name: 'getVendorStatus' })));
export const isSafeToPay = asEntry('isSafeToPay', seen(asAction(h.isSafeToPay, { db, name: 'isSafeToPay' })));

// The rovo:mcp tools (Rovo Studio agents, external MCP clients) reach Safi only through these two functions,
// so their calls resolve as "an AI agent over MCP, for <person>", never as Safi Analyst (Eddy, 2026-11-16).
const m = agentHandlers(db, { lookupUser, canBrowse: canBrowseAsUser, via: SOURCES.MCP });
export const mcpGetCaseStatus = asEntry('mcpGetCaseStatus', seen(asAction(m.getCaseStatus, { db, name: 'mcpGetCaseStatus', surface: 'rovo-mcp' })));
export const mcpIsSafeToPay = asEntry('mcpIsSafeToPay', seen(asAction(m.isSafeToPay, { db, name: 'mcpIsSafeToPay', surface: 'rovo-mcp' })));
