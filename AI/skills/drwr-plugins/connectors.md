# Connector registry

Register via `ctx.connectorRegistry.register(def)`.

## `ConnectorRegistry`

| Method | Notes |
|--------|--------|
| `register(def)` | Throws on duplicate `typeId` or incomplete triad |
| `get` / `has` | Lookup by `typeId` |
| `setPrepareConnectorCrossings(fn \| null)` | Optional jump/gap decorate hook |
| `getPrepareConnectorCrossings()` | Current prepare fn, if any |

## `ConnectorTypeDefinition`

### Required

| Field | Type | Notes |
|-------|------|--------|
| `typeId` | `string` | Persisted as connector `type` (product default: `"default"`) |
| `computePath(routing)` | `→ PathGeometry` | World-space path from resolved endpoints |
| `renderers` | `ConnectorRendererTriad` | All three adapters required |

### Optional

| Field | Notes |
|-------|--------|
| `createDefault?(partial?)` | Factory for new connectors |
| `palette?` | Toolbox entry (rare for connectors) |
| `supportedToolCategories?` | Categories this type opts into |

### `RoutingContext`

```ts
{
  connector: ConnectorRecord;
  document: DiagramDocument;
  sourcePoint: Point;
  targetPoint: Point;
  nodeRegistry?: NodeRegistry; // when built via buildRoutingContext
}
```

### `PathGeometry`

```ts
{ readonly svgPath: string; readonly points: readonly Point[] }
```

## Renderer triad

```ts
interface ConnectorRendererTriad {
  readonly svg: ConnectorSvgRenderer;
  // drawPath(group, connector, path, ctx)
  readonly canvas2d: ConnectorCanvas2dRenderer;
  // drawPath(ctx2d, connector, path, local)
  readonly json: ConnectorJsonAdapter;
  // serialize(connector) / deserialize(data)
}
```

Same completeness rule as nodes: missing adapters fail at register.

## Crossing decorations

`PrepareConnectorCrossingsFn`:

```ts
(
  document: Pick<DiagramDocument, "defaults">,
  paths: ReadonlyMap<ConnectorId, ConnectorCrossingPathInput>,
) => ReadonlyMap<ConnectorId, DecoratedConnectorStroke>
```

- Input paths are undecorated samples (`points`, `strokeWidth`, `zIndex`, `documentIndex`).
- Return **only** connectors that need decoration (omit undecorated).
- Decorations are draw-only (`ConnectorStrokeOpcode` move/line/arc) — never persisted.
- Surfaces pass `LocalRenderContext.connectorDecoratedStroke` when drawing; arrows/labels still use the undecorated path.

Register once in `install`:

```ts
ctx.connectorRegistry.setPrepareConnectorCrossings(prepareFn);
```

## Typical companion registrations

Connector plugins often also:

- Register connect / reconnect / waypoint / line `CanvasTool`s ([tools.md](tools.md))
- `registerConnectOverlay` / `registerSelectionOverlay` ([ui.md](ui.md))
- `registerPaletteItem` for Line (tool-backed, not a node type)
- Subscribe to `node:moved` / `node:rotated` / `node:scaled` on `ctx.engine.eventBus` to invalidate paths

See `@drwr/plugin-connectors`.
