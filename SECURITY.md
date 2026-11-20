# Security: npm audit findings for app/

Checked 2026-11-14 with `npm audit` in `app/` after bumping the `yaml` dev dependency to 2.9.1. Result: 13 entries (5 moderate, 8 high, 0 critical). They come from 3 advisories. The other 10 entries are packages that npm flags only because they depend on one of those 3.

## What Forge actually deploys

`forge deploy --verbose` (Forge CLI 15.1.0, app version 3.2.0 in development) bundles the app before upload. The bundles were inspected from the CLI's temporary folders (`/tmp/forge-dist-*` for the backend, `/tmp/forge-native-ui-*` for the three UI Kit resources) and from the upload archives.

- **Backend** (`index.cjs`, 288 KB): its source map lists 131 sources from `@forge/api`, `@forge/auth`, `@forge/egress`, `@forge/i18n`, `@forge/resolver`, `@forge/sql`, `@forge/util`, `lodash`, `tslib` and Safi's own `src/`. Its only `require` calls are Node built-ins (`path`, `node:crypto`, `fs`, `async_hooks`).
- **Frontend** (`panel.js`, `callback.js`, `admin.js`, about 232 KB each, plus a shared `126.js`): each source map lists 262 sources from `@atlaskit/adf-utils` (one file, `dist/esm/traverse/traverse.js`), `@babel/runtime`, `@forge/bridge`, `@forge/egress`, `@forge/i18n`, `@forge/react`, `lodash`, `react`, `react-hook-form`, `react-reconciler`, `scheduler`, `tslib`, `uuid` and `iframe-resizer` (in `126.js`).
- A text search of every bundle and of the Forge runtime wrapper (`__forge_wrapper__.cjs`) found no `prosemirror`, `minimatch`, `GLOBSTAR`, `yaml` or `@forge/manifest`.

The upload archive also contains `package.json` and `package-lock.json`. Whether Forge does anything with them server side is UNVERIFIED. The bundled code doesn't need them: it loads nothing from `node_modules`.

## Advisories

| Advisory | Package | Severity | Where it comes from | Ships? | Reachable? | Why it isn't fixed |
|---|---|---|---|---|---|---|
| [GHSA-c8x8-7fp4-3x9w](https://github.com/advisories/GHSA-c8x8-7fp4-3x9w): XSS in paste handling | `prosemirror-view` 1.41.5 | high | `@forge/bridge` 7.3.0 and `@forge/react` 12.5.0, through `@atlaskit/adf-schema`, `@atlaskit/adf-utils`, `@atlaskit/editor-prosemirror`, `@atlaskit/forge-react-types` | No. Not in any bundle; the only `@atlaskit` file shipped is `adf-utils` `traverse.js` | No. Safi creates no ProseMirror editor, and the code isn't in the shipped bundles | The Forge packages are at their latest versions. npm's only fix is downgrading to `@forge/bridge` 5.5.0 and `@forge/react` 11.4.0, which are older major versions |
| [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4): filesystem search continues after a timeout | `glob` 13.0.7 | moderate | `@forge/api` 8.5.0, through `@forge/manifest` 13.9.0 | No | No. Not in the backend bundle; Safi never searches the filesystem | `@forge/api` 8.5.0 is the latest version. npm's only fix is downgrading to `@forge/api` 6.1.1, an older major version |
| [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249): denial of service through pattern amplification | `minimatch` 10.2.6 | moderate | `glob`, same path | No | No. Not in the backend bundle | Same as `glob` |

The 10 packages npm flags only because they depend on the advisories above: `@atlaskit/adf-schema`, `@atlaskit/adf-schema-generator`, `@atlaskit/adf-utils`, `@atlaskit/editor-prosemirror`, `@atlaskit/forge-react-types`, `@forge/bridge`, `@forge/react` (high); `@forge/manifest`, `@forge/api`, `@forge/sql` (moderate). `@forge/sql` 4.0.10 is the latest version; npm's only fix is downgrading to 3.0.5.

`npm audit fix --force` would perform these downgrades. Don't run it.

## Fixed

| Advisory | Package | Fix |
|---|---|---|
| [GHSA-48c2-rrv3-qjmp](https://github.com/advisories/GHSA-48c2-rrv3-qjmp): stack overflow on deeply nested YAML | `yaml` 2.8.1 | Bumped to 2.9.1 (pinned). `@forge/manifest` shares that copy, so both are fixed. It was never in a bundle: Safi uses it only in the manifest test. `cosmiconfig` still pulls in `yaml` 1.10.3, which this advisory doesn't cover |

## Recheck

Run `npm audit` and recheck the bundles after every Forge SDK upgrade, and before the Dec 20 freeze. 2026-11-20 recheck: the same 13 entries; every `@forge/*` package is at its latest and none resolves them; the import graph doesn't reach them, and `app/test/runtime-deps.test.js` now fails if it ever does (THREAT-MODEL.md E2). The `spike/` folder wasn't checked.
