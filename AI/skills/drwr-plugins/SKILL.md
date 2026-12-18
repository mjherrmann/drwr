---
name: drwr-plugins
description: >-
  Authors and extends drwr DiagramPlugins: implement DiagramPlugin/PluginContext,
  register node and connector types, canvas tools, selection tools, UI
  contributions, and overlays. Use when creating a drwr plugin, registering
  shapes/connectors/tools, or wiring PluginHost registries.
---

# drwr plugin authoring

Produce a **`DiagramPlugin`** that installs into `PluginHost` via `engine.registerPlugin(plugin)`. Do not invent registry APIs — register only through `PluginContext`.

Source of truth: `packages/drwr-core/src/plugins/types.ts` (plus `UiContributionRegistry.ts`, `SelectionToolUiRegistry.ts`).

## Minimal plugin

```ts
import type { DiagramPlugin } from "@drwr/core";

export const MY_PLUGIN_ID = "plugin-my-feature";

export const myPlugin: DiagramPlugin = {
  id: MY_PLUGIN_ID,
  install(ctx): void {
    // ctx.nodeRegistry / connectorRegistry / toolRegistry / …
  },
};
```

Install after the engine is constructed (engine attaches itself to the host first):

```ts
engine.registerPlugin(myPlugin);
```

## `DiagramPlugin`

| Field | Type | Notes |
|-------|------|--------|
| `id` | `string` | Unique; duplicate install throws |
| `install` | `(context: PluginContext) => void` | Synchronous registration only |

## `PluginContext`

Handed to `install`. Registries plus helpers:

| Member | Role |
|--------|------|
| `nodeRegistry` | Register `NodeTypeDefinition` |
| `connectorRegistry` | Register `ConnectorTypeDefinition`; optional crossing prepare |
| `toolRegistry` | Register `CanvasTool` and `SelectionToolDefinition` |
| `uiRegistry` | Register shell `UiContribution` slots |
| `contextMenuRegistry` | Register items for **named** menus only (`menus: ContextMenuId[]` — e.g. `["documentTab"]`) |
| `selectionToolUiRegistry` | Bind React (opaque) panels to selection `toolId`s |
| `engine` | `IDiagramEngine` (events, document, preview hooks, …) |
| `registerSelectionOverlay(renderer)` | Stack selection chrome (SVG + canvas2d) |
| `registerConnectOverlay(renderer)` | Stack connect-mode chrome |
| `registerPaletteItem(item)` | Extra palette tiles not backed by a node type |

## Registration rules

1. **Unique plugin `id`** — second install of the same id throws.
2. **Unique type / tool ids** — registries reject duplicates.
3. **Complete renderer triad** — every node/connector type needs `svg`, `canvas2d`, and `json` adapters (validated at register).
4. **Engine attached** — `registerPlugin` fails if the host has no engine (construct via `DiagramEngine`).

## Workflow

1. Decide what you contribute (nodes, connectors, tools, UI, overlays).
2. Implement the component interfaces — read the matching section below.
3. Register inside `install(ctx)`.
4. Call `engine.registerPlugin` from app bootstrap (see existing plugins in `apps/drwr/src/bootstrap/useDiagramEngineBootstrap.ts`).

## Section index

| Need | Read |
|------|------|
| `NodeTypeDefinition`, ports, triad, palette flags | [nodes.md](nodes.md) |
| `ConnectorTypeDefinition`, routing, crossings | [connectors.md](connectors.md) |
| `CanvasTool`, `SelectionToolDefinition`, `ToolContext` | [tools.md](tools.md) |
| UI slots, context menus, selection-tool panels, overlays, palette extras | [ui.md](ui.md) |
| Worked plugin skeletons | [examples.md](examples.md) |

## Existing plugins (reference)

| Package | Plugin id | Typical contributions |
|---------|-----------|------------------------|
| `@drwr/plugin-shapes-basic` | `plugin-shapes-basic` | Geometric nodes + selection-tool metadata |
| `@drwr/plugin-shapes-content` | `plugin-shapes-content` | `image`, `code-block` |
| `@drwr/plugin-shapes-frame` | `plugin-shapes-frame` | `frame` |
| `@drwr/plugin-connectors` | `plugin-connectors` | `default` connector, connect tools, overlays |
| `@drwr/plugin-selection-groups` | `plugin-selection-groups` | Group selection tools |
| `@drwr/collab` | `plugin-collaboration` | UI contributions (share / presence) + document-tab context menu |

Selection-tool **React** panels for product tools are often bound in the app (`installSelectionToolUi`), not inside the plugin package — plugins register metadata; the shell may own UI.
