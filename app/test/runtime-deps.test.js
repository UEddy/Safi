// E2 known Forge SDK advisories (Eddy, 2026-11-20: document, don't override). npm audit lists 13 findings, all from
// three advisories in prosemirror-view, glob and minimatch, reached only through packages Safi's runtime never loads.
// This test walks the real import graph, with node's own modules only: from Safi's entry points (backend, agent and
// the three UI Kit frontends) through every relative import and every package they require, following both the
// CommonJS and the ES module entry of each package (whichever a bundler picks). It fails if the walk ever reaches
// one of the flagged packages, for example after a Forge SDK upgrade. Planted bug P249: Safi imports
// @atlaskit/editor-prosemirror/view.
// Limits: a require whose name is computed at runtime isn't followed; THREAT-MODEL.md E2 and SECURITY.md cite the
// 2026-11-14 inspection of the bundles Forge actually built.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { builtinModules } from 'node:module';

const APP = resolve(new URL('..', import.meta.url).pathname);
export const FLAGGED = Object.freeze(['@atlaskit/adf-schema', '@atlaskit/editor-prosemirror', 'prosemirror-view', '@forge/manifest', 'glob', 'minimatch']);
const ENTRIES = ['src/index.js', 'src/agent.js', 'src/frontend/index.jsx', 'src/frontend/admin.jsx', 'src/frontend/callback.jsx'].map((f) => join(APP, f));
const BUILTIN = new Set([...builtinModules, ...builtinModules.map((m) => `node:${m}`)]);
const EXT = ['', '.js', '.jsx', '.cjs', '.mjs', '.json'];

const isFile = (p) => existsSync(p) && statSync(p).isFile();
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));

// Specifiers in code. Comments are stripped first so a mention in a comment isn't an import.
export function specifiers(code) {
  const src = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
  const out = new Set();
  for (const re of [/\brequire\(\s*['"]([^'"]+)['"]\s*\)/g, /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g, /\b(?:import|export)\s[^'";]*?\bfrom\s*['"]([^'"]+)['"]/g, /\bimport\s*['"]([^'"]+)['"]/g]) {
    for (const m of src.matchAll(re)) out.add(m[1]);
  }
  return [...out];
}

function asFile(p) {
  for (const e of EXT) if (isFile(p + e)) return p + e;
  if (existsSync(p) && statSync(p).isDirectory()) {
    const pj = join(p, 'package.json');
    if (isFile(pj)) { const j = readJson(pj); return [j.module, j.main].filter(Boolean).map((m) => asFile(join(p, m))).filter(Boolean); }
    for (const e of EXT.slice(1)) if (isFile(join(p, `index${e}`))) return join(p, `index${e}`);
  }
  return null;
}

// Every target a package.json "exports" entry can give, under any condition (import, require, browser, default...).
function exportTargets(value) {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(exportTargets);
  if (value && typeof value === 'object') return Object.entries(value).filter(([k]) => k !== 'types').flatMap(([, v]) => exportTargets(v));
  return [];
}

function resolvePackage(spec, fromDir) {
  const parts = spec.split('/');
  const name = spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
  const sub = parts.slice(spec.startsWith('@') ? 2 : 1).join('/');
  for (let d = fromDir; ; d = dirname(d)) {
    const pkg = join(d, 'node_modules', name);
    if (isFile(join(pkg, 'package.json'))) {
      const j = readJson(join(pkg, 'package.json'));
      const key = sub ? `./${sub}` : '.';
      if (j.exports && typeof j.exports === 'object' && !Array.isArray(j.exports) && Object.keys(j.exports).some((k) => k.startsWith('.'))) {
        let targets = j.exports[key] !== undefined ? exportTargets(j.exports[key]) : [];
        if (!targets.length) {
          for (const [k, v] of Object.entries(j.exports)) {
            if (!k.includes('*')) continue;
            const [pre, post] = k.split('*');
            if (key.startsWith(pre) && key.endsWith(post)) targets = exportTargets(v).map((t) => t.replace('*', key.slice(pre.length, key.length - post.length)));
          }
        }
        if (targets.length) return { name, files: targets.map((t) => asFile(join(pkg, t))).flat().filter(Boolean) };
      } else if (typeof j.exports === 'string' && !sub) return { name, files: [asFile(join(pkg, j.exports))].flat().filter(Boolean) };
      if (sub) return { name, files: [asFile(join(pkg, sub))].flat().filter(Boolean) };
      const mains = [j.module, typeof j.browser === 'string' ? j.browser : null, j.main ?? 'index.js'].filter(Boolean);
      return { name, files: mains.map((m) => asFile(join(pkg, m))).flat().filter(Boolean) };
    }
    if (dirname(d) === d) return null;
  }
}

