# Design Document: Public / Private Monorepo Split

> Status: Accepted
> Accepted by: Michael Herrmann
> Accepted on: 2026-12-18

## Overview

This design implements **Requirement 1–13**: split drwr into a **public SDK monorepo**
(publishable npm packages + reference host) and a **private product monorepo** (drwr.com
app, auth, collab artifact, infra). The critical structural change is extracting
**`@drwr/editor-shell`** from **`@drwr/app`** so embedders and the product share one
editor implementation while auth/landing/collab stay private.

Phases: **A** extract shell in current repo → **B** npm-ready `dist` + public plugin
flags → **C** two git roots + CI split.

## Current implementation progress (repo)

Work already landed in the monorepo (spec was written earlier):

| Area | Location today | Split note |
|------|----------------|------------|
| **`createDiagramEngine`** / **`createPersistedDiagramEngine`** | `apps/drwr/src/bootstrap/createDiagramEngine.ts` | Move to **`@drwr/editor-shell`** in Phase A |
| **Plugin enablement** | `enabledPluginIds: ReadonlySet<string>` + `DIAGRAM_PRODUCT_PLUGIN_IDS` | Becomes public bootstrap API |
| **Export plugins** | `@drwr/plugin-export-json`, `plugin-export-image`, `plugin-export-drawio` register **`fileMenuRegistry`** | Public packages |
| **Align plugin** | `@drwr/plugin-selection-align` | Public package |
| **File menu host** | `ExportImportMenu.tsx` resolves registry + shell library row; **`FileMenuShellBridgeProvider`** | Move host with editor-shell |
| **Template group overlays** | `@drwr/plugin-selection-groups/shell` → `registerSelectionGroupsFileMenuOverlays` called from bootstrap when groups plugin enabled | Public `shell` subpath |
| **Plugin lab** (SDK test harness) | `apps/drwr/src/pluginLab/` | Move to **public** `apps/plugin-lab` (no auth/collab); remove from product `App.tsx` |
| **VS Code preview** | `extensions/vscode-drwr/` | Move to **public** `extensions/vscode-drwr` (`@drwr/embed` only) |
| **`@drwr/editor-shell` package** | `packages/drwr-editor-shell` | Phase A landed in public monorepo |

## Key design decisions

| Topic | Decision | Requirements |
|-------|----------|--------------|
| Two repos | Public `drwr-sdk`; private `drwr-product` (names tentative) | 1 |
| Editor split | New `packages/drwr-editor-shell`; `EditorApp` + `EditorLayout` + bootstrap + feature loader move; `App.tsx` stays private | 4, 5 |
| React scope | `drwr-react` unchanged responsibility — no editor chrome | 4 |
| Plugins | All `packages/plugin-*` → public monorepo; semver + `peerDependencies` on `@drwr/core` | 3 |
| Collab | `collaboration.ts`, `vite.feature-collaboration.config.ts`, bridges → private; shell loader generic | 7, 9 |
| SDK harness | Plugin lab + optional `reference-host` → public apps; toggle built-in plugins via `@drwr/editor-shell` bootstrap | 3, 6 |
| VS Code extension | `extensions/vscode-drwr` → public monorepo; preview via `@drwr/embed` | 3 |
| Embed | v1: keep **inlining** default plugins in `@drwr/embed` build (minimize consumer install graph); revisit post-split | 8 |
| Cross-repo deps | Private uses `^x.y.z` on published `@drwr/*`; no workspace `*` across repos | 10 |
| WASM | `@drwr/doc-engine` publishes `dist/doc_engine.wasm`; `@drwr/core` documents loader path | 3 |

## Architecture

Package dependency layers after split (public monorepo):

```mermaid
flowchart TB
  subgraph public [Public_SDK_Monorepo]
    types["@drwr/types"]
    wasm["@drwr/doc-engine"]
    core["@drwr/core"]
    react["@drwr/react"]
    shell["@drwr/editor-shell"]
    embed["@drwr/embed"]
    md["remark / rehype / mdx"]
    plugins["@drwr/plugin-*"]
    refapp["apps/reference-host"]
    types --> core
    wasm --> core
    core --> react
    core --> plugins
    react --> shell
    plugins --> shell
    core --> embed
    plugins -.->|bundled at build| embed
    embed --> md
    shell --> refapp
  end
  subgraph private [Private_Product_Monorepo]
    auth["@drwr/auth"]
    collab["@drwr/collab"]
    app["@drwr/app"]
    infra["infra/*"]
    auth --> app
    collab --> app
    shell -.->|npm version pin| app
    plugins -.->|npm version pin| app
    app --> infra
  end
```

