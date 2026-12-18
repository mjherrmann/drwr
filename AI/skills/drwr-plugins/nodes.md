# Node registry

Register via `ctx.nodeRegistry.register(def)`.

## `NodeRegistry`

| Method | Notes |
|--------|--------|
| `register(def)` | Throws on duplicate `typeId` or incomplete triad |
| `get` / `has` | Lookup by `typeId` |
| `getPaletteItems()` | Items from types that set `palette` |
| `getBounds` / `getPorts` / `hitTest` | Delegate to the type (defaults when omitted) |

## `NodeTypeDefinition`

### Required

| Field | Type | Notes |
|-------|------|--------|
| `typeId` | `string` | Persisted as node `type`; must be unique |
| `createDefault(partial?)` | `→ NodeRecord` | Prefer `createNodeRecord` from `@drwr/core` |
| `getPorts(node, ctx?)` | `→ readonly PortDefinition[]` | Local coords `0..w × 0..h`; empty = no ports |
| `renderers` | `NodeRendererTriad` | All three adapters required |

### `PortDefinition`

```ts
{ readonly id: string; readonly local: Point }
```

`GetPortsContext`: optional `{ effectiveGridUnit: number }` for spacing.

Common helper: `adaptivePerimeterPorts` from `@drwr/core`.

### Optional geometry / hit

| Field | Notes |
|-------|--------|
| `projectPortAttachment?(node, markerLocal)` | Map port marker → outline attachment |
| `portOutwardNormal?(node, attachmentLocal)` | Outward unit normal for routing tangents |
| `getOutlineRing?(node)` | Closed local polygon for hover bands |
| `getBounds?(node)` | Override visual bounds |
| `hitTest?(node, worldPoint)` | Override hit testing |

### Optional product flags

| Field | Default / notes |
|-------|-----------------|
| `palette?` | `PaletteItem` — left toolbox entry |
| `palettePreview?` | Thumbnail-only bounds/style/label/`drawSvg` |
| `useDocumentStyleDefaults?` | `false` → keep template fill/stroke (e.g. code-block) |
| `scaleTemplateToMajorGrid?` | `false` → keep template size |
| `defaultMajorGridSpan?` | With scale-off: size = `span × MAJOR_GRID_INTERVAL ×` grid unit (frames use `5`) |
| `stackBand?` | `"frame"` → Frame_Z_Band; else ordinary stack |
| `supportsRotation?` | `false` → no rotate chrome; create forces `rotation: 0` |
| `lockLabelAlignment?` | `{ align, verticalAlign }` — coerce + hide Align UI |
| `supportedToolCategories?` | `ToolCategoryId[]`; omit/`[]` → no selection tools for this type |

Built-in categories (`TOOL_CATEGORIES`): `style`, `cornerRadius`, `label`, `connector`, `align`, `group`, `diagramDefaults`.

### `PaletteItem`

| Field | Notes |
|-------|--------|
| `typeId` | Matches node `typeId` (or a synthetic id for extras) |
| `label` | Display name |
| `category` | Left-palette group (unrelated to `ToolCategoryId`) |
| `icon?` | Optional icon key |
| `canvasToolId?` | When set, palette activates this `CanvasTool` instead of place/drop |

## Renderer triad

```ts
interface NodeRendererTriad {
  readonly svg: NodeSvgRenderer;       // drawLocal(group, node, ctx)
  readonly canvas2d: NodeCanvas2dRenderer; // drawLocal(ctx2d, node, ctx)
  readonly json: NodeJsonAdapter;      // serialize / deserialize
}
```

### `LocalRenderContext`

Passed to draw methods: `document`, `nodeRegistry`, `connectorRegistry`, plus optional `labelEditTarget`, `codeBlockEditTarget`, `hideCodeBlockContent`, `connectorDecoratedStroke`.

### `NodeJsonAdapter`

- `serialize(node) → Record<string, unknown>` — type-owned payload fields
- `deserialize(data, context?) → Partial<NodeRecord>` — `context.nodeId` available for adapter-owned maps

Incomplete triad → register throws listing missing `svg` / `canvas2d` / `json`.

## Eligibility for selection tools

A selection tool in category `C` appears for a selected node only when that node's `supportedToolCategories` includes `C`. Register categories on the type; register tools separately on `toolRegistry` (see [tools.md](tools.md)).
