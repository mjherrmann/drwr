import type { SerializedConnector, SerializedDiagramDocument, SerializedNode } from "@drwr/core";

import { buildEdgeStyle } from "./edgeStyles";
import { nodeToDrawioGeometry } from "./geometry";
import { buildNodeStyle, nodeLabelText } from "./shapeStyles";
import { escapeXmlAttr, escapeXmlLabel } from "./xml";

export interface ExportDrawioOptions {
  /** Diagram page name inside the mxfile. Defaults to the document name. */
  readonly pageName?: string;
  /** Host attribute on `<mxfile>`. Defaults to `"drwr"`. */
  readonly host?: string;
}

/**
 * Convert a serialized drwr document into uncompressed draw.io (`.drawio`) XML.
 * The result opens in diagrams.net / draw.io desktop.
 */
export function exportToDrawio(
  document: SerializedDiagramDocument,
  options: ExportDrawioOptions = {},
): string {
  const pageName = options.pageName ?? document.name ?? "Page-1";
  const host = options.host ?? "drwr";
  const cells: string[] = [
    `<mxCell id="0"/>`,
    `<mxCell id="1" parent="0"/>`,
  ];

  const nodeCellIds = new Map<string, string>();
  for (const node of document.nodes) {
    const cellId = toNodeCellId(node.id);
    nodeCellIds.set(node.id, cellId);
    cells.push(renderNodeCell(node, cellId));
  }

  for (const connector of document.connectors) {
    cells.push(renderEdgeCell(connector, nodeCellIds));
  }

  const graphModel = [
    `<mxGraphModel dx="1000" dy="800" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="850" pageHeight="1100" math="0" shadow="0" adaptiveColors="auto">`,
    `<root>`,
    ...cells,
    `</root>`,
    `</mxGraphModel>`,
  ].join("");

  const diagramId = escapeXmlAttr(document.id || "diagram");
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<mxfile host="${escapeXmlAttr(host)}" agent="drwr" type="device">`,
    `<diagram id="${diagramId}" name="${escapeXmlAttr(pageName)}">`,
    graphModel,
    `</diagram>`,
    `</mxfile>`,
    ``,
  ].join("");
}

function toNodeCellId(nodeId: string): string {
  return `n_${sanitizeId(nodeId)}`;
}

function toEdgeCellId(connectorId: string): string {
  return `c_${sanitizeId(connectorId)}`;
}

function sanitizeId(id: string): string {
  return id.replace(/[^A-Za-z0-9_-]/g, "_");
}

function renderNodeCell(node: SerializedNode, cellId: string): string {
  const geom = nodeToDrawioGeometry(node);
  const style = escapeXmlAttr(buildNodeStyle(node));
  const value = escapeXmlLabel(nodeLabelText(node));
  return [
    `<mxCell id="${escapeXmlAttr(cellId)}" value="${value}" style="${style}" vertex="1" parent="1">`,
    `<mxGeometry x="${fmt(geom.x)}" y="${fmt(geom.y)}" width="${fmt(geom.width)}" height="${fmt(geom.height)}" as="geometry"/>`,
    `</mxCell>`,
  ].join("");
}

function renderEdgeCell(
  connector: SerializedConnector,
  nodeCellIds: ReadonlyMap<string, string>,
): string {
  const cellId = toEdgeCellId(connector.id);
  const style = escapeXmlAttr(buildEdgeStyle(connector));
  const value = escapeXmlLabel(connector.label?.text ?? "");

  const attrs: string[] = [
    `id="${escapeXmlAttr(cellId)}"`,
    `value="${value}"`,
    `style="${style}"`,
    `edge="1"`,
    `parent="1"`,
  ];

  const sourceId =
    connector.source.kind === "port" ? nodeCellIds.get(connector.source.nodeId) : undefined;
  const targetId =
    connector.target.kind === "port" ? nodeCellIds.get(connector.target.nodeId) : undefined;
  if (sourceId !== undefined) attrs.push(`source="${escapeXmlAttr(sourceId)}"`);
  if (targetId !== undefined) attrs.push(`target="${escapeXmlAttr(targetId)}"`);

  const geometryChildren: string[] = [];
  if (connector.source.kind === "free") {
    geometryChildren.push(
      `<mxPoint x="${fmt(connector.source.position.x)}" y="${fmt(connector.source.position.y)}" as="sourcePoint"/>`,
    );
  }
  if (connector.target.kind === "free") {
    geometryChildren.push(
      `<mxPoint x="${fmt(connector.target.position.x)}" y="${fmt(connector.target.position.y)}" as="targetPoint"/>`,
    );
  }
  if (connector.waypoints.length > 0) {
    const points = connector.waypoints
      .map((p) => `<mxPoint x="${fmt(p.x)}" y="${fmt(p.y)}"/>`)
      .join("");
    geometryChildren.push(`<Array as="points">${points}</Array>`);
  }

  const geometryInner =
    geometryChildren.length > 0
      ? geometryChildren.join("")
      : "";

  return [
    `<mxCell ${attrs.join(" ")}>`,
    `<mxGeometry relative="1" as="geometry">${geometryInner}</mxGeometry>`,
    `</mxCell>`,
  ].join("");
}

function fmt(n: number): string {
  if (!Number.isFinite(n)) return "0";
  const rounded = Math.round(n * 1000) / 1000;
  return String(rounded);
}
