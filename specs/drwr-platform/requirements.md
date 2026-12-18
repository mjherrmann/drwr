# Requirements Document

> Status: Accepted

## Introduction

drwr is a browser-based diagram editor built as a TypeScript monorepo. The **drwr-platform** spec establishes the foundational libraries and application shell that later diagram features (shapes, connectors, styling) will plug into. This spec delivers the workspace layout, document model, plugin registration engine, typed event bus, **command history with undo/redo**, **pluggable render backends (SVG, Canvas 2D, and JSON)**, viewport with grid and snap, backend-agnostic hit testing, IndexedDB persistence via plugin JSON adapters, and thin React bindings — without shipping shape or connector plugins themselves (those belong to the follow-on **drwr-diagram-mvp** spec).

All shipped and library code for this project lives under `apps/` and `packages/` at the repository root. The stack is TypeScript with React, Vite, Vitest, browser APIs (SVG, Canvas 2D, IndexedDB), and npm workspaces (with the `src-run` task runner for dependency-ordered, cached cross-package tasks).

There is no existing `docs/` content for drwr; this document defines the initial platform contract.

## Glossary

- **Workspace**: The npm workspaces monorepo root containing `apps/`, `packages/`, and shared tooling configuration.
- **Diagram_Document**: A serializable JSON snapshot of a diagram, including nodes, connectors, viewport state, grid settings, and document metadata.
- **Document_Store**: The in-memory authoritative store for the current **Diagram_Document**; mutations flow through it and emit events.
- **Execution_Command**: An undoable mutation unit applied through **Diagram_Engine**; each command knows how to apply and revert itself against **Document_Store**.
- **Command_History**: Past and future stacks of **Execution_Command** records with configurable maximum depth; owned by **Diagram_Engine**.
- **Gesture_Session**: A pointer interaction scope that coalesces intermediate moves during a drag into one **Execution_Command** history entry on release.
- **Diagram_Engine**: The orchestrator that owns **Document_Store**, **Command_History**, routes commands, and coordinates plugins, viewport, render backends, and persistence.
- **Plugin_Host**: The component that loads **Diagram_Plugin** descriptors, calls `install`, and exposes registries.
- **Plugin_Context**: The object passed to a plugin's `install` function, exposing registries and **Diagram_Engine**.
- **Diagram_Plugin**: A package that exports an `install(ctx)` function to register node types, connector types, or tools via registries.
- **Node_Registry**: Registry of node type ids, factories, **svg + canvas2d + json adapters**, anchor ports, and palette metadata.
- **Connector_Registry**: Registry of connector type ids, routing modes, **svg + canvas2d + json adapters**, arrow-head definitions, and label placement rules.
- **Tool_Registry**: Registry of canvas interaction tools (e.g. select, pan override, waypoint edit).
- **Diagram_Event_Bus**: Typed publish/subscribe channel for diagram lifecycle and interaction events.
- **Render_Backend**: The active visual rendering path for the diagram scene; one of `'svg'` or `'canvas2d'`, selected at runtime.
- **Render_Backend_Kind**: The union type `'svg' | 'canvas2d'` identifying which visual **Render_Backend** is active.
- **Svg_Surface**: The SVG DOM implementation of **Render_Backend** that renders nodes and connectors as an `<svg>` scene graph.
- **Canvas2d_Surface**: The Canvas 2D implementation of **Render_Backend** that renders nodes and connectors via `CanvasRenderingContext2D` draw calls.
- **Node_Json_Adapter**: Plugin-supplied serializer/deserializer for type-specific node fields inside **Diagram_Document** JSON.
- **Connector_Json_Adapter**: Plugin-supplied serializer/deserializer for type-specific connector fields inside **Diagram_Document** JSON.
- **Viewport_Controller**: Manages pan, zoom, and coordinate transforms between screen space and world space; independent of **Render_Backend**.
- **Grid_Renderer**: Draws minor and major grid lines in the active visual backend according to grid settings.
- **Interaction_Controller**: Translates pointer input into tool commands and dispatches them to **Diagram_Engine**.
- **Hit_Tester**: Determines which diagram element (node or connector) lies at a world-space point, respecting z-order, using plugin geometry rather than DOM queries.
- **Node_Rotation**: The rotation angle in degrees around the center of a node's **Base_Bounds**; default `0`. Stored as a common **Diagram_Document** field on each node record.
- **Base_Bounds**: A node's `bounds` rectangle in world space: `x` and `y` position the node origin; `width` and `height` are the **intrinsic template size** at scale `1`. Resize operations SHALL NOT mutate `bounds.width` or `bounds.height`.
- **Node_Scale**: Independent horizontal and vertical transform scale factors (`scaleX`, `scaleY`) on each node record; default `1`. Visual width and height equal `bounds.width × scaleX` and `bounds.height × scaleY`.
- **Scale_Axis**: The resize interaction mode: `'width'` (mutates `scaleX` only), `'height'` (mutates `scaleY` only), or `'both'` (mutates both factors; diagram MVP uses uniform scaling for corner handles unless otherwise specified).
- **Node_Shape_Group**: The platform render wrapper that composes each node as nested SVG `<g>` elements or an equivalent Canvas 2D context stack, applying position, rotation, and scale transforms once at the group boundary so plugin renderers draw in local space.
- **IndexedDB_Repository**: Browser persistence adapter that saves and loads **Diagram_Document** records composed from common fields and plugin **Node_Json_Adapter** / **Connector_Json_Adapter** payloads.
- **Engine_Provider**: React context provider that creates and exposes a **Diagram_Engine** instance to child components.
- **Diagram_Host**: React component that mounts the active **Render_Backend** surface, **Viewport_Controller**, **Grid_Renderer**, and **Interaction_Controller**.
- **World_Coordinates**: Diagram space in user units, independent of screen pixels and viewport transform; shared by both visual backends.
- **Screen_Coordinates**: Pixel coordinates relative to the canvas DOM element.
- **Grid_Unit**: The world-space distance between adjacent minor grid lines, configured as `gridUnitPx` in document settings.
- **Snap_Point**: A world coordinate rounded to the nearest grid intersection.

