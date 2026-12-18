# Requirements Document

> Status: Accepted
> Accepted by: Michael Herrmann
> Accepted on: 2026-12-18

## Introduction

drwr today is a single npm workspaces monorepo that mixes **publishable diagram SDK
libraries**, **built-in DiagramPlugins**, the **interactive editor UI**, and **drwr.com
product concerns** (Cognito auth, landing pages, collaboration Feature_Artifacts, AWS
infra).

Third parties need to **install published `@drwr/*` packages** and ship their own editor
hosts with **custom DiagramPlugins** and optional runtime Feature_Artifacts, without
pulling Cognito, collab, or drwr.com landing code.

This spec defines a **two-monorepo** split:

| Monorepo | Visibility | Purpose |
|----------|------------|---------|
| **Public_SDK_Monorepo** | Public git + npm | Engine, React bindings, editor shell, common plugins, static embed / markdown |
| **Private_Product_Monorepo** | Private git | drwr.com SPA (landing + auth gate), `@drwr/auth`, `@drwr/collab`, infra, internal skills |

Work proceeds **first inside the current repository** (extract `@drwr/editor-shell`,
publish-ready `dist` exports), then **git-split** into two roots with version-pinned npm
dependencies from private → public.

**Locked product decisions (encode as SHALL):**

| Decision | Choice |
|----------|--------|
| Repository count | **Two** monorepos — one public, one private |
| Public surface | **All** workspace packages **except** the **Private_Package_Inventory** below |
| Editor UI package | **`@drwr/editor-shell`** — separate from **`@drwr/react`** (thin bindings only) |
| Collab delivery | Remains **Feature_Artifact** blob load; **not** in public production dependency graph |
| Private app | Mounts **`@drwr/editor-shell`** after auth; owns landing, Cognito, first-party collab install |

**Depends on (cross-spec):**

| Dependency | Spec | Role |
|------------|------|------|
| Plugin host, serializers, `Diagram_Plugin` | **drwr-platform** | Engine contracts unchanged |
| Feature_Artifact load, hook registry, boundary | **scope-gated-feature-plugins**, workspace rule **feature-artifact-plugins** | Collab stays out of public shell graph |
| Cognito SPA | **cognito-spa-auth** | Stays private monorepo only |

**Out of scope (this spec):**

- Choosing public git host (GitHub / Origin) or npm registry vendor
- Open-sourcing AWS CDK as reference (infra stays private)
- Rewriting collab protocol or auth flows
- Mandatory commercial license on public packages (legal is out of band)

Tests and builds continue to use the workspace **`src-run`** task runner where available;
each monorepo SHALL document its own root `build` / `test` scripts after the split.

## Glossary

- **Public_SDK_Monorepo**: Git repository containing publishable `@drwr/*` packages and
  optional reference apps; no `@drwr/auth` or `@drwr/collab` source.
- **Private_Product_Monorepo**: Git repository containing product SPA, auth, collab,
  diagram-skills, and `infra/` CDK apps.
- **Private_Package_Inventory**: The closed set of packages/apps that SHALL live only in
  the private monorepo (see Requirement 2).
- **Editor_Shell**: The **`@drwr/editor-shell`** package — full editor chrome and
  bootstrap without landing or Cognito.
- **React_Bindings**: The **`@drwr/react`** package — `EngineProvider`, `DiagramHost`,
  hooks; no product toolbar or File menu.
- **Diagram_Plugin**: Standard in-process plugin registered via `engine.registerPlugin`.
- **Feature_Artifact**: Runtime-loaded JS blob (e.g. collaboration) via URL/SRI + `initialize({ hooks })`.
- **Plugin_Hook_Registry**: Shell-owned registry injected into Feature_Artifacts at
  `initialize` (remote persistence, assets, etc.).
