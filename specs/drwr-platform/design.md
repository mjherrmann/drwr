# Design Document: drwr Platform

> Status: Accepted

## Overview

The **drwr-platform** spec delivers the TypeScript monorepo foundation for drwr: a single **pure TypeScript core** (`drwr-core`) containing the engine, plugin host, document model with undo/redo, render backends (SVG, Canvas 2D, JSON), viewport with grid and snap, hit testing, and IndexedDB persistence — plus thin **React bindings** (`drwr-react`) and the SPA shell (`apps/drwr`). The SPA mounts an empty diagram area with grid, pan, zoom, and optional render-backend toggle — without shape or connector plugins.

This design covers Requirements 1–11 in [`requirements.md`](requirements.md). Shape and connector plugins belong to the follow-on **drwr-diagram-mvp** spec.

## Key design decisions

- **Library-first monorepo** — Diagram logic lives in `packages/drwr-core`; React bindings in `packages/drwr-react`; `apps/drwr` is a thin composition layer (Requirement 1).
- **Single core package** — **Diagram_Engine**, viewport, render backends, and persistence are **modules inside `drwr-core`**, not separate publishable packages. Internal folders (`src/engine/`, `src/viewport/`, `src/render/`, `src/persistence/`) replace the former `drwr-viewport`, `drwr-render`, and `drwr-persistence` packages.
- **Core / UI boundary** — `drwr-core` is **pure TypeScript** with **no React dependency**. Browser APIs (DOM, Canvas 2D, IndexedDB) are allowed; JSX/TSX and hooks live only in `drwr-react` and `apps/drwr`. Plugins and tests import `drwr-core` directly without pulling in React.
- **Document_Store as single source of truth** — Both visual backends read the same in-memory scene graph; switching **Render_Backend_Kind** does not mutate document content (Requirements 2, 10).
- **Triad renderer contract** — Every registered node/connector type must supply **svg**, **canvas2d**, and **json** adapters; **Plugin_Host** rejects partial registrations at install time (Requirements 3, 10).
- **Command-based mutations with undo/redo** — All undoable changes flow through **Execution_Command** and **Command_History**; viewport, selection, and render-backend changes are excluded (Requirement 11).
- **Gesture coalescing** — Pointer drags commit one history entry on release via **Gesture_Session** (Requirement 11.5).
- **Backend-agnostic interaction** — **Hit_Tester** and **Viewport_Controller** use plugin geometry and shared math, not DOM or pixel reads (Requirements 5, 7, 10).
- **JSON composition for persistence** — Common fields are engine-owned; type-specific payloads are adapter-owned slices merged at serialize/deserialize (Requirements 2, 8).
- **Named exports only** — No default exports in `packages/` source (Requirement 1.6).
- **Bounds-center pivot** — **Node_Rotation** and **Node_Scale** apply around the center of **Base_Bounds**; `bounds.width`/`height` are intrinsic template size at scale `1` and are not mutated by resize (Requirements 2.6–2.10, 7.8).
- **Resize as transform scale** — Resize updates `scaleX`/`scaleY` on **Node_Record**; three **Scale_Axis** modes (`width`, `height`, `both`) govern which factors change during a resize gesture (Requirements 2.9, 4.8).
- **Node_Shape_Group rendering** — Each node renders as nested SVG `<g>` groups or an equivalent Canvas 2D context stack; plugins draw in local space via `drawLocal` without per-path transforms (Requirement 10.5).
- **Shared transform math in core** — `normalizeAngle`, `rotatePoint`, `scalePoint`, transform helpers, and **NodeShapeGroup** live in `drwr-core/src/geometry/` and `src/render/` and are consumed by render surfaces and **Hit_Tester** (Requirement 7.9).
- **Hybrid command typing** — **Execution_Command** uses generic interfaces (`ExecutionCommand<K>`, `CommandPayloadMap`) with concrete command **classes** extending `BaseCommand<K>`; **CommandHistory** and **GestureSession** are classes implementing generic interfaces (Requirement 11).

## Architecture

### Layer diagram

The platform stacks a React SPA and thin React bindings on top of one **pure TypeScript core** package. Engine, viewport, render, and persistence are internal core modules — not separate packages.

```mermaid
flowchart TB
  subgraph app ["apps/drwr (React UI)"]
    SPA[SPA shell and diagram chrome]
  end

  subgraph react ["packages/drwr-react (React bindings)"]
    EngineCtx[EngineProvider]
    Host[DiagramHost]
    Hooks[Selection / Viewport / Grid / Backend / History hooks]
  end

  subgraph core ["packages/drwr-core (pure TS, no React)"]
    subgraph engineMod [engine]
      Engine[DiagramEngine]
      PluginHost[PluginHost]
      DocStore[DocumentStore]
      CmdHist[CommandHistory]
      EventBus[DiagramEventBus]
      NodeReg[NodeRegistry]
      ConnReg[ConnectorRegistry]
      ToolReg[ToolRegistry]
    end

    subgraph viewportMod [viewport]
      ViewportCtrl[ViewportController]
      Grid[GridRenderer]
      Interaction[InteractionController]
      HitTest[HitTester]
      Gesture[GestureSession]
    end

    subgraph renderMod [render]
      Backend[RenderBackend]
      SvgSurf[SvgSurface]
      CanvasSurf[Canvas2dSurface]
      Geo[Geometry helpers]
    end

    subgraph persistMod [persistence]
      IDB[IndexedDBRepository]
      Serde[DocumentSerializer]
    end
  end

  SPA --> EngineCtx
  SPA --> Host
  EngineCtx --> Engine
  Host --> Backend
  Host --> ViewportCtrl
  Host --> Grid
  Host --> Interaction
  Engine --> DocStore
  Engine --> CmdHist
  Engine --> EventBus
  Engine --> PluginHost
  Engine --> Serde
  PluginHost --> NodeReg
  PluginHost --> ConnReg
  PluginHost --> ToolReg
  Interaction --> ToolReg
  Interaction --> Gesture
  Interaction --> HitTest
  HitTest --> NodeReg
  HitTest --> ConnReg
  Backend --> SvgSurf
  Backend --> CanvasSurf
  SvgSurf --> NodeReg
  CanvasSurf --> NodeReg
  Serde --> IDB
  Geo --> HitTest
  Geo --> SvgSurf
  Geo --> CanvasSurf
```

### Core / UI dependency rule

| Layer | Package | May import | Must not import |
|-------|---------|------------|-----------------|
| UI shell | `apps/drwr` | `drwr-react`, `drwr-core` (types/commands only at boundaries), diagram plugins | — |
| React bindings | `drwr-react` | `drwr-core`, `react` | diagram plugins, `apps/drwr` |
| Core + plugins | `drwr-core`, `plugin-*` | browser APIs, each other via `drwr-core` public API | `react`, `drwr-react`, `apps/drwr` |

`drwr-core/package.json` lists **no** `react` or `react-dom` dependency. `DiagramHost` in `drwr-react` owns the glue that mounts a DOM container, constructs **Render_Backend** instances from core, and attaches **Interaction_Controller** pointer listeners.

### Render and persistence data flow