Editor mount flow (private product):

```mermaid
sequenceDiagram
  participant User
  participant App as @drwr/app
  participant Auth as @drwr/auth
  participant Shell as @drwr/editor-shell
  participant Art as collaboration.js blob
  User->>App: Open /
  App->>Auth: Cognito gate / landing
  User->>App: Signed in
  App->>App: useRestoreInstalledPlugins / presign collab
  App->>Shell: mount EditorShell
  Shell->>Shell: createPersistedDiagramEngine(plugins)
  opt Entitled user
    App->>Art: fetch URL + SRI
    Art->>Shell: initialize via Plugin_Hook_Registry
  end
```

## Target directory layout

### Public_SDK_Monorepo (after Phase C)

| Path | Package |
|------|---------|
| `packages/drwr-types` | `@drwr/types` |
| `packages/doc-engine` | `@drwr/doc-engine` |
| `packages/drwr-core` | `@drwr/core` |
| `packages/drwr-react` | `@drwr/react` |
| `packages/drwr-editor-shell` | `@drwr/editor-shell` (**new**) |
| `packages/drwr-embed` | `@drwr/embed` |
| `packages/remark-drwr` | `@drwr/remark-drwr` |
| `packages/rehype-drwr` | `@drwr/rehype-drwr` |
| `packages/mdx-drwr` | `@drwr/mdx-drwr` |
| `packages/plugin-*` | all built-in plugins |
| `apps/plugin-lab` | plugin toggle harness (render + editor modes); from `apps/drwr/src/pluginLab` |
| `apps/reference-host` | minimal SPA (optional); can share Vite/tooling with plugin-lab |
| `extensions/vscode-drwr` | `drwr-vscode` — `.drwr.json` custom editor preview |
| `packages/drwr-diagram-skills` | `@drwr/diagram-skills` (synced from `AI/skills/drwr*`) |
| `specs/`, `AI/skills/drwr*`, `AGENTS.md` | canonical skill sources in-repo for contributors |

### Private_Product_Monorepo (after Phase C)

| Path | Package |
|------|---------|
| `apps/drwr` | `@drwr/app` — landing, auth, EditorShell wrapper (no plugin-lab routes) |
| `packages/drwr-auth` | `@drwr/auth` |
| `packages/drwr-collab` | `@drwr/collab` |
| `infra/*` | CDK |
| `specs/cognito-spa-auth`, `scope-gated-feature-plugins`, … | product specs |

Shared tooling (`tsconfig.base.json`, `vitest.config`, `src-run`) is **copied or
extracted** to both roots at split time; long-term may publish an internal `@drwr/tooling`
dev package (out of scope v1).

## Components and Interfaces

### `@drwr/editor-shell` (new)

**Responsibilities:**

- Export **`EditorShell`** root component (replaces direct use of `EditorApp` from app).
- Export **`createDiagramEngine`** / **`createPersistedDiagramEngine`** from
  `createDiagramEngine.ts` (move from app bootstrap), with **`CreateDiagramEngineOptions`**:
  `enabledPluginIds`, `dbName`, `registerBuiltinTools`, `installSelectionToolUi`.
- Own **`EditorLayout`** and editor-only components currently under `apps/drwr/src/`:
  top bar, document tabs, canvas host, settings **PluginsSection**, **`ExportImportMenu`**
  (File menu **host** + library chrome — not per-format export logic), selection tool UI install.
- Own moved modules from `apps/drwr/src/features/`:
  - `pluginLoader.ts`, `pluginArtifactLoader.ts`
  - `pluginHookRegistry.ts` (typed no-op defaults + registration)
  - `featureBoundary.test.ts` (shell sources list)