## Requirements

### Requirement 1: Workspace bootstrap

**User Story:** As a contributor, I want a TypeScript monorepo with package skeletons and test tooling, so that platform libraries and the SPA can be developed and verified consistently.

#### Acceptance Criteria

1. THE **Workspace** SHALL be an npm workspaces monorepo with `apps/` and `packages/` at the repository root and a `workspaces` field in the root `package.json` that includes both directories.
2. THE **Workspace** SHALL include the following package skeletons with TypeScript `strict: true`, a Vite library or app build as appropriate, and Vitest configured: `packages/drwr-core` (engine, viewport, render, persistence, and geometry as internal modules), `packages/drwr-react`, and `apps/drwr`. Diagram plugin packages (e.g. `plugin-shapes-basic`) are added by follow-on specs.
3. THE **Workspace** SHALL provide a root `package.json` with scripts to install dependencies, build all packages, and run all tests; cross-package `build`, `test`, and `typecheck` SHALL be orchestrated by the `src-run` task runner in dependency order with caching.
4. THE **Workspace** SHALL share a base TypeScript configuration (`tsconfig.base.json` or equivalent) extended by each package, with `strict` mode enabled.
5. WHEN a developer runs the root test script, THE **Workspace** SHALL execute Vitest in each package that defines tests and report pass or fail per package.
6. THE **Workspace** SHALL use named exports at library boundaries; default exports SHALL NOT be used in `packages/` source files.
7. THE **`drwr-core`** package SHALL NOT declare `react` or `react-dom` as dependencies; React bindings SHALL live only in **`drwr-react`** and **`apps/drwr`**.

### Requirement 2: Document model

