# Design Document: drwr Diagram MVP

> Status: Draft
>
> **Amendments (2026-07-12 reconciliation):** Catalog includes shipped `postit` (seven basic types). Re-acceptance required.
>
> **Amendments (2026-07-12 text label):** Catalog includes shipped `text` (eight basic types); Common palette; transparent chrome by default. Re-acceptance required.
>
> **Amendments (2026-07-12 canvas clip):** SPA layout clips **Diagram_Host** paint; side panels use opaque backgrounds (Requirements 11.9–11.10). Re-acceptance required.

## Overview

The **drwr-diagram-mvp** spec adds user-facing diagram authoring on top of **drwr-platform**: two plugins (`plugin-shapes-basic`, `plugin-connectors`), canvas tools (select/move, connection, waypoint edit, rotation handle, resize handles), SPA layout (toolbar, canvas, properties panel), styling, z-order, labels, arrow heads, undo/redo UX, and cross-backend render parity.

This design covers Requirements 1–15 in [`requirements.md`](requirements.md). It consumes platform contracts from [`../drwr-platform/design.md`](../drwr-platform/design.md) without redefining them.

**Depends on:** accepted and implemented **drwr-platform** (all platform tasks complete).

## Key design decisions

- **Two plugins, full triads** — Every shape and connector type registers **svg**, **canvas2d**, and **json** adapters (platform Requirement 10; diagram Requirement 1.2).
- **Common rotation and scale on platform fields** — **Node_Rotation** and **Node_Scale** (`scaleX`, `scaleY`) live on **Node_Record**; plugins draw via **Node_Shape_Group** `drawLocal`; ports defined in local unrotated/unscaled space (Requirements 1.11–1.14, 15.7).
- **Resize as transform scale** — Resize updates `scaleX`/`scaleY`, not **Base_Bounds** dimensions; three **Scale_Axis** modes via handle placement (Requirement 15).
- **Routing engines in connector plugin** — `computePath` is owned by **Connectors_Plugin**; shared path builders in `plugin-connectors/src/routing/` (Requirement 6).
- **Straight first, then bezier, then orthogonal** — Implementation order within one spec; design documents all three up front (plan risk note).
- **Panel-only label edit for MVP** — No double-click inline edit on canvas (requirements open question 2).
- **Default connector routing: `straight`** — Configurable constant `DEFAULT_CONNECTOR_ROUTING = 'straight'` (requirements open question 1).
- **Single selection** — Replace selection on click; multi-select deferred (Requirement 10).
- **Shared arrow/label geometry in core** — Arrow-head and path helpers live in `drwr-core/src/geometry/`; plugins import from core, not a separate render package (Requirement 8.5).
- **Commands for all undoable edits** — Properties panel and tools dispatch **Execution_Command** instances; rotation handle uses **Gesture_Session** (Requirements 13.6, 14.5).
- **UI in apps, logic in core** — `apps/drwr` `.tsx` chrome (toolbar, properties, shortcuts) calls `drwr-core` via `engine.execute()` and `drwr-react` hooks; no diagram logic in React components beyond wiring.

## Architecture

### Plugin and SPA composition

```mermaid
flowchart TB
  subgraph app ["apps/drwr (React UI)"]
    Toolbar[ShapeToolbar]
    Props[PropertiesPanel]
    UndoRedo[UndoRedoControls]
    TopBar[TopBar optional]
    Host[DiagramHost]
  end

  subgraph react ["packages/drwr-react"]
    Hooks[useSelection / useHistoryState / etc]
  end

  subgraph plugins [Diagram plugins]
    Shapes[plugin-shapes-basic]
    Conn[plugin-connectors]
  end

  subgraph core ["packages/drwr-core (pure TS)"]
    Engine[DiagramEngine]
    PluginHost[PluginHost]
    Viewport[InteractionController]
    Render[RenderBackend]
    Persist[IndexedDBRepository]
  end

  Toolbar -->|createNodeAt| Engine
  Props -->|commands| Engine
  UndoRedo -->|undo redo| Engine
  Host --> Render
  Host --> Viewport
  Host --> Hooks
  Hooks --> Engine
  Shapes --> PluginHost
  Conn --> PluginHost
  PluginHost --> Engine
  Engine --> Persist
```

### Connector routing pipeline

```mermaid
flowchart LR
  Record[ConnectorRecord] --> Ctx[RoutingContext]
  Ctx --> Mode{routing mode}
  Mode -->|straight| Straight[StraightRouter]
  Mode -->|bezier| Bezier[BezierRouter]
  Mode -->|orthogonal| Ortho[OrthogonalRouter]
  Straight --> Path[PathGeometry]
  Bezier --> Path
  Ortho --> Path
  Path --> Svg[ConnectorSvgRenderer]
  Path --> Canvas[ConnectorCanvas2dRenderer]
  Path --> Hit[HitTester path samples]
```

### Tool activation (selection-driven)

```mermaid
stateDiagram-v2
  [*] --> SelectTool
  SelectTool --> MoveGesture: drag node
  SelectTool --> RotationHandle: drag handle
  SelectTool --> ResizeHandle: drag resize handle
  SelectTool --> ConnectionTool: user picks connect mode
  SelectTool --> WaypointTool: connector selected
  MoveGesture --> SelectTool: pointer up
  RotationHandle --> SelectTool: pointer up
  ResizeHandle --> SelectTool: pointer up
  ConnectionTool --> SelectTool: connector created or cancel
  WaypointTool --> SelectTool: deselect connector
```

### Shape transform, scale, and connector re-route

```mermaid
sequenceDiagram
  participant UI as PropertiesPanel ResizeHandle or RotationHandle
  participant Eng as DiagramEngine
  participant Store as DocumentStore
  participant Inv as ConnectorPathInvalidator
  participant Conn as ConnectorsPlugin computePath
  participant Bus as DiagramEventBus
  participant Render as RenderBackend

  UI->>Eng: execute(scale or rotate command)
  Eng->>Store: updateNode scaleX/scaleY or rotation
  Store->>Bus: emit node:scaled or node:rotated
  Eng->>Inv: onNodeTransformChanged(nodeId)
  Inv->>Conn: recompute paths for attached connectors
  Note over Inv,Conn: waypoints preserved — ports from transformed world positions
  Bus->>Render: scene invalidation / redraw
```