- **Embed_Consumer**: Downstream repo that renders static SVG or hosts an interactive editor.
- **Version_Pin**: Semver range on published `@drwr/*` in private `package.json` (not `*`).
- **Create_Diagram_Engine**: App/bootstrap helper that builds a **`DiagramEngine`** from an
  **`enabledPluginIds`** set, optional persistence, and flags for built-in tools / selection UI.
- **File_Menu_Registry**: Core registry (`fileMenuRegistry`) where plugins contribute File menu
  actions, file-import rows, and overlay slot ids.
- **File_Menu_Shell_Bridge**: React context in **`@drwr/react`** letting plugin UI call shell
  helpers (`downloadFile`, `closeOverlay`, `openLibraryDialog`, etc.) without importing the SPA.

## Requirements

### Requirement 1: Two monorepos

**User Story:** As an operator, I want separate public and private git monorepos, so that
OSS embedders never clone product secrets and the product team can iterate privately.

#### Acceptance Criteria

1. THE organization SHALL maintain **`Public_SDK_Monorepo`** and **`Private_Product_Monorepo`** as distinct git roots with independent CI.
2. THE **Public_SDK_Monorepo** SHALL be clonable and buildable without credentials to private packages or private infra.
3. THE **Private_Product_Monorepo** SHALL declare dependencies on published **`@drwr/*`** from the public monorepo via **Version_Pin** (not relative workspace paths across repos).
4. WHEN the split is complete, THE legacy single-repo layout SHALL be retired or become read-only archive (operator choice; documented in runbook).

### Requirement 2: Private package inventory

**User Story:** As a product engineer, I want a fixed list of private-only code, so that
public publish boundaries stay unambiguous.

#### Acceptance Criteria

1. THE **Private_Product_Monorepo** SHALL contain only these npm/workspace packages and apps:
   - `@drwr/app` (`apps/drwr`) — landing, auth gate, product routing, collab restore, deploy artifacts
   - `@drwr/auth`
   - `@drwr/collab`
   - `@drwr/diagram-skills`
   - `infra/collab-signaling`, `infra/collab-signaling-local`, `infra/spa-cloudfront` (outside workspaces as today)
2. NO package in the **Private_Package_Inventory** SHALL be published to the public npm scope **`@drwr/*`** without a deliberate license and security review (default: SHALL NOT publish).
3. THE **Public_SDK_Monorepo** SHALL NOT contain source trees for any **Private_Package_Inventory** entry.

### Requirement 3: Public package inventory

**User Story:** As an embed consumer, I want all diagram engine and common plugin packages
on npm, so that I can compose my own host.

#### Acceptance Criteria

1. THE **Public_SDK_Monorepo** SHALL include at minimum:
   - `@drwr/types`, `@drwr/doc-engine`, `@drwr/core`, `@drwr/react`, **`@drwr/editor-shell`**
   - `@drwr/embed`, `@drwr/remark-drwr`, `@drwr/rehype-drwr`, `@drwr/mdx-drwr`
   - `@drwr/plugin-shapes-basic`, `@drwr/plugin-shapes-content`, `@drwr/plugin-shapes-frame`,
     `@drwr/plugin-connectors`, `@drwr/plugin-selection-groups`, `@drwr/plugin-selection-align`,
     `@drwr/plugin-format-painter`, `@drwr/plugin-export-json`, `@drwr/plugin-export-image`,
     `@drwr/plugin-export-drawio`
2. EACH public library package SHALL set `"private": false` (or omit private) and SHALL expose **`exports`** pointing at built **`dist`** artifacts before npm publish.
3. THE **`@drwr/doc-engine`** package SHALL publish **`doc_engine.wasm`** in its tarball for **`@drwr/core`** and downstream consumers.
4. THE **Public_SDK_Monorepo** MAY include a **Reference_Host_App** that depends on **`@drwr/editor-shell`** and demonstrates custom plugin registration.

### Requirement 4: `@drwr/react` vs `@drwr/editor-shell`

**User Story:** As a library author, I want thin React bindings separate from the full editor
UI, so that I can embed a canvas without shipping drwr.com chrome.

#### Acceptance Criteria

