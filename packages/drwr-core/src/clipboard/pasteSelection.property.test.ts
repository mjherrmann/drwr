/**
 * Properties 3 and 4 for PasteSelectionCommand.
 */

import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { DocumentStore, createEmptyDocument, createNodeRecord } from "../store";
import { DefaultNodeRegistry } from "../plugins";
import { defaultDuplicateOffset } from "../commands/duplicateNode";
import {
  asConnectorId,
  asNodeId,
  type ConnectorRecord,
  type NodeId,
  type NodeRecord,
} from "../types";
import { PLATFORM_TEST_RECT_TYPE_ID } from "../render/testRect";

import { createPasteSelectionCommand } from "./createPasteSelectionCommand";
import {
  SELECTION_CLIPBOARD_VERSION,
  type SelectionClipboardPayload,
} from "./types";

function makeNode(id: string, x: number, y: number): NodeRecord {
  return createNodeRecord({
    id: asNodeId(id),
    type: PLATFORM_TEST_RECT_TYPE_ID,
    bounds: { x, y, width: 40, height: 30 },
  });
}

function makeConnector(
  id: string,
  source: NodeId,
  target: NodeId,
): ConnectorRecord {
  return {
    id: asConnectorId(id),
    type: "straight",
    source: { kind: "port" as const, nodeId: source, portId: "E" },
    target: { kind: "port" as const, nodeId: target, portId: "W" },
    routing: "straight",
    waypoints: [],
    zIndex: 0,
    style: { stroke: "#000", strokeWidth: 1, strokeDasharray: "solid", opacity: 1 },
  };
}

describe("Property 3: Paste remap safety", () => {
  it("every pasted connector endpoint is among pasted node ids", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 5 }),
        fc.array(fc.tuple(fc.nat(4), fc.nat(4)), { minLength: 0, maxLength: 6 }),
        (nodeCount, endpointPairs) => {
          const store = new DocumentStore(createEmptyDocument());
          const nodes = Array.from({ length: nodeCount }, (_, i) =>
            makeNode(`n${i}`, i * 50, 0),
          );
          const connectors = endpointPairs.map(([si, ti], i) =>
            makeConnector(
              `c${i}`,
              asNodeId(`n${si % nodeCount}`),
              // occasionally reference a missing node to exercise skip path
              ti === 0 && i % 3 === 0
                ? asNodeId("missing")
                : asNodeId(`n${ti % nodeCount}`),
            ),
          );

          const payload: SelectionClipboardPayload = {
            version: SELECTION_CLIPBOARD_VERSION,
            nodes: nodes.map((node) => ({ node, adapterPayload: {} })),
            connectors,
          };

          const cmd = createPasteSelectionCommand(
            new DefaultNodeRegistry(),
            store,
            payload,
            { x: 8, y: 8 },
          );
          expect(cmd).not.toBeNull();

          const pastedNodeIds = new Set(cmd!.nodes.map((n) => n.id));
          for (const connector of cmd!.connectors) {
            if (connector.source.kind === "port") {
              expect(pastedNodeIds.has(connector.source.nodeId)).toBe(true);
            }
            if (connector.target.kind === "port") {
              expect(pastedNodeIds.has(connector.target.nodeId)).toBe(true);
            }
          }
        },
      ),
      { numRuns: 64 },
    );
  });
});

describe("Property 4: Grid offset equals Duplicate", () => {
  it("clone bounds equal source + defaultDuplicateOffset(g)", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 64 }),
        fc.integer({ min: -200, max: 200 }),
        fc.integer({ min: -200, max: 200 }),
        (gridUnit, x, y) => {
          const store = new DocumentStore(createEmptyDocument());
          const source = makeNode("src", x, y);
          const offset = defaultDuplicateOffset(gridUnit);
          const cmd = createPasteSelectionCommand(
            new DefaultNodeRegistry(),
            store,
            {
              version: SELECTION_CLIPBOARD_VERSION,
              nodes: [{ node: source, adapterPayload: {} }],
              connectors: [],
            },
            offset,
          )!;

          expect(cmd.nodes[0]!.bounds.x).toBe(x + offset.x);
          expect(cmd.nodes[0]!.bounds.y).toBe(y + offset.y);
          expect(offset).toEqual({ x: gridUnit, y: gridUnit });
        },
      ),
      { numRuns: 64 },
    );
  });
});