## Components and Interfaces

### `packages/plugin-shapes-basic`

Registers eight node types and platform tools for node creation and move.

#### Node type definitions

The `createDefault` **template bounds** below fix each type's **default aspect
ratio**; absolute size is not final. At drop, `createCreateNodeCommand` applies
**Default_Node_Size** (Requirement 2.7–2.8):

1. Scale the template so `max(width, height)` equals one **Major_Grid**
   (`MAJOR_GRID_INTERVAL × gridUnitPx` = 96 world units at the default grid).
2. Round both width and height to the nearest **Grid_Unit** multiples via
   `snapRectDimensions` so all four bounding-box corners can land on grid lines
   after **AABB_Snap**.
3. When **Snap_Enabled** is true, translate the node with
   `snapNodeAabbTranslationDelta` so the overlay AABB origin sits on a grid
   intersection.

Ports are derived from the placed bounds, so they follow the shape.

| typeId | Template bounds (aspect ratio) | Placed size @ 16px grid | Ports | JSON payload fields |
|--------|--------------------------------|-------------------------|-------|---------------------|
| `square` | 80×80 (1:1) | 96×96 | N, E, S, W center-edge | `width`, `height` |
| `rectangle` | 120×80 (3:2) | 96×64 | N, E, S, W | `width`, `height`, `cornerRadius?` |
| `diamond` | 100×100 (1:1) rhombus in bounds | 96×96 | N, E, S, W | `width`, `height` |
| `triangle` | 100×86.6 (equilateral, `h = w·√3/2`) | 96×80 (approx. equilateral) | N, E, S, W | `width`, `height` |
| `circle` | 80×80 (1:1) ellipse | 96×96 | N, E, S, W | `rx`, `ry` |
| `cylinder` | 100×120 (5:6) composite | 80×96 | N, E, S, W | `width`, `height` |
| `postit` | 100×100 (1:1) sticky note with folded corner; default fill `#fde68a` / stroke `#ca8a04`; `useDocumentStyleDefaults: false` | 96×96 | N, E, S, W (AABB perimeter) | `width`, `height` |
| `text` | 160×40 (4:1) AABB; default label `"Text"`; fill `#ffffff` / stroke `#171717` with `fillOpacity`/`strokeOpacity` `0`; `useDocumentStyleDefaults: false`; palette category `"common"` | 96×24 | N, E, S, W (AABB perimeter) | `width`, `height` |

**`scaleToMajorGrid` algorithm** (`createCreateNodeCommand`):

```typescript
function scaleToMajorGrid(bounds: Pick<Rect, "width" | "height">, gridUnit: number) {
  const dominant = Math.max(bounds.width, bounds.height);
  const factor = (MAJOR_GRID_INTERVAL * gridUnit) / dominant;
  return snapRectDimensions(
    { width: bounds.width * factor, height: bounds.height * factor },
    gridUnit,
  );
}
```

For the equilateral triangle template (`h = w · √3 / 2`), step 2 yields
`96×80` at the default grid — approximately equilateral with a grid-aligned base.

Each type implements:

```typescript
export interface NodeTypeDefinition {
  readonly typeId: string;
  createDefault(partial?: Partial<NodeRecord>): NodeRecord;
  getPorts(node: NodeRecord): readonly PortDefinition[];
  renderers: {
    readonly svg: NodeSvgRenderer;
    readonly canvas2d: NodeCanvas2dRenderer;
    readonly json: NodeJsonAdapter;
  };
}
```

#### Port definitions (local space)

Ports are `{ portId, localOffset, tangent? }` relative to bounds center in **local unrotated, unscaled space**. World port position and tangent use platform `mapLocalToWorld`:

```typescript
function portWorldPosition(node: NodeRecord, port: PortDefinition): Point {
  const center = { x: node.bounds.width / 2, y: node.bounds.height / 2 };
  const local = add(center, port.localOffset);
  return mapLocalToWorld(local, node);
}

function portWorldTangent(node: NodeRecord, port: PortDefinition): Vector {
  const local = port.localTangent ?? defaultTangentForPortId(port.portId);
  const origin = mapLocalToWorld({ x: 0, y: 0 }, node);
  const tip = mapLocalToWorld(local, node);
  return { x: tip.x - origin.x, y: tip.y - origin.y };
}
```

Default port set (all shapes): `north`, `east`, `south`, `west` at edge midpoints in local space.

| portId | localOffset (from center) | localTangent |
|--------|---------------------------|--------------|
| `north` | `(0, -height/2)` | `(0, -1)` |
| `east` | `(width/2, 0)` | `(1, 0)` |
| `south` | `(0, height/2)` | `(0, 1)` |
| `west` | `(-width/2, 0)` | `(-1, 0)` |

**Port transform rule:** offsets and tangents are in local space; full node transform (rotate + scale) maps to world space via `mapLocalToWorld` (Requirements 1.13, 13.9, 15.8). Connectors never store rotation or scale — only endpoint **Anchor_Port** world positions change when the node transforms.

```typescript
export interface PortDefinition {
  readonly portId: string;
  readonly localOffset: Point;
  readonly localTangent?: Vector;
}
```

Shared export from `plugin-shapes-basic` (or `drwr-core` registry helper):

```typescript
export function resolvePortWorld(
  node: NodeRecord,
  portId: string,
  getPorts: (n: NodeRecord) => readonly PortDefinition[],
): { position: Point; tangent: Vector };
```

Used by **Connection_Tool**, **Connectors_Plugin** routing, and **ConnectorPathInvalidator**.

#### Renderers