```mermaid
flowchart LR
  DocStore[DocumentStore] --> DrawPass[Scene draw pass]
  DrawPass --> SvgBackend[SvgSurface]
  DrawPass --> CanvasBackend[Canvas2dSurface]
  DocStore --> Serde[DocumentSerializer]
  Serde --> JsonDoc[DiagramDocument JSON]
  JsonDoc --> IDB[IndexedDB]
  IDB --> JsonDoc
  JsonDoc --> Serde
  Serde --> DocStore
```

### Command execution sequence

```mermaid
sequenceDiagram
  participant UI as InteractionController
  participant Eng as DiagramEngine
  participant Hist as CommandHistory
  participant Store as DocumentStore
  participant Bus as DiagramEventBus

  UI->>Eng: execute(command)
  Eng->>Hist: push(command)
  Eng->>Store: apply(command)
  Store->>Bus: emit(node:* / connector:*)
  Eng->>Bus: emit(history:changed)
  Note over UI,Bus: undo() reverses apply and re-emits same events
```

### Node rotation data flow

Rotation mutations originate from commands (diagram MVP dispatches them; platform owns the command types and store logic). Connectors are not rotated; downstream specs re-route when ports move.

```mermaid
flowchart TB
  subgraph callers [Callers]
    CmdRotate[RotateNodeCommand / SetNodeRotationCommand]
  end

  subgraph core ["packages/drwr-core"]
    Engine[DiagramEngine.execute]
    Store[DocumentStore.updateNode]
    Bus[DiagramEventBus node:rotated]
    Transform[NodeShapeGroup]
    Geo[geometry rotation helpers]
    HitTest[HitTester OBB]
  end

  CmdRotate --> Engine --> Store
  Store --> Bus
  Store --> Transform
  Geo --> Transform
  Geo --> HitTest
```

## Components and Interfaces

### Workspace layout (npm workspaces, root tooling)

| Package | Path | Responsibility |
|---------|------|----------------|
| `drwr-core` | `packages/drwr-core` | **All diagram engine logic** — engine, store, events, plugins, commands, viewport, render, persistence, geometry (pure TS, no React) |
| `drwr-react` | `packages/drwr-react` | Thin React bindings — `EngineProvider`, `DiagramHost`, hooks (`.tsx` allowed here) |
| `drwr` (app) | `apps/drwr` | Vite + React SPA shell and diagram chrome |
| `plugin-*` | `packages/plugin-*` | Diagram plugins (diagram MVP); depend on `drwr-core` only |

Shared dev tooling under `tools/` (base `tsconfig`, Vitest helpers). Each package exports via `index.ts` barrel with named exports only.

The repository uses **npm workspaces** (root `package.json` `workspaces: ["apps/*", "packages/*"]`); internal dependencies use the `*` specifier so npm links local packages. Cross-package `build`, `test`, and `typecheck` are run through the **`src-run`** task runner, which discovers the workspace graph, executes tasks in dependency order (with parallelism and caching), and is itself a dev dependency sourced from a private Bitbucket repo.

#### `drwr-core` internal module layout

Logic formerly split across `drwr-viewport`, `drwr-render`, and `drwr-persistence` lives as **folders inside one package**:

```
packages/drwr-core/
  src/
    index.ts                 # public barrel — engine, types, key helpers
    engine/                  # DiagramEngine, selection, debounced save
    store/                   # DocumentStore
    events/                  # DiagramEventBus
    plugins/                 # PluginHost, registries
    commands/                # ExecutionCommand implementations
    history/                 # CommandHistory, GestureSession types
    viewport/                # ViewportController, InteractionController, HitTester, GridRenderer
    render/                  # RenderBackend, SvgSurface, Canvas2dSurface
    geometry/                # rotation, snap, paths, rect helpers
    persistence/             # DocumentSerializer, IndexedDBRepository
```

Subpath exports (optional, for tree-shaking) mirror modules, e.g. `drwr-core/viewport`, `drwr-core/render` — but there is **one** `package.json` and **one** Vitest project for core unit tests.

### `packages/drwr-core`

Pure TypeScript. Usable from Node (tests), browser scripts, plugins, and `drwr-react` without importing React.

#### `DiagramEngine`

Orchestrates **Document_Store**, **Command_History**, **Plugin_Host**, selection state, active **Render_Backend_Kind**, and persistence debounce. Public surface:

```typescript
export interface DiagramEngine {
  readonly documentStore: DocumentStore;
  readonly eventBus: DiagramEventBus;
  readonly pluginHost: PluginHost;
  readonly commandHistory: CommandHistory;

  execute(command: ExecutionCommand): void;
  undo(): void;
  redo(): void;
  canUndo(): boolean;
  canRedo(): boolean;

  getSelection(): SelectionState;
  setSelection(selection: SelectionState): void;

  getRenderBackendKind(): RenderBackendKind;
  setRenderBackendKind(kind: RenderBackendKind): void;

  saveDocument(): Promise<void>;
  loadDocument(id: DocumentId): Promise<void>;
  listDocuments(): Promise<readonly DocumentMeta[]>;
}
```

Selection and render-backend changes do not call `execute()`.

#### `DocumentStore`

Immutable-style updates: each mutation returns a new document snapshot (or applies in-place with explicit `update` methods that emit events). Owns id generation via `createNodeId()` / `createConnectorId()`.

```typescript
export interface DocumentStore {
  getDocument(): Readonly<DiagramDocument>;
  replaceDocument(doc: DiagramDocument): void;

  addNode(node: NodeRecord): void;
  removeNode(id: NodeId): void;
  updateNode(id: NodeId, patch: Partial<NodeRecord>): void;

  addConnector(connector: ConnectorRecord): void;
  removeConnector(id: ConnectorId): void;
  updateConnector(id: ConnectorId, patch: Partial<ConnectorRecord>): void;

  updateViewport(viewport: ViewportState): void;
  updateGrid(grid: GridSettings): void;
}
```

Rotation is normalized to `[0, 360)` on persist (Requirement 2.8).

#### Node rotation commands

Platform ships rotation **Execution_Command** types in `packages/drwr-core/src/commands/rotation/`. Diagram MVP and viewport tools dispatch these through `DiagramEngine.execute()`; the engine does not expose imperative `rotateNode()` on the public API — rotation is always undoable via commands (Requirement 11).

```typescript
/** Set absolute rotation (properties panel numeric input). */
export interface SetNodeRotationCommand extends ExecutionCommand {
  readonly nodeId: NodeId;
  readonly previousRotation: number;
  readonly newRotation: number;
}

/** Add delta degrees (CW/CCW buttons, rotation handle on release). */
export interface RotateNodeByCommand extends ExecutionCommand {
  readonly nodeId: NodeId;
  readonly deltaDeg: number;
  readonly previousRotation: number;
  readonly newRotation: number;
}
```

Apply/revert behavior:

1. Read current node from **Document_Store**; capture `previousRotation`.
2. Compute target: `normalizeAngle(previousRotation + deltaDeg)` or `normalizeAngle(absoluteDeg)`.
3. If target equals current rotation, command is a no-op (not pushed to history).
4. `updateNode(id, { rotation: target })`.
5. Emit `node:rotated` with `{ nodeId, previousRotation, newRotation }` (Requirement 4.7).

**Document_Store** helper (internal, used by commands):

```typescript
function setNodeRotation(store: DocumentStore, nodeId: NodeId, degrees: number): void {
  store.updateNode(nodeId, { rotation: normalizeAngle(degrees) });
}
```

New nodes from `addNode` initialize `rotation: 0`, `scaleX: 1`, `scaleY: 1` (Requirement 2.7).

