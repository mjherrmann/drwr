# Implementation Plan: drwr Platform

> Status: Accepted

## Overview

Bootstrap the TypeScript monorepo (`drwr-core`, `drwr-react`, `apps/drwr`), then build the pure-TS engine in dependency order: shared types and **Document_Store** → **Diagram_Event_Bus** → **Plugin_Host** and registries → shared **geometry** (rotation/scale math) → **Wave 2.5: Execution_Command** / **Command_History** / **Gesture_Session** (task 5) → **Render_Backend** surfaces with **Node_Shape_Group** → viewport, grid, and **Hit_Tester** (transform-aware OBB) → interaction shell → IndexedDB persistence → React bindings and empty SPA. Rotation infrastructure (`Node_Rotation` field, `rotateNode` commands, `node:rotated`, transform helpers, OBB hit test) lands inside Wave 2.5 and geometry before persistence, per design. No shape or connector plugins in this spec.

## Tasks

- [x] 1. Workspace bootstrap
  - [x] 1.1 Create npm workspaces root
    - Add `workspaces: ["apps/*", "packages/*"]` to the root `package.json`
    - Add root `package.json` with `build`, `test`, and `typecheck` scripts that run across workspaces via the `src-run` task runner (dependency order + caching)
    - Add `tsconfig.base.json` with `strict: true`
    - _Requirements: 1.1, 1.3, 1.4_

  - [x] 1.2 Scaffold `packages/drwr-core`
    - Create `package.json` (no `react` / `react-dom` dependencies), `tsconfig.json`, Vite library build, Vitest config
    - Create internal module folders: `src/engine/`, `src/store/`, `src/events/`, `src/plugins/`, `src/commands/`, `src/history/`, `src/viewport/`, `src/render/`, `src/geometry/`, `src/persistence/`
    - Export named exports only via `src/index.ts`
    - _Requirements: 1.2, 1.6, 1.7_

  - [x] 1.3 Scaffold `packages/drwr-react`
    - Create `package.json` depending on `drwr-core` and `react`, Vite + Vitest + Testing Library
    - _Requirements: 1.2, 1.7_

  - [x] 1.4 Scaffold `apps/drwr`
    - Create Vite + React app depending on `drwr-react` and `drwr-core` (types/commands at boundaries)
    - _Requirements: 1.2_

  - [x] 1.5 Add root test orchestration
    - Wire root `npm test` (via `src-run`) to run Vitest in each package that defines tests; add smoke test in `drwr-core`
    - _Requirements: 1.5_
    - _Depends on: 1.2, 1.3, 1.4_

- [x] 2. Core types and document model
  - [x] 2.1 Define branded ids and primitives
    - Add `NodeId`, `ConnectorId`, `DocumentId`, `Point`, `Rect`, `ShapeStyle`, `ConnectorStyle`, `DiagramLabel` in `packages/drwr-core/src/types/`
    - _Requirements: 2.1, 2.6_
    - _Design: Data Contracts — Branded ids and primitives_

  - [x] 2.2 Define `NodeRecord` and `ConnectorRecord`
    - Include common fields: `bounds` (**Base_Bounds**), `rotation` (default `0`), `scaleX`/`scaleY` (default `1`), `zIndex`, `style`, optional `label`
    - Include connector fields: `source`, `target`, `routing`, `waypoints`, `style`, optional arrows and label
    - _Requirements: 2.6, 2.7_

  - [x] 2.3 Define `DiagramDocument` and settings types
    - `DiagramDocument` with `id`, `name`, `version`, `viewport`, `grid`, `nodes`, `connectors`
    - `ViewportState`, `GridSettings`
    - _Requirements: 2.1_

  - [x] 2.4 Implement `DocumentStore`
    - `getDocument`, `replaceDocument`, `addNode`, `removeNode`, `updateNode`, connector CRUD, `updateViewport`, `updateGrid`
    - `createNodeId()` / `createConnectorId()` with collision avoidance
    - Initialize new nodes with `rotation: 0`, `scaleX: 1`, `scaleY: 1`
    - Normalize `rotation` to `[0, 360)` on node updates; clamp `scaleX`/`scaleY` to configurable min/max (defaults `0.05`, `100`)
    - _Requirements: 2.3, 2.5, 2.6, 2.7, 2.8, 2.9_
    - _Depends on: 2.1, 2.2, 2.3_

  - [x] 2.5 Implement `DiagramEventBus`
    - Typed `DiagramEventMap` including `node:rotated`, `node:scaled`, `history:changed`, and all Requirement 4 events
    - Synchronous multi-subscriber dispatch; subscriber errors logged, not propagated
    - _Requirements: 4.1, 4.10_

  - [x] 2.6 Wire store mutations to event emission
    - **Diagram_Engine** (or store wrapper) emits `node:added`, `node:removed`, `node:moved`, `node:rotated`, `node:scaled`, etc. with id + delta payloads
    - `node:rotated` payload: `{ nodeId, previousRotation, newRotation }`
    - `node:scaled` payload: `{ nodeId, previousScaleX, previousScaleY, newScaleX, newScaleY, axis? }`
    - _Requirements: 2.4, 4.2, 4.7, 4.8_
    - _Depends on: 2.4, 2.5_

  - [x] 2.7 Write document store unit tests
    - Id uniqueness, rotation normalization, scale clamping, bounds unchanged on scale update
    - _Requirements: 2.5, 2.7, 2.8, 2.9_
    - _Depends on: 2.4_

  - [x] 2.8 Property test: angle normalization
    - **Property 7b: Angle normalization**
    - Assert `normalizeAngle(a)` in `[0, 360)` and `normalizeAngle(a) === normalizeAngle(a + 360k)`
    - **Validates: Requirements 2.8**
    - _Requirements: 2.8_
    - _Depends on: 3.1_