- Draw inside platform **Node_Shape_Group** inner group via `drawLocal` — no per-path rotation or scale in plugin code.
- **SVG**: `<rect>`, `<polygon>`, `<ellipse>`, `<path>` for cylinder composite as children of inner `<g>`.
- **Canvas 2D**: `roundRect`, path `lineTo`, `ellipse`, composite cylinder path inside `NodeShapeGroup.beginCanvas` block.
- **Labels**: centered in **Base_Bounds** local space; rotate and scale with node via group transform.

#### Palette items

```typescript
export interface PaletteItem {
  typeId: string;
  label: string;
  preview?: string; // optional SVG snippet for toolbar
}
```

Exported plugin:

```typescript
export const basicShapesPlugin: DiagramPlugin = {
  id: 'plugin-shapes-basic',
  version: '1.0.0',
  install(ctx) { /* register 7 types + move tool + palette */ },
};
```

#### `MoveNodeTool` (registered in plugin or platform extension)

- Pointer down on hit node → start **Gesture_Session**.
- Move updates bounds in preview (no history).
- Pointer up → `MoveNodeCommand` with snap applied; emits `node:moved`.

### `packages/plugin-connectors`

Single connector type id: `default` (extensible later).

#### `ConnectorTypeDefinition`

```typescript
export const defaultConnectorType: ConnectorTypeDefinition = {
  typeId: 'default',
  computePath(ctx: RoutingContext): PathGeometry,
  renderers: { svg, canvas2d, json },
};
```

#### `RoutingContext`

```typescript
export interface RoutingContext {
  connector: ConnectorRecord;
  sourcePort: Point;
  targetPort: Point;
  sourceTangent: Vector;
  targetTangent: Vector;
}
```

Port tangents: outward normal from attached port in world space via `portWorldTangent` (e.g. north local `(0,-1)` → rotated with node). Bezier control points offset along world tangents at segment ends (Requirement 6.4).

#### Routing modes

##### Straight routing

Polyline through ordered points:

```typescript
function straightPath(ctx: RoutingContext): PathGeometry {
  const points = [ctx.sourcePort, ...ctx.connector.waypoints, ctx.targetPort];
  return { kind: 'polyline', points, samples: samplePolyline(points) };
}
```

##### Bezier routing

Cubic segments between consecutive knots. For each segment `[p0, p1]`:

- Control points offset along port tangents at segment ends.
- Interior waypoints are knots; tangent at knot inferred from adjacent segment direction.
- Minimum one cubic from source to target when no waypoints; additional waypoints split into chained cubics.

```typescript
function bezierPath(ctx: RoutingContext): PathGeometry {
  const knots = [ctx.sourcePort, ...ctx.connector.waypoints, ctx.targetPort];
  const segments = buildCubicSegments(knots, ctx.sourceTangent, ctx.targetTangent);
  return { kind: 'bezier', segments, samples: sampleBezierChain(segments) };
}
```

##### Orthogonal routing

Manhattan path: each segment horizontal or vertical. Algorithm:

1. Start with `[sourcePort, ...waypoints, targetPort]`.
2. Expand into axis-aligned segments between consecutive knots (simple L-route or existing waypoint chain).
3. When user drags a waypoint, constrain to axis of adjacent segment pair (Requirement 7.5).

```typescript
function orthogonalPath(ctx: RoutingContext): PathGeometry {
  const knots = [ctx.sourcePort, ...ctx.connector.waypoints, ctx.targetPort];
  const points = expandOrthogonal(knots);
  return { kind: 'polyline', points, samples: samplePolyline(points) };
}
```

##### Routing mode switch

When user changes `routing` on selected connector:

1. Preserve existing `waypoints` array.
2. Recompute **Path_Geometry** with new router.
3. Emit `connector:routingChanged`.
4. If orthogonal/bezier produces degenerate path, keep waypoints but may insert auto midpoint (logged in dev only).

#### Arrow heads

```typescript
export type ArrowHeadKind = 'none' | 'triangle' | 'diamond' | 'circle';

export interface ArrowHeadParams {
  kind: ArrowHeadKind;
  tip: Point;
  tangent: Vector;
  strokeWidth: number;
  fill: string;
}
```

- **SVG**: `<marker>` defs per kind or inline path at endpoint.
- **Canvas 2D**: `drawArrowHead(ctx, params)` from `drwr-core` geometry helpers.
- JSON persists `arrowStart`, `arrowEnd` on common connector fields (adapter may mirror for type-specific extensions).

#### Connector labels

Placement: midpoint of path by arc length along samples; offset normal to tangent. Both renderers use `labelAtPathMidpoint(samples, label)`.

#### JSON adapter

Persists routing-specific fields if any beyond common record; at minimum round-trips `waypoints`, `routing`, arrows via common **Connector_Record** fields. Type payload empty object for `default` type unless extended.

### Canvas tools (registered by plugins)

| Tool id | Owner | Activates when |
|---------|-------|--------------|
| `select` | platform | default |
| `move-node` | shapes plugin | select mode, drag on node |
| `connect` | connectors plugin | user selects connect mode in UI |
| `waypoint-edit` | connectors plugin | connector selected |
| `rotation-handle` | shapes plugin | node selected |
| `resize-handle` | shapes plugin | node selected |

#### `ResizeHandleTool`

Registered as tool id `resize-handle`. Draws eight handles on the transformed bounding box (Requirement 15.1); hit-tests by handle **Scale_Axis**:

| Handle position | `Scale_Axis` | Mutates |
|-----------------|--------------|---------|
| East, West | `'width'` | `scaleX` only |
| North, South | `'height'` | `scaleY` only |
| Corners | `'both'` | uniform `scaleX` and `scaleY` (MVP) |

**Handle geometry:**

```typescript
const RESIZE_HANDLE_SIZE = 8; // world units, hit radius

function resizeHandlePositions(node: NodeRecord): ReadonlyArray<{
  axis: ScaleAxis;
  point: Point;
}> {
  const corners = getTransformedCorners(node);
  // derive edge midpoints and corners from transformed corners
  // ...
}
```

