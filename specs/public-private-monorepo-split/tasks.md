# Implementation Plan: Public / Private Monorepo Split

> Status: Accepted
> Accepted by: Michael Herrmann
> Accepted on: 2026-12-18

## Overview

Extract **`@drwr/editor-shell`** and npm-ready public packages **in the current repo**
(Phase A–B), then **git-split** into **Public_SDK_Monorepo** and **Private_Product_Monorepo**
(Phase C). Each phase ends with root **`npm run build`** and **`npm test`** green.

Major dependency order: **editor-shell package scaffold → move code → thin app →
publish metadata → boundary tests → split repos → CI**.

## Already in repo (update spec only — not checked off)

These items advance the split intent but **do not** satisfy Phase A until code lives in
**`packages/drwr-editor-shell`**:

- `apps/drwr/src/bootstrap/createDiagramEngine.ts` — `enabledPluginIds`, persistence gate, product plugin table
- `@drwr/plugin-export-json`, `@drwr/plugin-export-image`, `@drwr/plugin-export-drawio` — File menu via `fileMenuRegistry`
- `@drwr/plugin-selection-align`
- `@drwr/core` + `@drwr/react` — `fileMenuRegistry`, `FileMenuShellBridge`
- `ExportImportMenu.tsx` — registry host (export actions are plugin-owned)

## Phase A: Extract `@drwr/editor-shell` (current repo)

- [x] 1. Scaffold `@drwr/editor-shell` package
  - [x] 1.1 Create `packages/drwr-editor-shell/` with `package.json`, `tsconfig.json`, `vite.config.ts` mirroring `plugin-format-painter` / `drwr-react` conventions
  - [x] 1.2 Add workspace dependency from `@drwr/app` and root `package-lock` via `npm install`
  - [x] 1.3 Export stub `EditorShell` and `index.ts` barrel
  - _Requirements: 3.1, 4.2_
  - _Design: § Components — `@drwr/editor-shell`_

- [x] 2. Move bootstrap and engine wiring
  - [x] 2.1 Move `createDiagramEngine.ts` (not only `useDiagramEngineBootstrap.ts`) into `packages/drwr-editor-shell/src/bootstrap/` — preserve `enabledPluginIds`, `ALL_PRODUCT_PLUGIN_IDS`, selection-groups shell overlay hook
  - [x] 2.2 Re-export plugin id constants from shell or document consumers import from plugin packages
  - [x] 2.3 Keep React hook `useDiagramEngineBootstrap` in shell; app imports engine helpers from `@drwr/editor-shell`
  - _Depends on: 1_
  - _Requirements: 6.1, 6.3, 6.4_

- [x] 3. Move editor UI from app to shell
  - [x] 3.1 Move `EditorLayout.tsx` and editor-only CSS/assets into shell package (update imports)
  - [x] 3.2 Move `EditorApp` body into `EditorShell` component; app re-exports thin wrapper temporarily if needed
  - [x] 3.3 Move `OpenDocumentSetProvider`, `lastDocumentPointer`, `openDocumentSet` under shell `bootstrap/`
  - _Depends on: 2_
  - _Requirements: 4.2, 5.1, 5.3_
  - _Design: Property 2_

- [x] 4. Move generic features into shell
  - [x] 4.1 Move `pluginLoader.ts`, `pluginArtifactLoader.ts`, `pluginHookRegistry.ts` and tests
  - [x] 4.2 Move `PluginsSection` and settings UI that only deals with generic URL plugins
  - [x] 4.3 Move `diagramAssets.ts` only if it uses hook registry without collab static import; else keep bridge in private app
  - [x] 4.4 Port `featureBoundary.test.ts` to shell with updated `SHELL_SOURCES` list
  - _Depends on: 3_
  - _Requirements: 7.1, 7.2, 7.4_

- [x] 5. Thin `@drwr/app` to product-only
  - [x] 5.1 Update `App.tsx` / add `ProductEditor.tsx` to mount `<EditorShell plugins={...} />` with persistence + `defaultDiagramPlugins`
  - [x] 5.2 Keep landing, auth, passkey, `useRestoreInstalledPlugins`, `firstPartyCollabInstall`, collab bridges in `apps/drwr`
  - [x] 5.3 Fix Vite aliases: add `@drwr/editor-shell` resolve in `apps/drwr/vite.config.ts` and `vitest.config.ts`
  - _Depends on: 4_
  - _Requirements: 5.1, 5.2, 5.4, 9.3_

- [x] 6. Phase A checkpoint
  - [x] 6.1 Run `npm run build` and `npm test` from repo root
  - [x] 6.2 Update root `README.md` package table to mention `@drwr/editor-shell` (optional note: split spec in progress)
  - _Depends on: 5_
  - _Requirements: 12.1, 12.4_

## Phase B: Public publish readiness (current repo)

- [ ] 7. Mark plugins and doc-engine as public npm candidates
  - [ ] 7.1 Remove `"private": true` from `packages/plugin-*`, `packages/doc-engine` per Requirement 3 inventory
  - [ ] 7.2 Add `peerDependencies` on `@drwr/core` for each plugin package
  - [ ] 7.3 Ensure each public-bound package has `build` → `dist` and update `exports` to `dist` (incremental: core, react, shell, plugins, embed)
  - _Depends on: 6_
  - _Requirements: 3.2, 3.3, 10.1_

