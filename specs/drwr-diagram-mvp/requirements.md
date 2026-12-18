# Requirements Document

> Status: Draft
>
> **Amendments (2026-07-12 reconciliation):** Document shipped `postit` node type — seven basic shapes (was six). Re-acceptance required.
>
> **Amendments (2026-07-12 text label):** Document shipped `text` node type — eight basic shapes (was seven). Transparent fill/stroke by default; Common palette. Re-acceptance required.
>
> **Amendments (2026-07-12 canvas clip):** Requirement 11 — diagram paint and canvas DOM overlays MUST stay inside the drawing area and MUST NOT cover **Shape_Toolbar** / **Properties_Panel**. Re-acceptance required.

## Introduction

The **drwr-diagram-mvp** spec delivers the first user-facing diagram capabilities on top of the **drwr-platform** foundation: basic shape and connector plugins, styling, z-order, **free-angle shape rotation**, **transform-based resize** (width, height, or both axes), labels, toolbar drag-and-drop creation, node movement, port-to-port connections with multiple routing modes, waypoint editing, arrow heads, undo/redo UX (keyboard shortcuts and optional toolbar controls), and a thin SPA shell that wires palette, canvas, and properties panel to **Diagram_Engine** commands.

This spec depends on an accepted and implemented **drwr-platform** spec (`drwr-core` modules + `drwr-react` bindings). It does not redefine platform contracts; it registers two **Diagram_Plugin** packages — `plugin-shapes-basic` and `plugin-connectors` — and extends `apps/drwr` with diagram authoring UI (React only; plugins and engine logic stay in core).

All code remains TypeScript-only under `apps/` and `packages/`. Each registered node and connector type SHALL supply **svg**, **canvas2d**, and **json** adapters as enforced by **Plugin_Host** (Requirement 10 of **drwr-platform**).

**Amendments (panel bindings):** Later specs refine **Properties_Panel** bindings without changing underlying data or commands. **shape-transform-refinements** Requirement 9 removes panel rotation and z-order step controls (rotation via **Rotation_Handle**; z-order via **Context_Menu**). **shape-transform-refinements** Requirement 1 removes panel scale inputs. **label-editing-alignment** Requirement 10 replaces horizontal/vertical alignment dropdowns with a shared **Label_Alignment_Grid** icon picker. Criteria below marked *(superseded for panel)* remain valid for engine commands and on-canvas tools.

## Glossary

