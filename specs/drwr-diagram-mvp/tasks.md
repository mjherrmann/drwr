# Implementation Plan: drwr Diagram MVP

> Status: Accepted

## Overview

After **drwr-platform** is complete, deliver two plugins (`plugin-shapes-basic`, `plugin-connectors`), canvas tools (move, connect, waypoint edit, rotation handle, resize handles), and SPA chrome (toolbar, properties panel, undo/redo UX in task 13). Implement connector routing in order **straight → bezier → orthogonal**. Rotation UX (properties panel CW/CCW, numeric angle, **Rotation_Handle_Tool**) and connector re-route on `node:rotated`/`node:scaled`/`node:moved` are core MVP slices. All node/connector types supply svg + canvas2d + json adapters; parity and JSON round-trip tests include rotated/scaled fixtures.

_Depends on: [drwr-platform/tasks.md](../drwr-platform/tasks.md) — all tasks complete_

## Tasks

- [x] 1. Basic shapes plugin foundation
  - [x] 1.1 Scaffold `packages/plugin-shapes-basic`
    - Package depending on `drwr-core` only; Vitest; named exports; `basicShapesPlugin` descriptor
    - _Requirements: 1.9_
    - _Depends on: drwr-platform tasks.md — all tasks complete_

  - [x] 1.2 Implement shared shape utilities
    - `PortDefinition` with local-space offsets/tangents; `resolvePortWorld` using `mapLocalToWorld`
    - Default N/E/S/W ports at edge midpoints
    - _Requirements: 1.7, 1.13_
    - _Design: Port definitions (local space)_

  - [x] 1.3 Register `square` and `rectangle` node types
    - Factories, `drawLocal` svg/canvas2d renderers, **Node_Json_Adapter** payloads (`width`, `height`, optional `cornerRadius`)
    - **Palette_Item** metadata for each
    - _Requirements: 1.1, 1.2, 1.3, 1.8, 1.11, 1.12_

  - [x] 1.4 Register `diamond`, `circle`, and `cylinder` node types
    - Rhombus, ellipse, composite cylinder paths in local space via **Node_Shape_Group**
    - JSON payloads per design table
    - _Requirements: 1.1, 1.4, 1.5, 1.6, 1.11_

  - [x] 1.5 Write shape plugin unit tests (types and JSON)
    - JSON round-trip per type; non-empty SVG output strings
    - Assert `rotation` / `scaleX` / `scaleY` not duplicated in type payload
    - _Requirements: 1.10, 1.12_
    - _Depends on: 1.3, 1.4_

  - [x] 1.6 Write shape rotation and scale render tests
    - Per type: non-zero **Node_Rotation** and non-unity **Node_Scale** → equivalent **NodeShapeGroup** transforms on SVG vs Canvas
    - `resolvePortWorld` / `portWorldTangent` at 0°, 45°, 90° and representative scale factors
    - _Requirements: 1.11, 1.13, 1.14, 12.1, 12.3_
    - _Depends on: 1.3, 1.4_

  - [x] 1.7 Property test: shape triad completeness
    - **Property 1: Shape triad completeness**
    - **Validates: Requirements 1.1, 1.2**
    - _Depends on: 1.4_

- [x] 2. Node creation and move interactions
  - [x] 2.1 Implement `MoveNodeTool`
    - Register as `move-node`; **Gesture_Session** coalescing; snap on commit; `MoveNodeCommand`
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5_
    - _Design: MoveNodeTool_

  - [x] 2.2 Implement `CreateNodeCommand` factory helper
    - Default style, z-index, `rotation: 0`, `scaleX`/`scaleY: 1` at snapped position
    - _Requirements: 2.3, 2.4_

  - [x] 2.3 Implement `ShapeToolbar` drag-and-drop
    - List `NodeRegistry.getPaletteItems()`; HTML5 DnD with `typeId`; drop → world coords → `CreateNodeCommand`
    - Reject drop outside diagram area
    - _Requirements: 2.1, 2.2, 2.3, 2.5, 2.6, 11.2_

  - [x] 2.4 Write toolbar and move tests
    - Vitest: drop creates node at snap point; move tool commits single history entry
    - **Property 2: Toolbar drop snap**; **Property 3: Move snap parity**
    - _Requirements: 2.3, 3.3, 11.8_
    - _Depends on: 2.1, 2.2, 2.3_

