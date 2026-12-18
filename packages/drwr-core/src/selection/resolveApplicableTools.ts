/**
 * Applicable-tools resolver helpers — pure, DOM-free category union + eligibility.
 */

import type { SelectionState } from "../engine/types";
import { hasConnectorSideGroup } from "../geometry/connectorSideDistribute";
import {
  TOOL_CATEGORIES,
  type ConnectorRegistry,
  type ConnectorTypeDefinition,
  type NodeRegistry,
  type NodeTypeDefinition,
  type SelectionApplicability,
  type SelectionTargetKind,
  type SelectionToolDefinition,
  type ToolCategoryId,
} from "../plugins/types";
import type { ConnectorId, ConnectorRecord, DiagramDocument, NodeId } from "../types";

/** Optional document-backed inputs for OR-style applicability flags. */
export type SelectionApplicabilityOptions = {
  readonly connectors?:
    | ReadonlyMap<ConnectorId, ConnectorRecord>
    | Readonly<Record<string, ConnectorRecord>>
    | readonly ConnectorRecord[];
};

/** Categories declared on a type definition; missing / omitted → empty set. */
export function supportedCategoriesForType(
  def: NodeTypeDefinition | ConnectorTypeDefinition | undefined,
): ReadonlySet<ToolCategoryId> {
  if (def?.supportedToolCategories === undefined) return new Set();
  return new Set(def.supportedToolCategories);
}

/** Set-union of category sets. */
export function unionCategories(
  sets: readonly ReadonlySet<ToolCategoryId>[],
): ReadonlySet<ToolCategoryId> {
  const result = new Set<ToolCategoryId>();
  for (const set of sets) {
    for (const category of set) {
      result.add(category);
    }
  }
  return result;
}

function selectionCompositionKind(
  selection: SelectionState,
): SelectionTargetKind | null {
  const nodeCount = selection.nodeIds.length;
  const connectorCount = selection.connectorIds.length;
  if (nodeCount > 0 && connectorCount === 0) return "nodes";
  if (nodeCount === 0 && connectorCount > 0) return "connectors";
  if (nodeCount > 0 && connectorCount > 0) return "mixed";
  return null;
}

/** Count / composition AND — top-layer `groupIds` count toward selectedCount. */
function selectionCountsMatchApplicability(
  selection: SelectionState,
  applicability: SelectionApplicability,
): boolean {
  const nodeCount = selection.nodeIds.length;
  const connectorCount = selection.connectorIds.length;
  const groupCount = selection.groupIds.length;
  const selectedCount = nodeCount + connectorCount + groupCount;

  if (applicability.minSelectedCount !== undefined && selectedCount < applicability.minSelectedCount) {
    return false;
  }
  if (applicability.maxSelectedCount !== undefined && selectedCount > applicability.maxSelectedCount) {
    return false;
  }
  if (applicability.minNodeCount !== undefined && nodeCount < applicability.minNodeCount) {
    return false;
  }
  if (
    applicability.minConnectorCount !== undefined &&
    connectorCount < applicability.minConnectorCount
  ) {
    return false;
  }

  const kind = selectionCompositionKind(selection);
  const allowed = applicability.allowedTargetKinds;
  if (allowed === undefined || allowed.length === 0) {
    return selectedCount > 0;
  }
  if (kind === null) return false;
  return allowed.includes(kind);
}

/**
 * Whether the selection satisfies a tool's applicability constraints.
 * Count fields remain AND; `orHasConnectorSideGroup` ORs a document-backed
 * side-group match when the flag is set (fails closed without connectors).
 */
export function selectionMatchesApplicability(
  selection: SelectionState,
  applicability: SelectionApplicability,
  options?: SelectionApplicabilityOptions,
): boolean {
  if (selectionCountsMatchApplicability(selection, applicability)) {
    return true;
  }
  if (
    applicability.orHasConnectorSideGroup === true &&
    options?.connectors !== undefined
  ) {
    return hasConnectorSideGroup(selection, options.connectors);
  }
  return false;
}

/**
 * Selected ids whose types include `category` (missing categories on a type →
 * that id is ineligible).
 */