**Interaction flow:**

1. **Pointer down** on handle → capture, **Gesture_Session** `begin('scaleNode', nodeId)`, store `startScaleX`, `startScaleY`, `axis`.
2. **Pointer move** → preview scale from pointer delta projected onto axis (width: horizontal delta / base width; height: vertical / base height; both: uniform from diagonal).
3. **Pointer up** → `SetNodeScaleCommand` with net scale — single history entry (Requirement 15.5).
4. While active, block move/pan/rotation tools (Requirement 15.6).

Properties panel scale fields dispatch the same commands without gesture session.

#### `ConnectionTool`

1. Pointer down on port hit target (magnet radius 12 world units) → start drag, store source **Endpoint_Ref**.
2. Move: highlight nearest valid target port within magnet radius.
3. Pointer up on valid target → `CreateConnectorCommand` with default routing `straight`, empty waypoints.
4. Cancel if release off port.

Port hit testing uses world positions from **Node_Registry** + rotation.

#### `WaypointTool`

- Shows handles at each waypoint for `bezier` and `orthogonal` (and `straight` when waypoints exist).
- Double-click segment: project pointer onto nearest segment in world space → insert waypoint → `connector:waypoint:added`.
- Drag handle: update waypoint; orthogonal constraint on drag (Requirement 7.5).
- Delete: Delete/Backspace when handle focused → `connector:waypoint:removed`.

#### `RotationHandleTool`

Registered by **Basic_Shapes_Plugin** as tool id `rotation-handle`. Works alongside platform `select` tool: when exactly one node is selected, the tool draws and hit-tests the handle (Requirement 13.5–13.7, 13.13).

**Handle geometry** (world space):

```typescript
const ROTATION_HANDLE_OFFSET = 24; // world units above oriented top edge
const ROTATION_HANDLE_RADIUS = 8;  // hit target radius

function rotationHandlePosition(node: NodeRecord): Point {
  const topLocal = { x: node.bounds.width / 2, y: -ROTATION_HANDLE_OFFSET };
  return mapLocalToWorld(topLocal, node);
}

function pointerAngleDeg(pointer: Point, center: Point): number {
  const rad = Math.atan2(pointer.y - center.y, pointer.x - center.x);
  return normalizeAngle(rad * (180 / Math.PI) + 90); // 0° = "up" aligned with unrotated top
}
```

Visual: small arc or circle above the oriented top edge (drawn in selection overlay pass on both backends); not part of plugin shape geometry.

**Interaction flow:**

1. **Pointer down** on handle (distance ≤ `ROTATION_HANDLE_RADIUS` to handle position) → `pointer.capture`, start **Gesture_Session**, store `startRotation` and optional `startAngle`.
2. **Pointer move** → preview rotation: `newRotation = pointerAngleDeg(pointer, center)` (continuous, no snap during drag); update node in preview layer or transient store field without history.
3. **Pointer up** → `RotateNodeByCommand` with `deltaDeg = normalizeAngle(newRotation - startRotation)` wrapped to shortest path, or `SetNodeRotationCommand` with absolute `newRotation` — single history entry (Requirement 13.6).
4. While handle drag active, tool returns `handled: true` so **MoveNodeTool** and viewport pan do not receive events (Requirement 13.7).

**CW/CCW rotation commands** remain in core/plugins for programmatic use; panel buttons were removed (**shape-transform-refinements** Requirement 9). Handle drag dispatches `RotateNodeByCommand` on gesture end.

### `apps/drwr` SPA layout

| Region | Component | Data source |
|--------|-----------|-------------|
| Left | `ShapeToolbar` | `NodeRegistry.getPaletteItems()` |
| Center | `DiagramHost` | engine + active backend |
| Right | `PropertiesPanel` | selection + hooks |
| Top (optional) | `TopBar` | doc name, **UndoRedoButtons**, zoom %, grid unit, backend toggle |

**Canvas clip (Requirements 11.9–11.10):** The drawing surface (`.diagram-host-inner`) uses `position: relative; overflow: hidden` so SVG/Canvas paint cannot spill into side chrome. **Svg_Surface** also sets `overflow: hidden` on the root `<svg>` (SVG overflow defaults to visible). **Shape_Toolbar** and **Properties_Panel** use an opaque `background: var(--color-bg)`. Canvas-owned DOM overlays (label editor, code-block surfaces, floating format/align toolbars) portal into `.diagram-host-inner` with host-local `position: absolute` coordinates so they share the same clip; intentional UI chrome that must float over panels (e.g. context menus, export menus) stays outside the host and uses viewport-fixed positioning.

Startup:

```typescript
engine.pluginHost.load(basicShapesPlugin);
engine.pluginHost.load(connectorsPlugin);
```

#### `ShapeToolbar` drag-and-drop

- HTML5 DnD with `dataTransfer` carrying `typeId`.
- Drop on diagram host → convert client coords → world → `CreateNodeCommand` at **Snap_Point**.
- `createCreateNodeCommand` sizes the new node to its **Default_Node_Size** before snapping: `scaleToMajorGrid(template.bounds, gridUnit)` scales the type template so `max(width, height)` equals `MAJOR_GRID_INTERVAL × gridUnit` (one **Major_Grid**), then `snapRectDimensions` rounds both axes to **Grid_Unit** multiples so all four bounding-box corners can land on grid lines. The AABB origin is then snapped to the grid (Requirements 2.3, 2.7–2.8).

#### `PropertiesPanel`

Sections by selection:

| Selection | Fields |
|-----------|--------|
| Node | fill, stroke, fillOpacity, strokeOpacity, strokeWidth, dash, cornerRadius (rectangle only), label, label alignment grid (when label text non-empty) |
| Connector | stroke, width, dash, opacity, routing select, arrowStart/End, label |
| None | empty state |

