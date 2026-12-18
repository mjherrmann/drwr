/**
 * Pure function to extract style attributes from a diagram element
 * into a StyleClipboard snapshot.
 */

import type { ConnectorRecord, DiagramLabel, NodeRecord } from "@drwr/core";
import { getCornerRadius } from "@drwr/plugin-shapes-basic";

import type { LabelStyleSnapshot, StyleClipboard } from "./types";

/** Discriminated union identifying the copy source element. */
export type CopySource =
  | { readonly kind: "node"; readonly node: NodeRecord }
  | { readonly kind: "connector"; readonly connector: ConnectorRecord };

/**
 * Extract visual style from a source element into a StyleClipboard.
 *
 * - Node source → captures ShapeStyle, optional label style, optional cornerRadius.
 * - Connector source → captures ConnectorStyle, optional label style.
 */
export function copyStyleFrom(source: CopySource): StyleClipboard {
  if (source.kind === "node") {
    return copyFromNode(source.node);
  }
  return copyFromConnector(source.connector);
}

function copyFromNode(node: NodeRecord): StyleClipboard {
  const labelStyle = extractLabelStyle(node.label);
  const radius = getCornerRadius(node);

  return {
    sourceKind: "node",
    shapeStyle: node.style,
    ...(labelStyle !== undefined && { labelStyle }),
    ...(radius > 0 && { cornerRadius: radius }),
  };
}

function copyFromConnector(connector: ConnectorRecord): StyleClipboard {
  const labelStyle =
    connector.label !== undefined
      ? extractLabelStyle(connector.label)
      : undefined;

  return {
    sourceKind: "connector",
    connectorStyle: connector.style,
    ...(labelStyle !== undefined && { labelStyle }),
  };
}

/**
 * Pick label style fields from a DiagramLabel when it has non-empty text.
 * Returns `undefined` when the label has no meaningful text content.
 */
function extractLabelStyle(label: DiagramLabel): LabelStyleSnapshot | undefined {
  if (label.text.trim().length === 0) {
    return undefined;
  }

  return {
    ...(label.fontSize !== undefined && { fontSize: label.fontSize }),
    ...(label.fontFamily !== undefined && { fontFamily: label.fontFamily }),
    ...(label.fontWeight !== undefined && { fontWeight: label.fontWeight }),
    ...(label.color !== undefined && { color: label.color }),
    ...(label.opacity !== undefined && { opacity: label.opacity }),
    ...(label.align !== undefined && { align: label.align }),
  };
}