1. **`@drwr/react`** SHALL provide **`EngineProvider`**, **`DiagramHost`**, document/meta hooks,
   and **`FileMenuShellBridge`** primitives for plugin overlays; it SHALL NOT include
   **`EditorLayout`**, landing pages, Cognito, the top-bar File dropdown host, or Settings
   plugin catalog UI.
2. **`@drwr/editor-shell`** SHALL provide the interactive editor experience currently rooted at
   **`EditorApp`** / **`EditorLayout`** (toolbar, document tabs, File menu **host** that resolves
   **`File_Menu_Registry`**, properties, palette, generic plugin loader UI).
3. **`@drwr/editor-shell`** SHALL depend on **`@drwr/react`** and **`@drwr/core`**; it SHALL NOT depend on **`@drwr/auth`** or **`@drwr/collab`**.
4. WHEN a consumer imports only **`@drwr/react`**, THE **System** SHALL NOT require **`@drwr/editor-shell`** at runtime.

### Requirement 5: Product app uses editor shell

**User Story:** As a drwr.com user, I want the same editor after sign-in, while marketing
and auth stay product-specific.

#### Acceptance Criteria

1. **`@drwr/app`** SHALL mount **`@drwr/editor-shell`** (or its documented root component) for signed-in editor routes.
2. **`@drwr/app`** SHALL retain **LandingPage**, sign-in/sign-up/passkey flows, **`/config.json`** Cognito bootstrap, and **first-party collab** presign / restore logic.
3. **`@drwr/app`** SHALL NOT duplicate editor layout source that lives in **`@drwr/editor-shell`** after extraction.
4. THE **Auth_Gate** and join deep-link behavior from **cognito-spa-auth** SHALL remain in **`@drwr/app`** (private), not in **`@drwr/editor-shell`**.

### Requirement 6: Configurable default plugins

**User Story:** As an embed host, I want to choose which DiagramPlugins register at bootstrap,
so that I can omit or replace built-ins.

#### Acceptance Criteria

1. **`@drwr/editor-shell`** SHALL expose **`Create_Diagram_Engine`** (or equivalent) accepting
   **`enabledPluginIds: ReadonlySet<string>`** plus flags (`registerBuiltinTools`,
   `installSelectionToolUi`, `dbName`) so hosts enable a subset of registered product plugins.
2. THE **Reference_Host_App** SHALL demonstrate a strict subset of **`enabledPluginIds`** plus one
   custom **`Diagram_Plugin`**.
3. THE default ids for drwr.com SHALL match **`ALL_PRODUCT_PLUGIN_IDS`** from product bootstrap
   (persistence + shapes, connectors, groups, align, format-painter, export-json, export-drawio,
   export-image) unless intentionally changed in design.
4. Export/import File menu rows for JSON, image, draw.io, and template groups SHALL be contributed
   by **`Diagram_Plugin`** packages via **`File_Menu_Registry`**, not hard-coded in the shell menu
   component.

### Requirement 7: Feature_Artifact loader in public shell

**User Story:** As a host author, I want URL/SRI plugin install without forking drwr.com
features code, so that I can load my own artifacts.

#### Acceptance Criteria

1. **`@drwr/editor-shell`** SHALL include a **generic** Feature_Artifact loader (fetch, SRI verify, `import()`, `initialize({ hooks })`) and **`Plugin_Hook_Registry`** defaults — moved from `apps/drwr/src/features/` where applicable.
2. THE loader SHALL NOT hard-code production collaboration URLs or SRI secrets.
3. **`@drwr/collab`** and **`features/collaboration.ts`** artifact entry SHALL remain buildable only from the **Private_Product_Monorepo**.
4. THE **Public_SDK_Monorepo** SHALL retain a boundary test equivalent to **`featureBoundary.test.ts`** proving no static import of **`@drwr/collab`** in shell sources.

### Requirement 8: Static embed surface unchanged

**User Story:** As a docs-site author, I want remark/mdx embed without the private product.