- [x] 3. Properties panel, styling, z-order, and rotation controls
  - [x] 3.1 Implement style commands and panel fields
    - `UpdateNodeStyleCommand`, `UpdateConnectorStyleCommand`; fill, stroke, opacity, strokeWidth, dash; `cornerRadius` for rectangle only
    - Dispatch via `engine.execute()` — no direct store mutation
    - _Requirements: 4.1, 4.2, 4.3, 4.6, 4.7, 10.2_

  - [x] 3.2 Implement z-order commands and panel controls
    - `BringForwardCommand` / `SendBackwardCommand` (or `UpdateNodeZIndexCommand`); emit `node:zChanged`
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5_

  - [x] 3.3 Implement rotation properties controls
    - Numeric angle input `[0, 360)` on blur/Enter → `SetNodeRotationCommand`
    - **Rotate_CW** / **Rotate_CCW** → `RotateNodeByCommand(±rotationStepDeg)`; constant default `15°` in `DIAGRAM_MVP_CONFIG`
    - Emit `node:rotated` on each change
    - _Requirements: 4.8, 4.9, 4.11, 4.12, 13.1, 13.2, 13.3, 13.4_

  - [x] 3.4 Implement scale properties controls
    - Scale X / Y (or visual width/height) fields → `SetNodeScaleCommand` with **Scale_Axis** `'width'`, `'height'`, or `'both'`
    - Do not mutate **Base_Bounds** dimensions
    - _Requirements: 4.8, 4.10, 15.1_

  - [x] 3.5 Write properties panel rotation dispatch tests
    - Vitest + Testing Library: angle input commits `SetNodeRotationCommand`; CW/CCW dispatch `RotateNodeByCommand` with ±15°
    - Assert `node:rotated` payload shape via engine spy
    - _Requirements: 13.12, 11.8_
    - _Depends on: 3.3_

- [x] 4. Rotation handle tool
  - [x] 4.1 Implement rotation handle geometry helpers
    - `rotationHandlePosition(node)` via `mapLocalToWorld` above top edge; `pointerAngleDeg(pointer, center)` with 0° = up
    - Constants: `ROTATION_HANDLE_OFFSET`, `ROTATION_HANDLE_RADIUS`
    - _Requirements: 13.5_
    - _Design: RotationHandleTool — Handle geometry_

  - [x] 4.2 Implement `RotationHandleTool`
    - Register as `rotation-handle` in **Basic_Shapes_Plugin**
    - Draw handle on selection overlay (both backends); hit-test at oriented position
    - Pointer down → capture + **Gesture_Session** `begin('rotateNode', nodeId)`
    - Pointer move → live preview rotation without history
    - Pointer up → single `RotateNodeByCommand` or `SetNodeRotationCommand`; block pan/move during drag
    - _Requirements: 13.5, 13.6, 13.7, 13.8, 13.13_
    - _Design: RotationHandleTool — Interaction flow_
    - _Depends on: 4.1, 2.1_

  - [x] 4.3 Write rotation handle tool tests
    - Handle hit at oriented position; pointer capture blocks move tool
    - Drag session pushes exactly one history entry; zero entries when net delta is 0
    - **Property 7b: Rotation handle single history entry**
    - _Requirements: 13.6, 13.7, 13.12_
    - _Depends on: 4.2_