- [x] 3. Shared geometry (rotation, scale, viewport, grid)
  - [x] 3.1 Implement `src/geometry/rotation.ts`
    - `normalizeAngle`, `rotatePoint`, `unrotatePoint`, `getRotatedCorners(bounds, rotationDeg)`, `rectCenter`
    - _Requirements: 7.9_
    - _Design: Transform geometry helpers — rotation.ts_

  - [x] 3.2 Implement `src/geometry/transform.ts`
    - `scalePoint`, `unscalePoint`, `mapLocalToWorld`, `mapWorldToLocal`, `pointInTransformedRect`, `getTransformedCorners`, `buildNodeTransformMatrix`
    - Pivot = center of **Base_Bounds**; inverse scale → inverse rotate → axis-aligned containment for hit test
    - _Requirements: 7.8, 7.9_
    - _Design: Transform geometry helpers — transform.ts_

  - [x] 3.3 Implement `src/geometry/viewport.ts`
    - `screenToWorld`, `worldToScreen`, `ViewportTransform` type
    - _Requirements: 5.2, 5.7_
    - _Design: ViewportController_

  - [x] 3.4 Implement `src/geometry/grid.ts`
    - `snapPoint(point, gridUnit)`, `gridLineRange` helper
    - _Requirements: 6.5_

  - [x] 3.5 Write geometry unit tests
    - `rotatePoint` ∘ `unrotatePoint` ≈ identity; `mapLocalToWorld` ∘ `mapWorldToLocal` ≈ identity
    - `pointInTransformedRect` on unrotated square vs 45° case; scaled rectangle cases
    - Viewport invertibility (identity, translation, scale, combined)
    - `snapPoint` for positive, negative, fractional coordinates
    - _Requirements: 5.8, 6.7, 7.9_
    - _Depends on: 3.1, 3.2, 3.3, 3.4_

  - [x] 3.6 Property test: transform inverse identity
    - **Property 7a: Transform inverse identity**
    - Random points inside local frame; composed inverse returns original within epsilon
    - **Validates: Requirements 7.9**
    - _Requirements: 7.9_
    - _Depends on: 3.2_