#### Node scale commands

Platform ships scale **Execution_Command** types in `packages/drwr-core/src/commands/scale/`. Resize is always undoable via commands; **Base_Bounds** dimensions are never mutated by scale commands (Requirement 2.9).

```typescript
export type ScaleAxis = 'width' | 'height' | 'both';

/** Set absolute scale factors (properties panel or gesture commit). */
export interface SetNodeScaleCommand extends ExecutionCommand<'scaleNode'> {
  readonly nodeId: NodeId;
  readonly previousScaleX: number;
  readonly previousScaleY: number;
  readonly newScaleX: number;
  readonly newScaleY: number;
  readonly axis?: ScaleAxis;
}

/** Multiply scale by delta factors (axis-aware resize handles). */
export interface ScaleNodeByCommand extends ExecutionCommand<'scaleNode'> {
  readonly nodeId: NodeId;
  readonly axis: ScaleAxis;
  readonly previousScaleX: number;
  readonly previousScaleY: number;
  readonly newScaleX: number;
  readonly newScaleY: number;
}
```

**Scale_Axis** apply policy:

| `axis` | `newScaleX` | `newScaleY` |
|--------|-------------|-------------|
| `'width'` | computed | unchanged (`previousScaleY`) |
| `'height'` | unchanged | computed |
| `'both'` | computed | computed (diagram MVP: uniform — same factor on both) |

Apply/revert behavior:

1. Capture `previousScaleX`, `previousScaleY`.
2. Compute targets per axis policy; clamp each to `[MIN_NODE_SCALE, MAX_NODE_SCALE]` (defaults `0.05`, `100`).
3. If both targets equal previous values, no-op (not pushed to history).
4. `updateNode(id, { scaleX, scaleY })` — **do not** patch `bounds.width`/`height`.
5. Emit `node:scaled` with `{ nodeId, previousScaleX, previousScaleY, newScaleX, newScaleY, axis? }` (Requirement 4.8).

**Document_Store** helper (internal):

```typescript
function setNodeScale(
  store: DocumentStore,
  nodeId: NodeId,
  scaleX: number,
  scaleY: number,
): void {
  store.updateNode(nodeId, {
    scaleX: clampScale(scaleX),
    scaleY: clampScale(scaleY),
  });
}
```

#### `CommandHistory`

File: `packages/drwr-core/src/history/CommandHistory.ts`

**Command_History** owns two stacks — `past[]` and `future[]` — of **Execution_Command** records. **Diagram_Engine** is the sole caller for `execute`, `undo`, `redo`, and `clear`; external code never mutates stacks directly (Requirement 11).

```typescript
export interface CommandHistoryOptions {
  readonly maxDepth?: number;
}

export interface ICommandHistory<TCommand extends ExecutionCommand = ExecutionCommand> {
  execute(command: TCommand): void;
  undo(): TCommand | null;
  redo(): TCommand | null;
  clear(): void;
  canUndo(): boolean;
  canRedo(): boolean;
  readonly pastCount: number;
}

export class CommandHistory implements ICommandHistory {
  private past: ExecutionCommand[] = [];
  private future: ExecutionCommand[] = [];
  constructor(private readonly options: CommandHistoryOptions = {}) {}
  // execute / undo / redo / clear
}
```

**CommandHistory** class owns stack mutation; **ICommandHistory** is the test/DI contract.

**Stack semantics:**

| Operation | `past[]` | `future[]` | Notes |
|-----------|----------|------------|-------|
| `execute(cmd)` | push `cmd` | clear | New forward work invalidates redo branch (Req 11.2) |
| `undo()` | pop → push to future | receive popped | No-op when `past` empty |
| `redo()` | receive popped from future | pop → push to past | No-op when `future` empty |
| `clear()` | empty | empty | Called on `document:loaded` (Req 11.6) |
| depth overflow | drop oldest | unchanged | After push when `past.length > maxDepth` (Req 11.7) |

**No-op suppression:** If `execute()` receives a command whose forward apply would leave **Document_Store** unchanged (e.g. move with zero delta, rotation to same angle), **Command_History** SHALL NOT push the entry. Commands implement `isNoOp(store)` or the engine compares pre/post snapshots for the affected fields.

**Event emission:** After every stack mutation that changes `canUndo` or `canRedo`, **Diagram_Engine** emits `history:changed` on **Diagram_Event_Bus** (Req 11.8). Undo/redo themselves also emit the same document events as forward apply (`node:moved`, etc.) so renderers stay unaware of history (Req 11.3–11.4).

```typescript
export type HistoryChangedPayload = {
  canUndo: boolean;
  canRedo: boolean;
  pastCount: number;
};
```

**Integration:** **Diagram_Engine** constructs **Command_History** at init, wires `loadDocument` to call `commandHistory.clear()` after `document:loaded`, and routes all undoable mutations through `engine.execute(command)` → `commandHistory.execute` → `command.apply(store)` → bus events.

#### `ExecutionCommand` interface

File: `packages/drwr-core/src/history/types.ts` (interfaces) and `ExecutionCommand.ts` (base class).

```typescript
export type CommandKind =
  | 'addNode'
  | 'removeNode'
  | 'moveNode'
  | 'rotateNode'
  | 'scaleNode'
  | 'styleNode'
  | 'styleConnector'
  | 'zIndexNode'
  | 'addConnector'
  | 'removeConnector'
  | 'routingChange'
  | 'waypointAdd'
  | 'waypointMove'
  | 'waypointRemove'
  | 'setLabel';

/** Forward + inverse payload shapes per kind — single source of truth for typing. */
export type CommandPayloadMap = {
  addNode: { forward: NodeRecord; inverse: NodeId };
  removeNode: { forward: NodeId; inverse: RemoveNodeSnapshot };
  moveNode: {
    forward: { nodeId: NodeId; newBounds: Rect };
    inverse: { nodeId: NodeId; previousBounds: Rect };
  };
  rotateNode: {
    forward: { nodeId: NodeId; newRotation: number };
    inverse: { nodeId: NodeId; previousRotation: number };
  };
  scaleNode: {
    forward: { nodeId: NodeId; newScaleX: number; newScaleY: number; axis?: ScaleAxis };
    inverse: { nodeId: NodeId; previousScaleX: number; previousScaleY: number };
  };
  // styleNode, styleConnector, zIndexNode, connector kinds, setLabel — same forward/inverse pattern
};

export interface ExecutionCommand<K extends CommandKind = CommandKind> {
  readonly kind: K;
  readonly label?: string;
  apply(store: DocumentStore): void;
  revert(store: DocumentStore): void;
  /** Type-safe merge: only accepts commands of the same kind K. */
  merge?(next: ExecutionCommand<K>): ExecutionCommand<K> | null;
  isNoOp?(store: DocumentStore): boolean;
}

export abstract class BaseCommand<K extends CommandKind> implements ExecutionCommand<K> {
  abstract readonly kind: K;
  abstract apply(store: DocumentStore): void;
  abstract revert(store: DocumentStore): void;
}
```

Concrete command **classes** extend `BaseCommand<K>` (e.g. `MoveNodeCommand extends BaseCommand<'moveNode'>`). Factory helpers may narrow return types at call sites.

