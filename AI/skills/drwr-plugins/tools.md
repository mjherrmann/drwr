# Tool registry

Register via `ctx.toolRegistry`. Two parallel maps: **canvas tools** (pointer interaction) and **selection tools** (properties / floating metadata).

## `ToolRegistry`

| Method | Notes |
|--------|--------|
| `register(tool)` | `CanvasTool`; duplicate `id` throws |
| `get` / `has` | Canvas tools |
| `getActiveToolId` / `setActiveToolId` | Active canvas tool (`null` if none registered); emits `tool:changed` |
| `registerSelectionTool(tool)` | Metadata; duplicate `toolId` throws |
| `getSelectionTool` / `hasSelectionTool` | Selection-tool lookup |
| `listSelectionTools()` | Non-default only (`isDefaultTool: false`) |
| `listDefaultTools()` | Default tools only |

Core built-ins (unless host disables them): `select`, `pan`, marquee, move, resize, rotate.

## `CanvasTool`

| Field | Notes |
|-------|--------|
| `id` | Unique tool id |
| `onPointerDown/Move/Up?` | PointerEvent + `ToolContext` |
| `onDoubleClick?` | MouseEvent (e.g. insert waypoint) |
| `onContextMenu?` | Return `true` if handled (suppress fallthrough) |
| `activate?` / `deactivate?` | Enter/leave active tool |

### `ToolContext`

| Member | Role |
|--------|------|
| `engine` | `IDiagramEngine` |
| `screenToWorld` / `worldToScreen` | Coordinate conversion |
| `hitTest(world)` | Topmost node or connector |
| `hitTestRect(rect, doc)` | Marquee-style multi-hit |
| `pointerScreenPoint(event)` | Container-local screen point |

### `HitTarget`

```ts
| { kind: "node"; nodeId: NodeId }
| { kind: "connector"; connectorId: ConnectorId }
```

## `SelectionToolDefinition`

Metadata only — no React. UI panels bind separately ([ui.md](ui.md)).

| Field | Notes |
|-------|--------|
| `toolId` | Unique; matches UI binding key |
| `label` | Control label |
| `category` | `ToolCategoryId` (use `TOOL_CATEGORIES.*`) |
| `isDefaultTool` | `true` → always-available default section tools |
| `applyMode?` | Required when not default: `"perTarget"` \| `"selectionAsUnit"` |
| `surfaces` | `"propertiesPanel"` \| `"floatingPanel"` \| `"canvasTool"` |
| `applicability?` | Required when not default — see below |
| `canvasToolId?` | When surfaces includes `"canvasTool"`, existing canvas tool id |
| `propertiesOrder?` | Grid order (lower first; default 0) |
| `propertiesColumnSpan?` | 1–12 (default full width 12) |

### `SelectionApplicability`

| Field | Notes |
|-------|--------|
| `minSelectedCount` / `maxSelectedCount` | Inclusive totals |
| `minNodeCount` / `minConnectorCount` | Kind-specific floors |
| `allowedTargetKinds` | `"nodes"` \| `"connectors"` \| `"mixed"` |
| `orHasConnectorSideGroup` | Also match if selection has ≥1 connector side group |

Empty/omit kinds = any non-empty composition that passes counts.

### Eligibility

A non-default selection tool shows when:

1. Applicability matches the live selection, **and**
2. Selected node/connector types include the tool's `category` in `supportedToolCategories`.

## Pattern: metadata in plugin, UI in app

```ts
// plugin install
ctx.toolRegistry.registerSelectionTool({
  toolId: "style-fill",
  label: "Fill",
  category: TOOL_CATEGORIES.style,
  isDefaultTool: false,
  applyMode: "perTarget",
  surfaces: ["propertiesPanel"],
  applicability: { minSelectedCount: 1 },
  propertiesOrder: 10,
});

// app bootstrap (opaque React components)
ctx.selectionToolUiRegistry.register({
  toolId: "style-fill",
  PropertiesPanel: FillPanel,
});
```

Plugins may register both; product today often registers UI in `apps/drwr` via `installSelectionToolUi`.