**User Story:** As a diagram author, I want a consistent in-memory and on-disk representation of my diagram, so that the editor, plugins, and persistence layer share one source of truth.

#### Acceptance Criteria

1. THE **Document_Store** SHALL hold a **Diagram_Document** containing at minimum: document `id`, `name`, `nodes`, `connectors`, `viewport` (pan and zoom), and `grid` settings including `gridUnitPx`.
2. THE **Diagram_Document** schema SHALL be JSON-serializable without loss of required fields; type-specific node and connector fields SHALL be stored in adapter-owned payload slices composed by **Node_Json_Adapter** and **Connector_Json_Adapter**.
3. THE **Document_Store** SHALL expose read access to the current document state and apply mutations through explicit update operations rather than uncontrolled external mutation.
4. WHEN a node or connector is added, removed, or updated, THE **Document_Store** SHALL reflect the change in the in-memory **Diagram_Document** and emit a corresponding event on **Diagram_Event_Bus**.
5. THE **Document_Store** SHALL assign stable unique identifiers (`NodeId`, `ConnectorId`) to new elements that do not collide with existing ids in the same document.
6. THE **Document_Store** SHALL maintain each node's `bounds` (**Base_Bounds**), `rotation`, `scaleX`, `scaleY`, `zIndex`, `type`, and `style` fields as defined by the platform type contract, and each connector's `source`, `target`, `routing`, `waypoints`, and `style` fields.
7. THE **Document_Store** SHALL initialize each new node's `rotation` to `0` (degrees), `scaleX` to `1`, and `scaleY` to `1`; SHALL persist `rotation`, `scaleX`, and `scaleY` as common **Diagram_Document** JSON fields on every node record, independent of plugin **Node_Json_Adapter** type-specific payloads.
8. WHEN a node's **Node_Rotation** is updated, THE **Document_Store** SHALL normalize the stored angle to the range `[0, 360)` degrees before persisting.
9. WHEN a node's **Node_Scale** is updated, THE **Document_Store** SHALL clamp each scale factor to a configurable minimum (default `0.05`) and maximum (default `100`) before persisting; resize operations SHALL update `scaleX` and/or `scaleY` and SHALL NOT mutate **Base_Bounds** `width` or `height`.
10. WHEN the document is serialized to JSON and deserialized back through plugin **Node_Json_Adapter** and **Connector_Json_Adapter** implementations, THE **Document_Store** SHALL produce a **Diagram_Document** that is deeply equal to the pre-serialization state for all persisted fields, including each node's `rotation`, `scaleX`, and `scaleY`.

### Requirement 3: Plugin engine

**User Story:** As a plugin author, I want to register node types, connector types, and tools through a stable host API, so that diagram capabilities can be added without modifying core engine code.

#### Acceptance Criteria

1. THE **Plugin_Host** SHALL accept registration of **Diagram_Plugin** descriptors, each with a unique plugin `id` and semantic `version` string.
2. WHEN a plugin's `install(ctx)` runs, THE **Plugin_Host** SHALL provide a **Plugin_Context** exposing **Node_Registry**, **Connector_Registry**, **Tool_Registry**, and a reference to **Diagram_Engine**.
3. THE **Node_Registry** SHALL allow registering a node type id with a factory, anchor port definitions, optional palette metadata, and a `renderers` object containing **svg**, **canvas2d**, and **json** adapters.
4. THE **Connector_Registry** SHALL allow registering a connector type id with routing mode support metadata, arrow-head definitions, label placement rules, and a `renderers` object containing **svg**, **canvas2d**, and **json** adapters.
5. THE **Tool_Registry** SHALL allow registering canvas tools identified by a unique tool id with pointer-handling handlers invoked by **Interaction_Controller**.
6. IF a plugin or registry entry attempts to register a node type id or connector type id that is already registered, THEN THE **Plugin_Host** SHALL fail fast with a descriptive error at registration time.
7. IF two plugins declare the same plugin `id`, THEN THE **Plugin_Host** SHALL fail fast with a descriptive error at load time.
8. IF a node type or connector type registration is missing any one of the **svg**, **canvas2d**, or **json** adapters, THEN THE **Plugin_Host** SHALL reject the registration with a descriptive error at registration time.
9. THE **Diagram_Plugin** packages and **`drwr-core`** SHALL NOT import React, **`drwr-react`**, or the SPA application; **`drwr-react`** and **`apps/drwr`** are the only packages that depend on React.