/** Walk from the entries. Returns the files reached, the packages reached, and the chain to each package. */
export function walk(entries) {
  const seen = new Set();
  const packages = new Map(); // name -> the chain of files that first reached it
  const parent = new Map();
  const queue = [...entries];
  for (const e of entries) parent.set(e, null);
  while (queue.length) {
    const file = queue.shift();
    if (seen.has(file) || file.endsWith('.json')) continue;
    seen.add(file);
    for (const spec of specifiers(readFileSync(file, 'utf8'))) {
      if (BUILTIN.has(spec) || spec.startsWith('data:')) continue;
      let targets = [];
      if (spec.startsWith('.') || spec.startsWith('/')) targets = [asFile(resolve(dirname(file), spec))].flat().filter(Boolean);
      else {
        const r = resolvePackage(spec, dirname(file));
        if (!r) continue; // not installed (a test helper a package never ships to runtime)
        if (!packages.has(r.name)) packages.set(r.name, [...chain(parent, file), spec]);
        targets = r.files;
      }
      for (const t of targets) if (!seen.has(t)) { if (!parent.has(t)) parent.set(t, file); queue.push(t); }
    }
  }
  return { files: seen, packages };
}
const chain = (parent, f) => { const out = []; for (let x = f; x; x = parent.get(x)) out.unshift(x.replace(APP + sep, '')); return out; };

test('E2: Safi\'s runtime import graph never reaches a flagged package', () => {
  const { files, packages } = walk(ENTRIES);
  const hits = FLAGGED.filter((p) => packages.has(p));
  assert.deepEqual(hits, [], hits.map((h) => `${h} via ${packages.get(h).join(' -> ')}`).join('\n'));
  // The walk is real: it goes through the Forge SDK and into its dependencies.
  for (const p of ['@forge/react', '@forge/bridge', '@forge/api', '@forge/sql', '@forge/resolver', '@atlaskit/adf-utils', 'react-reconciler']) assert.ok(packages.has(p), `walk reached ${p}`);
  assert.ok([...files].some((f) => f.includes(`${sep}@atlaskit${sep}adf-utils${sep}dist${sep}`) && f.includes('traverse')), 'walk reached adf-utils traverse');
  assert.ok(files.size > 100, `${files.size} files walked`);
});

test('E2: the walker does find a flagged package when one is imported (it isn\'t blind)', () => {
  const schema = resolvePackage('@atlaskit/adf-schema', join(APP, 'node_modules', '@forge', 'react'));
  assert.ok(schema?.files.length, 'adf-schema resolves');
  const { packages } = walk(schema.files);
  assert.ok(packages.has('@atlaskit/editor-prosemirror'), 'adf-schema reaches editor-prosemirror');
  const view = resolvePackage('@atlaskit/editor-prosemirror/view', join(APP, 'src'));
  assert.ok(walk(view.files).packages.has('prosemirror-view'));
  const manifest = resolvePackage('@forge/manifest', join(APP, 'src'));
  assert.ok(walk(manifest.files).packages.has('glob'), '@forge/manifest reaches glob');
});

test('E2: comments are not imports; every import form is', () => {
  assert.deepEqual(specifiers("// import x from 'glob'\n/* require('minimatch') */\nconst a = 'http://x';"), []);
  assert.deepEqual(specifiers("import a from 'a';\nimport { b } from \"b\";\nexport * from './c';\nimport 'd';\nconst e = require('e');\nconst f = await import('f');").sort(), ['./c', 'a', 'b', 'd', 'e', 'f']);
});