Commands capture **minimal inverse state**, not full document snapshots. Each `apply` / `revert` pair updates **Document_Store** and relies on **Diagram_Engine** to emit the corresponding bus event after the store mutation (commands do not emit events directly — engine owns emission for consistent undo/redo paths).

#### ExecutionCommand catalog

Concrete classes live under `packages/drwr-core/src/commands/`. Diagram MVP adds diagram-specific commands; platform ships the framework plus rotation commands (see **Node rotation commands** above). The catalog below is the full contract both specs implement against.

##### `addNode` — `AddNodeCommand`

| Direction | Payload |
|-----------|---------|
| Forward | Full `NodeRecord` to insert |
| Inverse | `nodeId` (revert = `removeNode`) |

```typescript
export class AddNodeCommand extends BaseCommand<'addNode'> {
  readonly kind = 'addNode' as const;
  constructor(
    readonly node: NodeRecord,
    readonly label = 'Add node',
  ) {}
  apply(store) { store.addNode(this.node); }
  revert(store) { store.removeNode(this.node.id); }
}
```

##### `removeNode` — `RemoveNodeCommand` (composite)

Deleting a node removes attached connectors in one history entry (plan risk note).

| Direction | Payload |
|-----------|---------|
| Forward | `nodeId` |
| Inverse | Full removed `NodeRecord` + `readonly attachedConnectors: readonly ConnectorRecord[]` |

```typescript
export interface RemoveNodeSnapshot {
  readonly node: NodeRecord;
  readonly attachedConnectors: readonly ConnectorRecord[];
}

export class RemoveNodeCommand extends BaseCommand<'removeNode'> {
  readonly kind = 'removeNode' as const;
  constructor(
    readonly nodeId: NodeId,
    readonly snapshot: RemoveNodeSnapshot,
    readonly label = 'Delete node',
  ) {}
  apply(store) {
    for (const c of this.findAttached(store)) store.removeConnector(c.id);
    store.removeNode(this.nodeId);
  }
  revert(store) {
    store.addNode(this.snapshot.node);
    for (const c of this.snapshot.attachedConnectors) store.addConnector(c);
  }
}
```

Engine builds `snapshot` at execute time by reading node + connectors where `source.nodeId` or `target.nodeId` equals `nodeId`.

##### `moveNode` — `MoveNodeCommand`

| Direction | Payload |
|-----------|---------|
| Forward | `nodeId`, `newBounds: Rect` |
| Inverse | `nodeId`, `previousBounds: Rect` |

Typically committed once per **Gesture_Session** on pointer up with snap applied to `newBounds`. `merge` may combine consecutive `moveNode` commands for the same `nodeId` during an active session into one entry with updated `newBounds`.

```typescript
export class MoveNodeCommand extends BaseCommand<'moveNode'> {
  readonly kind = 'moveNode' as const;
  constructor(
    readonly nodeId: NodeId,
    readonly previousBounds: Rect,
    readonly newBounds: Rect,
    readonly label = 'Move node',
  ) {}
  merge(next) {
    if (next.kind !== 'moveNode' || next.nodeId !== this.nodeId) return null;
    return new MoveNodeCommand(this.nodeId, this.previousBounds, next.newBounds, this.label);
  }
  isNoOp(store) {
    return rectsEqual(this.previousBounds, this.newBounds);
  }
}
```

##### `rotateNode` — `SetNodeRotationCommand` / `RotateNodeByCommand`

| Direction | Payload |
|-----------|---------|
| Forward | `nodeId`, `newRotation` (normalized) |
| Inverse | `nodeId`, `previousRotation` |

See **Node rotation commands** for interface shapes. `RotateNodeByCommand` stores absolute `previousRotation` / `newRotation` after delta application. Rotation handle drag commits one command on gesture end.

##### `scaleNode` — `SetNodeScaleCommand` / `ScaleNodeByCommand`

| Direction | Payload |
|-----------|---------|
| Forward | `nodeId`, `newScaleX`, `newScaleY`, optional `axis` |
| Inverse | `nodeId`, `previousScaleX`, `previousScaleY` |

Resize-handle drag commits one `SetNodeScaleCommand` or `ScaleNodeByCommand` on gesture end with the active **Scale_Axis**. `merge` may combine consecutive `scaleNode` commands for the same `nodeId` and `axis` during an active session.

```typescript
export class SetNodeScaleCommand extends BaseCommand<'scaleNode'> {
  readonly kind = 'scaleNode' as const;
  merge(next) {
    if (next.kind !== 'scaleNode' || next.nodeId !== this.nodeId) return null;
    return new SetNodeScaleCommand(
      this.nodeId,
      this.previousScaleX,
      this.previousScaleY,
      next.newScaleX,
      next.newScaleY,
      next.axis,
    );
  }
  isNoOp() {
    return this.previousScaleX === this.newScaleX && this.previousScaleY === this.newScaleY;
  }
}
```

##### `styleNode` — `UpdateNodeStyleCommand`

| Direction | Payload |
|-----------|---------|
| Forward | `nodeId`, `patch: Partial<ShapeStyle>` |
| Inverse | `nodeId`, `previousStyle: ShapeStyle` (full slice replaced by patch keys) |

Apply merges `patch` into node style; revert restores `previousStyle` for affected keys only (or full style object for simplicity in MVP).

##### `styleConnector` — `UpdateConnectorStyleCommand`

Same pattern as `styleNode` with `ConnectorStyle` and `connectorId`.

##### `zIndexNode` — `UpdateNodeZIndexCommand`

| Direction | Payload |
|-----------|---------|
| Forward | `nodeId`, `newZIndex: number` |
| Inverse | `nodeId`, `previousZIndex: number` |

Diagram MVP may implement as `BringForwardCommand` / `SendBackwardCommand` that compute neighbor-aware `newZIndex` but still store previous/new pair.

##### `addConnector` — `AddConnectorCommand`

| Direction | Payload |
|-----------|---------|
| Forward | Full `ConnectorRecord` |
| Inverse | `connectorId` |

##### `removeConnector` — `RemoveConnectorCommand`

| Direction | Payload |
|-----------|---------|
| Forward | `connectorId` |
| Inverse | Full `ConnectorRecord` snapshot |

##### `routingChange` — `UpdateConnectorRoutingCommand`

| Direction | Payload |
|-----------|---------|
| Forward | `connectorId`, `newRouting`, `newWaypoints` (if recalculated) |
| Inverse | `connectorId`, `previousRouting`, `previousWaypoints` |

Preserves waypoints array on mode switch where possible (diagram MVP policy).

##### `waypointAdd` — `AddWaypointCommand`

| Direction | Payload |
|-----------|---------|
| Forward | `connectorId`, `index`, `point: Point` |
| Inverse | `connectorId`, `index` (revert = remove at index) |

##### `waypointMove` — `MoveWaypointCommand`

| Direction | Payload |
|-----------|---------|
| Forward | `connectorId`, `index`, `newPoint` |
| Inverse | `connectorId`, `index`, `previousPoint` |

Gesture-coalesced: one entry per waypoint drag session via `merge` on same `connectorId` + `index`.

##### `waypointRemove` — `RemoveWaypointCommand`

| Direction | Payload |
|-----------|---------|
| Forward | `connectorId`, `index` |
| Inverse | `connectorId`, `index`, `removedPoint: Point` |

##### `setLabel` — `SetLabelCommand`

| Direction | Payload |
|-----------|---------|
| Forward | Label target union + `newLabel` (see below) |
| Inverse | Same target + `previousLabel` |