### Requirement 4: Diagram events

**User Story:** As a UI or plugin developer, I want a typed event stream for diagram changes and interaction, so that components can react without tight coupling to **Document_Store** internals.

#### Acceptance Criteria

1. THE **Diagram_Event_Bus** SHALL support typed subscription and emission for at least: `node:added`, `node:removed`, `node:moved`, `node:rotated`, `node:scaled`, `node:styled`, `node:zChanged`, `connector:added`, `connector:removed`, `connector:routingChanged`, `connector:waypoint:added`, `connector:waypoint:moved`, `connector:waypoint:removed`, `selection:changed`, `viewport:changed`, `document:saved`, `document:loaded`, `renderBackend:changed`, and `history:changed`.
2. WHEN **Document_Store** mutates the document, THE **Diagram_Engine** SHALL emit the corresponding event on **Diagram_Event_Bus** with a payload containing the affected element id and relevant delta fields.
3. WHEN the active canvas tool handles a pointer command, THE **Interaction_Controller** SHALL route the command to the tool registered in **Tool_Registry** for the current tool mode.
4. WHEN `selection:changed` is emitted, THE payload SHALL include the set of selected node ids and connector ids.
5. WHEN `viewport:changed` is emitted, THE payload SHALL include the current pan offset and zoom level.
6. WHEN `renderBackend:changed` is emitted, THE payload SHALL include the new **Render_Backend_Kind** value (`'svg'` or `'canvas2d'`).
7. WHEN `node:rotated` is emitted, THE payload SHALL include the affected node id, the previous **Node_Rotation** value, and the new **Node_Rotation** value.
8. WHEN `node:scaled` is emitted, THE payload SHALL include the affected node id, the previous and new `scaleX` and `scaleY` values, and MAY include the **Scale_Axis** that initiated the change.
9. WHEN `history:changed` is emitted, THE payload SHALL include `canUndo`, `canRedo`, and `pastCount` reflecting the current **Command_History** stack state.
10. THE **Diagram_Event_Bus** SHALL allow multiple subscribers per event type without one subscriber blocking others.
11. IF no tool is registered for the active tool mode, THEN THE **Interaction_Controller** SHALL ignore pointer commands for that mode without throwing.

### Requirement 5: Viewport

**User Story:** As a diagram author, I want to pan and zoom the diagram smoothly, so that I can navigate large diagrams comfortably regardless of the active render backend.

#### Acceptance Criteria

1. THE **Diagram_Host** SHALL apply a world transform combining pan translation and uniform zoom scale to the active **Render_Backend** surface (**Svg_Surface** or **Canvas2d_Surface**).
2. THE **Viewport_Controller** SHALL expose `screenToWorld` and `worldToScreen` coordinate conversion utilities that account for the current pan and zoom.
3. WHEN the user scrolls the mouse wheel over the diagram area, THE **Viewport_Controller** SHALL adjust zoom level with the cursor position anchored in world space (zoom toward the pointer).
4. WHEN the user presses and drags with the right mouse button on the diagram area, THE **Viewport_Controller** SHALL pan the viewport by the drag delta in screen space.
5. THE **Viewport_Controller** SHALL enforce configurable minimum and maximum zoom limits.
6. WHEN pan or zoom changes, THE **Diagram_Engine** SHALL update the document viewport state and emit `viewport:changed` on **Diagram_Event_Bus**.
7. THE **Viewport_Controller** SHALL be render-backend agnostic; pan, zoom, and coordinate conversion SHALL NOT depend on SVG or Canvas 2D APIs.
8. THE `screenToWorld` and `worldToScreen` utilities SHALL have automated tests covering at least identity transform, pure translation, pure scale, and combined translation-plus-scale cases.