- **Basic_Shapes_Plugin**: The `plugin-shapes-basic` package that registers square, rectangle, diamond, triangle, circle, cylinder, post-it (`postit`), and text (`text`) node types with palette metadata, anchor ports, and full renderer triads.
- **Major_Grid**: One major grid cell, spanning `MAJOR_GRID_INTERVAL` (6) **Grid_Unit** steps — the interval at which **Grid_Renderer** draws major grid lines (**drwr-platform** Requirement 6.2). At the default `gridUnitPx` of 16 a **Major_Grid** is 96 world units.
- **Default_Node_Size**: The size a newly created **Node_Record** is given on drop: its dominant dimension (the larger of the type template's default width/height) is scaled to exactly one **Major_Grid**, then both width and height are rounded to the nearest **Grid_Unit** multiples so the bounding box can align to the grid on all four corners when snap is enabled. Non-square aspect ratios (e.g. equilateral triangle) are preserved approximately, not exactly.
- **AABB_Snap**: Snapping semantics from **shape-transform-overlay** that translate a node so its **Transform_Overlay_Rect** (axis-aligned bounding box) aligns to the document grid. For unrotated, unscaled nodes whose width and height are **Grid_Unit** multiples, translating the overlay origin to a grid intersection places all four bounding-box corners on grid lines.
- **Connectors_Plugin**: The `plugin-connectors` package that registers connector types, routing engines, arrow-head rendering, and full renderer triads.
- **Node_Record**: A node entry in **Document_Store** with common fields (`id`, `type`, `bounds`, `rotation`, `scaleX`, `scaleY`, `zIndex`, `style`, optional `label`) plus type-specific payload via **Node_Json_Adapter**.
- **Base_Bounds**: The node's `bounds` field: position plus intrinsic template `width`/`height` at scale `1`; unchanged by resize (platform-owned).
- **Node_Scale**: Transform scale factors `scaleX` and `scaleY` on **Node_Record**; resize updates these, not **Base_Bounds** dimensions (platform Requirement 2).
- **Scale_Axis**: Resize mode — `'width'` (scaleX only), `'height'` (scaleY only), or `'both'` (both factors; corner handles use uniform scale in MVP).
- **Resize_Handle**: A viewport affordance on a selected node's transformed bounding box for pointer-drag resize along a **Scale_Axis**.
- **Resize_Handle_Tool**: A canvas tool that handles resize-handle drag, dispatches scale commands, and uses **Gesture_Session** coalescing (platform Requirement 11).
- **Connector_Record**: A connector entry in **Document_Store** with `id`, `type`, `source`, `target`, `routing`, `waypoints`, `style`, optional `label`, and optional `arrowStart` / `arrowEnd`.
- **Anchor_Port**: A connection point on a **Node_Record** defined by a port id and a position relative to the node geometry; used as connector endpoints.
- **Port_Definition**: Plugin-supplied metadata for an **Anchor_Port**, including port id and normalized or world-space offset from the node center or bounds.
- **Palette_Item**: Metadata registered with a node type for display in the shape palette (label, icon or preview, and node type id).
- **Shape_Toolbar**: The left sidebar UI listing **Palette_Item** entries from **Node_Registry** for drag-and-drop creation.
- **Properties_Panel**: The right sidebar UI that edits style, routing, arrow heads, and labels for the current selection. Rotation, scale, and z-order step controls were originally panel-bound; later specs move those affordances to on-canvas handles and **Context_Menu** (see Amendments above).
- **Node_Rotation**: The rotation angle in degrees around the center of a node's `bounds`, stored as a common **Node_Record** field (platform-owned); default `0`. Normalized to `[0, 360)` on persist per **drwr-platform** Requirement 2.
- **Rotation_Step**: The fixed angular increment applied by **Rotate_CW** and **Rotate_CCW** controls; default `15` degrees, defined as a configurable constant in the diagram MVP.
- **Rotate_CW**: A control that increases the selected node's **Node_Rotation** by **Rotation_Step** degrees (clockwise).
- **Rotate_CCW**: A control that decreases the selected node's **Node_Rotation** by **Rotation_Step** degrees (counter-clockwise).
- **Rotation_Handle**: A viewport interaction affordance displayed on a selected node (arc handle above the top edge) that allows pointer-drag rotation around the node bounds center.
- **Rotation_Handle_Tool**: A canvas tool registered with **Tool_Registry** that handles pointer capture on **Rotation_Handle** drag and dispatches rotation commands to **Diagram_Engine** without conflicting with select/move or pan tools.
- **Shape_Style**: Visual styling on a **Node_Record**: `fill`, `stroke`, `strokeWidth`, `strokeDasharray` (solid | dashed | dotted), `opacity` (0–1), and optional `cornerRadius` (rectangles only).
- **Connector_Style**: Visual styling on a **Connector_Record**: stroke color, stroke width, dash preset, and opacity.
- **Diagram_Label**: Optional text attached to a node or connector, with `text` content and placement metadata defined by the owning plugin or platform contract.
- **Connection_Tool**: A canvas tool that creates **Connector_Record** instances by dragging from a source **Anchor_Port** to a target **Anchor_Port**.
- **Waypoint_Tool**: A canvas tool activated when a connector is selected; supports adding, dragging, and deleting waypoints on bezier and orthogonal routes.
- **Straight_Routing**: Connector routing mode that draws a polyline through `[sourcePort, ...waypoints, targetPort]`.
- **Bezier_Routing**: Connector routing mode that draws cubic Bézier segments with control points derived from waypoints and port tangents.
- **Orthogonal_Routing**: Connector routing mode that draws Manhattan (90°) segments through waypoints; each segment is horizontal or vertical.
- **Waypoint**: A world-space point in a **Connector_Record**'s `waypoints` array used to influence path geometry for **Straight_Routing**, **Bezier_Routing**, and **Orthogonal_Routing**.
- **Arrow_Head_Kind**: An enumerated arrow decoration at a connector endpoint (e.g. none, triangle, diamond, circle).
- **Endpoint_Ref**: A reference to a connector endpoint consisting of `nodeId` and `portId`.
- **Routing_Context**: Input to a connector type's path computation: source and target **Endpoint_Ref** positions, routing mode, and current waypoints.
- **Path_Geometry**: The computed polyline or curve samples for a connector, used by visual renderers and **Hit_Tester**.
- **Render_Parity**: The property that the same **Diagram_Document** produces equivalent geometry, styling, z-order, and connector paths on **Svg_Surface** and **Canvas2d_Surface** within a documented tolerance.
- **History_State**: The undo/redo availability exposed by **Command_History** (`canUndo`, `canRedo`) via `history:changed` on **Diagram_Event_Bus**; consumed by diagram MVP UI through **drwr-react** hooks.
- **Undo_Redo_Controls**: Keyboard shortcuts and optional toolbar buttons in `apps/drwr` that invoke **Diagram_Engine** `undo()` and `redo()` when **History_State** permits.

## Requirements

### Requirement 1: Basic shapes plugin

**User Story:** As a diagram author, I want a palette of common geometric shapes with connection ports, so that I can build diagrams from standard building blocks.

#### Acceptance Criteria

1. THE **Basic_Shapes_Plugin** SHALL register exactly eight node type ids: `square`, `rectangle`, `diamond`, `triangle`, `circle`, `cylinder`, `postit`, and `text`.
2. FOR ALL node types registered by **Basic_Shapes_Plugin**, THE **Plugin_Host** SHALL receive complete `renderers` objects with **svg**, **canvas2d**, and **json** adapters.
3. WHEN a node of type `square` or `rectangle` is created, THE **Basic_Shapes_Plugin** factory SHALL produce a **Node_Record** whose type template defines the shape's default aspect ratio and SHALL persist type-specific `width`, `height`, and (for `rectangle`) optional `cornerRadius` via **Node_Json_Adapter**.
4. WHEN a node of type `diamond` is created, THE **Basic_Shapes_Plugin** SHALL render it as a rhombus inscribed in the node bounds on both **Svg_Surface** and **Canvas2d_Surface**, and SHALL persist `width` and `height` in the JSON payload.
5. WHEN a node of type `circle` is created, THE **Basic_Shapes_Plugin** SHALL render it as an ellipse matching the node bounds and SHALL persist `rx` and `ry` (or equivalent semi-axis fields) in the JSON payload.
6. WHEN a node of type `cylinder` is created, THE **Basic_Shapes_Plugin** SHALL render a composite cylinder shape (top ellipse, side body, bottom arc) on both visual backends and SHALL persist `width` and `height` in the JSON payload.
7. FOR ALL eight node types, THE **Basic_Shapes_Plugin** SHALL register at least one **Anchor_Port** per node via **Port_Definition** entries retrievable through **Node_Registry** for the given **Node_Record**.
8. FOR ALL eight node types, THE **Basic_Shapes_Plugin** SHALL register a **Palette_Item** with a human-readable label and node type id for use by **Shape_Toolbar**.
9. THE **Basic_Shapes_Plugin** SHALL NOT import `apps/drwr`; it SHALL be installable through **Plugin_Host** alone.
10. THE **Basic_Shapes_Plugin** SHALL have automated tests verifying JSON round-trip equality per node type and non-empty SVG output strings for each type.
11. FOR ALL eight node types, THE **Basic_Shapes_Plugin** **svg** and **canvas2d** renderers SHALL draw inside the platform **Node_Shape_Group** via `drawLocal` in **Base_Bounds** local space; THE platform inner group SHALL apply **Node_Rotation** and **Node_Scale** so shape geometry and **Diagram_Label** text transform with the node.
12. FOR ALL eight node types, THE **Basic_Shapes_Plugin** **json** adapter SHALL NOT duplicate **Node_Rotation** or **Node_Scale** in type-specific payloads; both SHALL persist through common **Node_Record** fields defined by **drwr-platform** Requirement 2.
13. FOR ALL eight node types, THE **Basic_Shapes_Plugin** **Port_Definition** entries SHALL be expressed in local unrotated, unscaled node space; THE plugin or platform helper SHALL map port positions to world space using the full node transform (rotation + scale) when computing **Anchor_Port** positions for **Connection_Tool** and **Connectors_Plugin** routing.
14. THE **Basic_Shapes_Plugin** SHALL have automated tests verifying that non-zero **Node_Rotation** and non-unity **Node_Scale** produce equivalent **Node_Shape_Group** transforms on **Svg_Surface** and **Canvas2d_Surface** for each node type.
15. WHEN a node of type `triangle` is created, THE **Basic_Shapes_Plugin** SHALL render an approximately **equilateral** triangle (base spanning the full bounds width, apex at the top-center) on both visual backends and SHALL persist `width` and `height` in the JSON payload; the type template's default bounds SHALL encode the equilateral aspect ratio `height = width · √3 / 2`. After **Default_Node_Size** grid rounding at toolbar drop (Requirement 2.7), the placed triangle MAY deviate slightly from exact equilateral proportions while remaining visually equilateral.
16. WHEN a node of type `postit` is created, THE **Basic_Shapes_Plugin** SHALL render a sticky-note body (AABB with a folded bottom-right corner and a darker fold flap) on both visual backends; THE factory SHALL use default fill `#fde68a`, stroke `#ca8a04`, and square template bounds (100×100) that do **not** inherit document style defaults (`useDocumentStyleDefaults: false`); THE **json** adapter SHALL persist `width` and `height`.
17. WHEN a node of type `text` is created, THE **Basic_Shapes_Plugin** SHALL render an AABB rectangle on both visual backends with default label text `"Text"`; THE factory SHALL use fill `#ffffff`, stroke `#171717`, `fillOpacity` `0`, `strokeOpacity` `0`, and template bounds 160×40 that do **not** inherit document style defaults (`useDocumentStyleDefaults: false`); THE **Palette_Item** category SHALL be `"common"`; THE **json** adapter SHALL persist `width` and `height`.

### Requirement 2: Toolbar drag-and-drop creation

**User Story:** As a diagram author, I want to drag shapes from a palette onto the canvas, so that I can add elements without drawing them manually.

#### Acceptance Criteria

1. THE **Shape_Toolbar** SHALL list **Palette_Item** entries obtained from **Node_Registry.getPaletteItems()** (or equivalent registry API).
2. WHEN the user begins dragging a **Palette_Item**, THE **Shape_Toolbar** SHALL indicate an active drag operation carrying the associated node type id.
3. WHEN the user drops a palette item onto the diagram area, THE **Diagram_Engine** SHALL create a new **Node_Record** of the corresponding type at the drop position using **AABB_Snap** (see **shape-transform-overlay** Requirement 5) when **Snap_Enabled** is true.
4. WHEN a node is created via toolbar drop, THE **Document_Store** SHALL assign a unique id, default **Shape_Style**, initial `zIndex`, `rotation` of `0`, `scaleX` of `1`, and `scaleY` of `1`, and SHALL emit `node:added` on **Diagram_Event_Bus**.
5. IF the drop occurs outside the diagram area, THEN THE **Diagram_Engine** SHALL NOT create a node.
6. THE **Shape_Toolbar** SHALL be implemented in `apps/drwr` and SHALL dispatch creation commands to **Diagram_Engine** without embedding shape rendering logic.
7. WHEN a node is created via toolbar drop, THE **Diagram_Engine** SHALL give it its **Default_Node_Size**: the dominant dimension of the type template's default bounds SHALL be scaled to exactly one **Major_Grid** (`MAJOR_GRID_INTERVAL` × the document `gridUnitPx`), then both width and height SHALL be rounded to the nearest **Grid_Unit** multiples so that, when **Snap_Enabled** is true, the node's axis-aligned bounding box lands on grid lines at all four corners after **AABB_Snap**.
8. WHEN **Snap_Enabled** is true during move or toolbar drop for an unrotated, unscaled node whose width and height are **Grid_Unit** multiples, THE **AABB_Snap** translation SHALL align all four bounding-box corners to grid intersections (not only the top-left origin).
9. THE spec implementation SHALL include automated tests verifying **Default_Node_Size** grid alignment and all-corner bounding-box snap for each basic shape type when **Snap_Enabled** is true.

### Requirement 3: Node drag

**User Story:** As a diagram author, I want to reposition shapes by dragging them on the canvas, so that I can lay out my diagram interactively.

#### Acceptance Criteria

1. THE **Basic_Shapes_Plugin** (or platform select/move tool registered alongside it) SHALL register a node move interaction that activates when a node is selected or clicked in select mode.
2. WHEN the user presses and drags a selected node, THE **Interaction_Controller** SHALL translate the node's `bounds` by the pointer delta converted to world space.
3. WHEN a node drag completes with **Snap_Enabled** true, THE move tool SHALL apply **AABB_Snap** live during the gesture and commit the last live-snapped pose (see **shape-transform-overlay** Requirement 5); THE **Diagram_Engine** SHALL emit `node:moved` with the node id and new bounds.
4. WHILE a node is being dragged, THE active **Render_Backend** SHALL update the node's visual position without requiring a full document reload.
5. THE node drag behavior SHALL produce identical snapped positions on **Svg_Surface** and **Canvas2d_Surface** for the same pointer input sequence.

### Requirement 4: Styling

**User Story:** As a diagram author, I want to change fill, stroke, and line properties of selected shapes and connectors, so that I can visually distinguish elements.

#### Acceptance Criteria

1. THE **Properties_Panel** SHALL display editable **Shape_Style** fields when a node is selected: `fill`, `stroke`, `opacity`, `strokeWidth`, and `strokeDasharray` (solid, dashed, dotted).
2. WHEN a selected node is type `rectangle`, THE **Properties_Panel** SHALL also display an editable `cornerRadius` field; WHEN the selected node is not a rectangle, THE **Properties_Panel** SHALL hide or disable `cornerRadius`.
3. WHEN the user changes a **Shape_Style** field in **Properties_Panel**, THE **Diagram_Engine** SHALL update the selected **Node_Record** and emit `node:styled` on **Diagram_Event_Bus**.
4. WHEN a connector is selected, THE **Properties_Panel** SHALL display editable **Connector_Style** fields: stroke color, stroke width, dash preset, and opacity.
5. WHEN the user changes a **Connector_Style** field, THE **Diagram_Engine** SHALL update the selected **Connector_Record** and emit a connector styling event on **Diagram_Event_Bus**.
6. THE **Properties_Panel** SHALL NOT mutate **Document_Store** directly; it SHALL dispatch commands through **Diagram_Engine**.
7. WHEN style changes are applied, THE **Svg_Surface** and **Canvas2d_Surface** renderers SHALL reflect the updated styles on the next render pass.
8. *(Superseded for panel by **shape-transform-refinements** Requirements 1 and 9.)* WHEN a node is selected, THE **Properties_Panel** originally displayed **Node_Rotation** numeric input and **Node_Scale** numeric inputs; THE SPA SHALL NOT display those fields after **shape-transform-refinements** is accepted.
9. *(Superseded for panel by **shape-transform-refinements** Requirement 9.)* WHEN the user edits a **Node_Rotation** numeric input in the panel and commits, THE **Diagram_Engine** SHALL update rotation and emit `node:rotated` — panel input removed; rotation commits via **Rotation_Handle** or programmatic commands.
10. *(Superseded for panel by **shape-transform-refinements** Requirement 1.)* WHEN the user edits a **Node_Scale** field in the panel and commits, THE **Diagram_Engine** SHALL update scale — panel inputs removed; scale commits via **Resize_Handle**.
11. *(Superseded for panel by **shape-transform-refinements** Requirement 9.)* THE **Properties_Panel** originally provided **Rotate_CW** and **Rotate_CCW** buttons; THE SPA SHALL NOT display them after **shape-transform-refinements** Requirement 9.
12. WHEN **Rotate_CW** or **Rotate_CCW** is activated (e.g. via programmatic command or a future non-panel affordance), THE **Diagram_Engine** SHALL emit `node:rotated` with the affected node id, previous rotation, and new rotation.

### Requirement 5: Z-order

**User Story:** As a diagram author, I want to control which shapes appear in front of others, so that overlapping elements display correctly.

#### Acceptance Criteria

1. *(Superseded for panel by **shape-transform-refinements** Requirement 9 and **shape-context-menu**.)* THE **Properties_Panel** originally provided bring-forward / send-backward step controls; z-order changes SHALL remain available via **Context_Menu** and command factories.
2. WHEN the user triggers bring-forward on a selected node, THE **Diagram_Engine** SHALL increase that node's `zIndex` so it renders above the node previously occupying the next higher layer, and SHALL emit `node:zChanged`.
3. WHEN the user triggers send-backward on a selected node, THE **Diagram_Engine** SHALL decrease that node's `zIndex` so it renders below the node previously occupying the next lower layer, and SHALL emit `node:zChanged`.
4. THE **Hit_Tester** SHALL respect updated `zIndex` values when determining the topmost element at a point, consistent with **drwr-platform** Requirement 7.
5. WHEN z-order changes, THE **Render_Backend** draw order on both **Svg_Surface** and **Canvas2d_Surface** SHALL match the ascending `zIndex` ordering of nodes (and connectors as defined by platform draw-pass rules).

### Requirement 6: Connectors

**User Story:** As a diagram author, I want to connect shapes via their ports using straight, curved, or orthogonal routes, so that I can express relationships in the diagram.

#### Acceptance Criteria

1. THE **Connectors_Plugin** SHALL register at least one connector type with complete **svg**, **canvas2d**, and **json** adapters via **Connector_Registry**.
2. THE **Connectors_Plugin** SHALL support three routing modes on **Connector_Record**: `straight` (**Straight_Routing**), `bezier` (**Bezier_Routing**), and `orthogonal` (**Orthogonal_Routing**).
3. WHEN **Straight_Routing** is active, THE **Connectors_Plugin** SHALL compute **Path_Geometry** as a polyline through `[sourcePort, ...waypoints, targetPort]`.
4. WHEN **Bezier_Routing** is active, THE **Connectors_Plugin** SHALL compute **Path_Geometry** as cubic Bézier segments with control points derived from waypoints and port tangent directions.
5. WHEN **Orthogonal_Routing** is active, THE **Connectors_Plugin** SHALL compute **Path_Geometry** as a sequence of horizontal and vertical segments through waypoints (Manhattan routing).
6. THE **Connection_Tool** SHALL allow the user to drag from a source **Anchor_Port** to a target **Anchor_Port** whose **Endpoint_Ref** differs from the source (including another port on the same node) and create a **Connector_Record** linking the two **Endpoint_Ref** values on pointer release. THE tool SHALL NOT create a connector when source and target are the same **Endpoint_Ref** (same node and same port).
7. WHILE the **Connection_Tool** is active, THE **Diagram_Engine** SHALL highlight valid target ports when the pointer is near them.
8. WHEN a connector is created, THE **Document_Store** SHALL assign a unique id, default **Connector_Style**, default routing mode (configurable default, e.g. `straight`), empty or computed initial `waypoints`, and SHALL emit `connector:added`.
9. WHEN the user changes routing mode on a selected connector via **Properties_Panel**, THE **Diagram_Engine** SHALL update `routing`, recalculate **Path_Geometry** preserving waypoints where possible, and emit `connector:routingChanged`.
10. THE **Connectors_Plugin** SHALL NOT import `apps/drwr`.

### Requirement 7: Waypoints

**User Story:** As a diagram author, I want to add, move, and remove waypoints on curved and orthogonal connectors, so that I can route lines around obstacles.

#### Acceptance Criteria

1. WHEN a connector with **Bezier_Routing** or **Orthogonal_Routing** is selected, THE **Waypoint_Tool** SHALL display draggable handles at each **Waypoint** in the connector's `waypoints` array.
2. WHEN the user double-clicks a connector segment (straight, bezier, or orthogonal), THE **Waypoint_Tool** SHALL insert a new **Waypoint** at the nearest point on that segment in world space and emit `connector:waypoint:added`.
3. WHEN the user drags a waypoint handle, THE **Diagram_Engine** SHALL update the corresponding **Waypoint** position and emit `connector:waypoint:moved`.
4. WHEN the user deletes a waypoint (e.g. via keyboard Delete/Backspace with the waypoint handle focused, or a context action), THE **Diagram_Engine** SHALL remove the **Waypoint** and emit `connector:waypoint:removed`.
5. WHILE dragging a waypoint on an **Orthogonal_Routing** connector, THE **Waypoint_Tool** SHALL constrain movement so that adjacent segments remain axis-aligned (horizontal or vertical).
6. WHEN waypoints change, THE **Connectors_Plugin** SHALL recalculate **Path_Geometry** and both visual backends SHALL render the updated path on the next draw pass.
7. THE **Waypoint_Tool** SHALL NOT apply to **Straight_Routing** connectors unless waypoints already exist or the user explicitly adds them via double-click.

### Requirement 8: Arrow heads

**User Story:** As a diagram author, I want configurable arrow heads at connector endpoints, so that I can indicate direction of flow or relationship type.

#### Acceptance Criteria

1. THE **Connectors_Plugin** SHALL define an **Arrow_Head_Kind** enumeration including at minimum: `none`, `triangle`, `diamond`, and `circle`.
2. THE **Properties_Panel** SHALL expose selectable `arrowStart` and `arrowEnd` **Arrow_Head_Kind** values when a connector is selected.
3. WHEN the user sets `arrowStart` or `arrowEnd`, THE **Diagram_Engine** SHALL persist the value on **Connector_Record** and re-render the connector on the active **Render_Backend**.
4. THE **Connectors_Plugin** **svg** renderer SHALL draw arrow heads using SVG markers or equivalent path geometry at the corresponding endpoint aligned to **Path_Geometry** tangent.
5. THE **Connectors_Plugin** **canvas2d** renderer SHALL draw equivalent arrow head geometry using shared path helpers from `packages/drwr-core` (`src/geometry/`) aligned to **Path_Geometry** tangent.
6. THE **Connectors_Plugin** **json** adapter SHALL persist `arrowStart` and `arrowEnd` through JSON round-trip without loss.
7. WHEN **Arrow_Head_Kind** is `none` at an endpoint, THE visual renderers SHALL omit decoration at that endpoint.

### Requirement 9: Labels

**User Story:** As a diagram author, I want to attach editable text labels to shapes and connectors, so that I can annotate my diagram.

#### Acceptance Criteria

1. THE **Properties_Panel** SHALL provide a text field to view and edit the `label.text` of the selected node or connector.
2. WHEN the user sets or clears label text, THE **Diagram_Engine** SHALL update the `label` field on the selected **Node_Record** or **Connector_Record** and re-render on the active **Render_Backend**.
3. WHEN a node has a **Diagram_Label**, THE **Basic_Shapes_Plugin** renderers SHALL draw the label text within or adjacent to the node bounds according to plugin-defined placement rules on both **Svg_Surface** and **Canvas2d_Surface**.
4. WHEN a connector has a **Diagram_Label**, THE **Connectors_Plugin** renderers SHALL draw the label at a placement derived from **Path_Geometry** (e.g. midpoint) on both visual backends.
5. THE **Node_Json_Adapter** and **Connector_Json_Adapter** SHALL persist label text and placement metadata through JSON round-trip.
6. IF label text is empty or whitespace-only after trim, THEN THE **Diagram_Engine** MAY store `label` as undefined and THE renderers SHALL omit label drawing.

### Requirement 10: Selection UX

**User Story:** As a diagram author, I want to select nodes and connectors reliably, so that I can inspect and edit them in the properties panel.

#### Acceptance Criteria

1. THE diagram MVP SHALL support single selection of either one node or one connector at a time via click on the diagram area using platform **Hit_Tester** behavior.
2. WHEN the user selects a node, THE **Properties_Panel** SHALL show node **Shape_Style** fields and label editing (including **Label_Alignment_Grid** when the node has label text per **label-editing-alignment**); connector-specific fields SHALL be hidden. THE panel SHALL NOT show **Node_Rotation**, **Node_Scale**, or z-order step controls after **shape-transform-refinements** Requirements 1 and 9.
3. WHEN the user selects a connector, THE **Properties_Panel** SHALL show **Connector_Style** fields, routing mode, arrow head settings, and label editing; node-specific fields (e.g. `cornerRadius`) SHALL be hidden.
4. WHEN the user clicks empty diagram space, THE **Diagram_Engine** SHALL clear selection and **Properties_Panel** SHALL show no element-specific fields (or a neutral empty state).
5. Multi-select (shift-click or marquee) MAY be deferred to a later spec; IF not implemented, THE **Diagram_Engine** SHALL replace the previous selection on each new click rather than accumulate selections.

### Requirement 11: SPA integration

**User Story:** As a diagram author, I want a complete editor layout where I can create, style, connect, save, and reload diagrams, so that I can use drwr as a functional diagram tool.

#### Acceptance Criteria

1. THE `apps/drwr` SPA SHALL register **Basic_Shapes_Plugin** and **Connectors_Plugin** with **Plugin_Host** at startup.
2. THE SPA layout SHALL include: **Shape_Toolbar** on the left, **Diagram_Host** in the center, and **Properties_Panel** on the right.
3. THE SPA MAY include a top bar with document name, zoom percentage, **Grid_Unit** setting, and **Render_Backend** toggle (`svg` | `canvas2d`) as provided by **drwr-platform**.
4. THE SPA SHALL NOT embed shape or connector rendering logic; it SHALL bind UI controls to **Diagram_Engine** commands and hooks from **drwr-react**.
5. WHEN the user performs create → style → rotate → scale → connect → undo → save → reload on a diagram, THE **IndexedDB_Repository** SHALL persist and restore the post-undo document state (save after undo SHALL reflect the reverted state), including all nodes, connectors, **Node_Rotation** and **Node_Scale** values, styles, labels, waypoints, arrow heads, and z-order without data loss.
6. WHEN the user performs redo after undo in the integration flow in criterion 5, THE restored document after save → reload SHALL match the pre-undo state for all persisted fields.
7. THE integration flow in criteria 5 and 6 SHALL succeed with **Render_Backend_Kind** set to `svg` and SHALL be repeated with **Render_Backend_Kind** set to `canvas2d` with equivalent restored content.
8. THE `apps/drwr` SPA SHALL have automated tests (Vitest + Testing Library) verifying that toolbar drop dispatches node creation, **Properties_Panel** dispatches style updates, **Render_Backend** toggle re-renders the scene, and **Undo_Redo_Controls** dispatch undo/redo through **Diagram_Engine**.
9. THE SPA SHALL clip diagram paint (nodes, connectors, selection chrome, and other canvas overlays owned by the drawing surface) to the **Diagram_Host** drawing area so that content NEVER visually covers **Shape_Toolbar** or **Properties_Panel**, including when shapes are panned or zoomed under those chrome regions.
10. THE **Shape_Toolbar** and **Properties_Panel** SHALL render with an opaque background so editor chrome remains readable when adjacent to the canvas edge.

### Requirement 12: Render parity

**User Story:** As a developer, I want SVG and Canvas 2D backends to render the same diagram equivalently, so that backend choice does not change the author's diagram semantics.

#### Acceptance Criteria

1. FOR ALL node types in **Basic_Shapes_Plugin**, THE **Svg_Surface** and **Canvas2d_Surface** renderers SHALL produce **Render_Parity** for bounds, **Shape_Style** application, **Diagram_Label** placement, **Node_Rotation**, and **Node_Scale** transform application (including non-zero angles and non-unity scale factors).
2. FOR ALL routing modes in **Connectors_Plugin**, THE visual backends SHALL produce **Render_Parity** for **Path_Geometry**, **Connector_Style**, **Arrow_Head_Kind** decorations, and connector **Diagram_Label** placement.
3. WHEN a **Diagram_Document** contains nodes with non-zero **Node_Rotation** and/or non-unity **Node_Scale**, THE same document state SHALL render with equivalent transformed node geometry, label orientation, and connector endpoint positions on **Svg_Surface** and **Canvas2d_Surface** within a documented tolerance.
4. THE diagram MVP SHALL include automated parity tests in Vitest that compare bounds, transformed corner positions, **NodeShapeGroup** transform matrices, and path sample points (within a documented pixel/world-unit tolerance) for representative **Diagram_Document** fixtures — including fixtures with rotated and scaled nodes and attached connectors — on both backends.
5. THE diagram MVP SHALL include JSON round-trip tests per shape type and connector configuration (routing mode, waypoints, arrow heads, labels, **Node_Rotation**, **Node_Scale**) verifying **Document_Store** equality after serialize → deserialize.
6. WHEN `zIndex` or draw order differs among overlapping elements, BOTH visual backends SHALL resolve overlap stacking identically for the same document state.

### Requirement 13: Shape rotation

**User Story:** As a diagram author, I want to rotate any shape to an arbitrary angle using toolbar controls, a numeric input, or a drag handle, so that I can orient elements freely while keeping connectors attached.

#### Acceptance Criteria

1. WHEN a node of any of the five **Basic_Shapes_Plugin** types is selected, THE diagram MVP SHALL allow changing its **Node_Rotation** via **Rotation_Handle** pointer drag. Panel rotation controls (numeric input, **Rotate_CW**, **Rotate_CCW**) were removed per **shape-transform-refinements** Requirement 9.
2. WHEN **Rotate_CW** is activated on a selected node, THE **Diagram_Engine** SHALL increase that node's **Node_Rotation** by **Rotation_Step** degrees (default `15`) and emit `node:rotated`.
3. WHEN **Rotate_CCW** is activated on a selected node, THE **Diagram_Engine** SHALL decrease that node's **Node_Rotation** by **Rotation_Step** degrees and emit `node:rotated`.
4. *(Superseded for panel by **shape-transform-refinements** Requirement 9.)* WHEN the user commits a value in a **Properties_Panel** numeric angle input, THE **Diagram_Engine** SHALL set rotation — panel input removed; use **Rotation_Handle** or `SetNodeRotationCommand` programmatically.
5. WHEN a selected node is displayed, THE **Rotation_Handle_Tool** SHALL render a **Rotation_Handle** above the top edge of the node's oriented bounding box (accounting for current **Node_Rotation**).
6. WHEN the user presses and drags the **Rotation_Handle**, THE **Rotation_Handle_Tool** SHALL update the selected node's **Node_Rotation** continuously from pointer angle around the node bounds center and SHALL commit exactly one undoable **Execution_Command** on pointer release (consistent with **Gesture_Session** coalescing in **drwr-platform** Requirement 11).
7. WHILE **Rotation_Handle** drag is active, THE **Rotation_Handle_Tool** SHALL capture pointer events so that pan, zoom, and node-move tools do not intercept the gesture.
8. FOR ALL five **Basic_Shapes_Plugin** node types, rotation SHALL apply through the shared node transform wrapper; local shape geometry definitions SHALL remain unrotated in plugin code.
9. WHEN a node's **Node_Rotation** changes, THE **Connectors_Plugin** SHALL recompute **Path_Geometry** for every **Connector_Record** attached to that node so that connector endpoints remain at the updated world-space **Anchor_Port** positions; connectors themselves SHALL NOT receive a rotation field.
10. WHEN `node:rotated` is emitted, THE **Diagram_Engine** SHALL invalidate and re-render affected connector paths on the active **Render_Backend** using the same waypoint-preservation policy as `node:moved` (recompute path through existing waypoints where applicable).
11. WHEN a diagram containing rotated nodes is saved and reloaded via **IndexedDB_Repository**, THE restored **Diagram_Document** SHALL preserve each node's **Node_Rotation** and attached connector routing without data loss.
12. THE diagram MVP SHALL include automated tests for: **Rotation_Handle** drag updating angle; connector path endpoints following rotated ports; and JSON round-trip of rotated nodes with attached connectors. Panel CW/CCW tests were removed with panel rotation controls (**shape-transform-refinements** Requirement 9).
13. THE **Rotation_Handle_Tool** and rotation commands SHALL NOT be implemented inside React shape components; pointer handling SHALL live in the viewport tool layer registered via **Tool_Registry**.

### Requirement 14: Undo and redo UX

**User Story:** As a diagram author, I want keyboard shortcuts and optional toolbar controls to undo and redo my edits, so that I can recover from mistakes without manually reversing each change.

#### Acceptance Criteria

1. WHEN the user presses Ctrl+Z (Cmd+Z on macOS), THE `apps/drwr` SPA SHALL call **Diagram_Engine** `undo()` IF `canUndo()` is true.
2. WHEN the user presses Ctrl+Shift+Z or Ctrl+Y (Cmd+Shift+Z or Cmd+Y on macOS), THE `apps/drwr` SPA SHALL call **Diagram_Engine** `redo()` IF `canRedo()` is true.
3. THE `apps/drwr` SPA MAY expose **Undo_Redo_Controls** as toolbar buttons that call the same **Diagram_Engine** `undo()` and `redo()` methods and SHALL disable each button when the corresponding `canUndo()` or `canRedo()` is false.
4. THE **drwr-react** package SHALL provide a hook (e.g. `useHistoryState`) subscribed to `history:changed` on **Diagram_Event_Bus** that returns **History_State** `{ canUndo, canRedo }`.
5. Undo and redo SHALL correctly reverse and re-apply at minimum: node create/delete, node move (gesture-coalesced), node scale on width / height / both axes (gesture-coalesced), style edits, z-order changes, connector create/delete, routing changes, waypoint add/move/remove, label edits, and node rotation.
6. THE diagram MVP SHALL have automated tests verifying that keyboard shortcuts dispatch undo/redo to **Diagram_Engine** and that **Undo_Redo_Controls** and **drwr-react** hook disabled states track `history:changed` emissions from **Command_History**.

### Requirement 15: Shape resize (transform scale)

**User Story:** As a diagram author, I want to resize shapes by dragging handles or editing scale values, scaling width only, height only, or both axes together, so that I can adjust element size without distorting the base template geometry stored in **Base_Bounds**.

#### Acceptance Criteria

1. WHEN a node of any of the five **Basic_Shapes_Plugin** types is selected, THE diagram MVP SHALL display **Resize_Handle** affordances on the transformed bounding box: east/west for **Scale_Axis** `'width'`, north/south for `'height'`, and corners for `'both'`.
2. WHEN the user drags an east or west **Resize_Handle**, THE **Resize_Handle_Tool** SHALL update `scaleX` only, leave `scaleY` unchanged, and SHALL NOT mutate **Base_Bounds** `width` or `height`.
3. WHEN the user drags a north or south **Resize_Handle**, THE **Resize_Handle_Tool** SHALL update `scaleY` only, leave `scaleX` unchanged, and SHALL NOT mutate **Base_Bounds** dimensions.
4. WHEN the user drags a corner **Resize_Handle**, THE **Resize_Handle_Tool** SHALL update both `scaleX` and `scaleY` using **uniform scale** (same factor on both axes) for MVP.
5. WHEN a resize drag completes, THE **Diagram_Engine** SHALL commit exactly one undoable **Execution_Command** on pointer release (consistent with **Gesture_Session** in **drwr-platform** Requirement 11) and SHALL emit `node:scaled`.
6. WHILE a **Resize_Handle** drag is active, THE **Resize_Handle_Tool** SHALL capture pointer events so pan, node-move, and rotation-handle tools do not intercept the gesture.
7. FOR ALL five **Basic_Shapes_Plugin** node types, resize SHALL apply through the platform **Node_Shape_Group** inner transform; plugin `drawLocal` geometry SHALL remain defined in **Base_Bounds** local space.
8. WHEN a node's **Node_Scale** changes, THE **Connectors_Plugin** SHALL recompute **Path_Geometry** for every **Connector_Record** attached to that node (same policy as `node:rotated` / `node:moved`).
9. WHEN a diagram containing scaled nodes is saved and reloaded via **IndexedDB_Repository**, THE restored **Diagram_Document** SHALL preserve each node's `scaleX`, `scaleY`, and **Base_Bounds** without data loss.
10. THE diagram MVP SHALL include automated tests for: width-only, height-only, and uniform corner resize; undo/redo of scale commands; connector endpoints following scaled ports; and JSON round-trip of scaled nodes with attached connectors.
11. THE **Resize_Handle_Tool** SHALL NOT be implemented inside React shape components; pointer handling SHALL live in the viewport tool layer registered via **Tool_Registry**.

## Open questions

1. **Default connector routing mode** — Should new connectors default to `straight`, `orthogonal`, or the last-used mode? (Proposal: `straight` for MVP simplicity.)
2. **Label inline editing** — Should MVP support double-click on-canvas label edit, or is **Properties_Panel** text field sufficient? (Proposal: panel-only for MVP; inline edit deferred.)
3. **Port hover affordance** — Exact visual treatment for port highlights during **Connection_Tool** drag (outline, dot, or magnet radius) to be finalized in design.
4. **Rotation numeric input range** — Should the **Properties_Panel** angle field accept signed angles (−180…180) or only display/store `[0, 360)`? (Proposal: display and edit in `[0, 360)` to match platform normalization on persist; design may document input UX for values outside range.)
5. **Label upright mode** — Should labels remain readable (upright) at extreme rotation angles? (Proposal: labels rotate and scale with the node for MVP; optional "keep label upright" deferred.)
6. **Non-uniform corner scale** — Should corner handles support independent X/Y scaling (e.g. Shift modifier)? (Proposal: uniform only for MVP; independent scaling deferred.)