```typescript
// Forward
target:
  | { kind: 'node'; id: NodeId }
  | { kind: 'connector'; id: ConnectorId };
newLabel: DiagramLabel | undefined;

// Inverse
previousLabel: DiagramLabel | undefined;
```

Applies to both node and connector labels; empty/whitespace-only text stores `undefined` (diagram MVP).

#### `DiagramEventBus`

Typed pub/sub. Event map includes all events listed in Requirement 4. Subscribers are invoked synchronously; errors in one subscriber do not block others (logged in dev).

```typescript
export type DiagramEventMap = {
  'node:rotated': { nodeId: NodeId; previousRotation: number; newRotation: number };
  'node:scaled': {
    nodeId: NodeId;
    previousScaleX: number;
    previousScaleY: number;
    newScaleX: number;
    newScaleY: number;
    axis?: ScaleAxis;
  };
  'history:changed': HistoryChangedPayload;
  // ... remaining events from Requirement 4
};
```

#### `PluginHost` and registries

```typescript
export interface DiagramPlugin {
  readonly id: string;
  readonly version: string;
  install(ctx: PluginContext): void;
}

export interface PluginContext {
  readonly nodeRegistry: NodeRegistry;
  readonly connectorRegistry: ConnectorRegistry;
  readonly toolRegistry: ToolRegistry;
  readonly engine: DiagramEngine;
}

export interface NodeRegistry {
  register(def: NodeTypeDefinition): void;
  get(typeId: string): NodeTypeDefinition | undefined;
  getPaletteItems(): readonly PaletteItem[];
  getBounds(node: NodeRecord): Rect;
  getPorts(node: NodeRecord): readonly PortDefinition[];
  hitTest(node: NodeRecord, worldPoint: Point): boolean;
}

export interface ConnectorRegistry {
  register(def: ConnectorTypeDefinition): void;
  get(typeId: string): ConnectorTypeDefinition | undefined;
  computePath(connector: ConnectorRecord, doc: DiagramDocument): PathGeometry;
  hitTest(connector: ConnectorRecord, worldPoint: Point, tolerance: number): boolean;
}

export interface ToolRegistry {
  register(tool: CanvasTool): void;
  get(toolId: string): CanvasTool | undefined;
  getActiveToolId(): string;
  setActiveToolId(toolId: string): void;
}
```

**Registration validation** (`PluginHost.registerNodeType` / `registerConnectorType`):

1. Reject if `typeId` already registered.
2. Reject if any of `renderers.svg`, `renderers.canvas2d`, or `renderers.json` is missing.
3. Reject duplicate plugin `id` at load time.

Platform ships built-in tools: `select`, `pan` (optional override). Waypoint and connection tools are registered by diagram plugins.

#### `NodeTypeDefinition` / `ConnectorTypeDefinition`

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

export interface ConnectorTypeDefinition {
  readonly typeId: string;
  computePath(ctx: RoutingContext): PathGeometry;
  renderers: {
    readonly svg: ConnectorSvgRenderer;
    readonly canvas2d: ConnectorCanvas2dRenderer;
    readonly json: ConnectorJsonAdapter;
  };
}
```

Renderer interfaces receive `(node | connector, ctx: RenderContext)` where `RenderContext` includes document, registries, and optional label helpers.

### `drwr-core` — render module (`src/render/`)

#### `RenderBackend`

```typescript
export type RenderBackendKind = 'svg' | 'canvas2d';

export interface RenderBackend {
  readonly kind: RenderBackendKind;
  mount(container: HTMLElement): void;
  unmount(): void;
  setViewportTransform(transform: ViewportTransform): void;
  renderScene(ctx: SceneRenderContext): void;
  resize(width: number, height: number): void;
}
```

`SceneRenderContext` carries sorted nodes/connectors, registries, grid settings, selection highlights, and active tool overlays.

#### Surfaces

- **SvgSurface** — Builds `<svg>` with a `<g data-world-root>` receiving viewport transform. Each node renders as nested `<g>` groups via **NodeShapeGroup** (outer position + inner rotate/scale).
- **Canvas2dSurface** — Single `<canvas>`; applies viewport transform via `ctx.setTransform`, draws grid then scene in z-order; each node uses **NodeShapeGroup.beginCanvas** / `endCanvas`.

#### `NodeShapeGroup` (replaces `applyNodeTransform`)

File: `packages/drwr-core/src/render/NodeShapeGroup.ts`

Platform wraps plugin renderers so shapes, labels, and decorations draw in **local space** inside a transform group. Individual shape primitives MUST NOT carry their own rotation or scale transforms (Requirement 10.5).

**SVG structure:**

```xml
<g data-node-id="node-1" transform="translate(bounds.x, bounds.y)">
  <g data-node-transform="rotate-scale"
     transform="translate(w/2,h/2) rotate(θ) scale(sx,sy) translate(-w/2,-h/2)">
    <!-- plugin drawLocal: geometry in base 0..width × 0..height -->
  </g>
</g>
```

- **Outer `<g>`** — world position from **Base_Bounds** origin.
- **Inner `<g>`** — pivot-centered rotate + scale (`w`/`h` = base `bounds.width`/`height` at scale `1`).

```typescript
export interface NodeTransform {
  readonly rotationDeg: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly pivot: Point;
}

export class NodeShapeGroup {
  /** Create outer + inner <g>; return inner group for drawLocal. */
  static createSvg(parent: SVGGElement, node: NodeRecord): SVGGElement;

  /** save ctx, apply translate + pivot rotate + scale; caller drawLocal then restore. */
  static beginCanvas(ctx: CanvasRenderingContext2D, node: NodeRecord): void;
  static endCanvas(ctx: CanvasRenderingContext2D): void;

  /** Shared transform builder — backends, hit tester, parity tests. */
  static buildTransform(node: NodeRecord): NodeTransform;
}
```

**Transform order** (pivot = center of base bounds):

```
translate(bounds.x, bounds.y)
  → translate(w/2, h/2)
  → rotate(rotationDeg)
  → scale(scaleX, scaleY)
  → translate(-w/2, -h/2)
  → drawLocal in 0..w × 0..h
