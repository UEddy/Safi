// value_display (the dialable on-file number): callback screen only, assigned verifier only,
// never reachable from an agent surface, every reveal ledgered.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { parse } from 'yaml';
import { makeDb, NOW, PEOPLE, agentFor } from './helpers/db.js';
import { seedAcme, openAcmeBankChange } from './helpers/fixtures.js';
import { assignVerifier } from '../src/cases/service.js';
import { revealContactForCallback, CALLBACK_SCREEN_MODULE_KEY } from '../src/reveal/contactReveal.js';
import { panelHandlers } from '../src/handlers/panel.js';
import { readLedger } from '../src/ledger/read.js';

const screen = (accountId) => ({ accountId, moduleKey: CALLBACK_SCREEN_MODULE_KEY, extension: { type: 'jira:globalPage' } });
const OLD_PHONE = '+442079460000';

async function setup() {
  const db = makeDb();
  const ids = await seedAcme(db);
  const c = await openAcmeBankChange(db, { requester: PEOPLE.buyer });
  await assignVerifier(db, c.case_id, PEOPLE.tunde, PEOPLE.tunde, { now: NOW });
  return { db, c, ...ids };
}

describe('1. shown only on the callback screen, only to the assigned verifier', () => {
  test('the assigned verifier on the callback screen sees the on-file number', async () => {
    const { db, c, oldContactId } = await setup();
    const r = await revealContactForCallback(db, { context: screen('u-tunde'), actor: PEOPLE.tunde, caseId: c.case_id, contactId: oldContactId, now: NOW });
    assert.equal(r.value, OLD_PHONE);
    assert.equal(r.ageDays, 400);
  });

  test('another human, the requester, an agent and a customer are refused', async () => {
    const { db, c, oldContactId } = await setup();
    const cases = [[PEOPLE.amara, 'NOT_ASSIGNED_VERIFIER'], [PEOPLE.buyer, 'NOT_ASSIGNED_VERIFIER'], [agentFor(PEOPLE.tunde), 'AGENT_CANNOT_ACT'], [PEOPLE.supplier, 'NOT_HUMAN']];
    for (const [actor, code] of cases) {
      await assert.rejects(revealContactForCallback(db, { context: screen(actor.humanAccountId), actor, caseId: c.case_id, contactId: oldContactId, now: NOW }), { code });
    }
  });

  test('any surface other than the callback screen is refused before anything is read', async () => {
    const { db, c, oldContactId } = await setup();
    const bad = [
      [{ accountId: 'u-tunde', moduleKey: 'safi-case-panel', extension: { type: 'jira:issuePanel' } }, 'CALLBACK_SCREEN_ONLY'],
      [{ accountId: 'u-tunde', moduleKey: 'other-page', extension: { type: 'jira:globalPage' } }, 'CALLBACK_SCREEN_ONLY'],
      [{ accountId: 'u-tunde', moduleKey: 'safi-admin', extension: { type: 'jira:adminPage' } }, 'CALLBACK_SCREEN_ONLY'],
      [{ ...screen('u-tunde'), principal: { accountId: 'u-tunde' } }, 'UI_ONLY'],
      [{ accountId: 'u-tunde', moduleKey: CALLBACK_SCREEN_MODULE_KEY, extension: { type: 'rovo:agent' } }, 'UI_ONLY']
    ];
    for (const [context, code] of bad) {
      db.statements.length = 0;
      await assert.rejects(revealContactForCallback(db, { context, actor: PEOPLE.tunde, caseId: c.case_id, contactId: oldContactId, now: NOW }), { code });
      assert.equal(db.statements.some((q) => /value_display/.test(q)), false);
    }
  });

  test('cooling-off and REQUESTED contacts are never revealed, and nothing is revealed once the case leaves HELD', async () => {
    const { db, c, plantedContactId } = await setup();
    await assert.rejects(revealContactForCallback(db, { context: screen('u-tunde'), actor: PEOPLE.tunde, caseId: c.case_id, contactId: plantedContactId, now: NOW }), { code: 'CONTACT_COOLING_OFF' });
    await db.exec("UPDATE cases SET state = 'AWAITING_APPROVAL' WHERE case_id = ?", [c.case_id]);
    const { oldContactId } = { oldContactId: (await db.query("SELECT contact_id FROM contacts WHERE source_case_id IS NULL AND owner_id = 'V-1001'"))[0].contact_id };
    await assert.rejects(revealContactForCallback(db, { context: screen('u-tunde'), actor: PEOPLE.tunde, caseId: c.case_id, contactId: oldContactId, now: NOW }), { code: 'WRONG_STATE' });
  });

  test('the issue panel output carries masked values only', async () => {
    const { db } = await setup();
    const users = { 'u-ngozi': { accountType: 'atlassian', displayName: 'Ngozi' } };
    const h = panelHandlers(db, { lookupUser: async (id) => users[id], now: NOW });
    const out = JSON.stringify(await h.getPanel({ context: { accountId: 'u-ngozi', extension: { type: 'jira:issuePanel', issue: { key: 'AP-1' } } } }));
    assert.doesNotMatch(out, /442079460000|447700900123|value_display/);
  });
});

