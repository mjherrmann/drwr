/**
 * Platform engine configuration constants.
 *
 * Central home for tunable defaults referenced across engine modules so that
 * limits are defined once (see execution rule: config constants land in a single
 * module per spec). Values may be overridden at call sites that accept options.
 */

/** Minimum permitted per-axis node scale factor (Requirement 2.9). */
export const MIN_NODE_SCALE = 0.05;

/** Maximum permitted per-axis node scale factor (Requirement 2.9). */
export const MAX_NODE_SCALE = 500;

/** Default maximum number of undoable entries retained by Command_History (Requirement 11.7). */
export const DEFAULT_MAX_HISTORY_DEPTH = 100;

/** Default debounce delay, in milliseconds, before an auto-save fires (Requirement 8.6). */
export const DEFAULT_AUTOSAVE_DELAY_MS = 500;

/** Default viewport zoom limits (Requirement 5.5). */
export const DEFAULT_MIN_ZOOM = 0.01;
export const DEFAULT_MAX_ZOOM = 10.0;

/** Number of minor grid units between major grid lines (Requirement 6.2). */
export const MAJOR_GRID_INTERVAL = 6;

/** Minimum acceptable on-screen minor-cell size as a fraction of base at 100% zoom. */
export const GRID_ZOOM_SCALE_MIN = 0.5;

/** Maximum acceptable on-screen minor-cell size as a fraction of base at 100% zoom. */
export const GRID_ZOOM_SCALE_MAX = 1.5;

/** Maximum distance from a connector path for a hit (screen px; converted via zoom). */
export const CONNECTOR_HIT_TOLERANCE = 6;

/** Transform overlay stroke color (slate-500), distinct from selection `#2563eb`. */
export const TRANSFORM_OVERLAY_STROKE = "#64748b";

/** Transform overlay stroke opacity. */
export const TRANSFORM_OVERLAY_OPACITY = 0.55;

/** SVG stroke-dasharray for the transform overlay (world-space units). */
export const TRANSFORM_OVERLAY_DASH = "6 4";

/** Transform overlay stroke width in world units. */
export const TRANSFORM_OVERLAY_STROKE_WIDTH = 1.5;

/**
 * Max screen-space distance (px) for a *center* Snap_Candidate to be eligible.
 * Origin/edge grid snap stays always eligible (every display minor unit) so
 * mid-cell poses still lock to the grid; an in-threshold center candidate
 * beats a closer origin grid so peer center align remains reachable.
 * Convert at call sites: `thresholdWorld = SNAP_THRESHOLD_SCREEN_PX / zoom`
 * (when zoom ≤ 0, treat the screen constant as world units).
 */
export const SNAP_THRESHOLD_SCREEN_PX = 6;

/**
 * Snap guide stroke color (green-500). Shown only when an actual snap fires.
 * Distinct from cyan perimeter guides and grey grid lines.
 */
// export const SNAP_GUIDE_STROKE = "#1da102";
export const SNAP_GUIDE_STROKE = "#f6a001";

/** Snap guide stroke opacity. */
export const SNAP_GUIDE_OPACITY = 0.9;

/** SVG stroke-dasharray for snap guides (screen px; zoom-compensated at draw). */
export const SNAP_GUIDE_DASH = "12 8";

/** Snap guide stroke width in screen px (zoom-compensated at draw time). */
export const SNAP_GUIDE_STROKE_WIDTH = 2;

/**
 * Perimeter guide stroke color (cyan-500). Always shown during drag on the
 * subject AABB edges: top, bottom, left, right.
 */
export const PERIMETER_GUIDE_STROKE = "#06b6d4";

/** Perimeter guide stroke opacity. */
export const PERIMETER_GUIDE_OPACITY = 0.8;

/** SVG stroke-dasharray for perimeter guides (screen px; zoom-compensated at draw). */
export const PERIMETER_GUIDE_DASH = "8 6";

/** Perimeter guide stroke width in screen px (zoom-compensated at draw time). */
export const PERIMETER_GUIDE_STROKE_WIDTH = 2;