```

**Canvas scene pass:**

```typescript
function renderNode(ctx: CanvasRenderingContext2D, node: NodeRecord, def: NodeTypeDefinition): void {
  NodeShapeGroup.beginCanvas(ctx, node);
  def.renderers.canvas2d.drawLocal(ctx, node, localRenderContext);
  NodeShapeGroup.endCanvas(ctx);
}
```

**Plugin renderer contract:**

```typescript
interface NodeSvgRenderer {
  drawLocal(group: SVGGElement, node: NodeRecord, ctx: LocalRenderContext): void;
}
interface NodeCanvas2dRenderer {
  drawLocal(ctx: CanvasRenderingContext2D, node: NodeRecord, ctx: LocalRenderContext): void;
}
```

Plugins MUST draw relative to local origin `(0, 0)` with extent **base** `bounds.width × bounds.height`. Visual size comes from group `scaleX`/`scaleY`. Labels drawn inside `drawLocal` rotate and scale with the node.

#### Shared geometry (`src/geometry/`)

| Module | Functions |
|--------|-----------|
| `viewport.ts` | `screenToWorld`, `worldToScreen`, `ViewportTransform` |
| `grid.ts` | `snapPoint`, `gridLineRange` |
| `rotation.ts` | `normalizeAngle`, `rotatePoint`, `unrotatePoint`, `getRotatedCorners` |
| `transform.ts` | `scalePoint`, `unscalePoint`, `buildNodeTransformMatrix`, `pointInTransformedRect`, `mapLocalToWorld`, `mapWorldToLocal` |
| `paths.ts` | `samplePolyline`, `distanceToSegment`, arrow-head builders |
| `rect.ts` | `rectCenter`, `rectCorners` |

Used by **Hit_Tester**, both surfaces, diagram plugins, and selection overlays.

Draw order: ascending `zIndex` for nodes; connectors drawn after all nodes (platform default; diagram spec may refine per-connector z if added later).

#### Transform geometry helpers

Single source of truth for rotation and scale math (Requirement 7.9). **NodeShapeGroup.buildTransform** and **Hit_Tester** consume these helpers.

```typescript
export function normalizeAngle(deg: number): number;
export function rotatePoint(point: Point, pivot: Point, angleDeg: number): Point;
export function unrotatePoint(point: Point, pivot: Point, angleDeg: number): Point;
export function scalePoint(point: Point, pivot: Point, scaleX: number, scaleY: number): Point;
export function unscalePoint(point: Point, pivot: Point, scaleX: number, scaleY: number): Point;

/** Map local unrotated/unscaled point to world space using node transform. */
export function mapLocalToWorld(local: Point, node: NodeRecord): Point;

/** Inverse: world point to local frame for hit test against base bounds. */
export function mapWorldToLocal(world: Point, node: NodeRecord): Point;

/**
 * Hit test: inverse scale → inverse rotate → axis-aligned test against base bounds.
 * When rotation === 0 and scaleX === scaleY === 1, equivalent to axis-aligned bounds test.
 */
export function pointInTransformedRect(worldPoint: Point, node: NodeRecord): boolean;

/** Visual corners after rotate + scale (selection overlay, fast reject). */
export function getTransformedCorners(node: NodeRecord): readonly Point[];
```

**Hit test algorithm for nodes:** `mapWorldToLocal(worldPoint, node)` then test containment in `[0, bounds.width] × [0, bounds.height]`.

Correctness invariants:

- `rotatePoint(unrotatePoint(p, c, θ), c, θ) ≈ p`
- `scalePoint(unscalePoint(p, c, sx, sy), c, sx, sy) ≈ p`
- `mapLocalToWorld` ∘ `mapWorldToLocal ≈ identity` on affected slice

#### Rotation helpers (`src/geometry/rotation.ts`)

Rotation-specific utilities retained for commands and angle math:

```typescript
export function getRotatedCorners(bounds: Rect, rotationDeg: number): readonly Point[];
export function rectCenter(bounds: Rect): Point;
```

`getRotatedCorners` applies rotation only (no scale) — use `getTransformedCorners(node)` when scale is non-unity.

<!-- Removed standalone applyNodeTransform section — superseded by NodeShapeGroup above -->

#### JSON schema version

When `rotation` was added to common node fields, **Diagram_Document** `version` remains `1` for greenfield MVP (no migration). If a future breaking change occurs, bump `version` and document migration in persistence layer. Missing `rotation` on deserialize defaults to `0`.

### `drwr-core` — viewport module (`src/viewport/`)

#### `ViewportController`

Stores pan `{ x, y }` and uniform zoom `scale`. Enforces `minZoom` / `maxZoom` (defaults: 0.1, 4.0). Wheel zoom anchors cursor in world space. Right-button drag pans in screen space.

#### `GridRenderer`

Delegates to active **Render_Backend**: minor lines every `gridUnitPx`, major every 12 units with distinct stroke. Only visible world bounds are drawn.

#### `HitTester`

```typescript
export interface HitTester {
  hitTest(worldPoint: Point, doc: DiagramDocument): HitTarget | null;
}

export type HitTarget =
  | { kind: 'node'; nodeId: NodeId }
  | { kind: 'connector'; connectorId: ConnectorId };
```

Algorithm:

1. Iterate connectors (path sample distance ≤ tolerance); collect hits.
2. Iterate nodes in document order; for each node, call `nodeHitTest(node, worldPoint)`.
3. Sort all hits by `zIndex` ascending, then by insertion order (later wins on tie).
4. Return topmost hit or `null`.

**Node OBB hit test** (`src/viewport/hitTest/nodeHitTest.ts`):

```typescript
export function nodeHitTest(
  node: NodeRecord,
  worldPoint: Point,
  registry: NodeRegistry,
): boolean {
  // Fast reject: axis-aligned bbox of rotated corners (not the unrotated bounds alone)
  const corners = getRotatedCorners(node.bounds, node.rotation);
  const aabb = boundingBoxOfPoints(corners);
  if (!pointInRect(worldPoint, aabb)) return false;

  // Precise OBB test
  if (pointInTransformedRect(worldPoint, node)) return true;

  // Optional: plugin may refine (e.g. circle/diamond inside transformed rect)
  return registry.hitTest(node, worldPoint);
}
```

When `rotation === 0` and `scaleX === scaleY === 1`, `pointInTransformedRect` degenerates to axis-aligned **Base_Bounds** test. Axis-aligned bounds alone MUST NOT be used when rotation is non-zero or scale is non-unity.

**Selection overlay**: uses `getTransformedCorners(node)` for oriented bounding box stroke and resize-handle anchors; handle UX is specified in **drwr-diagram-mvp** design.

#### `InteractionController`

Routes pointer events to active **CanvasTool** from **Tool_Registry**. Manages **Gesture_Session** for coalesced drags. Built-in select tool: click → **Hit_Tester** → `engine.setSelection`.

```typescript
export interface CanvasTool {
  readonly id: string;
  onPointerDown?(e: PointerEvent, ctx: ToolContext): void;
  onPointerMove?(e: PointerEvent, ctx: ToolContext): void;
  onPointerUp?(e: PointerEvent, ctx: ToolContext): void;
}
```

#### `GestureSession` lifecycle

File: `src/viewport/gesture/GestureSession.ts`

**Gesture_Session** coalesces pointer drags (node move, waypoint move, rotation handle, resize handle) into exactly one **Execution_Command** on pointer up (Requirement 11.5). Discrete clicks (style change, z-order step, add/delete) bypass the session and call `engine.execute()` immediately.

**Design choice — live store mutation:** During an active session, tools mutate **Document_Store** directly for live preview (no separate preview layer). History commit is deferred until `commit()`. If the user cancels (e.g. pointer cancel / Escape), `cancel()` reverts the store to the snapshot captured at `begin()` without pushing history.

```typescript
export type GestureKind = 'moveNode' | 'moveWaypoint' | 'rotateNode' | 'scaleNode';

export interface IGestureSession<K extends GestureKind = GestureKind> {
  begin(kind: K, targetId: NodeId | ConnectorId, index?: number): void;
  isActive(): boolean;
  readonly kind: K | null;
  readonly targetId: NodeId | ConnectorId | null;
  preview(mutate: (store: DocumentStore) => void): void;
  commit(command: ExecutionCommand | null): void;
  cancel(): void;
}

export class GestureSession implements IGestureSession {
  // snapshot at begin(); revert on cancel()
}
```

**Engine API** (alternative surface — design locks on session object owned by **Interaction_Controller**, exposed on `ToolContext`):

```typescript
// ToolContext exposes:
readonly gestureSession: GestureSession;

