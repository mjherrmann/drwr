# drwr

Browser-based diagram editor SDK — public npm monorepo (`@drwr/*` packages).

## License

- **Non-commercial use** — [PolyForm Noncommercial License 1.0.0](LICENSE).
- **Commercial use** — Not covered by `LICENSE`. See [COMMERCIAL_LICENSE.md](COMMERCIAL_LICENSE.md) for paid, revenue-generating, or SaaS use.

Contributions are accepted under the same terms; see [CONTRIBUTING.md](CONTRIBUTING.md).

## Packages

| Path | Name | Purpose |
| ---- | ---- | ------- |
| `packages/drwr-types` | `@drwr/types` | Shared domain types (ids, records, document). |
| `packages/doc-engine` | `@drwr/doc-engine` | Zig Doc_Engine WASM (shared sync apply). |
| `packages/drwr-core` | `@drwr/core` | Diagram engine + plugin authoring API. |
| `packages/drwr-react` | `@drwr/react` | React bindings for the engine (canvas host, hooks). |
| `packages/drwr-editor-shell` | `@drwr/editor-shell` | Full editor chrome, bootstrap, plugin loader. |
| `packages/drwr-embed` | `@drwr/embed` | JSON → SVG (bundles default plugins). |
| `AI/skills/` | — | Agent skills (`drwr`, `drwr-plugins`); see [AGENTS.md](AGENTS.md). |
| `packages/remark-drwr` | `@drwr/remark-drwr` | remark plugin for ` ```drwr ` fences. |
| `packages/rehype-drwr` | `@drwr/rehype-drwr` | rehype plugin for `language-drwr` blocks. |
| `packages/mdx-drwr` | `@drwr/mdx-drwr` | MDX / React `DrwrDiagram` + remark-mdx helper. |
| `packages/plugin-*` | `@drwr/plugin-*` | Built-in diagram plugins. |


## Getting started

Requires Node `>=20.11` and Zig `0.16` for `@drwr/doc-engine`.

```bash
npm install
npm run build      # git-affected workspaces by default (scripts/drwr-workspace.mjs)
npm test
npm run typecheck
npm run deps       # mermaid graph of @drwr/* workspace links
```

**Full monorepo** (release prep, large refactors):

```bash
npm run build:full
npm run typecheck:full
npm run test:full
```

**Incremental scope** — compares `HEAD` to a base ref, runs each touched workspace plus
transitive **dependents** (still builds workspace deps first). This is the default for
`build`, `test`, and `typecheck`. Override the base ref:

```bash
node scripts/drwr-workspace.mjs test --since origin/main
DRWR_SINCE=<sha> npm run build
```

CI sets `DRWR_SINCE` from the PR base or previous push (see `.github/workflows/ci.yml`).

Target one package and its deps:
`node scripts/drwr-workspace.mjs build @drwr/editor-shell`.

Package path inventory: [PUBLIC_PACKAGES.txt](PUBLIC_PACKAGES.txt).

## Consuming from other repositories

Each public package is defined for **git subpath install** or future npm publish:

- **`exports`**: production entrypoints under `dist/`; monorepo dev uses the `development`
  condition (`./src/…`) when your bundler/test runner sets `resolve.conditions` (see root
  `vitest.config.ts` and `apps/plugin-lab/vite.config.ts`).
- **`npm run build`** in a package emits `dist/index.js` + `dist/index.d.ts` (Vite + `tsconfig.emit.json`).
- **`@drwr/plugin-*`**: `@drwr/core` is a **peer** (`^0.0.0`); link siblings with the same git ref.
- **`@drwr/doc-engine`**: export path `./doc_engine.wasm` (WASM committed under `packages/doc-engine/dist/`).

Example (replace org, ref, and list every package in your dependency graph). npm parses
monorepo subpaths as `#<ref>::path:<package-dir>` (not `#<ref>:<dir>`):

```json
{
  "dependencies": {
    "@drwr/types": "github:mjherrmann/drwr#main::path:packages/drwr-types",
    "@drwr/core": "github:mjherrmann/drwr#main::path:packages/drwr-core"
  }
}
```

Manifest conventions (including per-package `.npmignore`) are enforced by
`node scripts/public-package-manifest.mjs` (see `scripts/public-package-manifest.test.mjs`).