### Requirement 6: Grid

**User Story:** As a diagram author, I want a visible alignment grid with snap-to-grid behavior, so that elements align consistently when moved or created.

#### Acceptance Criteria

1. THE **Grid_Renderer** SHALL draw minor grid lines spaced at `gridUnitPx` world units across the visible viewport region on both **Svg_Surface** and **Canvas2d_Surface**.
2. THE **Grid_Renderer** SHALL draw major grid lines every 6 minor grid units with a visually distinct stroke from minor lines on both visual backends.
3. THE **Document_Store** SHALL persist `gridUnitPx` as part of **Diagram_Document** grid settings.
4. WHEN `gridUnitPx` is updated, THE **Grid_Renderer** SHALL re-render grid lines at the new spacing without requiring a full page reload on the active **Render_Backend**.
5. THE platform SHALL provide a `snapPoint(point, gridUnit)` utility that returns a **Snap_Point** by rounding each coordinate to the nearest multiple of `gridUnit`.
6. WHEN a node is moved via **Interaction_Controller** (once node move is supported by a registered tool), THE **Diagram_Engine** SHALL apply **Snap_Point** to the node's position using the document's `gridUnitPx`.
7. THE `snapPoint` utility SHALL have automated tests covering positive, negative, and fractional coordinates.

### Requirement 7: Hit testing

**User Story:** As a diagram author, I want to click nodes and connectors reliably, so that selection targets the topmost element under the pointer on either visual backend.

#### Acceptance Criteria

1. THE **Hit_Tester** SHALL accept a world-space point and return the topmost hit target among nodes and connectors at that point, or `null` if none.
2. WHEN multiple elements overlap at a point, THE **Hit_Tester** SHALL prefer the element with the higher `zIndex`; if z-index ties, THE **Hit_Tester** SHALL prefer the most recently added element.
3. WHEN the user clicks on the diagram area in select mode, THE **Interaction_Controller** SHALL convert the click to world coordinates via **Viewport_Controller** and invoke **Hit_Tester** to determine the selection target.
4. WHEN a hit target is a node, THE **Diagram_Engine** SHALL update selection to that node id and emit `selection:changed`.
5. WHEN a hit target is a connector, THE **Diagram_Engine** SHALL update selection to that connector id and emit `selection:changed`.
6. WHEN the user clicks empty diagram space, THE **Diagram_Engine** SHALL clear selection and emit `selection:changed` with an empty selection set.
7. THE **Hit_Tester** SHALL use geometry supplied by **Node_Registry** and **Connector_Registry** (bounds, path samples) rather than DOM queries or Canvas pixel reads, so that hit testing works identically for **Svg_Surface** and **Canvas2d_Surface**.
8. WHEN testing a node hit, THE **Hit_Tester** SHALL account for the node's **Node_Rotation** and **Node_Scale** by applying shared transform helpers: inverse scale around the **Base_Bounds** center, then inverse rotation, then axis-aligned containment against **Base_Bounds**; SHALL NOT use axis-aligned **Base_Bounds** alone when `rotation` is non-zero or either scale factor is not `1`.
9. THE platform SHALL provide shared transform geometry utilities (including at least angle normalization, point rotation and scaling around a pivot, oriented/scaled-rectangle point containment, and port world-position mapping) used by **Hit_Tester**, **Node_Shape_Group**, and render backends, with automated tests covering unrotated, rotated, and scaled cases.

### Requirement 8: Persistence

**User Story:** As a diagram author, I want my diagrams saved locally and restored later, so that work persists across browser sessions.

#### Acceptance Criteria