// DiagramEngine also exposes for tests:
beginGesture(kind: GestureKind, targetId?: NodeId | ConnectorId): void;
commitGesture(command: ExecutionCommand | null): void;
cancelGesture(): void;
```

##### Node drag coalescing sequence

```mermaid
sequenceDiagram
  participant Tool as MoveNodeTool
  participant Gest as GestureSession
  participant Store as DocumentStore
  participant Eng as DiagramEngine
  participant Hist as CommandHistory
  participant Bus as DiagramEventBus

  Tool->>Gest: begin('moveNode', nodeId)
  Gest->>Store: snapshot bounds at start
  Tool->>Gest: preview(update bounds on move)
  Gest->>Store: apply live delta
  Store->>Bus: emit node:moved (preview)
  Note over Hist: past stack unchanged during drag
  Tool->>Gest: commit(MoveNodeCommand)
  Gest->>Eng: execute(command)
  Eng->>Hist: push (single entry)
  Note over Store,Bus: store at final state — engine may skip duplicate apply
  Eng->>Bus: emit history:changed
```

**Session rules:**

1. Only one active session per pointer capture; starting a new `begin()` while active throws in dev.
2. `commit(null)` or command with `isNoOp === true` → end session, no history entry.
3. `merge()` on commands may fold incremental moves during the same session before push (optional optimization; pointer up still produces one stack entry).
4. Applies to: node drag, waypoint drag, rotation handle drag. Does **not** apply to: discrete clicks, connection tool release (single `addConnector` on up), double-click waypoint insert.

**Applies vs does not apply:**

| Interaction | History pattern |
|-------------|-----------------|
| Node drag | Gesture → one `moveNode` |
| Waypoint drag | Gesture → one `waypointMove` |
| Rotation handle drag | Gesture → one `rotateNode` |
| Resize handle drag | Gesture → one `scaleNode` (axis from handle) |
| Style field change | Immediate `styleNode` / `styleConnector` |
| Z-order button | Immediate `zIndexNode` |
| Toolbar drop / delete | Immediate `addNode` / `removeNode` |
| Connect ports | Immediate `addConnector` on valid release |
| Viewport pan/zoom | No command (Req 11.9) |
| Selection change | No command (Req 11.9) |
| Render backend toggle | No command (Req 11.9) |

### `drwr-core` — persistence module (`src/persistence/`)

#### `DocumentSerializer`

Composes **Diagram_Document** JSON:

- Engine serializes common fields for every node/connector.
- For each element, calls registered `NodeJsonAdapter.serialize` / `ConnectorJsonAdapter.serialize` into a `payload` object on the JSON record.
- Deserialize inverts the process; unknown `type` throws `UnknownTypeError`.

#### `IndexedDBRepository`

Database name: `drwr`. Object store: `documents`, key path `id`. Value: serialized JSON string or structured clone of `DiagramDocument`.

```typescript
export interface IndexedDBRepository {
  save(doc: DiagramDocument): Promise<void>;
  load(id: DocumentId): Promise<DiagramDocument>;
  list(): Promise<readonly DocumentMeta[]>;
  delete(id: DocumentId): Promise<void>;
}
```

Auto-save: **Diagram_Engine** debounces 500 ms after last document mutation event.

### `packages/drwr-react` (React bindings only)

Thin adapter over `drwr-core`. Contains the only platform-level `.tsx` files. **No** document mutations, routing, hit testing, or persistence logic here — only mounting, context, subscriptions, and hook wrappers.

| Export | Role |
|--------|------|
| `EngineProvider` | Creates or accepts `DiagramEngine`, provides context |
| `DiagramHost` | Mounts DOM container, wires core `RenderBackend` + `InteractionController` + `GridRenderer` |
| `useDiagramEngine` | Access engine instance |
| `useSelection` | Subscribe to `selection:changed` |
| `useViewport` | Pan, zoom from document + live controller |
| `useGridSettings` | `gridUnitPx` |
| `useRenderBackendKind` | Active backend kind |
| `useHistoryState` | `{ canUndo, canRedo }` from `history:changed` |

`DiagramHost` uses `useEffect` / refs to call core `mount()` / `unmount()` on the active **Render_Backend** and forwards bus events to React state for hooks. Scene drawing and pointer routing remain in core.

## Data Contracts

### Branded ids and primitives

```typescript
export type NodeId = string & { readonly __brand: 'NodeId' };
export type ConnectorId = string & { readonly __brand: 'ConnectorId' };
export type DocumentId = string & { readonly __brand: 'DocumentId' };

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
```

### `DiagramDocument` (in-memory and JSON)

```typescript
export interface DiagramDocument {
  readonly id: DocumentId;
  readonly name: string;
  readonly version: number;
  viewport: ViewportState;
  grid: GridSettings;
  nodes: readonly NodeRecord[];
  connectors: readonly ConnectorRecord[];
}

export interface ViewportState {
  panX: number;
  panY: number;
  zoom: number;
}

export interface GridSettings {
  gridUnitPx: number;
}
```

### Node and connector records

```typescript
export interface NodeRecord {
  readonly id: NodeId;
  readonly type: string;
  bounds: Rect;           // Base_Bounds: position + template width/height at scale 1
  rotation: number;
  scaleX: number;
  scaleY: number;
  zIndex: number;
  style: ShapeStyle;
  label?: DiagramLabel;
}

export interface ConnectorRecord {
  readonly id: ConnectorId;
  readonly type: string;
  source: EndpointRef;
  target: EndpointRef;
  routing: ConnectorRouting;
  waypoints: readonly Point[];
  style: ConnectorStyle;
  label?: DiagramLabel;
  arrowStart?: ArrowHeadKind;
  arrowEnd?: ArrowHeadKind;
}

export type ConnectorRouting = 'straight' | 'bezier' | 'orthogonal';

export interface EndpointRef {
  nodeId: NodeId;
  portId: string;
}

export interface ShapeStyle {
  fill: string;
  stroke: string;
  strokeWidth: number;
  strokeDasharray: 'solid' | 'dashed' | 'dotted';
  opacity: number;
  cornerRadius?: number;
}

export interface ConnectorStyle {
  stroke: string;
  strokeWidth: number;
  strokeDasharray: 'solid' | 'dashed' | 'dotted';
  opacity: number;
}