- [x] 4. Plugin host and registries
  - [x] 4.1 Define plugin interfaces
    - `DiagramPlugin`, `PluginContext`, `NodeTypeDefinition`, `ConnectorTypeDefinition`, renderer triad types (`NodeSvgRenderer`, `NodeCanvas2dRenderer`, `NodeJsonAdapter`, connector equivalents)
    - `drawLocal` contract for node renderers (no per-path rotation/scale in plugins)
    - _Requirements: 3.2, 3.3, 3.4, 10.5, 10.6, 10.7_

  - [x] 4.2 Implement `PluginHost` and registries
    - `NodeRegistry`, `ConnectorRegistry`, `ToolRegistry` with `register` / `get` APIs
    - Reject duplicate plugin id, duplicate type id, incomplete renderer triad at registration time
    - _Requirements: 3.1, 3.6, 3.7, 3.8, 10.6_

  - [x] 4.3 Register built-in platform tools
    - `select` and optional `pan` override in **Tool_Registry**
    - _Requirements: 3.5, 4.3_

  - [x] 4.4 Write plugin registration tests
    - Triad gate, duplicate rejection
    - _Requirements: 3.6, 3.7, 3.8_
    - _Depends on: 4.2_

  - [x] 4.5 Property test: triad registration gate
    - **Property 3: Triad registration gate**
    - **Validates: Requirements 3.8, 10.6**
    - _Requirements: 3.8, 10.6_
    - _Depends on: 4.2_