Rotation, scale, and z-order are edited on-canvas (**Rotation_Handle**, **Resize_Handle**) or via **Context_Menu**, not in the panel (**shape-transform-refinements** Requirements 1 and 9).

All changes dispatch commands through `engine.execute()`.

#### `UndoRedoControls` and undo/redo UX (Requirement 14)

Diagram MVP owns keyboard shortcuts and optional toolbar buttons; platform owns **Command_History** and `history:changed` (see [`../drwr-platform/design.md`](../drwr-platform/design.md) — **CommandHistory**, **GestureSession**). All undoable edits from tools and **Properties_Panel** already flow through `engine.execute()`; undo/redo UX only invokes `engine.undo()` / `engine.redo()` and reflects availability from **History_State**.

##### `useHistoryState` hook (`packages/drwr-react`)

File: `packages/drwr-react/src/hooks/useHistoryState.ts`

Subscribes to `history:changed` on the engine's **Diagram_Event_Bus** and returns current undo/redo availability. Does not call `canUndo()` / `canRedo()` on every render — bus emissions drive updates (Requirement 14.4).

```typescript
export interface HistoryState {
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

/**
 * Returns HistoryState for the DiagramEngine from EngineProvider context.
 * Re-renders when history:changed fires (payload includes canUndo, canRedo, pastCount).
 */
export function useHistoryState(): HistoryState;
```

**Implementation sketch:**

```typescript
export function useHistoryState(): HistoryState {
  const engine = useDiagramEngine();
  const [state, setState] = useState<HistoryState>(() => ({
    canUndo: engine.canUndo(),
    canRedo: engine.canRedo(),
  }));

  useEffect(() => {
    return engine.eventBus.subscribe('history:changed', (payload) => {
      setState({ canUndo: payload.canUndo, canRedo: payload.canRedo });
    });
  }, [engine]);

  return state;
}
```

Initial state reads engine synchronously so the first paint matches stack state before any subscription fires. `pastCount` is available on the bus payload for future UI (e.g. debug toolbar) but is **not** part of the hook return shape for MVP.

**Related exports** (platform `drwr-react` table): `useDiagramEngine`, `EngineProvider` — **Undo_Redo_Controls** and tests use both.

##### Keyboard shortcut map

File: `apps/drwr/src/shortcuts/useDiagramKeyboardShortcuts.ts`

Global capture on the SPA while focus is not inside a text-editing control. Uses `navigator.platform` / `matchMedia` or a small `isMacOS()` helper for meta-key selection (Requirement 14.1–14.2).

| Action | Windows / Linux | macOS | Engine call | Guard |
|--------|-----------------|-------|-------------|-------|
| Undo | `Ctrl+Z` | `Cmd+Z` | `engine.undo()` | `canUndo()` |
| Redo (primary) | `Ctrl+Shift+Z` | `Cmd+Shift+Z` | `engine.redo()` | `canRedo()` |
| Redo (alternate) | `Ctrl+Y` | `Cmd+Y` | `engine.redo()` | `canRedo()` |

```typescript
export interface DiagramKeyboardShortcutsOptions {
  /** Root element to attach listener; default `window`. */
  readonly target?: EventTarget;
  /** When true, shortcuts are ignored (e.g. modal open). */
  readonly disabled?: boolean;
}

export function useDiagramKeyboardShortcuts(
  engine: DiagramEngine,
  options?: DiagramKeyboardShortcutsOptions,
): void;
```

**Focus scope rules:**

1. **Active when:** listener attached to `window` (or diagram app root); user is editing the diagram or chrome outside native text inputs.
2. **Inactive when:** `event.target` is `<input>`, `<textarea>`, `<select>`, or `contenteditable="true"` — browser default undo in those fields must not call diagram undo (check `target` in handler).
3. **Inactive when:** `options.disabled === true`.
4. **Prevent default:** call `event.preventDefault()` only when the engine actually performs undo/redo (guard passed); otherwise allow browser behavior in non-diagram contexts.
5. Shortcuts do **not** require diagram canvas focus specifically; they apply editor-wide except text fields (Requirement 14.1–14.2).

```typescript
function handleKeyDown(e: KeyboardEvent) {
  if (isTextInput(e.target)) return;
  const mod = isMacOS() ? e.metaKey : e.ctrlKey;
  if (!mod) return;

  if (e.key === 'z' || e.key === 'Z') {
    if (e.shiftKey) {
      if (engine.canRedo()) { e.preventDefault(); engine.redo(); }
    } else {
      if (engine.canUndo()) { e.preventDefault(); engine.undo(); }
    }
  } else if (e.key === 'y' || e.key === 'Y') {
    if (!e.shiftKey && engine.canRedo()) { e.preventDefault(); engine.redo(); }
  }
}
```

Mount `useDiagramKeyboardShortcuts(engine)` once in the app root layout (e.g. `App.tsx` or `EditorLayout.tsx`) alongside `EngineProvider`.

##### Toolbar placement and `UndoRedoButtons`

Optional **Undo_Redo_Controls** live in the **TopBar** region (left cluster, before document name) so they remain visible without competing with **Shape_Toolbar** palette width (Requirement 14.3).

```
┌─────────────────────────────────────────────────────────────────┐
│ [Undo][Redo]  Document name   Zoom  Grid  Backend   ...        │  ← TopBar
├──────────┬──────────────────────────────────────┬───────────────┤
│ Shape    │           DiagramHost                │ Properties    │
│ Toolbar  │                                      │ Panel         │
└──────────┴──────────────────────────────────────┴───────────────┘
```

Component: `apps/drwr/src/components/UndoRedoButtons.tsx`

```tsx
export function UndoRedoButtons(): JSX.Element {
  const engine = useDiagramEngine();
  const { canUndo, canRedo } = useHistoryState();

  return (
    <div className="undo-redo-controls" role="group" aria-label="Undo and redo">
      <button type="button" aria-label="Undo" disabled={!canUndo} onClick={() => engine.undo()}>
        Undo
      </button>
      <button type="button" aria-label="Redo" disabled={!canRedo} onClick={() => engine.redo()}>
        Redo
      </button>
    </div>
  );
}
```