export interface DiagramLabel {
  text: string;
  placement?: LabelPlacement;
}
```

### JSON on-disk shape (per element)

```json
{
  "id": "node-abc",
  "type": "rectangle",
  "bounds": { "x": 0, "y": 0, "width": 120, "height": 80 },
  "rotation": 0,
  "zIndex": 1,
  "style": { "fill": "#fff", "stroke": "#000", "strokeWidth": 1, "strokeDasharray": "solid", "opacity": 1, "cornerRadius": 4 },
  "label": { "text": "Box" },
  "payload": { "width": 120, "height": 80, "cornerRadius": 4 }
}
```

`payload` is adapter-owned; common fields are engine-owned. `rotation` is never duplicated inside `payload`.

### IndexedDB schema

| Store | Key | Value |
|-------|-----|-------|
| `documents` | `id` (string) | `DiagramDocument` JSON |

List metadata derived from stored records: `{ id, name }`.

## Correctness properties

### Property 1: Document JSON round-trip

*For any* valid **Diagram_Document** with registered node/connector types, serializing then deserializing yields a document deeply equal to the original for all persisted fields including `rotation`.

**Validates: Requirements 2.9, 8.9, 8.10**

### Property 2: Id uniqueness

*For any* sequence of add operations within one document, all assigned **NodeId** and **ConnectorId** values are unique and stable until removal.

**Validates: Requirements 2.5**

### Property 3: Triad registration gate

*For any* node or connector type registration missing one of svg/canvas2d/json adapters, **Plugin_Host** rejects before the type is usable.

**Validates: Requirements 3.8, 10.5**

### Property 4: Viewport transform invertibility

*For any* valid viewport state within zoom limits, `worldToScreen(screenToWorld(p))` equals `p` within floating-point epsilon for screen points inside the canvas.

**Validates: Requirements 5.2, 5.8**

### Property 5: Grid snap consistency

*For any* world point `p` and grid unit `g`, `snapPoint(p, g)` coordinates are integer multiples of `g`.

**Validates: Requirements 6.5, 6.7**

### Property 6: Hit test z-order

*For any* overlapping elements at a world point, **Hit_Tester** returns the element with highest `zIndex`; on tie, the most recently added.

**Validates: Requirements 7.1, 7.2**

### Property 7: Transformed hit containment

*For any* node with non-zero **Node_Rotation** and/or non-unity **Node_Scale**, a world point inside the transformed base bounds is a hit; axis-aligned **Base_Bounds** alone is not used when rotation ≠ 0 or scale ≠ 1.

**Validates: Requirements 7.8, 7.9**

### Property 7a: Transform inverse identity

*For any* point `p`, pivot `c`, angle `θ`, and scales `sx`, `sy`, the composed inverse of `mapLocalToWorld` followed by `mapWorldToLocal` returns `p` within floating-point epsilon for points inside the node local frame.

**Validates: Requirements 7.9**

### Property 7b: Angle normalization

*For any* angle `a`, `normalizeAngle(a)` is in `[0, 360)` and `normalizeAngle(a) === normalizeAngle(a + 360k)` for integer `k`.

**Validates: Requirements 2.8**

### Property 7c: Scale command round-trip

*For any* node, applying `SetNodeScaleCommand` then undo restores original `scaleX`/`scaleY`; redo restores the new scale. **Base_Bounds** width/height unchanged throughout.

**Validates: Requirements 2.9, 4.8, 11.3, 11.4**

### Property 7d: Rotate command round-trip

*For any* node, applying `RotateNodeByCommand` with `+δ` then undo restores the original **Node_Rotation**; redo restores `normalizeAngle(original + δ)`.

**Validates: Requirements 4.7, 11.3, 11.4**

### Property 8: Render backend equivalence

*For any* **Diagram_Document** and registered types, **Svg_Surface** and **Canvas2d_Surface** produce equivalent bounds, **NodeShapeGroup** transform matrices, and path samples within documented tolerance (default: 0.5 world units), including nodes with non-identity scale and rotation.

**Validates: Requirements 10.4, 10.11**

### Property 9: Command apply/revert inverse

*For any* **Execution_Command** `c` and **Document_Store** state `S`, letting `S' = apply(c, S)` and `S'' = revert(c, S')`, then `S''` is deeply equal to `S` for all fields touched by `c`. Equivalently: `apply ∘ revert ∘ apply ≈ apply` on the affected document slice.

**Validates: Requirements 11.1, 11.3**

### Property 9a: Undo then redo document equality

*For any* valid command sequence, executing commands to reach state `D`, then `undo()` to reach `D₁`, then `redo()` yields `D₂` deeply equal to `D`.

**Validates: Requirements 11.3, 11.4**

### Property 9b: Undo/redo event symmetry

*For any* undoable command, `undo()` emits the same diagram event **types** as forward `apply` (e.g. `node:moved` with inverted bounds delta) so subscribers need no history awareness.

**Validates: Requirements 11.3, 11.4**

### Property 10: Gesture coalescing stack depth

*For any* pointer drag session with `N` move events between pointer down and pointer up, **Command_History** `pastCount` increases by exactly `0` (no-op) or `1` (net change), never by `N`.

**Validates: Requirements 11.5**

### Property 11: Non-undoable UI state

*For any* viewport change, selection change, or **Render_Backend_Kind** change, **Command_History** past/future stacks and `canUndo` / `canRedo` are unchanged.

**Validates: Requirements 11.9**

### Property 12: Future stack clearing

*For any* sequence where `undo()` has been called at least once, a subsequent `execute(command)` clears `future[]` and sets `canRedo` to false.

**Validates: Requirements 11.2**

### Property 13: History clear on load

*For any* non-empty **Command_History** state, when `document:loaded` completes, `canUndo` and `canRedo` are false and `pastCount` is 0.

**Validates: Requirements 11.6**

### Property 14: Max depth enforcement

*For any* sequence of `maxDepth + k` execute operations (`k ≥ 1`), `pastCount` never exceeds `maxDepth`.

**Validates: Requirements 11.7**

### Property 15: history:changed payload accuracy

*After any* stack mutation, the emitted `history:changed` payload satisfies `canUndo === (pastCount > 0)` and `canRedo === (future.length > 0)`.

**Validates: Requirements 4.8, 11.8**

## Error handling

| Category | Behavior |
|----------|----------|
| Duplicate plugin/type id | Throw at registration with message naming conflicting id |
| Incomplete renderer triad | Throw at registration listing missing adapter keys |
| Unknown type on deserialize | Throw `UnknownTypeError`; load aborts; in-memory doc unchanged |
| IndexedDB not found | Return structured `NotFoundError`; engine keeps current doc |
| IndexedDB quota / IO | Emit error event (future); log; surface toast in app layer |
| Invalid tool mode | **Interaction_Controller** ignores pointer input (no throw) |
| Command apply failure | Dev throw; production log; history entry not pushed |
| Zoom at limits | Clamp zoom; no throw |

User-facing persistence errors in the SPA (diagram MVP) show a non-blocking banner; platform exposes error callbacks on `DiagramEngine` optional `onError` hook.

## Testing strategy

### Unit tests (`packages/drwr-core`)

Colocate under `src/**/*.test.ts` by module:

- **`store/`** — mutations, id generation, rotation normalization, scale clamping, event emission (mock bus).
- **`commands/`**, **`history/`** — rotation/scale commands, CommandHistory class, ExecutionCommand catalog, GestureSession class.
- **`plugins/`** — triad validation, duplicate rejection.
- **`persistence/`** — DocumentSerializer round-trip including scaleX/scaleY; fake-indexeddb save → load → deep equal.
- **`geometry/`**, **`render/`** — viewport math, snapPoint, transform helpers, NodeShapeGroup, SVG/Canvas parity harness.
- **`viewport/`** — HitTester z-order/transform; GestureSession lifecycle.

### React tests (`packages/drwr-react`)

- `DiagramHost` mounts `<svg>` or `<canvas>` per backend kind.
- Hooks update after simulated bus events.
- Backend toggle switches DOM root.
- No tests for engine logic here — those belong in `drwr-core`.

### Package test layout

Each package colocates tests as `src/**/*.test.ts`. Root `npm test` runs all workspaces via `src-run`.

## Stale task note

No `tasks.md` exists yet for this spec. Generate `tasks.md` only after this design is human-accepted.