- [x] 5. Resize handle tool
  - [x] 5.1 Implement resize handle geometry
    - Eight handles from `getTransformedCorners`; map to **Scale_Axis** (`width`, `height`, `both`)
    - _Requirements: 15.1_
    - _Design: ResizeHandleTool_

  - [x] 5.2 Implement `ResizeHandleTool`
    - **Gesture_Session** `begin('scaleNode', nodeId)`; axis-aware preview; commit `SetNodeScaleCommand` on pointer up
    - Corner handles: uniform scale (MVP); block pan/move/rotation during drag
    - _Requirements: 15.2, 15.3, 15.4, 15.5, 15.6, 15.11_
    - _Depends on: 5.1, 4.2_

  - [x] 5.3 Write resize handle tests
    - Width-only, height-only, uniform corner resize; **Base_Bounds** unchanged; single history entry per gesture
    - _Requirements: 15.10_
    - _Depends on: 5.2_

- [x] 6. Connectors plugin — straight routing first
  _Depends on: 1.2 — port world-space helpers_

  - [x] 6.1 Scaffold `packages/plugin-connectors`
    - `connectorsPlugin` descriptor; `default` connector type registration skeleton
    - _Requirements: 6.1, 6.10_

  - [x] 6.2 Implement `RoutingContext` and straight router
    - `straightPath`: polyline through `[sourcePort, ...waypoints, targetPort]`; `samplePolyline`
    - _Requirements: 6.2, 6.3_
    - _Design: Straight routing_

  - [x] 6.3 Implement connector svg/canvas2d/json renderers (straight only)
    - Draw path from **Path_Geometry** samples; json adapter round-trip common fields
    - _Requirements: 6.1, 12.2_

  - [x] 6.4 Write straight routing unit tests
    - Samples lie on polyline; endpoints match port world positions
    - **Property 4: Routing path correctness** (straight case)
    - _Requirements: 6.3, 12.2_
    - _Depends on: 6.2, 6.3_

- [x] 7. Connectors plugin — bezier routing
  _Depends on: 6 — straight routing complete (tasks 6.1–6.4)_

  - [x] 7.1 Implement bezier router
    - `bezierPath` with cubic segments; control points from port tangents and waypoints
    - Port tangents via `portWorldTangent` (rotate with node)
    - _Requirements: 6.4_
    - _Design: Bezier routing_
    - _Depends on: 6.4_

  - [x] 7.2 Extend connector renderers for bezier paths
    - SVG path `d` and canvas bezier drawing from segments
    - _Requirements: 6.4, 12.2_
    - _Depends on: 7.1_

  - [x] 7.3 Write bezier routing tests
    - Fixture with rotated source node; endpoint tangents and samples within tolerance
    - _Requirements: 6.4, 1.13_
    - _Depends on: 7.1_

- [x] 8. Connectors plugin — orthogonal routing
  _Depends on: 7 — bezier routing complete (tasks 7.1–7.3)_

  - [x] 8.1 Implement orthogonal router
    - `orthogonalPath` / `expandOrthogonal`; axis-aligned segments
    - _Requirements: 6.5_
    - _Design: Orthogonal routing_
    - _Depends on: 7.3_

  - [x] 8.2 Extend renderers for orthogonal paths
    - _Requirements: 6.5, 12.2_
    - _Depends on: 8.1_

  - [x] 8.3 Write orthogonal routing tests
    - Consecutive segments horizontal or vertical
    - **Property 4** (orthogonal case); **Property 6: Orthogonal drag constraint** (waypoint tool dependency)
    - _Depends on: 8.1_

- [x] 9. Connector path invalidation on node transform
  - [x] 9.1 Implement `ConnectorPathInvalidator`
    - `findAttachedConnectors`, `invalidateForNode`; preserve `waypoints`; re-resolve ports via `resolvePortWorld`
    - Hook on `node:rotated`, `node:scaled`, `node:moved` in **Diagram_Engine**
    - _Requirements: 13.9, 13.10, 15.8_
    - _Design: Connector path invalidation on node transform_

  - [x] 9.2 Write connector transform follow tests
    - Rotate node 45°/90° with attached connector → path endpoints match `portWorldPosition`; waypoints array unchanged
    - Scale node → endpoints follow scaled ports; undo/redo restores paths
    - JSON round-trip: rotated node + attached connector
    - **Property 7: Rotation port follow**; **Property 7a: Waypoint preservation on rotate**
    - _Requirements: 13.9, 13.10, 13.11, 13.12, 15.8, 15.9, 15.10_
    - _Depends on: 6.2, 9.1, 4.2, 5.2_