- Own `apps/drwr/src/bootstrap/` except routes owned by product:
  - `useDiagramEngineBootstrap.ts` (parameterized plugins)
  - `OpenDocumentSetProvider`, `lastDocumentPointer`, `openDocumentSet`
  - `diagramRoute.ts` if generic; product-specific join routes stay in app

**Does not own:**

- `LandingPage`, `SignInPage`, `SignupPage`, `PasskeySetupPage`
- `authClient.ts`, `authGate.ts`, `firstPartyCollabInstall.ts`, `useRestoreInstalledPlugins` (collab scope presign)
- `collaboration.ts`, `clientRemoteSyncBridge.ts`, `collabAuthBridge.ts`
- Analytics that assume drwr.com only (may inject via props later)

**Public API sketch:**

```typescript
// packages/drwr-editor-shell/src/index.ts

export type EditorShellProps = {
  readonly className?: string;
  /** Which product/diagram plugins to register (see `ALL_PRODUCT_PLUGIN_IDS`). */
  readonly enabledPluginIds: ReadonlySet<string>;
  readonly dbName?: string;
};

export function EditorShell(props: EditorShellProps): React.ReactElement;

export {
  createDiagramEngine,
  createPersistedDiagramEngine,
  type CreateDiagramEngineOptions,
  DIAGRAM_PRODUCT_PLUGIN_IDS,
  ALL_PRODUCT_PLUGIN_IDS,
} from "./bootstrap/createDiagramEngine";

export { pluginHooks } from "./features/pluginHookRegistry";
export { installFeatureArtifact } from "./features/pluginArtifactLoader";
```

**Product plugin ids** (registered inside `createDiagramEngine` when id present):

| Plugin id constant | Package |
|--------------------|---------|
| `plugin-shapes-basic` | `@drwr/plugin-shapes-basic` |
| `plugin-shapes-content` | `@drwr/plugin-shapes-content` |
| `plugin-shapes-frame` | `@drwr/plugin-shapes-frame` |
| `plugin-connectors` | `@drwr/plugin-connectors` |
| `plugin-selection-groups` | `@drwr/plugin-selection-groups` (+ `registerSelectionGroupsFileMenuOverlays` when enabled) |
| `plugin-selection-align` | `@drwr/plugin-selection-align` |
| `plugin-format-painter` | `@drwr/plugin-format-painter` |
| `plugin-export-json` | `@drwr/plugin-export-json` |
| `plugin-export-drawio` | `@drwr/plugin-export-drawio` |
| `plugin-export-image` | `@drwr/plugin-export-image` |

Export/import **menu rows** live in each export plugin’s `fileMenu.ts`; draw.io no longer
ships from inline `ExportImportMenu` handlers.

Product **`@drwr/app`** calls:

```typescript
<EditorShell enabledPluginIds={new Set(ALL_PRODUCT_PLUGIN_IDS)} />
```

### `@drwr/app` (private, thinned)

- **`App.tsx`**: routing, auth, landing → on success render `<ProductEditor />`.
- **`ProductEditor.tsx`**: `useRestoreInstalledPlugins()`, pass hooks/callbacks into
  `EditorShell` via props or thin context; no `EditorLayout` duplicate.
- Retain **`vite.feature-collaboration.config.ts`**, **`build:features`**, deploy workflow.
- **`package.json`**: dependencies on published `@drwr/editor-shell`, `@drwr/plugin-*` at
  **Version_Pin** after split; until split, workspace `*`.

### `@drwr/react` (unchanged role)

No **`EditorLayout`** or File dropdown host. Exposes **`FileMenuShellBridgeProvider`** /
**`useFileMenuShellBridge`** so plugin packages (export-image, selection-groups overlays)
can close dialogs and trigger downloads without importing the SPA. Shell depends on react;
react does not depend on shell.

### Plugin packages (public)

- Remove `"private": true` when publish-ready.
- Add `"peerDependencies": { "@drwr/core": "^x" }` where missing.
- Vite lib build → `dist/index.js` + `.d.ts`; `package.json` `exports` field.

### `@drwr/embed`

Continue current pattern: Vite bundles chosen plugins into embed `dist` so markdown
consumers install one package. Document in public README; Requirement 8.2 satisfied by
**build-time bundle** for v1.

