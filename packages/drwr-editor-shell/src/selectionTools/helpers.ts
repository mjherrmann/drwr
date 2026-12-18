/**
 * Shared helpers for Selection_Tool property UIs (Agreed_Value + eligible targets).
 */

import {
  agreeOn,
  eligibleTargetsForCategory,
  effectiveDiagramDefaults,
  effectiveLabelColor,
  effectiveLabelFontFamily,
  effectiveLabelFontSize,
  effectiveLabelFontWeight,
  effectiveLabelOpacity,
  effectiveLabelVerticalAdjust,
  type AgreedValue,
  type ConnectorId,
  type ConnectorRecord,
  type DiagramEngine,
  type DiagramLabel,
  type NodeId,
  type NodeRecord,
  type NodeRegistry,
  type SelectionState,
  type SelectionToolDefinition,
  type ToolCategoryId,
} from "@drwr/core";

export type EligibleRecords = {
  readonly nodes: readonly NodeRecord[];
  readonly connectors: readonly ConnectorRecord[];
  readonly nodeIds: readonly NodeId[];
  readonly connectorIds: readonly ConnectorId[];
};

export function resolveEligibleRecords(
  engine: DiagramEngine,
  selection: SelectionState,
  category: ToolCategoryId,
): EligibleRecords {
  const document = engine.documentStore.getDocument();
  const { nodeIds, connectorIds } = eligibleTargetsForCategory(
    selection,
    document,
    engine.pluginHost.nodeRegistry,
    engine.pluginHost.connectorRegistry,
    category,
  );
  const nodeById = new Map(document.nodes.map((n) => [n.id, n]));
  const connectorById = new Map(document.connectors.map((c) => [c.id, c]));
  return {
    nodeIds,
    connectorIds,
    nodes: nodeIds.flatMap((id) => {
      const node = nodeById.get(id);
      return node === undefined ? [] : [node];
    }),
    connectors: connectorIds.flatMap((id) => {
      const connector = connectorById.get(id);
      return connector === undefined ? [] : [connector];
    }),
  };
}

export function agreedOf<T>(
  values: readonly T[],
  equals?: (a: T, b: T) => boolean,
): AgreedValue<T> {
  return agreeOn(values, equals);
}

export function commonOrFallback<T>(agreed: AgreedValue<T>, fallback: T): T {
  return agreed.kind === "common" ? agreed.value : fallback;
}

export function labelEffective(
  engine: DiagramEngine,
  target: { readonly label?: DiagramLabel | null },
): {
  readonly fontSize: number;
  readonly fontFamily: string;
  readonly fontWeight: number;
  readonly verticalAdjust: number;
  readonly color: string;
  readonly opacity: number;
} {
  const defaults = effectiveDiagramDefaults(engine.documentStore.getDocument());
  const label = target.label ?? undefined;
  return {
    fontSize: effectiveLabelFontSize(label, defaults.labelFontSize),
    fontFamily: effectiveLabelFontFamily(label, defaults.labelFontFamily),
    fontWeight: effectiveLabelFontWeight(label, defaults.labelFontWeight),
    verticalAdjust: effectiveLabelVerticalAdjust(label),
    color: effectiveLabelColor(label, defaults.labelColor),
    opacity: effectiveLabelOpacity(label),
  };
}

export type PropertyToolProps = {
  readonly tool: SelectionToolDefinition;
  readonly selection: SelectionState;
  readonly engine: DiagramEngine;
};

export const STROKE_WIDTH_MIN = 0;
export const STROKE_WIDTH_MAX = 20;
export const STROKE_WIDTH_STEP = 0.5;
export const OPACITY_MIN = 0;
export const OPACITY_MAX = 1;
export const OPACITY_STEP = 0.05;
export const LABEL_SIZE_MIN = 8;
export const LABEL_SIZE_MAX = 72;
export const LABEL_SIZE_STEP = 1;
export const LABEL_WEIGHT_MIN = 300;
export const LABEL_WEIGHT_MAX = 700;
export const LABEL_WEIGHT_STEP = 100;
/** World-space vertical optical nudge range (slider thumb centers at 0). */
export const LABEL_VERTICAL_ADJUST_MIN = -10;
export const LABEL_VERTICAL_ADJUST_MAX = 10;
export const LABEL_VERTICAL_ADJUST_STEP = 1;
export const CORNER_RADIUS_MIN = 0;
export const CORNER_RADIUS_STEP = 1;

export function formatOpacityPercent(opacity: number): string {
  return `${Math.round(opacity * 100)}%`;
}

export function asStrokeDashKind(value: string): "solid" | "dashed" | "dotted" {
  if (value === "dashed" || value === "dotted") return value;
  return "solid";
}

/** Stable Properties section order (design / task 7.2). */
export const PROPERTIES_CATEGORY_ORDER = [
  "style",
  "label",
  "connector",
] as const satisfies readonly ToolCategoryId[];

/**
 * Hide Align grid when any eligible node has `lockLabelAlignment` (frames),
 * including mixed selections.
 */
export function shouldShowLabelAlignmentGrid(
  nodes: readonly Pick<NodeRecord, "type">[],
  registry: NodeRegistry,
): boolean {
  return (
    nodes.length > 0 &&
    !nodes.some((n) => registry.get(n.type)?.lockLabelAlignment != null)
  );
}

/** Compact category headings shown above each Properties grid section. */
export function propertiesCategoryHeading(category: ToolCategoryId): string {
  switch (category) {
    case "style":
      return "Style";
    case "label":
      return "Label";
    case "connector":
      return "Connector";
    default:
      return String(category);
  }
}
