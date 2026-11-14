// manifest-authority.test (SPEC.md 3, F39) plus the Runs on Atlassian shape (rule 8).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

const FORBIDDEN_WORDS = /approve|release|sign|verify|attest|registry|unhold|lift|confirm/i;
const ALLOWED_CREATE = new Set(['draft-verification-packet', 'draft-recovery-pack']);

export function authorityProblems(manifest) {
  const m = manifest.modules ?? {};
  const problems = [];
  const actions = m.action ?? [];
  const resolverFunctions = new Set(
    Object.entries(m).filter(([type]) => type !== 'action').flatMap(([, mods]) => (Array.isArray(mods) ? mods : []))
      .map((x) => x?.resolver?.function).filter(Boolean)
  );
  for (const a of actions) {
    if (FORBIDDEN_WORDS.test(`${a.key} ${a.name ?? ''} ${a.description ?? ''}`)) problems.push(`action ${a.key}: forbidden word`);
    if (a.actionVerb === 'CREATE' ? !ALLOWED_CREATE.has(a.key) : a.actionVerb !== 'GET') problems.push(`action ${a.key}: verb ${a.actionVerb}`);
    if (resolverFunctions.has(a.function)) problems.push(`action ${a.key}: uses resolver function ${a.function}`);
  }
  const verbs = new Map(actions.map((a) => [a.key, a.actionVerb]));
  for (const mcp of m['rovo:mcp'] ?? []) {
    for (const tool of mcp.tools ?? []) if (verbs.get(tool) !== 'GET') problems.push(`mcp ${mcp.key}: tool ${tool} is not a GET action`);
  }
  return problems;
}

const manifest = parse(readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8'));

describe('manifest authority (rule 7)', () => {
  test('the Safi manifest passes', () => assert.deepEqual(authorityProblems(manifest), []));

  test('negative controls: each forbidden pattern is caught', () => {
    const bad = {
      modules: {
        'jira:issuePanel': [{ key: 'p', resolver: { function: 'panel-resolver' } }],
        action: [
          { key: 'approve-change', actionVerb: 'GET', function: 'f1', description: 'x' },
          { key: 'get-case', actionVerb: 'UPDATE', function: 'f2', description: 'x' },
          { key: 'get-other', actionVerb: 'GET', function: 'panel-resolver', description: 'x' },
          { key: 'draft-anything', actionVerb: 'CREATE', function: 'f3', description: 'x' },
          { key: 'get-ok', actionVerb: 'GET', function: 'f4', description: 'Lifts the hold' }
        ],
        'rovo:mcp': [{ key: 'm', tools: ['get-case'] }]
      }
    };
    const p = authorityProblems(bad).join('\n');
    for (const want of ['approve-change: forbidden word', 'get-case: verb UPDATE', 'get-other: uses resolver function', 'draft-anything: verb CREATE',
      'get-ok: forbidden word', 'tool get-case is not a GET action']) assert.match(p, new RegExp(want));
  });
});

describe('runs on Atlassian shape (rule 8, gate row 16)', () => {
  test('no remotes, no egress, no external fetch, no LLM module, no agent connector', () => {
    const text = JSON.stringify(manifest);
    assert.equal(manifest.remotes, undefined);
    assert.equal(manifest.permissions?.external, undefined);
    assert.doesNotMatch(text, /"llm"|rovo:agentConnector|"remotes"/);
  });
  test('scopes are the current minimum', () => {
    assert.deepEqual(manifest.permissions.scopes, ['read:jira-work', 'write:jira-work', 'read:jira-user', 'read:servicedesk-request', 'read:chat:rovo']);
  });
  test('every module function exists: agent action functions in src/agent.js (SPEC.md 7.2), all others in src/index.js', () => {
    const actionFns = new Set((manifest.modules.action ?? []).map((a) => a.function));
    for (const f of manifest.modules.function) {
      const [file, name] = f.handler.split('.');
      assert.equal(file, actionFns.has(f.key) ? 'agent' : 'index', f.key);
      const src = readFileSync(new URL(`../src/${file}.js`, import.meta.url), 'utf8');
      assert.match(src, new RegExp(`export const ${name}\\b`), f.handler);
    }
  });
  test('the agent prompt resource and every skill directory exist', () => {
    const resources = new Map((manifest.resources ?? []).map((r) => [r.key, r.path]));
    for (const ag of manifest.modules['rovo:agent'] ?? []) {
      const [key, rel] = String(ag.prompt).replace(/^resource:/, '').split(';');
      assert.ok(readFileSync(new URL(`../${resources.get(key)}/${rel}`, import.meta.url), 'utf8').length > 200, ag.key);
      for (const a of ag.actions ?? []) assert.ok((manifest.modules.action ?? []).some((x) => x.key === a), a);
    }
    for (const sk of manifest.modules['rovo:skill'] ?? []) {
      const md = readFileSync(new URL(`../${sk.source.dir}/SKILL.md`, import.meta.url), 'utf8');
      assert.match(md, new RegExp(`^---\\nname: ${sk.key}\\n`), 'SKILL.md name matches the directory');
    }
  });
});