### Boundary tests

| Repo | Test | Asserts |
|------|------|---------|
| Public | `packages/drwr-editor-shell/src/features/featureBoundary.test.ts` | No `@drwr/collab`, no private bridge paths |
| Public | `packages/drwr-core/...` (existing) | No react in core |
| Private | `apps/drwr/src/features/featureBoundary.test.ts` | App shell does not static-import `@drwr/collab` (production graph) |

## Data contracts

### npm `package.json` exports (public libraries)

```json
{
  "name": "@drwr/editor-shell",
  "type": "module",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    }
  },
  "peerDependencies": {
    "@drwr/core": "^0.1.0",
    "@drwr/react": "^0.1.0",
    "react": "^18.0.0 || ^19.0.0",
    "react-dom": "^18.0.0 || ^19.0.0"
  }
}
```

(Exact semver placeholders updated at first publish.)

### Private app dependency example

```json
{
  "dependencies": {
    "@drwr/editor-shell": "^0.1.0",
    "@drwr/core": "^0.1.0",
    "@drwr/auth": "*",
    "@drwr/collab": "*"
  }
}
```

## Correctness properties

**Property 1 (Public isolation):** For any production import graph of **`@drwr/editor-shell`**
and **`@drwr/core`**, there is no resolved module path to **`@drwr/auth`** or
**`@drwr/collab`**.

*Validates: Requirements 2.3, 4.3, 7.4*

**Property 2 (Single editor source):** For any editor UI behavior exposed on drwr.com after
extraction, the implementing TSX module path lies under **`packages/drwr-editor-shell`**
or a plugin package, not under **`apps/drwr/src/EditorLayout.tsx`**.

*Validates: Requirements 5.3*

**Property 3 (Plugin configurability):** For any **`enabledPluginIds`** set passed to
**`createDiagramEngine`**, exactly those diagram plugin ids are registered after bootstrap
(persistence handled separately when `PERSISTENCE_PLUGIN_ID` is in the set).

*Validates: Requirements 6.1, 6.2*

**Property 4 (Collab external):** For any Vite production build of **`@drwr/editor-shell`**
alone, Rollup `external` or graph analysis shows **`@drwr/collab`** is not bundled.

*Validates: Requirements 7.3, 9.3*

## Error handling

- **Shell bootstrap failure** (IndexedDB, engine init): `EditorShell` shows same
  loading/error UI as today’s `EditorApp`; no auth-specific messaging.
- **Feature_Artifact load failure**: Settings UI shows user-visible error; no throw through
  React root; registry slots remain no-op defaults.
- **Cross-repo version skew**: Private CI fails at install or typecheck if pinned
  `@drwr/editor-shell` API incompatible — intentional fast fail.

## Testing strategy

| Layer | Tests |
|-------|--------|
| `@drwr/editor-shell` | Vitest: bootstrap registers custom plugin list; `featureBoundary` grep; smoke render `EditorShell` with in-memory engine |
| `@drwr/app` | Existing integration tests; mock `EditorShell` or test thin `ProductEditor` wiring |
| Public publish | CI: `npm pack` dry-run per package; verify `exports` resolve |
| Post-split private | Full `npm test` + deploy workflow against published tarball or git tag |

## CI split

### Public_SDK_Monorepo `.github/workflows/ci.yml` (new)

- `npm ci`
- `npm run build` / `test` / `typecheck` via `src-run`
- On tag `v*`: npm publish to registry (OIDC or token secret)

### Private_Product_Monorepo

- Retain **`.github/workflows/deploy.yml`** pattern: doc-engine wasm, workspace tests,
  ordered `-w` builds including **`@drwr/editor-shell` from npm** (not local path),
  `build:features`, CDK deploy

## Stale task note

No prior `tasks.md` for this spec. After human acceptance of this design, use
**`tasks.md`** in this folder for implementation checkboxes.

## Phase 2 (optional, post-split)

- Extract shared **`@drwr/tooling`** (tsconfig, vitest preset, src-run config).
- Publish **`@drwr/plugin-defaults`** metapackage instead of duplicating barrel in shell + embed.
- Org embed route package private wrapper only.