**Disabled-state wiring:** `disabled={!canUndo}` / `disabled={!canRedo}` track **History_State** from `useHistoryState`; no separate polling. Buttons call the same `engine.undo()` / `engine.redo()` as keyboard shortcuts. Icons/labels are implementation detail; MVP may use text labels "Undo" / "Redo".

**Accessibility:** `aria-label` on each button; `disabled` when action unavailable; `role="group"` on container.

##### Undo/redo coverage (diagram commands)

Undo and redo SHALL correctly reverse and re-apply all commands listed in **Engine commands (diagram MVP)** (Requirement 14.5). Gesture-coalesced operations (`moveNode`, `waypointMove`, rotation handle, resize handle) produce one stack entry per completed gesture per platform **Gesture_Session** rules.

| User action | Command kind | Coalesced |
|-------------|--------------|-----------|
| Toolbar drop | `addNode` | no |
| Delete node | `removeNode` (composite) | no |
| Node drag | `moveNode` | yes |
| Style / z-order / label | `styleNode`, `zIndexNode`, `setLabel` | no |
| Connect | `addConnector` | no |
| Routing / arrows / connector style | `routingChange`, etc. | no |
| Waypoint add / drag / delete | `waypoint*` | drag yes |
| Rotation panel / handle | `rotateNode` | handle yes |
| Resize panel / handle | `scaleNode` | handle yes |

##### Integration with save/reload (Requirement 11.5–11.6)

Auto-save persists current **Document_Store** state; undo after save means the next debounced save writes the reverted document. **Command_History** is cleared on `document:loaded` — reload does not restore undo stacks. Integration tests cover create → style → connect → undo → save → reload.

##### Undo/redo UX sequence

```mermaid
sequenceDiagram
  participant User
  participant KB as KeyboardShortcuts
  participant TB as UndoRedoButtons
  participant Hook as useHistoryState
  participant Eng as DiagramEngine
  participant Hist as CommandHistory
  participant Bus as DiagramEventBus

  User->>KB: Ctrl+Z
  KB->>Eng: undo() if canUndo()
  Eng->>Hist: pop past, revert, push future
  Eng->>Bus: emit node:* / connector:*
  Eng->>Bus: emit history:changed
  Bus->>Hook: update canUndo, canRedo
  Hook->>TB: re-render disabled states
  User->>TB: click Redo
  TB->>Eng: redo() if canRedo()
  Note over Eng,Bus: symmetric forward path
```

### Connector path invalidation on node transform

**Connectors_Plugin** does not subscribe to events directly; **Diagram_Engine** owns invalidation (Requirements 13.10, 15.8). Module: `packages/drwr-core/src/engine/connectorPathInvalidator.ts` (or diagram plugin hook registered at install).

```typescript
export interface ConnectorPathInvalidator {
  /** Return connector ids attached to nodeId (source or target). */
  findAttachedConnectors(doc: DiagramDocument, nodeId: NodeId): readonly ConnectorId[];

  /** Recompute cached path geometry for affected connectors; preserve waypoints. */
  invalidateForNode(engine: DiagramEngine, nodeId: NodeId): void;
}
```

**Trigger:** after `node:rotated`, `node:scaled`, or `node:moved`, engine calls `invalidateForNode(nodeId)`.

**Waypoint preservation policy** (same as move):

1. Do **not** mutate `connector.waypoints` array on transform.
2. Re-resolve `sourcePort` / `targetPort` world positions via `resolvePortWorld` (full rotate + scale transform).
3. Call `ConnectorRegistry.computePath` with updated **Routing_Context** (transformed tangents included).
4. Cache **Path_Geometry** on engine or request redraw; emit no separate connector event unless path shape materially changes (optional `connector:routingChanged` is **not** emitted for pure transform — only scene redraw).

Orthogonal routing: existing waypoints stay fixed in world space; only endpoint segments reattach to transformed ports. Bezier: control points re-derived from transformed port tangents; interior waypoint knots unchanged.

```typescript
function buildRoutingContext(
  doc: DiagramDocument,
  connector: ConnectorRecord,
  nodeRegistry: NodeRegistry,
): RoutingContext {
  const sourceNode = doc.nodes.find(n => n.id === connector.source.nodeId)!;
  const targetNode = doc.nodes.find(n => n.id === connector.target.nodeId)!;
  const sourceDef = nodeRegistry.getPorts(sourceNode);
  const targetDef = nodeRegistry.getPorts(targetNode);
  const sourcePort = sourceDef.find(p => p.portId === connector.source.portId)!;
  const targetPort = targetDef.find(p => p.portId === connector.target.portId)!;
  return {
    connector,
    sourcePort: portWorldPosition(sourceNode, sourcePort),
    targetPort: portWorldPosition(targetNode, targetPort),
    sourceTangent: portWorldTangent(sourceNode, sourcePort),
    targetTangent: portWorldTangent(targetNode, targetPort),
  };
}
```

Connectors themselves have **no** `rotation` field (Requirement 13.9).

### Engine commands (diagram MVP)

| Command | Undoable | Event(s) |
|---------|----------|----------|
| `CreateNodeCommand` | yes | `node:added` |
| `DeleteNodeCommand` | yes | `node:removed` |
| `MoveNodeCommand` | yes | `node:moved` → connector invalidation |
| `SetNodeRotationCommand` | yes | `node:rotated` → connector invalidation |
| `RotateNodeByCommand` | yes | `node:rotated` → connector invalidation |
| `SetNodeScaleCommand` | yes | `node:scaled` → connector invalidation |
| `ScaleNodeByCommand` | yes | `node:scaled` → connector invalidation |
| `UpdateNodeStyleCommand` | yes | `node:styled` |
| `UpdateNodeZIndexCommand` | yes | `node:zChanged` |
| `UpdateNodeLabelCommand` | yes | (re-render; optional `node:styled` or dedicated) |
| `CreateConnectorCommand` | yes | `connector:added` |
| `DeleteConnectorCommand` | yes | `connector:removed` |
| `UpdateConnectorRoutingCommand` | yes | `connector:routingChanged` |
| `UpdateConnectorStyleCommand` | yes | connector style event |
| `Add/Move/RemoveWaypointCommand` | yes | `connector:waypoint:*` |
| `UpdateConnectorArrowsCommand` | yes | re-render |
| `UpdateConnectorLabelCommand` | yes | re-render |