- [x] 5. Wave 2.5 — Command history, execution commands, and gesture coalescing
  _Depends on: 2.4, 2.5, 2.6 — Document_Store, Event_Bus, and mutation event wiring_

  - [x] 5.1 Define `CommandKind` and `CommandPayloadMap`
    - Add closed union in `packages/drwr-core/src/history/types.ts`: `addNode`, `removeNode`, `moveNode`, `rotateNode`, `scaleNode`, `styleNode`, `styleConnector`, `zIndexNode`, `addConnector`, `removeConnector`, `routingChange`, `waypointAdd`, `waypointMove`, `waypointRemove`, `setLabel`
    - Define `CommandPayloadMap` with typed `forward` / `inverse` shapes per kind; include `RemoveNodeSnapshot` (`node` + `attachedConnectors`) and `ScaleAxis` on `scaleNode`
    - Export `HistoryChangedPayload` (`canUndo`, `canRedo`, `pastCount`)
    - _Requirements: 11.1_
    - _Design: ExecutionCommand interface — CommandPayloadMap_

  - [x] 5.2 Define `ExecutionCommand<K>` and `BaseCommand<K>`
    - `ExecutionCommand.ts`: generic interface with `kind`, `label?`, `apply`, `revert`, optional `merge(next: ExecutionCommand<K>)`, `isNoOp(store)`
    - Abstract `BaseCommand<K>` implements shared wiring; concrete commands extend per kind
    - _Requirements: 11.1_
    - _Design: ExecutionCommand interface_

  - [x] 5.3 Add compile-time type tests for `merge` typing
    - Vitest type-test file (e.g. `src/history/types.test-d.ts` or `tsd`) asserting `merge` accepts only same-`K` commands
    - Document that cross-kind `merge` calls fail at compile time
    - _Requirements: 11.1_
    - _Depends on: 5.2_

  - [x] 5.4 Implement `ICommandHistory` and `CommandHistory` class
    - `packages/drwr-core/src/history/CommandHistory.ts`: `past[]` / `future[]`, `execute`, `undo`, `redo`, `clear`, `canUndo`, `canRedo`, `pastCount`
    - `CommandHistoryOptions.maxDepth` default `100`; drop oldest on overflow; `execute` clears `future`
    - Skip push when `isNoOp(store)` returns true (or engine pre-check)
    - _Requirements: 11.2, 11.6, 11.7_
    - _Design: CommandHistory_

  - [x] 5.5 Wire `history:changed` emission on stack mutations
    - **Diagram_Engine** emits `history:changed` after every stack change that affects `canUndo` / `canRedo`
    - Payload accuracy: `canUndo === (pastCount > 0)`, `canRedo === (future.length > 0)`
    - _Requirements: 11.8_
    - _Design: CommandHistory — Event emission_
    - _Depends on: 5.4, 2.5_

  - [x] 5.6 Implement `IGestureSession` and `GestureSession` class
    - `packages/drwr-core/src/viewport/gesture/GestureSession.ts`: `begin(kind, targetId, index?)`, `commit(command)`, `cancel()`
    - `GestureKind`: `moveNode`, `rotateNode`, `scaleNode`, `moveWaypoint`
    - Snapshot affected store slice at `begin()`; `cancel()` restores snapshot without history entry
    - _Requirements: 11.5_
    - _Design: GestureSession lifecycle_
    - _Depends on: 5.2, 2.4_

  - [x] 5.7 Expose gesture API on **Diagram_Engine** and **ToolContext**
    - `beginGesture`, `commitGesture`, `cancelGesture` (or `readonly gestureSession` on engine)
    - **Interaction_Controller** / **ToolContext** delegates pointer lifecycle to session; live preview mutates store, history deferred to `commit`
    - _Requirements: 11.5_
    - _Design: GestureSession lifecycle_
    - _Depends on: 5.6_

  - [x] 5.8 Implement node commands (`addNode`, `removeNode`, `moveNode`)
    - `AddNodeCommand`, `RemoveNodeCommand` (composite inverse with `RemoveNodeSnapshot`), `MoveNodeCommand` with `merge` / `isNoOp`
    - Engine builds `RemoveNodeSnapshot` at execute time (node + connectors where `source`/`target` references node)
    - _Requirements: 11.1, 11.3, 11.4_
    - _Design: ExecutionCommand catalog — addNode, removeNode, moveNode_
    - _Depends on: 5.2, 2.4_

  - [x] 5.9 Implement rotation commands
    - `SetNodeRotationCommand`, `RotateNodeByCommand` in `src/commands/rotation/`
    - `normalizeAngle` on apply; no-op when unchanged; revert restores `previousRotation`
    - _Requirements: 2.8, 4.7, 11.1, 11.3, 11.4_
    - _Design: Node rotation commands_
    - _Depends on: 5.2, 2.4, 3.1_

  - [x] 5.10 Implement scale commands
    - `SetNodeScaleCommand`, `ScaleNodeByCommand` in `src/commands/scale/` with **Scale_Axis** policy
    - Mutate `scaleX`/`scaleY` only — never `bounds.width` / `bounds.height`; `merge` same `nodeId` + `axis`
    - _Requirements: 2.9, 4.8, 11.1_
    - _Design: Node scale commands_
    - _Depends on: 5.2, 2.4_

  - [x] 5.11 Implement style, z-index, and label commands
    - `UpdateNodeStyleCommand`, `UpdateConnectorStyleCommand`, `UpdateNodeZIndexCommand`, `SetLabelCommand`
    - Inverse captures previous style slice / z-index / label value
    - _Requirements: 11.1, 11.3, 11.4_
    - _Design: ExecutionCommand catalog — styleNode, styleConnector, zIndexNode, setLabel_
    - _Depends on: 5.2, 2.4_

  - [x] 5.12 Implement connector and waypoint commands
    - `AddConnectorCommand`, `RemoveConnectorCommand`, `UpdateConnectorRoutingCommand`
    - `AddWaypointCommand`, `MoveWaypointCommand`, `RemoveWaypointCommand` with `merge` on `moveWaypoint` drag
    - _Requirements: 11.1, 11.3, 11.4_
    - _Design: ExecutionCommand catalog — connector and waypoint kinds_
    - _Depends on: 5.2, 2.4_

  - [x] 5.13 Add command factory helpers
    - `createMoveNodeCommand`, `createAddNodeCommand`, etc. in `src/commands/factories.ts` narrowing return types at call sites
    - _Requirements: 11.1_
    - _Depends on: 5.8, 5.9, 5.10, 5.11, 5.12_

  - [x] 5.14 Wire **Diagram_Engine** command routing
    - `execute(command)`: `commandHistory.execute` → `command.apply(store)` → emit document events (`node:moved`, `node:scaled`, etc.)
    - `undo()` / `redo()`: pop stack → `revert` / `apply` → emit same event types as forward path
    - `canUndo()` / `canRedo()` delegate to **Command_History**
    - Clear history on `document:loaded`; block undoable ops from direct **Document_Store** mutation outside engine
    - Viewport, selection, and **Render_Backend_Kind** changes SHALL NOT call `execute`
    - _Requirements: 11.1, 11.3, 11.4, 11.6, 11.9_
    - _Design: DiagramEngine — command routing_
    - _Depends on: 2.6, 5.4, 5.5, 5.8, 5.9, 5.10_

  - [x] 5.15 Write **CommandHistory** and gesture unit tests
    - Execute/undo/redo sequences; future stack clearing after new execute post-undo; max depth trimming
    - Gesture session: `N` pointer moves → `pastCount` increases by 0 or 1 on commit, never by `N`
    - `cancel()` restores pre-gesture store; `commit(null)` / no-op command pushes nothing
    - History clear on `document:loaded`; viewport/selection/backend changes leave stacks unchanged
    - _Requirements: 11.3, 11.4, 11.5, 11.7, 11.9, 11.10_
    - _Depends on: 5.7, 5.14_

  - [x] 5.16 Write command apply/revert unit tests
    - Per-kind smoke: apply then revert restores prior store slice
    - `RemoveNodeCommand` restores node + attached connectors in one undo
    - Rotation and scale undo/redo with **Base_Bounds** unchanged on scale
    - _Requirements: 11.3, 11.4, 11.10_
    - _Depends on: 5.8, 5.9, 5.10, 5.11, 5.12, 5.14_

  - [x] 5.17 Property tests: command and history invariants
    - **Property 9: Command apply/revert inverse**
    - **Property 9a: Undo then redo document equality**
    - **Property 9b: Undo/redo event symmetry**
    - **Property 10: Gesture coalescing stack depth**
    - **Property 11: Non-undoable UI state**
    - **Property 12: Future stack clearing**
    - **Property 13: History clear on load**
    - **Property 14: Max depth enforcement**
    - **Property 15: history:changed payload accuracy**
    - **Property 7c: Scale command round-trip**; **Property 7d: Rotate command round-trip**
    - **Validates: Requirements 4.7, 4.8, 11.2–11.8**
    - _Depends on: 5.15, 5.16_