- [ ] 8. Public SDK apps (plugin lab + reference host + VS Code)
  - [ ] 8.1 Add `apps/plugin-lab` — move `apps/drwr/src/pluginLab/`, HTML entries, and Vite inputs from private app; boot without auth/collab/runtime config beyond WASM + shared modules
  - [ ] 8.2 Remove plugin-lab branches from private `App.tsx` and root `dev:plugin-lab-*` scripts (or thin-wrap to public app during transition)
  - [ ] 8.3 Add `extensions/vscode-drwr` to public root workspaces; depend on published/workspace `@drwr/embed`
  - [ ] 8.4 Add `apps/reference-host` (optional) — minimal `@drwr/editor-shell` demo with one custom plugin; may share tooling with plugin-lab
  - [ ] 8.5 Document `npm run dev` for plugin-lab and VS Code extension in public README
  - _Depends on: 7_
  - _Requirements: 3.4, 6.2, 13.1, 13.3_

- [ ] 9. Collab build ownership cleanup
  - [ ] 9.1 Document in private app README that `build:features` is private-only
  - [ ] 9.2 (Optional) Move `vite.feature-collaboration.config.ts` next to `@drwr/collab` while keeping output path for deploy
  - _Depends on: 6_
  - _Requirements: 9.1, 9.2_

- [ ] 10. Documentation for embed paths
  - [ ] 10.1 Expand README: embed vs react vs editor-shell (Requirement 13)
  - [ ] 10.2 Align `specs/public-private-monorepo-split` status when accepted
  - _Depends on: 8_
  - _Requirements: 13.1, 13.2_

- [ ] 11. Phase B checkpoint
  - [ ] 11.1 `npm run build` and `npm test` after `exports` → `dist` changes
  - [ ] 11.2 `npx src-run build @drwr/editor-shell @drwr/app --no-cache` smoke
  - _Depends on: 7, 9, 10_
  - _Requirements: 12.2, 12.4_

## Phase C: Git split and dual CI

- [ ] 12. Prepare repository manifests
  - [ ] 12.1 Create `PUBLIC_PACKAGES.txt` and `PRIVATE_PACKAGES.txt` path lists matching design § Target directory layout
  - [ ] 12.2 Run `git filter-repo` or subtree split script; verify history or fresh import per operator choice
  - _Depends on: 11_
  - _Requirements: 1.1, 12.3_

- [ ] 13. Public_SDK_Monorepo bootstrap
  - [ ] 13.1 Root `package.json` workspaces = public paths only; `src-run` / CI workflow `ci.yml`
  - [ ] 13.2 Remove any accidental private paths; run full test
  - [ ] 13.3 Add npm publish workflow on version tags
  - _Depends on: 12_
  - _Requirements: 1.2, 11.1_

- [ ] 14. Private_Product_Monorepo bootstrap
  - [ ] 14.1 Root workspaces = private paths; depend on published `@drwr/*` versions
  - [ ] 14.2 Adapt `.github/workflows/deploy.yml` to install public packages from registry (not sibling paths)
  - [ ] 14.3 Verify `build:features` + deploy still green
  - _Depends on: 13 (first public tag or local verdaccia test)_
  - _Requirements: 1.3, 10.2, 10.3, 11.2_

- [ ] 15. Phase C checkpoint
  - [ ] 15.1 Both monorepos green on CI
  - [ ] 15.2 Runbook: how to bump public version and upgrade private pins
  - _Depends on: 13, 14_
  - _Requirements: 1.4, 12.3, 12.4_

## Property / contract tests

- [ ] P1 Public isolation boundary test
  - **Property 1:** No `@drwr/auth` / `@drwr/collab` in public shell/core production sources
  - Extend `featureBoundary.test.ts` in editor-shell; grep CI step in public repo
  - **Validates: Requirements 2.3, 4.3, 7.4**
  - _Depends on: 4_

- [ ] P2 Plugin enablement bootstrap test
  - Vitest: `createDiagramEngine({ enabledPluginIds: new Set([mockId]) })` registers exactly one diagram plugin; extend `createDiagramEngine.test.ts` after move
  - **Validates: Requirements 6.1**
  - _Depends on: 2_

## Notes

- Do not implement Phase C until Phase A checkpoint is green and stakeholders accept spec artifacts.
- Checkbox `- [x]` only after `_Depends on:_` tasks are `- [x]` and build/test pass for that wave.
- PR suggestion: Phase A as one or two PRs (scaffold + move); Phase B publish metadata separately; Phase C operator-driven.
- **`@drwr/embed`**: keep plugin bundling strategy in Phase B unless Requirement 8 open question resolves to npm-dep-only; include new plugins (`selection-align`, export-*) in embed build list when bundling defaults.
- **`apps/plugin-lab`** and **`extensions/vscode-drwr`**: public SDK surfaces; not shipped with drwr.com product app.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": "w1", "tasks": ["1", "2"] },
    { "id": "w2", "tasks": ["3", "4", "P1", "P2"], "dependsOn": ["w1"] },
    { "id": "w3", "tasks": ["5", "6"], "dependsOn": ["w2"] },
    { "id": "w4", "tasks": ["7", "9"], "dependsOn": ["w3"] },
    { "id": "w5", "tasks": ["8", "10", "11"], "dependsOn": ["w4"] },
    { "id": "w6", "tasks": ["12"], "dependsOn": ["w5"] },
    { "id": "w7", "tasks": ["13"], "dependsOn": ["w6"] },
    { "id": "w8", "tasks": ["14", "15"], "dependsOn": ["w7"] }
  ]
}
```