On `node:moved`, `node:rotated`, or `node:scaled`, **ConnectorPathInvalidator** recomputes paths for attached connectors (preserve waypoints; update endpoint positions and tangents from transformed ports) — Requirements 13.9–13.10, 15.8.

#### Properties panel transform controls

When a node is selected (Requirements 4.8–4.12, 13.1, 15):

| Control | Dispatches | Notes |
|---------|------------|-------|
| Angle `<input type="number">` | `SetNodeRotationCommand` on blur/Enter | Display/edit `[0, 360)`; normalize on commit |
| **Rotate CW** | `RotateNodeByCommand(+rotationStepDeg)` | Default step 15° |
| **Rotate CCW** | `RotateNodeByCommand(-rotationStepDeg)` | |
| Scale X / width `<input>` | `SetNodeScaleCommand` (axis `'width'`) | Updates `scaleX` only |
| Scale Y / height `<input>` | `SetNodeScaleCommand` (axis `'height'`) | Updates `scaleY` only |
| Both scale fields | `SetNodeScaleCommand` (axis `'both'`) | May edit both factors; optional uniform lock for MVP |

Panel reads current angle and scale from selected **Node_Record** via hooks; does not compute geometry locally.

### Z-order commands

`BringForwardCommand` / `SendBackwardCommand`: swap or increment relative to nearest neighbor z-index; maintain total ordering without gaps required.

Draw pass sorts nodes by `zIndex` ascending; connectors after nodes (platform default).

## Data Contracts

### Shape JSON payloads (adapter-owned)

```typescript
// square | rectangle
interface RectPayload {
  width: number;
  height: number;
  cornerRadius?: number;
}

// diamond
interface DiamondPayload {
  width: number;
  height: number;
}

// circle
interface CirclePayload {
  rx: number;
  ry: number;
}

// cylinder
interface CylinderPayload {
  width: number;
  height: number;
}
```

Rotation and scale are **not** in payload (Requirements 1.12, 1.13); both persist via common **Node_Record** fields.

### Connector record (common fields)

Already defined in platform design; diagram MVP uses:

```typescript
{
  id, type: 'default',
  source: { nodeId, portId },
  target: { nodeId, portId },
  routing: 'straight' | 'bezier' | 'orthogonal',
  waypoints: Point[],
  style: ConnectorStyle,
  arrowStart: ArrowHeadKind,
  arrowEnd: ArrowHeadKind,
  label?: DiagramLabel
}
```

### `PathGeometry`

```typescript
export interface PathGeometry {
  kind: 'polyline' | 'bezier';
  points?: readonly Point[];
  segments?: readonly CubicSegment[];
  samples: readonly Point[];
}

export interface CubicSegment {
  p0: Point;
  c1: Point;
  c2: Point;
  p1: Point;
}
```

**Hit_Tester** uses `samples` with stroke tolerance (default half of connector `strokeWidth` + 4 world units).

### Configuration constants (`apps/drwr` or plugin config)

```typescript
export const DIAGRAM_MVP_CONFIG = {
  defaultConnectorRouting: 'straight' as ConnectorRouting,
  rotationStepDeg: 15,
  portMagnetRadius: 12,
  renderParityTolerance: 0.5,
};
```

### Port highlight (open question 3)

During **ConnectionTool** drag, valid target ports render as filled circles (radius 6 world units) in accent color on both backends.

## Correctness properties

### Property 1: Shape triad completeness

*For all* eight **Basic_Shapes_Plugin** types, registration includes svg, canvas2d, and json adapters accepted by **Plugin_Host**.

**Validates: Requirements 1.1, 1.2**

### Property 2: Toolbar drop snap

*For any* palette drop inside diagram bounds with **Snap_Enabled** true, the created node's **Transform_Overlay_Rect** has all four corners on grid intersections (`isRectCornerSnappedToGrid`).

**Validates: Requirements 2.3, 2.7, 2.8, 2.9**

### Property 3: Move snap parity

*For any* node drag sequence with **Snap_Enabled** true and grid-aligned width/height, final bounds match on SVG and Canvas backends and all four **Transform_Overlay_Rect** corners lie on grid intersections.

**Validates: Requirements 3.3, 3.5, 2.8**

### Property 4: Routing path correctness

*For any* connector with known port positions:

- **Straight**: samples lie on polyline through source, waypoints, target.
- **Bezier**: samples approximate cubic chain within tolerance.
- **Orthogonal**: consecutive sample segments are axis-aligned.

**Validates: Requirements 6.3, 6.4, 6.5**

### Property 5: Waypoint edit lifecycle

*For any* bezier/orthogonal connector, add → move → delete waypoint updates `waypoints` array and **Path_Geometry** consistently on both backends.

**Validates: Requirements 7.1–7.6**

### Property 6: Orthogonal drag constraint

*For any* orthogonal waypoint drag, adjacent segments remain horizontal or vertical.

**Validates: Requirement 7.5**

### Property 7: Rotation port follow

*For any* node rotation, attached connector path start/end samples equal world **Anchor_Port** positions at the new angle; port tangents used by bezier routing rotate with node orientation.

**Validates: Requirements 1.13, 13.9, 13.10**

### Property 7a: Waypoint preservation on rotate

*For any* connector with non-empty `waypoints`, rotating an attached node leaves the `waypoints` array unchanged while recomputing **Path_Geometry** through those waypoints.