- [x] 6. Render backends and Node_Shape_Group
  - [x] 6.1 Define `RenderBackend` abstraction
    - `RenderBackendKind`, `RenderBackend` interface, `SceneRenderContext` in `src/render/`
    - _Requirements: 10.1, 10.2_

  - [x] 6.2 Implement `NodeShapeGroup`
    - `createSvg` (outer translate + inner pivot rotate/scale), `beginCanvas` / `endCanvas`, `buildTransform`
    - Transform order per design: position → pivot translate → rotate → scale → drawLocal in `0..w × 0..h`
    - _Requirements: 10.5, 10.11_
    - _Design: NodeShapeGroup_
    - _Depends on: 3.1, 3.2_

  - [x] 6.3 Implement `SvgSurface`
    - Mount `<svg>` with world-root `<g>`; viewport transform; scene draw pass using registries
    - Wrap each node in **Node_Shape_Group** before plugin `drawLocal`
    - _Requirements: 10.1, 10.4, 10.5, 10.8_
    - _Depends on: 4.1, 6.2_

  - [x] 6.4 Implement `Canvas2dSurface`
    - Mount `<canvas>`; viewport `setTransform`; same z-order draw pass with **Node_Shape_Group**
    - _Requirements: 10.1, 10.4, 10.5, 10.8_
    - _Depends on: 6.2_

  - [x] 6.5 Add platform test node type for render checkpoint
    - Register minimal `platform.testRect` type with svg/canvas2d/json adapters drawing a local rect (for empty-diagram render tests without diagram plugins)
    - _Requirements: 10.5, 10.11_
    - _Depends on: 4.2, 6.3, 6.4_

  - [x] 6.6 Implement render backend switching on engine
    - `getRenderBackendKind`, `setRenderBackendKind`; emit `renderBackend:changed`
    - _Requirements: 10.2, 10.3, 4.6_

  - [x] 6.7 Write render parity harness tests
    - Same **NodeRecord** with non-zero `rotation` and non-unity `scaleX`/`scaleY` → equivalent **NodeShapeGroup** transform on SVG vs Canvas (within tolerance 0.5 world units)
    - _Requirements: 10.4, 10.11_
    - _Depends on: 6.3, 6.4, 6.5_

  - [x] 6.8 Property test: render backend equivalence
    - **Property 8: Render backend equivalence**
    - **Validates: Requirements 10.4, 10.11**
    - _Depends on: 6.7_

