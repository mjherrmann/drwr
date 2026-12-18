/**
 * `platform.testRect` — a minimal built-in node type for render/hit/persistence
 * checkpoints so those can run without any diagram plugins. Not user-facing.
 *
 * It draws a local rectangle in `0..w × 0..h` (the Node_Shape_Group applies the
 * node transform) and exposes N/E/S/W edge-midpoint ports.
 */

import type { NodeTypeDefinition, PortDefinition } from "../plugins";
import { createNodeRecord } from "../store";
import { asNodeId, type NodeRecord } from "../types";

export const PLATFORM_TEST_RECT_TYPE_ID = "platform.testRect";

const SVG_NS = "http://www.w3.org/2000/svg";

function testRectPorts(node: NodeRecord): readonly PortDefinition[] {
  const w = node.bounds.width;
  const h = node.bounds.height;
  return [
    { id: "N", local: { x: w / 2, y: 0 } },
    { id: "E", local: { x: w, y: h / 2 } },
    { id: "S", local: { x: w / 2, y: h } },
    { id: "W", local: { x: 0, y: h / 2 } },
  ];
}

export function createTestRectNodeType(): NodeTypeDefinition {
  return {
    typeId: PLATFORM_TEST_RECT_TYPE_ID,
    createDefault(partial?: Partial<NodeRecord>): NodeRecord {
      const base = createNodeRecord({
        id: partial?.id ?? asNodeId("platform.testRect-node"),
        type: PLATFORM_TEST_RECT_TYPE_ID,
        bounds: partial?.bounds ?? { x: 0, y: 0, width: 120, height: 80 },
      });
      return partial === undefined ? base : { ...base, ...partial };
    },
    getPorts: testRectPorts,
    palette: { typeId: PLATFORM_TEST_RECT_TYPE_ID, label: "Test rect", category: "platform" },
    renderers: {
      svg: {
        drawLocal(group, node): void {
          const rect = group.ownerDocument.createElementNS(SVG_NS, "rect");
          rect.setAttribute("x", "0");
          rect.setAttribute("y", "0");
          rect.setAttribute("width", String(node.bounds.width));
          rect.setAttribute("height", String(node.bounds.height));
          rect.setAttribute("fill", node.style.fill);
          rect.setAttribute("stroke", node.style.stroke);
          rect.setAttribute("stroke-width", String(node.style.strokeWidth));
          group.appendChild(rect);
        },
      },
      canvas2d: {
        drawLocal(ctx, node): void {
          ctx.fillStyle = node.style.fill;
          ctx.strokeStyle = node.style.stroke;
          ctx.lineWidth = node.style.strokeWidth;
          ctx.fillRect(0, 0, node.bounds.width, node.bounds.height);
          ctx.strokeRect(0, 0, node.bounds.width, node.bounds.height);
        },
      },
      json: {
        serialize(node): Record<string, unknown> {
          return { width: node.bounds.width, height: node.bounds.height };
        },
        deserialize(): Partial<NodeRecord> {
          return {};
        },
      },
    },
  };
}