#### Acceptance Criteria

1. **`@drwr/embed`** and markdown wrapper packages SHALL remain in the **Public_SDK_Monorepo**.
2. **`@drwr/embed`** MAY continue to bundle default plugins at build time OR depend on published **`@drwr/plugin-*`**; the chosen strategy SHALL be documented in **`design.md`**.
3. Embed consumers SHALL NOT need **`@drwr/auth`** or **`@drwr/collab`** for SVG output.

### Requirement 9: Collab artifact build ownership

**User Story:** As a deploy engineer, I want collab JS built and published only from private
CI, so public repos never ship collaboration binaries by accident.

#### Acceptance Criteria

1. **`npm run build:features`** (or successor) for **`collaboration.js`** SHALL run only in **Private_Product_Monorepo** CI.
2. THE collab Vite config and **`collaboration.ts`** bridge SHALL live under **`@drwr/collab`** and/or **`@drwr/app`** in the private monorepo, not under public packages.
3. WHEN building **`@drwr/app`**, THE main SPA graph SHALL keep **`@drwr/collab`** external (as today).

### Requirement 10: Cross-repo versioning and release

**User Story:** As a release manager, I want semver for public packages and pinned upgrades in
the private app.

#### Acceptance Criteria

1. THE **Public_SDK_Monorepo** SHALL version **`@drwr/core`**, **`@drwr/react`**, **`@drwr/editor-shell`**, and plugins with aligned major/minor release notes when breaking plugin APIs change.
2. THE **Private_Product_Monorepo** SHALL pin **`@drwr/editor-shell`** and engine packages to explicit semver ranges and SHALL bump them in dedicated upgrade PRs.
3. WHEN public packages publish to npm, THE **Private_Product_Monorepo** CI SHALL consume those tarballs (or linked versions in pre-release) and run full **`build`** + **`test`**.

### Requirement 11: CI and publish pipelines

**User Story:** As a contributor, I want CI that matches repo visibility.

#### Acceptance Criteria

1. THE **Public_SDK_Monorepo** CI SHALL run workspace **`build`**, **`typecheck`**, and **`test`** on all public packages and SHALL publish npm artifacts on release tags (workflow details in design).
2. THE **Private_Product_Monorepo** CI SHALL run product **`build`**, **`build:features`**, tests, and CDK deploy (existing **`.github/workflows/deploy.yml`** behavior, adapted).
3. THE public CI SHALL NOT require AWS deploy secrets; the private CI SHALL NOT publish public npm packages unless explicitly dual-purposed (SHALL NOT by default).

### Requirement 12: Migration from single repo

**User Story:** As a maintainer, I want a safe incremental path before git split.

#### Acceptance Criteria

1. Phase A SHALL extract **`@drwr/editor-shell`** inside the current repository and thin **`@drwr/app`** before any git filter-repo split.
2. Phase B SHALL flip public packages to **`dist`** exports and mark plugins non-private.
3. Phase C SHALL perform git history split (or fresh initial import) into two monorepos with documented package paths.
4. EACH phase SHALL end with root **`npm run build`** and **`npm test`** green in the active monorepo.

### Requirement 13: Documentation and consumer onboarding

**User Story:** As a third-party developer, I want a short integration guide.

#### Acceptance Criteria

1. THE **Public_SDK_Monorepo** README SHALL document three paths: static embed (`@drwr/embed`), canvas-only (`@drwr/react`), full editor (`@drwr/editor-shell` + plugins).
2. THE README SHALL list **Private_Package_Inventory** and state that drwr.com features require the private product repo.
3. THE **Reference_Host_App** SHALL be runnable via a documented `npm run dev` script.

## Open questions

1. Public git remote name (`drwr` vs `drwr-sdk`) and private name (`drwr-product`) — confirm with operators before Phase C.
2. Whether **`@drwr/embed`** continues inlining plugins at build time or switches to declared dependencies only (design recommends document both; pick one for v1 publish).