- [x] 7. Viewport, grid, and interaction shell
  - [x] 7.1 Implement `ViewportController`
    - Pan, zoom with cursor-anchored wheel zoom, right-button drag pan, min/max zoom limits
    - Persist viewport in document; emit `viewport:changed`
    - _Requirements: 5.1, 5.3, 5.4, 5.5, 5.6, 5.7_

  - [x] 7.2 Implement `GridRenderer`
    - Minor lines every `gridUnitPx`; major every 12 units; distinct stroke; both backends
    - Re-render on `gridUnitPx` change
    - _Requirements: 6.1, 6.2, 6.4, 10.8_

  - [x] 7.3 Implement `InteractionController` and select tool
    - Route pointer events to active **CanvasTool**; built-in select: click → world coords → hit test → selection
    - Emit `selection:changed`; ignore unknown tool modes without throw
    - Wire **Gesture_Session** on `ToolContext`
    - _Requirements: 4.3, 4.4, 4.11, 7.3, 7.4, 7.5, 7.6_
    - _Depends on: 5.7, 7.1, 8.2_

  - [x] 7.4 Property tests: viewport and grid
    - **Property 4: Viewport transform invertibility**
    - **Property 5: Grid snap consistency**
    - _Requirements: 5.8, 6.7_
    - _Depends on: 3.3, 3.4, 7.1_

- [x] 8. Hit testing (transform-aware OBB)
  - [x] 8.1 Implement `nodeHitTest` helper
    - Fast reject via AABB of `getRotatedCorners`; precise test via `pointInTransformedRect`
    - Optional plugin refinement via `NodeRegistry.hitTest`
    - Do not use axis-aligned **Base_Bounds** alone when `rotation !== 0` or scale ≠ 1
    - _Requirements: 7.7, 7.8_
    - _Design: Node OBB hit test_
    - _Depends on: 3.1, 3.2_

  - [x] 8.2 Implement `HitTester`
    - Topmost hit by `zIndex` then insertion order; connector path sampling; backend-agnostic
    - _Requirements: 7.1, 7.2, 7.7, 10.9_
    - _Depends on: 8.1, 4.2_

  - [x] 8.3 Write hit test unit tests
    - Rotated rectangle: inside OBB hits, outside misses; unrotated degenerate case
    - Z-order tie-breaking
    - _Requirements: 7.8, 7.9_
    - _Depends on: 8.2_

  - [x] 8.4 Property tests: hit testing
    - **Property 6: Hit test z-order**
    - **Property 7: Transformed hit containment**
    - **Validates: Requirements 7.1, 7.2, 7.8**
    - _Depends on: 8.3_

- [x] 9. Persistence
  - [x] 9.1 Implement `DocumentSerializer`
    - Compose common fields (including `rotation`, `scaleX`, `scaleY`) + adapter `payload` slices
    - Deserialize defaults missing `rotation` to `0`; validate unknown types
    - _Requirements: 2.2, 2.10, 8.2, 8.3, 10.7_

  - [x] 9.2 Implement `IndexedDBRepository`
    - Database `drwr`, store `documents`; `save`, `load`, `list`, `delete`; not-found handling
    - _Requirements: 8.1, 8.4, 8.5_

  - [x] 9.3 Wire engine persistence
    - Debounced auto-save (default 500 ms); `saveDocument`, `loadDocument`, `listDocuments`
    - Emit `document:saved`, `document:loaded`; clear **Command_History** on load
    - _Requirements: 8.6, 8.7, 8.8, 11.6_

  - [x] 9.4 Write persistence tests
    - JSON round-trip including `rotation` and scale fields; fake-indexeddb store → load → deep equal
    - Per-type adapter round-trip via test node type
    - _Requirements: 2.10, 8.9, 8.10_
    - _Depends on: 9.1, 9.2, 6.5_

  - [x] 9.5 Property test: document JSON round-trip
    - **Property 1: Document JSON round-trip**
    - **Property 2: Id uniqueness**
    - **Property 13: History clear on load**
    - **Validates: Requirements 2.9, 2.10, 8.9, 8.10, 11.6**
    - _Depends on: 9.4, 5.14_

