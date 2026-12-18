/**
 * Frame node type — Common-palette section container.
 *
 * Capability flags drive Frame_Z_Band, non-rotation, and locked outside-top-left
 * labels. Renderers are local AABB + label (no corner radius).
 */

import {
  createNodeRecord,
  DEFAULT_GRID_UNIT_PX,
  FALLBACK_DIAGRAM_DEFAULTS,
  MAJOR_GRID_INTERVAL,
  TOOL_CATEGORIES,
  type NodeRecord,
  type NodeTypeDefinition,
  type PaletteItem,
} from "@drwr/core";

import { createFrameAabbRenderers } from "./renderUtils";
import { drawFramePaletteIcon } from "./paletteIcon";

export const FRAME_TYPE_ID = "frame";
export const FRAME_MAJOR_GRID_SPAN = 5;
export const FRAME_DEFAULT_FILL = "#ffffff";
export const FRAME_DEFAULT_STROKE = "#71717a";

/** World size for `FRAME_MAJOR_GRID_SPAN` major cells at the given grid unit. */
export function frameDefaultSize(gridUnitPx: number): {
  readonly width: number;
  readonly height: number;
} {
  const cell = MAJOR_GRID_INTERVAL * Math.max(1, gridUnitPx);
  const span = FRAME_MAJOR_GRID_SPAN * cell;
  return { width: span, height: span };
}

const DEFAULT_SIZE = frameDefaultSize(DEFAULT_GRID_UNIT_PX);

const DEFAULT_FRAME_LABEL = {
  text: "Frame",
  align: "left" as const,
  verticalAlign: "above" as const,
  fontSize: FALLBACK_DIAGRAM_DEFAULTS.labelFontSize,
  fontFamily: FALLBACK_DIAGRAM_DEFAULTS.labelFontFamily,
  fontWeight: FALLBACK_DIAGRAM_DEFAULTS.labelFontWeight,
  color: FALLBACK_DIAGRAM_DEFAULTS.labelColor,
};

const palette: PaletteItem = {
  typeId: FRAME_TYPE_ID,
  label: "Frame",
  category: "common",
};

export function createFrameNodeType(): NodeTypeDefinition {
  return {
    typeId: FRAME_TYPE_ID,
    useDocumentStyleDefaults: false,
    scaleTemplateToMajorGrid: false,
    defaultMajorGridSpan: FRAME_MAJOR_GRID_SPAN,
    stackBand: "frame",
    supportsRotation: false,
    supportsContextMenu: false,
    lockLabelAlignment: { align: "left", verticalAlign: "above" },
    supportedToolCategories: [
      TOOL_CATEGORIES.style,
      TOOL_CATEGORIES.label,
      TOOL_CATEGORIES.group,
    ],
    createDefault(partial?: Partial<NodeRecord>): NodeRecord {
      const base = createNodeRecord({
        id: partial?.id ?? ("frame-placeholder" as NodeRecord["id"]),
        type: FRAME_TYPE_ID,
        bounds: partial?.bounds ?? {
          x: 0,
          y: 0,
          width: DEFAULT_SIZE.width,
          height: DEFAULT_SIZE.height,
        },
        rotation: 0,
        style: partial?.style ?? {
          fill: FRAME_DEFAULT_FILL,
          stroke: FRAME_DEFAULT_STROKE,
          strokeWidth: 1,
          strokeDasharray: "solid",
          fillOpacity: 1,
          strokeOpacity: 1,
        },
        label: partial?.label ?? DEFAULT_FRAME_LABEL,
      });
      return partial === undefined ? base : { ...base, ...partial, rotation: 0 };
    },
    getPorts: () => [],
    palette,
    // Crop-mark glyph — distinct from Square; canvas still uses AABB rect.
    palettePreview: {
      bounds: { width: 40, height: 40 },
      label: { text: "" },
      drawSvg: drawFramePaletteIcon,
    },
    renderers: createFrameAabbRenderers(),
  };
}
