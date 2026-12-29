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

**Consumer guide:** [docs/CONSUMING.md](docs/CONSUMING.md) is the source of truth. The same
content is synced into every published package’s **`README.md`** (what you see on npm). Regenerate
after editing the guide:

```bash
node scripts/sync-consuming-readmes.mjs --write
```

(or `node scripts/public-package-manifest.mjs --write`, which also refreshes READMEs).

Summary:

- **`exports`**: production entrypoints under `dist/`; monorepo dev uses the `development`
  condition (`./src/…`) when your bundler/test runner sets `resolve.conditions` (see root
  `vitest.config.ts` and `apps/plugin-lab/vite.config.ts`).
- **`npm run build`** in a package emits `dist/index.js` + `dist/index.d.ts` (Vite + `tsconfig.emit.json`).
- **`@drwr/editor-shell`**: import `@drwr/editor-shell/styles.css` and `@drwr/editor-shell/fonts` in your app entry (not bundled into `dist/index.js`).
- **`@drwr/core`**: call `await initWasmDocEngine()` before Sync apply in the browser — WASM is **inlined** in `dist/index.js`; no separate file required.
- **`@drwr/plugin-*`**: `@drwr/core` is a **peer** (`^1.0.0`); link siblings with the same git ref.
- **`@drwr/doc-engine`**: optional export `./doc_engine.wasm` for custom URLs or non-browser hosts.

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

## npm publish

Packages listed in [PUBLIC_PACKAGES.txt](PUBLIC_PACKAGES.txt) publish to the public npm
registry on every push to `main` after CI passes. **Only packages with changes** since the
last publish git tag (`drwr/npm-published`, or `drwr/npm-published/<timestamp>` history) are
published, plus transitive **public** dependents
that must be republished when an upstream `@drwr/*` package changes. Root-only edits
(`package-lock.json`, `.github/workflows/`, etc.) do **not** trigger a full republish.
The job bumps **patch** versions for that set, builds them, pins internal ranges in the
tarball only, and restores in-repo `*` workspace links. Each successful publish updates
`drwr/npm-published` and adds an immutable `drwr/npm-published/<timestamp>` tag on the
version-bump commit so you can see exactly which commits shipped to npm.

```bash
git log -1 drwr/npm-published
git tag -l 'drwr/npm-published/*' --sort=-creatordate | head
```

**Trusted publishing (GitHub Actions only)** — npm does not accept a long-lived token in CI.
After each package exists on npm once, register GitHub OIDC trust from your machine with a
**short-lived** npm token (no repo `.npmrc`, no GitHub secret):

One-time setup (not an `npm run` script): [scripts/one-time/README.md](scripts/one-time/README.md).  
`npm trust github` needs **interactive login + 2FA** — **not** `NPM_TOKEN` (automation tokens return **E403**).

```bash
direnv deny   # or unset NPM_TOKEN — do not reuse the publish token for trust setup
node scripts/one-time/npm-trust-login.mjs
node scripts/one-time/register-npm-trusted-publishers.mjs
```

That runs `npm trust github <pkg> --repository mjherrmann/drwr --file ci.yml` for each
`PUBLIC_PACKAGES.txt` entry (npm CLI 11.5.1+, trusted-publisher API 11.15+). The publish job uses Node 24,
`id-token: write`, `NPM_PROVENANCE=1`, and strips any `_authToken` npmrc lines so OIDC is not
blocked.

**Local publish** uses the same pattern — export a temp token, no checked-in `.npmrc` required:

```bash
NPM_TOKEN=npm_… npm run publish:full -- --no-git --no-bump
```

Optional [`.npmrc.example`](.npmrc.example) → `.npmrc` (gitignored) if you use [direnv](https://direnv.net/)
with [`.envrc.local`](.envrc.example) instead of one-shot `NPM_TOKEN=…`.

**Two npm accounts** — keep global `~/.npmrc` on SRC (`jt-src`). Local `@drwr` commands use
`NPM_TOKEN` (or repo `.npmrc`) so they do not switch your global login.

With direnv — copy `.envrc.example` to `.envrc.local`, paste the `@drwr` token, `direnv allow`, then:

```bash
npm whoami                    # mjherrmann while NPM_TOKEN is loaded
npm run publish:full -- --no-git --no-bump
```

One-shot without direnv:

```bash
NPM_TOKEN=npm_… npm run publish:full -- --no-git --no-bump
```

Incremental dry run (same scope as CI on `main`):

```bash
npm run publish -- --dry-run --since origin/main
```

Published tarballs include [`LICENSE`](LICENSE) and `"license": "SEE LICENSE IN LICENSE"` so npm
displays the PolyForm text (custom ids like `PolyForm-Noncommercial-1.0.0` alone show as **none**).
npm **immutable** versions: you cannot republish `1.0.0` once it exists. Use **`--no-bump`**
only for the first release; for license/metadata fixes bump patch (`npm run publish:full` without
`--no-bump`) or set versions to `1.0.1` manually first.