/** Opacity for the in-place placement ghost drawn during palette / file drag-over. */
export const PLACEMENT_GHOST_OPACITY = 0.85;

/**
 * Typical pointer cursor radius (screen px). Base unit for port magnets, hover
 * bands, and spacing to selection chrome on fine pointers.
 */
export const CURSOR_HIT_RADIUS_PX = 8;

/** Typical cursor width (diameter) in screen px. */
export const CURSOR_HIT_WIDTH_PX = CURSOR_HIT_RADIUS_PX * 2;

/**
 * Hover band around the shape outline — on the perimeter and just outside
 * (one cursor radius).
 */
export const SHAPE_HOVER_SLOP_PX = CURSOR_HIT_RADIUS_PX;

/**
 * Magnet radius for port pickup during connection drag (screen px).
 * One cursor radius — extends outward from the attachment, not into the interior.
 */
export const PORT_MAGNET_RADIUS = CURSOR_HIT_RADIUS_PX;

/**
 * Idle start-arrow silhouette (screen px). Shared by connect overlay draw and
 * outside-body cardinal port claim so the hover/hit zone covers the drawn tip.
 * Visual size is independent of {@link CURSOR_HIT_RADIUS_PX} (port magnets stay
 * cursor-sized; arrows stay large for discoverability).
 */
export const PORT_START_ARROW_LENGTH_PX = 40;
export const PORT_START_ARROW_INSET_PX = 16;
/** Attachment → tip along the outward normal (`length - inset`). */
export const PORT_START_ARROW_OUTWARD_PX =
  PORT_START_ARROW_LENGTH_PX - PORT_START_ARROW_INSET_PX;
/**
 * Outside-body connect/hover claim past the attachment (screen px).
 * Covers the arrow tip with a small pad; kept below {@link SELECTION_BOX_PADDING}
 * so padded mid-edge resize handles remain reachable.
 */
export const PORT_START_ARROW_CLAIM_PX = PORT_START_ARROW_OUTWARD_PX + 2;

/** Hold duration before a touch long-press opens the context menu (Requirement 5.1). */
export const LONG_PRESS_MS = 500;

/** Max screen movement (px) allowed while a long-press is pending (Requirement 5.2). */
export const LONG_PRESS_MOVE_PX = 8;

/** Minimum screen-space hit radius for touch-friendly resize/rotation handles (Requirement 7). */
export const TOUCH_HIT_MIN_RADIUS_PX = 24;

/** Minimum screen-space hit size for connector endpoints / waypoints (Requirement 7.3). */
export const CONNECTOR_HANDLE_HIT_MIN_PX = 20;

/**
 * Offer-set chord spacing as a multiple of Effective_Grid_Unit.
 * 2 → roughly half as many connection points as 1× grid spacing.
 */
export const PORT_OFFER_SPACING_GRID_UNITS = 2;

/** Active tool id for connect (port-to-port) authoring. */
export const CONNECT_TOOL_ID = "connect";

/** Active tool id for selection and default canvas interaction. */
export const SELECT_TOOL_ID = "select";

/**
 * Minimum pointer movement (screen px) before a press becomes a drag.
 * Shared by Move_Node_Tool, Marquee_Select_Tool, and right-button pan.
 */
export const POINTER_DRAG_THRESHOLD_PX = 3;

/**
 * Padding around node bounds for selection chrome (screen px; via zoom).
 * Independent of node scale — chrome gap stays fixed on screen as shapes resize
 * and as the viewport zooms. Four cursor widths from the shape bounds AABB
 * (not the silhouette), so diamonds keep an upright rectangular frame.
 */
export const SELECTION_BOX_PADDING = CURSOR_HIT_WIDTH_PX * 4;


/** Shift+drag rotation snap step in degrees (transform tools). */
export const ROTATION_STEP_DEG = 15;

/** Maximum number of user custom colours stored on a diagram document. */
export { MAX_DOCUMENT_CUSTOM_COLORS } from "@drwr/types";

/** Default routing for newly created connectors when no plugin override applies. */
export const DEFAULT_CONNECTOR_ROUTING = "straight" as const;

