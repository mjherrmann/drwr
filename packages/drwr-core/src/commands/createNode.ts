/**
 * Factory for creating nodes at a snapped grid position (toolbar drop).
 */

import { MAJOR_GRID_INTERVAL } from "../config";
import { snapNodeAabbTranslationDelta, snapRectDimensions } from "../geometry";
import type { AddNodeCommand } from "./nodeCommands";
import { nextDocumentZIndex } from "./documentZIndex";
import { planFrameBandInsert } from "./frameZBand";
import { createAddNodeCommand } from "./factories";
import type { NodeRegistry, NodeTypeDefinition } from "../plugins/types";
import type { IDocumentStore } from "../store";
import { effectiveDiagramDefaults, type Point, type Rect } from "../types";

export interface CreateNodeCommandOptions {
  readonly gridUnitPx?: number;
  readonly zIndex?: number;
  /** Override the document's `snapEnabled` (defaults to the document grid setting). */
  readonly snapEnabled?: boolean;
}

/**
 * Scale a shape's template bounds so that its dominant dimension equals one
 * major grid, then snap both width and height to grid-unit multiples so the
 * bounding box corners can land on grid lines when the origin is snapped.
 */
export function scaleBoundsToMajorGrid(
  bounds: Pick<Rect, "width" | "height">,
  gridUnit: number,
): { readonly width: number; readonly height: number } {
  const dominant = Math.max(bounds.width, bounds.height);
  if (gridUnit <= 0 || dominant <= 0) {
    return { width: bounds.width, height: bounds.height };
  }
  const factor = (MAJOR_GRID_INTERVAL * gridUnit) / dominant;
  return snapRectDimensions(
    {
      width: bounds.width * factor,
      height: bounds.height * factor,
    },
    gridUnit,
  );
}

function resolveCreateNodeSize(
  def: Pick<NodeTypeDefinition, "defaultMajorGridSpan" | "scaleTemplateToMajorGrid">,
  templateBounds: Pick<Rect, "width" | "height">,
  gridUnit: number,
): { readonly width: number; readonly height: number } {
  if (def.defaultMajorGridSpan != null) {
    const span = def.defaultMajorGridSpan * MAJOR_GRID_INTERVAL * gridUnit;
    return snapRectDimensions({ width: span, height: span }, gridUnit);
  }
  if (def.scaleTemplateToMajorGrid === false) {
    return snapRectDimensions(
      { width: templateBounds.width, height: templateBounds.height },
      gridUnit,
    );
  }
  return scaleBoundsToMajorGrid(templateBounds, gridUnit);
}

/**
 * Build an {@link AddNodeCommand} for a new node of `typeId` at `worldPosition`,
 * with defaults (`rotation: 0`, `scaleX`/`scaleY: 1`, default style). The node's
 * default size is scaled so its dominant dimension spans one major grid (see
 * {@link scaleBoundsToMajorGrid}). When snap is enabled the node's transform-overlay
 * AABB origin is snapped to the grid; when disabled the raw world position is used.
 */
export function createCreateNodeCommand(
  nodeRegistry: NodeRegistry,
  store: IDocumentStore,
  typeId: string,
  worldPosition: Point,
  options: CreateNodeCommandOptions = {},
): AddNodeCommand {
  const def = nodeRegistry.get(typeId);
  if (def === undefined) {
    throw new Error(
      `createCreateNodeCommand failed: node type '${typeId}' is not registered`,
    );
  }

  const doc = store.getDocument();
  const gridUnit = options.gridUnitPx ?? doc.grid.gridUnitPx;
  const snapEnabled = options.snapEnabled ?? doc.grid.snapEnabled;

  const template = def.createDefault();
  const size = resolveCreateNodeSize(def, template.bounds, gridUnit);
  const framePlan =
    options.zIndex === undefined && def.stackBand === "frame"
      ? planFrameBandInsert(doc, nodeRegistry, 1)
      : null;
  const zIndex =
    options.zIndex ??
    (framePlan !== null ? framePlan.firstZ : nextDocumentZIndex(doc));

  const docDefaults = effectiveDiagramDefaults(doc);
  const useDocStyle = def.useDocumentStyleDefaults !== false;

  const node = {
    ...template,
    id: store.createNodeId(),
    bounds: {
      ...template.bounds,
      width: size.width,
      height: size.height,
      x: worldPosition.x,
      y: worldPosition.y,
    },
    // Non-rotatable types always start at 0; create path never inherits template rotation.
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    zIndex,
    style: useDocStyle
      ? {
          ...template.style,
          fill: docDefaults.fill,
          stroke: docDefaults.stroke,
          strokeWidth: docDefaults.strokeWidth,
        }
      : { ...template.style },
    label: {
      ...template.label,
      fontSize: template.label.fontSize ?? docDefaults.labelFontSize,
      fontFamily: template.label.fontFamily ?? docDefaults.labelFontFamily,
      fontWeight: template.label.fontWeight ?? docDefaults.labelFontWeight,
      color: template.label.color ?? docDefaults.labelColor,
    },
  };

  if (snapEnabled) {
    const delta = snapNodeAabbTranslationDelta(node, gridUnit);
    node.bounds = { ...node.bounds, x: node.bounds.x + delta.dx, y: node.bounds.y + delta.dy };
  }

  return createAddNodeCommand(node, "Add node", framePlan?.restBumps ?? []);
}