// ---------- 2. never returned by any agent action, rovo:skill or MCP tool ----------
const APP = resolve(new URL('..', import.meta.url).pathname);
const SRC = join(APP, 'src');
const listFiles = (dir) => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? listFiles(p) : [p]; });

// Relative import graph walker. readFile is injectable for the negative control.
export function reachable(entry, readFile = (p) => readFileSync(p, 'utf8'), exists = existsSync) {
  const seen = new Set();
  const stack = [entry];
  while (stack.length) {
    const file = stack.pop();
    if (seen.has(file) || !exists(file)) continue;
    seen.add(file);
    for (const m of readFile(file).matchAll(/(?:import|export)\s[^'"]*?from\s+['"](\.[^'"]+)['"]/g)) stack.push(resolve(dirname(file), m[1]));
  }
  return seen;
}

// Which source file serves each function key? Forge handler "<file>.<export>".
const handlerFile = (manifest, fnKey) => {
  const f = (manifest.modules.function ?? []).find((x) => x.key === fnKey);
  return f ? join(SRC, `${f.handler.split('.')[0]}.js`) : null;
};

export function agentSurfaceProblems(manifest, { readFile, exists } = {}) {
  const m = manifest.modules ?? {};
  const problems = [];
  const actionFns = new Map((m.action ?? []).map((a) => [a.key, a.function]));
  const agentFns = new Set(actionFns.values());
  for (const mcp of m['rovo:mcp'] ?? []) for (const t of mcp.tools ?? []) if (actionFns.has(t)) agentFns.add(actionFns.get(t));
  for (const sk of m['rovo:skill'] ?? []) for (const t of sk.dependencies?.tools ?? []) if (actionFns.has(t)) agentFns.add(actionFns.get(t));
  for (const fn of agentFns) {
    const f = (m.function ?? []).find((x) => x.key === fn);
    if (!f) continue;
    const [file] = f.handler.split('.');
    // Agent handlers live in src/agent.js (and what it imports), never in index.js with the UI resolvers.
    if (file !== 'agent') { problems.push(`${fn}: agent function must be served from src/agent.js, not ${file}.js`); continue; }
    const graph = reachable(handlerFile(manifest, fn), readFile, exists);
    for (const p of graph) {
      if (p.includes(`${join('src', 'reveal')}`)) problems.push(`${fn}: reaches ${p}`);
      else if (/value_display/.test((readFile ?? ((x) => readFileSync(x, 'utf8')))(p))) problems.push(`${fn}: reaches ${p}, which mentions value_display`);
    }
  }
  // The callback resolver is bound to the callback screen and nothing else.
  for (const [type, mods] of Object.entries(m)) {
    for (const mod of Array.isArray(mods) ? mods : []) {
      if (mod?.resolver?.function === 'callback-resolver' && !(type === 'jira:globalPage' && mod.key === CALLBACK_SCREEN_MODULE_KEY)) problems.push(`callback-resolver bound to ${type} ${mod.key}`);
      if (mod?.function === 'callback-resolver' && type !== 'function') problems.push(`callback-resolver used by ${type} ${mod.key}`);
    }
  }
  return problems;
}

describe('2. never returned by any agent action, rovo:skill or MCP tool', () => {
  const manifest = parse(readFileSync(join(APP, 'manifest.yml'), 'utf8'));

  test('only src/reveal/contactReveal.js selects value_display', () => {
    const offenders = listFiles(SRC).filter((f) => /\.(js|jsx)$/.test(f))
      .filter((f) => /SELECT[^;`]*value_display/is.test(readFileSync(f, 'utf8')) && !f.endsWith(join('reveal', 'contactReveal.js')));
    assert.deepEqual(offenders, []);
  });

  test('the Safi manifest has no agent path to contact values', () => {
    assert.deepEqual(agentSurfaceProblems(manifest), []);
  });

  test('negative control: an action bound to the callback resolver, or importing the reveal module, is caught', () => {
    const bad = {
      modules: {
        'jira:issuePanel': [{ key: 'p', resolver: { function: 'callback-resolver' } }],
        action: [{ key: 'get-case', actionVerb: 'GET', function: 'fn-ui' }, { key: 'get-contacts', actionVerb: 'GET', function: 'fn-agent' }],
        'rovo:mcp': [{ key: 'm', tools: ['get-contacts'] }],
        'rovo:skill': [{ key: 's', dependencies: { tools: ['get-case'] } }],
        function: [{ key: 'fn-ui', handler: 'index.callbackResolver' }, { key: 'fn-agent', handler: 'agent.getContacts' }, { key: 'callback-resolver', handler: 'index.callbackResolver' }]
      }
    };
    const fake = { [join(SRC, 'agent.js')]: "import { x } from './agent/contacts.js';", [join(SRC, 'agent', 'contacts.js')]: "import { revealContactForCallback } from '../reveal/contactReveal.js';",
      [join(SRC, 'reveal', 'contactReveal.js')]: 'SELECT value_display FROM contacts' };
    const p = agentSurfaceProblems(bad, { readFile: (f) => fake[f] ?? '', exists: (f) => f in fake }).join('\n');
    assert.match(p, /fn-ui: agent function must be served from src\/agent\.js/);
    assert.match(p, /fn-agent: reaches .*reveal/);
    assert.match(p, /callback-resolver bound to jira:issuePanel p/);
  });
});

describe('3. every reveal is a ledger event', () => {
  test('a reveal writes CONTACT_REVEALED with who, which contact and where', async () => {
    const { db, c, oldContactId } = await setup();
    await revealContactForCallback(db, { context: screen('u-tunde'), actor: PEOPLE.tunde, caseId: c.case_id, contactId: oldContactId, now: NOW });
    await revealContactForCallback(db, { context: screen('u-tunde'), actor: PEOPLE.tunde, caseId: c.case_id, contactId: oldContactId, now: NOW + 1 });
    const rows = (await readLedger(db, c.case_id)).filter((r) => r.action === 'CONTACT_REVEALED');
    assert.equal(rows.length, 2);
    assert.equal(rows[0].human_account_id, 'u-tunde');
    assert.equal(rows[0].new_value, '****0000');
    assert.match(rows[0].evidence_ref, new RegExp(`"contactId":"${oldContactId}"`));
    assert.match(rows[0].evidence_ref, /"moduleKey":"safi-callback-screen"/);
    assert.doesNotMatch(JSON.stringify(rows), /442079460000/); // the ledger never stores the value
  });

  test('refused reveals are ledgered too', async () => {
    const { db, c, oldContactId } = await setup();
    await assert.rejects(revealContactForCallback(db, { context: screen('u-amara'), actor: PEOPLE.amara, caseId: c.case_id, contactId: oldContactId, now: NOW }));
    const last = (await readLedger(db, c.case_id)).at(-1);
    assert.equal(last.action, 'CONTACT_REVEAL_REFUSED');
    assert.equal(last.human_account_id, 'u-amara');
  });

  test('if the ledger write fails, the value is not read or returned', async () => {
    const { db, c, oldContactId } = await setup();
    const exec = db.exec;
    db.exec = async (sql, params) => { if (/INSERT INTO ledger/.test(sql)) throw new Error('storage unavailable'); return exec(sql, params); };
    db.statements.length = 0;
    await assert.rejects(revealContactForCallback(db, { context: screen('u-tunde'), actor: PEOPLE.tunde, caseId: c.case_id, contactId: oldContactId, now: NOW }), /storage unavailable/);
    assert.equal(db.statements.some((q) => /value_display/.test(q)), false);
  });
});
