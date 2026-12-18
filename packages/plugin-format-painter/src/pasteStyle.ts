/**
 * Pure function to apply a StyleClipboard onto a set of target elements.
 * Same-kind paste (node→node, connector→connector) applies full style transfer.
 * Cross-kind paste maps compatible stroke attributes between element kinds.
 */

import {
  BaseCommand,
  eventBatch,
  nodeStyled,
  connectorStyled,
  isLeafInsideLockedUnit,
  TOOL_CATEGORIES,
  type IDiagramEngine,
  type NodeRecord,
  type ConnectorRecord,
  type ConnectorStyle,
  type DiagramDocument,
  type DiagramLabel,
  type EventBatch,
  type NodeId,
  type ShapeStyle,
} from "@drwr/core";

import {
  getCornerRadius,
  applyCornerRadiusPayload,
} from "@drwr/plugin-shapes-basic";

import type { PasteTargetSet, StyleClipboard } from "./types";

/**
 * Apply clipboard styles to target elements in a single undoable operation.
 *
 * Same-kind paste:
 * - Node clipboard → node targets: full ShapeStyle, labelStyle, cornerRadius
 * - Connector clipboard → connector targets: full ConnectorStyle, labelStyle
 *
 * Cross-kind paste:
 * - Node clipboard → connector targets: stroke, strokeWidth, strokeDasharray, fillOpacity→opacity
 * - Connector clipboard → node targets: stroke, strokeWidth, strokeDasharray (fill/fillOpacity/strokeOpacity unchanged)
 */
export function pasteStyleTo(
  engine: IDiagramEngine,
  targets: PasteTargetSet,
  clipboard: StyleClipboard,
): void {
  const doc = engine.documentStore.getDocument();
  const nodeRegistry = engine.pluginHost.nodeRegistry;

  // Resolve target nodes/connectors, filtering out locked elements
  const targetNodes = resolveUnlockedNodes(doc, targets.nodeIds);
  const targetConnectors = resolveUnlockedConnectors(doc, targets.connectorIds);

  if (targetNodes.length === 0 && targetConnectors.length === 0) {
    return;
  }

  // Determine which same-kind nodes support cornerRadius
  const cornerRadiusEntries: Array<{ nodeId: NodeId; previousRadius: number; newRadius: number }> =
    [];

  if (clipboard.sourceKind === "node" && clipboard.cornerRadius !== undefined) {
    for (const node of targetNodes) {
      const nodeDef = nodeRegistry.get(node.type);
      const supportsCornerRadius =
        nodeDef?.supportedToolCategories?.includes(TOOL_CATEGORIES.cornerRadius) ?? false;
      if (supportsCornerRadius) {
        cornerRadiusEntries.push({
          nodeId: node.id,
          previousRadius: getCornerRadius(node),
          newRadius: clipboard.cornerRadius,
        });
      }
    }
  }

  const command = new PasteStyleCommand(
    targetNodes,
    targetConnectors,
    clipboard,
    cornerRadiusEntries,
  );

  if (command.isNoOp()) {
    return;
  }

  engine.execute(command);
}

// ---------------------------------------------------------------------------
// Command
// ---------------------------------------------------------------------------

type CornerRadiusEntry = {
  readonly nodeId: NodeId;
  readonly previousRadius: number;
  readonly newRadius: number;
};

/** Single undoable command that applies all style changes atomically. */
class PasteStyleCommand extends BaseCommand<"styleNodes"> {
  readonly kind = "styleNodes" as const;

  constructor(
    private readonly targetNodes: readonly NodeRecord[],
    private readonly targetConnectors: readonly ConnectorRecord[],
    private readonly clipboard: StyleClipboard,
    private readonly cornerRadiusEntries: readonly CornerRadiusEntry[],
  ) {
    super();
  }

