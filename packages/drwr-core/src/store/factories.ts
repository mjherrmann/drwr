/**
 * Convenience factories for constructing well-formed documents and node records
 * with the platform default field values (rotation `0`, scale `1`).
 *
 * These keep call sites (and tests) from repeating the common-field defaults and
 * guarantee that new nodes satisfy Requirement 2.7 initialization.
 */

import type {
  DiagramDocument,
  DiagramLabel,
  DocumentId,
  NodeId,
  NodeRecord,
  Rect,
  ShapeStyle,
} from "../types";
import { asDocumentId, effectiveDiagramDefaults } from "../types";

export const DEFAULT_SHAPE_STYLE: ShapeStyle = {
  fill: "#e4e4e7",
  stroke: "#171717",
  strokeWidth: 1,
  strokeDasharray: "solid",
  fillOpacity: 1,
  strokeOpacity: 1,
};

/** Dark-scheme defaults — mid greys that sit quietly on the dark canvas. */
export const DARK_DEFAULT_SHAPE_STYLE: ShapeStyle = {
  fill: "#4a4a52",
  stroke: "#d4d4d8",
  strokeWidth: 1,
  strokeDasharray: "solid",
  fillOpacity: 1,
  strokeOpacity: 1,
};

export const DEFAULT_GRID_UNIT_PX = 16;

export const DEFAULT_NODE_LABEL: DiagramLabel = { text: "" };

function environmentDefaultShapeStyle(): ShapeStyle {
  if (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  ) {
    return DARK_DEFAULT_SHAPE_STYLE;
  }
  return DEFAULT_SHAPE_STYLE;
}

export interface CreateEmptyDocumentOptions {
  readonly id?: DocumentId;
  readonly name?: string;
}

/** Build an empty, version-`1` document with a default viewport and grid. */
export function createEmptyDocument(options: CreateEmptyDocumentOptions = {}): DiagramDocument {
  return {
    id: options.id ?? asDocumentId("document-1"),
    name: options.name ?? "Untitled",
    version: 1,
    viewport: { panX: 0, panY: 0, zoom: 1 },
    grid: { gridUnitPx: DEFAULT_GRID_UNIT_PX, snapEnabled: true },
    nodes: [],
    connectors: [],
  };
}

/** True when the diagram has no nodes and no connectors (canvas content empty). */
export function isDiagramDocumentEmpty(
  doc: Pick<DiagramDocument, "nodes" | "connectors">,
): boolean {
  return doc.nodes.length === 0 && doc.connectors.length === 0;
}

export interface CreateNodeRecordInput {
  readonly id: NodeId;
  readonly type: string;
  readonly bounds: Rect;
  readonly rotation?: number;
  readonly scaleX?: number;
  readonly scaleY?: number;
  readonly zIndex?: number;
  readonly style?: ShapeStyle;
  readonly label?: DiagramLabel;
  /** When set, fill/stroke/strokeWidth on the default style copy document defaults. */
  readonly diagramDocument?: DiagramDocument;
}

function defaultShapeStyleFor(document?: DiagramDocument): ShapeStyle {
  const base = environmentDefaultShapeStyle();
  if (document === undefined) return base;
  const defaults = effectiveDiagramDefaults(document);
  return {
    ...base,
    fill: defaults.fill,
    stroke: defaults.stroke,
    strokeWidth: defaults.strokeWidth,
  };
}

function defaultLabelFor(document?: DiagramDocument, label?: DiagramLabel): DiagramLabel {
  const base = label ?? DEFAULT_NODE_LABEL;
  if (document === undefined) return base;
  const defaults = effectiveDiagramDefaults(document);
  let next = base;
  if (next.fontSize === undefined) {
    next = { ...next, fontSize: defaults.labelFontSize };
  }
  if (next.fontFamily === undefined) {
    next = { ...next, fontFamily: defaults.labelFontFamily };
  }
  if (next.fontWeight === undefined) {
    next = { ...next, fontWeight: defaults.labelFontWeight };
  }
  if (next.color === undefined) {
    next = { ...next, color: defaults.labelColor };
  }
  return next;
}

/** Build a `NodeRecord` initialized with rotation `0`, scale `1`, and a default style. */
export function createNodeRecord(input: CreateNodeRecordInput): NodeRecord {
  const baseStyle = defaultShapeStyleFor(input.diagramDocument);
  return {
    id: input.id,
    type: input.type,
    bounds: input.bounds,
    rotation: input.rotation ?? 0,
    scaleX: input.scaleX ?? 1,
    scaleY: input.scaleY ?? 1,
    zIndex: input.zIndex ?? 0,
    style: input.style === undefined ? baseStyle : { ...baseStyle, ...input.style },
    label: defaultLabelFor(input.diagramDocument, input.label),
  };
}