- [x] 10. Connection tool
  - [x] 10.1 Implement `ConnectionTool`
    - Drag source port → target port; magnet radius 12 world units; port hit uses rotated world positions
    - `CreateConnectorCommand` with `DEFAULT_CONNECTOR_ROUTING = 'straight'`
    - Highlight valid target ports during drag
    - _Requirements: 6.6, 6.7, 6.8_
    - _Design: ConnectionTool_

  - [x] 10.2 Write connection tool tests
    - Valid connect creates connector; invalid release cancels; same-port rejected
    - _Depends on: 10.1, 6.3_

- [x] 11. Waypoint editing
  - [x] 11.1 Implement waypoint commands
    - `AddWaypointCommand`, `MoveWaypointCommand`, `RemoveWaypointCommand` with gesture coalescing on drag
    - _Requirements: 7.2, 7.3, 7.4_

  - [x] 11.2 Implement `WaypointTool`
    - Handles on bezier/orthogonal (and straight when waypoints exist); double-click segment inserts waypoint
    - Orthogonal drag axis constraint
    - _Requirements: 7.1, 7.2, 7.5, 7.6, 7.7_
    - _Design: WaypointTool_

  - [x] 11.3 Implement routing mode change command
    - `UpdateConnectorRoutingCommand`; preserve waypoints; emit `connector:routingChanged`
    - _Requirements: 6.9_

  - [x] 11.4 Write waypoint lifecycle tests
    - Add → move → delete updates `waypoints` and **Path_Geometry** on both backends
    - **Property 5: Waypoint edit lifecycle**
    - _Requirements: 7.1–7.6_
    - _Depends on: 11.1, 11.2_

- [x] 12. Arrow heads and labels
  - [x] 12.1 Implement arrow head rendering
    - `ArrowHeadKind` enum; `drawArrowHead` in core geometry; SVG markers or inline paths; canvas equivalent
    - _Requirements: 8.1, 8.4, 8.5, 8.7_

  - [x] 12.2 Implement arrow and label properties + commands
    - `UpdateConnectorArrowsCommand`; `SetLabelCommand` for nodes and connectors
    - Properties panel fields; empty label → `undefined`
    - _Requirements: 8.2, 8.3, 8.6, 9.1, 9.2, 9.5, 9.6_

  - [x] 12.3 Implement label drawing in shape and connector renderers
    - Node labels in local space (rotate with node); connector labels at path midpoint
    - _Requirements: 9.3, 9.4_

  - [x] 12.4 Write arrow and label tests
    - JSON round-trip arrows and labels; arrow aligned to path tangent on rotated connector fixture
    - _Requirements: 8.6, 9.5, 12.5_
    - _Depends on: 12.1, 12.2, 12.3_