- [x] 10. React bindings and empty SPA
  - [x] 10.1 Implement `EngineProvider` and `useDiagramEngine`
    - Create or accept **Diagram_Engine** via React context
    - _Requirements: 9.1_

  - [x] 10.2 Implement `DiagramHost`
    - Mount active **Render_Backend**, wire **Viewport_Controller**, **Grid_Renderer**, **Interaction_Controller**
    - Re-render on document, viewport, and backend-change events
    - _Requirements: 9.2, 9.6_

  - [x] 10.3 Implement hooks
    - `useSelection`, `useViewport`, `useGridSettings`, `useRenderBackendKind`
    - `useHistoryState` — subscribe to `history:changed`; return `{ canUndo, canRedo }` (diagram MVP task 13.1 may extend or re-verify if already shipped here)
    - _Requirements: 9.3, 9.4, 4.8, 4.9, 11.8_

  - [x] 10.4 Compose `apps/drwr` empty shell
    - **EngineProvider** + **DiagramHost**; grid, pan, zoom on default backend; optional backend toggle
    - No shape/connector plugins registered
    - _Requirements: 9.5, 10.10_

  - [x] 10.5 Write React tests
    - `DiagramHost` mounts `<svg>` or `<canvas>` per backend; hooks update after simulated bus events
    - _Requirements: 9.7_
    - _Depends on: 10.2, 10.3_

- [x] 11. Platform checkpoint
  - [x] 11.1 Run full workspace build and test suite
    - Ensure all `drwr-core` and `drwr-react` tests pass; fix regressions
    - _Requirements: 1.5_

  - [x] 11.2 Checkpoint review
    - Ensure all tests pass, ask the user if questions arise.
    - _Depends on: 11.1_

## Notes

- **TypeScript-only scope** — Toolchain and language constraints for this repo (e.g. no Zig/Rust under `apps/` or `packages/`) live in `.cursor/rules/`, not in this spec's acceptance criteria.
- All engine logic lives in **`packages/drwr-core`** internal modules (`geometry/`, `render/`, `viewport/`, `persistence/`); there are no separate `drwr-viewport` or `drwr-render` packages.
- **Wave 2.5 (task 5)** lands after **Document_Store** + **Diagram_Event_Bus** (task 2) and before persistence (task 9). It delivers the full **Execution_Command** catalog, **Command_History**, **Gesture_Session**, and engine routing — diagram MVP undo/redo UX depends on task 5.14 + 5.5 being complete.
- Rotation tasks (3.1–3.2, 2.7–2.8, 5.9, 6.2, 8.1–8.4) are prerequisites for diagram MVP rotation UX; diagram spec depends on this file being fully complete.
- Platform test node type (`platform.testRect`) is for render/hit/persistence checkpoints only; remove or keep internal — not user-facing.
- PR split suggestion: waves 1–3 (bootstrap + store + geometry), waves 4–6 (plugins + commands + render), waves 7–11 (viewport/hit/persist/react).
- Optional tasks may be marked with `*` if deferred (none required for MVP acceptance).

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "1.3", "1.4"] },
    { "id": 1, "tasks": ["1.5", "2.1", "2.2", "2.3"] },
    { "id": 2, "tasks": ["2.4", "2.5", "3.1", "3.2", "3.3", "3.4"] },
    { "id": 3, "tasks": ["2.6", "2.7", "3.5", "3.6", "2.8", "4.1"] },
    { "id": 4, "tasks": ["4.2", "4.3", "4.4", "4.5", "5.1", "5.2"] },
    { "id": 5, "tasks": ["5.3", "5.4", "5.5", "5.6", "5.7"] },
    { "id": 6, "tasks": ["5.8", "5.9", "5.10", "5.11", "5.12"] },
    { "id": "6b", "tasks": ["5.13", "5.14", "5.15", "5.16", "5.17", "6.1", "6.2"] },
    { "id": 7, "tasks": ["6.3", "6.4", "6.5", "6.6"] },
    { "id": 8, "tasks": ["6.7", "6.8", "7.1", "7.2"] },
    { "id": 9, "tasks": ["8.1", "8.2", "7.4"] },
    { "id": 10, "tasks": ["8.3", "8.4", "7.3", "9.1", "9.2"] },
    { "id": 11, "tasks": ["9.3", "9.4", "9.5"] },
    { "id": 12, "tasks": ["10.1", "10.2", "10.3", "10.4", "10.5"] },
    { "id": 13, "tasks": ["11.1", "11.2"] }
  ]
}
```
