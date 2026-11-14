// Forge entry points for Safi Analyst's actions (rovo:agent, action, rovo:skill). Served from this file,
// apart from the UI resolvers in index.js, so the agent's import graph can be checked on its own
// (contact-reveal.test.js). It uses its own SQL adapter: the migration module names columns the agent
// must never reach, and the UI and triggers run migrations anyway.
import { sql } from '@forge/sql';
import { lookupUser, canBrowseAsUser } from './platform/jira.js';
import { agentHandlers, asAction } from './agent/handlers.js';

const db = Object.freeze({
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

export const getCaseStatus = asAction(h.getCaseStatus);
export const checkRoleEligibility = asAction(h.checkRoleEligibility);
export const getVendorStatus = asAction(h.getVendorStatus);
export const isSafeToPay = asAction(h.isSafeToPay);