1. THE **IndexedDB_Repository** SHALL store **Diagram_Document** records in an IndexedDB object store keyed by document `id`.
2. WHEN **Diagram_Engine** requests save, THE **IndexedDB_Repository** SHALL persist the full serialized **Diagram_Document** JSON for the given id, composing type-specific node and connector fields via registered **Node_Json_Adapter** and **Connector_Json_Adapter** implementations.
3. WHEN **Diagram_Engine** requests load by id, THE **IndexedDB_Repository** SHALL deserialize the stored JSON into a **Diagram_Document** using plugin JSON adapters and return it to **Document_Store**.
4. IF no record exists for a requested id, THEN THE **IndexedDB_Repository** SHALL signal not-found without corrupting in-memory state.
5. THE **IndexedDB_Repository** SHALL expose a list operation that returns document id and name metadata for all stored diagrams.
6. WHEN document content changes, THE **Diagram_Engine** SHALL debounce automatic save and persist the document within a configurable delay (default 500 ms) after the last change.
7. WHEN a save completes successfully, THE **Diagram_Engine** SHALL emit `document:saved` with the document id.
8. WHEN a load completes successfully, THE **Diagram_Engine** SHALL emit `document:loaded` with the document id.
9. THE **Diagram_Engine** SHALL validate JSON round-trip correctness for each registered node and connector type through `serialize → deserialize → equals` using plugin JSON adapters.
10. THE **IndexedDB_Repository** SHALL have automated round-trip tests (using a fake IndexedDB implementation in Vitest) that verify serialize → store → load → equality for a sample **Diagram_Document**.

### Requirement 9: React bindings

**User Story:** As a frontend developer, I want React components and hooks over **Diagram_Engine**, so that the SPA shell can render the diagram and subscribe to state without reimplementing engine wiring.

#### Acceptance Criteria

1. THE **Engine_Provider** SHALL create or accept a **Diagram_Engine** instance and expose it to descendant components via React context.
2. THE **Diagram_Host** SHALL mount the active **Render_Backend** surface, wire **Viewport_Controller**, **Grid_Renderer**, and **Interaction_Controller**, and re-render the scene when **Diagram_Event_Bus** signals document, viewport, or render-backend changes.
3. THE **drwr-react** package SHALL provide hooks for at least: current selection ids, viewport pan and zoom, document grid settings (`gridUnitPx`), and the active **Render_Backend_Kind**.
4. WHEN a hook subscriber's underlying engine state changes, THE corresponding hook SHALL return updated values and trigger a React re-render.
5. THE `apps/drwr` SPA SHALL compose **Engine_Provider** and **Diagram_Host** to display an empty diagram area with grid, pan, and zoom on the default **Render_Backend** — without registering shape or connector plugins.
6. THE **drwr-react** package SHALL NOT contain shape or connector rendering logic; it SHALL delegate scene content to **Diagram_Engine**, registered plugins, and the active **Render_Backend**.
7. THE **Engine_Provider** and **Diagram_Host** SHALL be usable in Vitest with React Testing Library to verify that mounting produces the expected surface element for the active backend (SVG root or canvas element) and that viewport and render-backend hook values update after simulated pan, zoom, or backend-switch events.

### Requirement 10: Pluggable render backends

**User Story:** As a diagram author or developer, I want to switch how the diagram is drawn on screen without changing the document model, so that I can compare rendering approaches and plugins can support multiple output paths from one type definition.

#### Acceptance Criteria