**Validates: Requirements 13.10**

### Property 7b: Rotation handle single history entry

*For any* rotation handle drag session, exactly one `RotateNodeByCommand` or `SetNodeRotationCommand` is pushed on pointer up; zero entries if net delta is 0.

**Validates: Requirements 13.6, 13.7**

### Property 8: Render parity

*For any* representative **Diagram_Document** fixture (including rotated nodes and connectors), SVG and Canvas 2D produce equivalent bounds, rotated corners, and path samples within `renderParityTolerance`.

**Validates: Requirements 12.1–12.4, 12.6**

### Property 9: Persistence after undo

*For any* create → style → rotate → connect → undo → save → reload flow, restored document matches post-undo state including rotation and connector geometry.

**Validates: Requirements 11.5, 11.6, 13.11**

### Property 10: Undo/redo coverage

*For any* listed undoable command type in **Engine commands (diagram MVP)**, undo then redo restores **Diagram_Document** equality for affected fields.

**Validates: Requirements 14.5**

### Property 10a: Keyboard shortcut dispatch

*For any* simulated `Ctrl+Z` / `Cmd+Z` when `canUndo` is true, **Diagram_Engine** `undo()` is invoked exactly once; when `canUndo` is false, it is not invoked. Symmetric for redo shortcuts.

**Validates: Requirements 14.1, 14.2**

### Property 10b: Hook and button disabled state

*For any* `history:changed` emission, `useHistoryState()` return values match payload `canUndo` / `canRedo`, and **Undo_Redo_Controls** button `disabled` attributes match.

**Validates: Requirements 14.3, 14.4, 14.6**

### Property 10c: Text input focus exemption

*For any* keydown with target inside a text `<input>`, diagram undo shortcuts do not call `engine.undo()` or `engine.redo()`.

**Validates: Requirements 14.1** (focus scope)

### Property 11: JSON round-trip per type

*For each* shape type and connector configuration (routing, waypoints, arrows, labels, rotation), serialize → deserialize yields deep equal **Diagram_Document**.

**Validates: Requirements 1.10, 12.5, 8.6, 9.5**

## Error handling

| Category | Behavior |
|----------|----------|
| Drop outside canvas | No-op; no command |
| Connect release on invalid target | Cancel; no connector created |
| Connect same port (identical Endpoint_Ref) | Reject; no connector created |
| Connect same node, different ports | Allowed (self-loop between distinct ports) |
| Missing port on node delete | Cascade delete connectors or block delete — **Decision:** deleting a node removes attached connectors via compound command |
| Invalid rotation input | Normalize to `[0, 360)` on commit; panel shows normalized value |
| Empty label | Store `undefined`; skip draw |
| Routing switch with incompatible waypoints | Keep waypoints; path may self-intersect — user may edit waypoints |

## Testing strategy

### `plugin-shapes-basic`

- JSON round-trip per type.
- SVG snapshot strings non-empty per type.
- Canvas mock: expected draw call sequence.
- Rotation and scale parity vs SVG **NodeShapeGroup** transform matrices.
- `portWorldPosition` / `portWorldTangent` after rotation and scale at representative factors.
- `resolvePortWorld` matches `mapLocalToWorld` expectations.

### `plugin-connectors`

- Unit: `straightPath`, `bezierPath`, `orthogonalPath` with fixture ports/waypoints.
- **Rotated port fixtures**: routing context built from nodes at 45°/90°; path endpoints match `portWorldPosition`.
- **ConnectorPathInvalidator**: rotate or scale node → attached connector path endpoints update; waypoints array unchanged.
- Arrow head geometry at known tangent (including rotated source tangent).
- JSON round-trip with arrows, waypoints, routing modes.
- Hit test along samples.

### Tools

- **ConnectionTool**: port magnet uses rotated world port positions.
- **WaypointTool**: insert on double-click, orthogonal constraint.
- **RotationHandleTool**: handle hit test at oriented position; pointer capture blocks move; single history entry on release.
- **ResizeHandleTool**: width/height/corner handles; axis-aware scale preview; single `scaleNode` history entry on release; **Base_Bounds** unchanged.

### `apps/drwr` (Vitest + Testing Library)

- Toolbar drop creates node.
- Properties panel dispatches style update and **SetNodeRotationCommand** / **RotateNodeByCommand** from angle input and CW/CCW buttons.
- Backend toggle re-renders.
- **`useHistoryState`**: after `history:changed` mock emit, hook returns updated `canUndo` / `canRedo`.
- **Keyboard shortcuts**: `Ctrl+Z` / `Meta+Z` calls `undo` spy when `canUndo`; no call when disabled; `Ctrl+Shift+Z` / `Ctrl+Y` redo variants.
- **UndoRedoButtons**: disabled when hook reports false; click invokes `engine.undo` / `engine.redo`.
- **Text input focus**: undo shortcut ignored when properties panel label field focused.
- Integration: create → style → connect → undo → save (mock IDB) → reload with rotation and connector paths intact.

### Parity harness (`packages/drwr-core` test utils or diagram plugin tests)

Shared fixture documents compared for SVG vs Canvas sample points and node corner positions.

### `packages/drwr-react`

- **`useHistoryState`**: subscribes to `history:changed`; initial state matches `engine.canUndo()` / `canRedo()`; updates on bus event.

### Manual checklist (pre-merge)

- [ ] All five shapes on both backends
- [ ] Connect with each routing mode
- [ ] Waypoint add/move/delete on bezier and orthogonal
- [ ] Rotation via handle, buttons, numeric input; resize via handles and scale fields; connectors follow
- [ ] Undo/redo via keyboard and top-bar buttons; disabled states track history
- [ ] z-order and hit test on overlap

## Stale task note

No `tasks.md` exists yet for this spec. Generate `tasks.md` only after this design is human-accepted.

## Cross-spec dependency

All implementation tasks SHALL declare:

`_Depends on: drwr-platform tasks.md — all tasks complete_`
