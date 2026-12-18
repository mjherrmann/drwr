import type { NodeTypeDefinition } from "@drwr/core";
import { TOOL_CATEGORIES } from "@drwr/core";

import { outlineOutwardNormal, projectPortAttachment } from "../ports/outlineAttachment";
import { createCircleNodeType } from "./circle";
import { createCylinderNodeType } from "./cylinder";
import { createDiamondNodeType } from "./diamond";
import { createParallelogramNodeType } from "./parallelogram";
import { createPostitNodeType } from "./postit";
import { createRectangleNodeType } from "./rectangle";
import {
  createHexagonNodeType,
  createOctagonNodeType,
  createPentagonNodeType,
} from "./regularPolygon";
import { createSquareNodeType } from "./square";
import { createStickmanNodeType } from "./stickman";
import { createTextNodeType } from "./text";
import { createTriangleNodeType } from "./triangle";

export { CIRCLE_TYPE_ID } from "./circle";
export { CYLINDER_TYPE_ID } from "./cylinder";
export { cylinderRadii, cylinderSilhouetteRing } from "./cylinderOutline";
export { DIAMOND_TYPE_ID } from "./diamond";
export {
  applyCornerRadiusPayload,
  effectiveWorldCornerRadius,
  getCornerRadius,
  localAabbCornerRadii,
  maxAabbWorldCornerRadius,
} from "./cornerRadius";
export { PARALLELOGRAM_TYPE_ID, parallelogramVertices } from "./parallelogram";
export { POSTIT_TYPE_ID, postitBodyVertices, postitFoldSize } from "./postit";
export { RECTANGLE_TYPE_ID, applyRectanglePayload, getRectangleCornerRadius } from "./rectangle";
export {
  FLAT_TOP_START_ANGLE,
  HEXAGON_TYPE_ID,
  OCTAGON_TYPE_ID,
  PENTAGON_TYPE_ID,
  regularPolygonVertices,
} from "./regularPolygon";
export { SQUARE_TYPE_ID } from "./square";
export { STICKMAN_TYPE_ID, stickmanLayout } from "./stickman";
export { TEXT_TYPE_ID } from "./text";
export { TRIANGLE_TYPE_ID } from "./triangle";

export const BASIC_SHAPE_TYPE_IDS = [
  "square",
  "rectangle",
  "diamond",
  "parallelogram",
  "triangle",
  "pentagon",
  "hexagon",
  "octagon",
  "circle",
  "cylinder",
  "stickman",
  "postit",
  "text",
] as const;

/** Types that expose corner-radius Properties controls (pre-migration allowlist). */
const CORNER_RADIUS_TYPE_IDS = new Set<string>([
  "square",
  "rectangle",
  "diamond",
  "parallelogram",
  "triangle",
  "pentagon",
  "hexagon",
  "octagon",
]);

const CORNER_RADIUS_CATEGORIES = [
  TOOL_CATEGORIES.style,
  TOOL_CATEGORIES.cornerRadius,
  TOOL_CATEGORIES.label,
  TOOL_CATEGORIES.align,
  TOOL_CATEGORIES.group,
] as const;

const STYLE_LABEL_ALIGN_CATEGORIES = [
  TOOL_CATEGORIES.style,
  TOOL_CATEGORIES.label,
  TOOL_CATEGORIES.align,
  TOOL_CATEGORIES.group,
] as const;

function withOutlineAttachment(def: NodeTypeDefinition): NodeTypeDefinition {
  return {
    ...def,
    // Prefer type-owned handlers (polygon factories); fall back to the central map
    // for circle / cylinder / AABB and any type that does not bind its own.
    projectPortAttachment:
      def.projectPortAttachment ?? ((node, markerLocal) => projectPortAttachment(node, markerLocal)),
    portOutwardNormal:
      def.portOutwardNormal ?? ((node, attachmentLocal) => outlineOutwardNormal(node, attachmentLocal)),
  };
}

function withSupportedToolCategories(def: NodeTypeDefinition): NodeTypeDefinition {
  return {
    ...def,
    supportedToolCategories: CORNER_RADIUS_TYPE_IDS.has(def.typeId)
      ? CORNER_RADIUS_CATEGORIES
      : STYLE_LABEL_ALIGN_CATEGORIES,
  };
}

export function createBasicShapeNodeTypes(): readonly NodeTypeDefinition[] {
  return [
    createSquareNodeType(),
    createRectangleNodeType(),
    createDiamondNodeType(),
    createParallelogramNodeType(),
    createTriangleNodeType(),
    createPentagonNodeType(),
    createHexagonNodeType(),
    createOctagonNodeType(),
    createCircleNodeType(),
    createCylinderNodeType(),
    createStickmanNodeType(),
    createPostitNodeType(),
    createTextNodeType(),
  ]
    .map(withOutlineAttachment)
    .map(withSupportedToolCategories);
}