1. THE platform SHALL provide a **Render_Backend** abstraction in `packages/drwr-core` (`src/render/`) with concrete implementations **Svg_Surface** (DOM `<svg>` scene graph) and **Canvas2d_Surface** (HTML `<canvas>` draw calls).
2. THE **Diagram_Engine** SHALL support runtime selection of **Render_Backend_Kind** (`'svg'` or `'canvas2d'`) without mutating **Diagram_Document** content.
3. WHEN **Render_Backend_Kind** changes, THE **Diagram_Engine** SHALL emit `renderBackend:changed` on **Diagram_Event_Bus** and re-render the scene through the newly selected backend.
4. THE **Document_Store** SHALL remain the single source of truth; both **Svg_Surface** and **Canvas2d_Surface** SHALL read the same scene graph and registered plugin renderers to produce equivalent geometry for the same document state.
5. WHEN rendering a node, THE platform SHALL wrap plugin drawing in a **Node_Shape_Group**: an outer group for world position from **Base_Bounds** origin and an inner group applying pivot-centered rotation and scale (`scaleX`, `scaleY`); plugin renderers SHALL draw in local space relative to **Base_Bounds** without applying their own rotation or scale transforms.
6. WHEN a node or connector type is registered, THE **Plugin_Host** SHALL require all three adapters — **svg**, **canvas2d**, and **json** — and SHALL reject incomplete registrations.
7. THE **json** adapter SHALL be separate from visual renderers; **Node_Json_Adapter** and **Connector_Json_Adapter** SHALL read and write type-specific fields on each node/connector record inside **Diagram_Document** without coupling to SVG or Canvas 2D APIs.
8. THE **Grid_Renderer** and **Viewport_Controller** transforms SHALL apply equally to both visual backends via shared **World_Coordinates**.
9. THE **Hit_Tester** SHALL operate on plugin-supplied geometry independent of the active **Render_Backend**, as specified in Requirement 7.
10. THE `apps/drwr` SPA MAY expose a developer or settings control to toggle between `'svg'` and `'canvas2d'` at runtime.
11. THE platform SHALL provide automated tests that verify the same **Diagram_Document** produces visually equivalent bounds, transform matrices, and paths on **Svg_Surface** and **Canvas2d_Surface** (within a documented tolerance) for registered plugin types, including nodes with non-identity **Node_Scale** and **Node_Rotation**.

### Requirement 11: Command history and undo/redo

**User Story:** As a diagram author, I want to undo and redo document changes, so that I can recover from mistakes without reloading or manually reversing edits.

#### Acceptance Criteria

1. THE **Diagram_Engine** SHALL route all undoable document mutations through **Execution_Command** execution via **Command_History**.
2. WHEN an **Execution_Command** is executed, THE **Command_History** SHALL push it onto the past stack and clear the future stack.
3. WHEN `undo()` is invoked and the past stack is non-empty, THE **Diagram_Engine** SHALL revert the most recent **Execution_Command**, move it to the future stack, update **Document_Store**, and emit the same diagram events on **Diagram_Event_Bus** as the forward operation.
4. WHEN `redo()` is invoked and the future stack is non-empty, THE **Diagram_Engine** SHALL re-apply the most recent future **Execution_Command** symmetrically: move it to the past stack, update **Document_Store**, and emit the same diagram events as the forward operation.
5. WHILE a **Gesture_Session** is active, THE **Interaction_Controller** SHALL NOT commit intermediate pointer moves as separate history entries; WHEN the session ends, THE **Diagram_Engine** SHALL commit exactly one **Execution_Command** representing the net change (move, rotate, or scale), or no entry if the net delta is zero.
6. WHEN `document:loaded` completes, THE **Command_History** SHALL be cleared.
7. THE **Command_History** SHALL enforce a configurable maximum depth with a default of 100 entries; WHEN the past stack exceeds the limit, THE **Command_History** SHALL drop the oldest entries silently.
8. THE **Diagram_Event_Bus** SHALL emit `history:changed` with `canUndo` and `canRedo` after every stack mutation that changes undo/redo availability.
9. Viewport changes, selection changes, and **Render_Backend_Kind** changes SHALL NOT create **Command_History** entries; `document:saved` SHALL NOT affect **Command_History** state.
10. THE **Command_History** SHALL have automated tests for execute/undo/redo sequences, future-stack clearing after a new execute following undo, maximum depth enforcement, and history clear on `document:loaded`.