  reduce(doc: DiagramDocument): EventBatch {
    const patches = [];

    if (this.clipboard.sourceKind === "node") {
      // Same-kind: node clipboard → node targets (full style)
      if (this.clipboard.shapeStyle !== undefined) {
        for (const node of this.targetNodes) {
          const docNode = doc.nodes.find((n) => n.id === node.id);
          if (docNode === undefined) continue;

          const newLabel = buildNodeLabel(docNode.label, this.clipboard);
          patches.push(
            nodeStyled({
              ...docNode,
              style: this.clipboard.shapeStyle,
              label: newLabel,
            }),
          );
        }
      }

      // Cross-kind: node clipboard → connector targets (mapped attributes)
      if (this.clipboard.shapeStyle !== undefined) {
        const crossKindConnectorPatch: Partial<ConnectorStyle> = {
          stroke: this.clipboard.shapeStyle.stroke,
          strokeWidth: this.clipboard.shapeStyle.strokeWidth,
          strokeDasharray: this.clipboard.shapeStyle.strokeDasharray,
          opacity: this.clipboard.shapeStyle.fillOpacity,
        };

        for (const connector of this.targetConnectors) {
          const docConnector = doc.connectors.find((c) => c.id === connector.id);
          if (docConnector === undefined) continue;

          const newLabel = buildConnectorLabel(docConnector.label, this.clipboard);
          patches.push(
            connectorStyled({
              ...docConnector,
              style: { ...docConnector.style, ...crossKindConnectorPatch },
              ...(newLabel !== undefined ? { label: newLabel } : {}),
            }),
          );
        }
      }
    } else {
      // Same-kind: connector clipboard → connector targets (full style)
      if (this.clipboard.connectorStyle !== undefined) {
        for (const connector of this.targetConnectors) {
          const docConnector = doc.connectors.find((c) => c.id === connector.id);
          if (docConnector === undefined) continue;

          const newLabel = buildConnectorLabel(docConnector.label, this.clipboard);
          patches.push(
            connectorStyled({
              ...docConnector,
              style: this.clipboard.connectorStyle,
              ...(newLabel !== undefined ? { label: newLabel } : {}),
            }),
          );
        }
      }

      // Cross-kind: connector clipboard → node targets (mapped stroke attributes)
      if (this.clipboard.connectorStyle !== undefined) {
        const crossKindNodePatch: Partial<ShapeStyle> = {
          stroke: this.clipboard.connectorStyle.stroke,
          strokeWidth: this.clipboard.connectorStyle.strokeWidth,
          strokeDasharray: this.clipboard.connectorStyle.strokeDasharray,
        };

        for (const node of this.targetNodes) {
          const docNode = doc.nodes.find((n) => n.id === node.id);
          if (docNode === undefined) continue;

          const newLabel = buildNodeLabel(docNode.label, this.clipboard);
          patches.push(
            nodeStyled({
              ...docNode,
              style: { ...docNode.style, ...crossKindNodePatch },
              label: newLabel,
            }),
          );
        }
      }
    }

    // Corner radius nodes need a style-touch event to trigger re-render
    // Only applies for same-kind (node→node) paste
    for (const entry of this.cornerRadiusEntries) {
      // Only emit if we didn't already emit a nodeStyled for this node
      const alreadyPatched = this.clipboard.sourceKind === "node" &&
        this.clipboard.shapeStyle !== undefined &&
        this.targetNodes.some((n) => n.id === entry.nodeId);
      if (!alreadyPatched) {
        const docNode = doc.nodes.find((n) => n.id === entry.nodeId);
        if (docNode !== undefined) {
          patches.push(nodeStyled({ ...docNode, style: { ...docNode.style }, data: { cornerRadius: entry.newRadius } }));
        }
      }
    }

    return eventBatch(patches);
  }

  syncAdapterEffects(phase: "forward" | "inverse"): void {
    for (const entry of this.cornerRadiusEntries) {
      applyCornerRadiusPayload(
        { id: entry.nodeId } as NodeRecord,
        { cornerRadius: phase === "forward" ? entry.newRadius : entry.previousRadius },
      );
    }
  }

  isNoOp(): boolean {
    return this.targetNodes.length === 0 && this.targetConnectors.length === 0;
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function resolveUnlockedNodes(doc: DiagramDocument, nodeIds: readonly NodeId[]): NodeRecord[] {
  return nodeIds
    .filter((id) => !isLeafInsideLockedUnit(doc, { kind: "node", id }))
    .map((id) => doc.nodes.find((n) => n.id === id))
    .filter((n): n is NodeRecord => n !== undefined);
}

function resolveUnlockedConnectors(
  doc: DiagramDocument,
  connectorIds: readonly ConnectorRecord["id"][],
): ConnectorRecord[] {
  return connectorIds
    .filter((id) => !isLeafInsideLockedUnit(doc, { kind: "connector", id }))
    .map((id) => doc.connectors.find((c) => c.id === id))
    .filter((c): c is ConnectorRecord => c !== undefined);
}

/**
 * Build updated node label by merging clipboard labelStyle fields into the existing label.
 * Only applies label style when the target has non-empty label text.
 */
function buildNodeLabel(existingLabel: DiagramLabel, clipboard: StyleClipboard): DiagramLabel {
  if (existingLabel.text.trim().length === 0 || clipboard.labelStyle === undefined) {
    return existingLabel;
  }

  return {
    ...existingLabel,
    ...(clipboard.labelStyle.fontSize !== undefined && { fontSize: clipboard.labelStyle.fontSize }),
    ...(clipboard.labelStyle.fontFamily !== undefined && { fontFamily: clipboard.labelStyle.fontFamily }),
    ...(clipboard.labelStyle.fontWeight !== undefined && { fontWeight: clipboard.labelStyle.fontWeight }),
    ...(clipboard.labelStyle.color !== undefined && { color: clipboard.labelStyle.color }),
    ...(clipboard.labelStyle.opacity !== undefined && { opacity: clipboard.labelStyle.opacity }),
    ...(clipboard.labelStyle.align !== undefined && { align: clipboard.labelStyle.align }),
  };
}

/**
 * Build updated connector label by merging clipboard labelStyle fields.
 * Returns undefined when the connector has no label.
 */
function buildConnectorLabel(
  existingLabel: DiagramLabel | undefined,
  clipboard: StyleClipboard,
): DiagramLabel | undefined {
  if (existingLabel === undefined || existingLabel.text.trim().length === 0) {
    return existingLabel;
  }

  if (clipboard.labelStyle === undefined) {
    return existingLabel;
  }

  return {
    ...existingLabel,
    ...(clipboard.labelStyle.fontSize !== undefined && { fontSize: clipboard.labelStyle.fontSize }),
    ...(clipboard.labelStyle.fontFamily !== undefined && { fontFamily: clipboard.labelStyle.fontFamily }),
    ...(clipboard.labelStyle.fontWeight !== undefined && { fontWeight: clipboard.labelStyle.fontWeight }),
    ...(clipboard.labelStyle.color !== undefined && { color: clipboard.labelStyle.color }),
    ...(clipboard.labelStyle.opacity !== undefined && { opacity: clipboard.labelStyle.opacity }),
    ...(clipboard.labelStyle.align !== undefined && { align: clipboard.labelStyle.align }),
  };
}