export function eligibleTargetsForCategory(
  selection: SelectionState,
  document: DiagramDocument,
  nodeRegistry: NodeRegistry,
  connectorRegistry: ConnectorRegistry,
  category: ToolCategoryId,
): { readonly nodeIds: readonly NodeId[]; readonly connectorIds: readonly ConnectorId[] } {
  const nodeById = new Map(document.nodes.map((node) => [node.id, node]));
  const connectorById = new Map(document.connectors.map((c) => [c.id, c]));

  const nodeIds: NodeId[] = [];
  for (const nodeId of selection.nodeIds) {
    const node = nodeById.get(nodeId);
    if (node === undefined) continue;
    const categories = supportedCategoriesForType(nodeRegistry.get(node.type));
    if (categories.has(category)) nodeIds.push(nodeId);
  }

  const connectorIds: ConnectorId[] = [];
  for (const connectorId of selection.connectorIds) {
    const connector = connectorById.get(connectorId);
    if (connector === undefined) continue;
    const categories = supportedCategoriesForType(connectorRegistry.get(connector.type));
    if (categories.has(category)) connectorIds.push(connectorId);
  }

  return { nodeIds, connectorIds };
}

export type ResolveApplicableToolsInput = {
  readonly selection: SelectionState;
  readonly document: DiagramDocument;
  readonly nodeRegistry: NodeRegistry;
  readonly connectorRegistry: ConnectorRegistry;
  readonly selectionTools: readonly SelectionToolDefinition[];
};

export type ResolveApplicableToolsResult = {
  readonly applicableCategories: ReadonlySet<ToolCategoryId>;
  readonly applicableTools: readonly SelectionToolDefinition[];
  /** Grouped by category for section layout (all applicable tools rendered). */
  readonly toolsByCategory: ReadonlyMap<ToolCategoryId, readonly SelectionToolDefinition[]>;
};

/** Category grid order: `propertiesOrder` (default 0), then `toolId`. */
export function compareSelectionTools(
  a: SelectionToolDefinition,
  b: SelectionToolDefinition,
): number {
  const orderA = a.propertiesOrder ?? 0;
  const orderB = b.propertiesOrder ?? 0;
  if (orderA !== orderB) return orderA - orderB;
  return a.toolId.localeCompare(b.toolId);
}

/**
 * Empty selection → applicableTools []. Callers use listDefaultTools separately.
 * Non-empty → union Type_Supported_Categories across all selected targets,
 * then non-default tools whose category ∈ union and applicability passes.
 */
export function resolveApplicableSelectionTools(
  input: ResolveApplicableToolsInput,
): ResolveApplicableToolsResult {
  const { selection, document, nodeRegistry, connectorRegistry, selectionTools } = input;
  const emptyResult: ResolveApplicableToolsResult = {
    applicableCategories: new Set(),
    applicableTools: [],
    toolsByCategory: new Map(),
  };

  if (
    selection.nodeIds.length === 0 &&
    selection.connectorIds.length === 0 &&
    selection.groupIds.length === 0
  ) {
    return emptyResult;
  }

  const nodeById = new Map(document.nodes.map((node) => [node.id, node]));
  const connectorById = new Map(document.connectors.map((c) => [c.id, c]));
  const categorySets: ReadonlySet<ToolCategoryId>[] = [];

  for (const nodeId of selection.nodeIds) {
    const node = nodeById.get(nodeId);
    if (node === undefined) {
      categorySets.push(new Set());
      continue;
    }
    categorySets.push(supportedCategoriesForType(nodeRegistry.get(node.type)));
  }
  for (const connectorId of selection.connectorIds) {
    const connector = connectorById.get(connectorId);
    if (connector === undefined) {
      categorySets.push(new Set());
      continue;
    }
    categorySets.push(supportedCategoriesForType(connectorRegistry.get(connector.type)));
  }
  // Group unit selection has no leaf ids in SelectionState — inject the group
  // category so group-tools remain Applicable without expanding to style/align.
  if (selection.groupIds.length > 0) {
    categorySets.push(new Set([TOOL_CATEGORIES.group]));
  }

  const applicableCategories = unionCategories(categorySets);

  const applicableTools = selectionTools
    .filter((tool) => {
      if (tool.isDefaultTool) return false;
      if (!applicableCategories.has(tool.category)) return false;
      if (tool.applicability === undefined) return false;
      return selectionMatchesApplicability(selection, tool.applicability, {
        connectors: document.connectors,
      });
    })
    .slice()
    .sort(compareSelectionTools);

  const toolsByCategory = new Map<ToolCategoryId, SelectionToolDefinition[]>();
  for (const tool of applicableTools) {
    const existing = toolsByCategory.get(tool.category);
    if (existing === undefined) {
      toolsByCategory.set(tool.category, [tool]);
    } else {
      existing.push(tool);
    }
  }

  return {
    applicableCategories,
    applicableTools,
    toolsByCategory,
  };
}