- [x] 13. Undo/redo UX
  _Depends on: drwr-platform tasks.md — 5.14, 5.5 (engine routing + history:changed)_

  - [x] 13.1 Implement `useHistoryState` hook in `drwr-react`
    - File: `packages/drwr-react/src/hooks/useHistoryState.ts`
    - Export `HistoryState` (`canUndo`, `canRedo`); subscribe to `history:changed` on engine bus
    - Initial state from `engine.canUndo()` / `canRedo()`; re-render on bus payload only (no per-render polling)
    - Re-export from `packages/drwr-react/src/index.ts`
    - _Requirements: 14.4_
    - _Design: useHistoryState hook_

  - [x] 13.2 Write `useHistoryState` hook tests
    - Vitest + Testing Library: initial state matches engine; mock `history:changed` updates return values
    - **Property 10b: Hook and toolbar disabled-state sync**
    - _Requirements: 14.4, 14.6_
    - _Depends on: 13.1_

  - [x] 13.3 Implement `useDiagramKeyboardShortcuts` in `apps/drwr`
    - File: `apps/drwr/src/shortcuts/useDiagramKeyboardShortcuts.ts`
    - Map: Ctrl/Cmd+Z → `undo()`; Ctrl/Cmd+Shift+Z and Ctrl/Cmd+Y → `redo()` when `canUndo()` / `canRedo()`
    - Skip when focus in `<input>`, `<textarea>`, `<select>`, or `contenteditable`; `preventDefault` only when action runs
    - Mount once in `EditorLayout` or `App.tsx` inside **EngineProvider**
    - _Requirements: 14.1, 14.2_
    - _Design: Keyboard shortcut map_

  - [x] 13.4 Write keyboard shortcut tests
    - Simulate `Ctrl+Z` / `Meta+Z` with `canUndo` true/false; redo variants (`Ctrl+Shift+Z`, `Ctrl+Y`, macOS meta)
    - Assert no `engine.undo()` when properties panel text input focused
    - **Property 10a: Keyboard shortcut dispatch**; **Property 10c: Text input focus guard**
    - _Requirements: 14.1, 14.2, 14.6_
    - _Depends on: 13.3_

  - [x] 13.5 Implement `UndoRedoButtons` in top bar
    - File: `apps/drwr/src/components/UndoRedoButtons.tsx`
    - Left cluster in **TopBar** (before document name); `disabled={!canUndo}` / `disabled={!canRedo}` from `useHistoryState`
    - `onClick` → `engine.undo()` / `engine.redo()`; `role="group"` and `aria-label` per design
    - _Requirements: 14.3_
    - _Design: Toolbar placement and UndoRedoButtons_

  - [x] 13.6 Write toolbar button tests
    - Buttons disabled when hook reports false; click invokes engine spies when enabled
    - _Requirements: 14.3, 14.6_
    - _Depends on: 13.1, 13.5_

  - [x] 13.7 Write undo/redo integration tests
    - Flow: create node via toolbar drop → `undo()` removes node → `redo()` restores node
    - Extend coverage: move (gesture-coalesced), rotation handle, resize handle, style edit, z-order, connector create, waypoint add/move, label edit
    - Assert `history:changed` drives hook and toolbar disabled states after each step
    - **Property 10: Undo/redo coverage**
    - _Requirements: 14.5, 14.6_
    - _Depends on: 13.2, 13.4, 13.6, 2.4, 3.5, 4.3, 5.3_

- [x] 14. SPA integration and selection UX
  - [x] 14.1 Wire plugin registration at startup
    - `engine.pluginHost.load(basicShapesPlugin)` and `connectorsPlugin`
    - _Requirements: 11.1_

  - [x] 14.2 Compose editor layout
    - Left **Shape_Toolbar**, center **Diagram_Host**, right **Properties_Panel**; optional **TopBar** (doc name, zoom, grid, backend toggle, undo/redo)
    - Single selection; empty state when nothing selected
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 11.2, 11.3_

  - [x] 14.3 Write SPA component tests
    - Toolbar drop, style dispatch, backend toggle, properties rotation CW/CCW
    - _Requirements: 11.8, 13.12_
    - _Depends on: 14.1, 14.2, 3.5_

- [x] 15. Render parity and integration tests
  - [x] 15.1 Build parity test fixtures
    - Representative documents: all five shapes, each routing mode, rotated/scaled nodes, connectors attached, arrows, labels, z-order overlap
    - Tolerance `renderParityTolerance: 0.5` from `DIAGRAM_MVP_CONFIG`
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.6_

  - [x] 15.2 Implement cross-backend parity harness tests
    - Compare bounds, transformed corners, **NodeShapeGroup** matrices, path samples SVG vs Canvas
    - **Property 8: Render parity**
    - _Requirements: 12.1–12.4_
    - _Depends on: 15.1, 1.6_

  - [x] 15.3 Implement JSON round-trip suite
    - Per shape type and connector config including rotation, scale, waypoints, arrows, labels
    - **Property 11: JSON round-trip per type**
    - _Requirements: 12.5, 1.10, 8.6_

  - [x] 15.4 Implement save/reload integration test
    - Flow: create → style → rotate → scale → connect → undo → save → reload; repeat with redo branch
    - Both `svg` and `canvas2d` backends; mock IndexedDB
    - **Property 9: Persistence after undo**
    - _Requirements: 11.5, 11.6, 11.7, 13.11_
    - _Depends on: 9.2, 14.2_

  - [x] 15.5 Manual pre-merge checklist
    - Document checklist from design testing strategy (shapes, routing, rotation handle, resize, undo/redo, z-order)
    - _Depends on: 15.4_

- [x] 16. Diagram MVP checkpoint
  - [x] 16.1 Run full monorepo build and test suite
    - All plugin, core, react, and app tests green
    - _Requirements: 11.8, 12.4, 13.12, 14.6, 15.10_

  - [x] 16.2 Checkpoint review
    - Ensure all tests pass, ask the user if questions arise.
    - _Depends on: 16.1_

## Notes

- Every task group declares `_Depends on: drwr-platform tasks.md — all tasks complete_` at the spec level; individual tasks add finer dependencies within this file.
- **Undo/redo UX (task 13)** depends on platform **Wave 2.5** (`drwr-platform` tasks 5.14 + 5.5). Platform `useHistoryState` in task 10.3 may be implemented there first; diagram MVP task 13.1 owns the hook if not yet shipped, and 13.2–13.7 own app-level wiring and tests.
- Routing implementation order is intentional: straight (task 6) before bezier (7) before orthogonal (8) — highest-risk slices last within one spec.
- **Rotation_Handle_Tool** and **Resize_Handle_Tool** live in `plugin-shapes-basic` viewport tools, not React components (Requirements 13.13, 15.11).
- `ConnectorPathInvalidator` may live in `drwr-core/src/engine/` or register via connector plugin install — pick one module in implementation; tests in task 9.2 are required regardless.
- PR split suggestion: tasks 1–2 (shapes + toolbar), 3–5 (properties + rotation/resize handles), 6–9 (connectors + invalidation), 10–12 (tools + arrows/labels), 13 (undo/redo UX), 14–16 (SPA layout + integration).
- Config constants: `rotationStepDeg: 15`, `defaultConnectorRouting: 'straight'`, `portMagnetRadius: 12`, `renderParityTolerance: 0.5`.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2"] },
    { "id": 1, "tasks": ["1.3", "1.4", "2.2"] },
    { "id": 2, "tasks": ["1.5", "1.6", "1.7", "2.1"] },
    { "id": 3, "tasks": ["2.3", "2.4", "3.1", "3.2"] },
    { "id": 4, "tasks": ["3.3", "3.4", "3.5", "4.1"] },
    { "id": 5, "tasks": ["4.2", "4.3", "5.1"] },
    { "id": 6, "tasks": ["5.2", "5.3", "6.1", "6.2"] },
    { "id": 7, "tasks": ["6.3", "6.4"] },
    { "id": 8, "tasks": ["7.1", "7.2", "7.3"] },
    { "id": 9, "tasks": ["8.1", "8.2", "8.3", "9.1"] },
    { "id": 10, "tasks": ["9.2", "10.1", "10.2"] },
    { "id": 11, "tasks": ["11.1", "11.2", "11.3", "11.4"] },
    { "id": 12, "tasks": ["12.1", "12.2", "12.3", "12.4"] },
    { "id": 13, "tasks": ["13.1", "13.2", "13.3", "13.4"] },
    { "id": "13b", "tasks": ["13.5", "13.6", "13.7"] },
    { "id": 14, "tasks": ["14.1", "14.2", "14.3"] },
    { "id": 15, "tasks": ["15.1", "15.2", "15.3", "15.4", "15.5"] },
    { "id": 16, "tasks": ["16.1", "16.2"] }
  ]
}
```
