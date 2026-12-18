/**
 * Unit tests for PasteSelectionCommand / createPasteSelectionCommand.
 */

import { describe, expect, it } from "vitest";

import { DefaultNodeRegistry } from "../plugins";
import { DocumentStore, createEmptyDocument, createNodeRecord } from "../store";
import {
  asConnectorId,
  asNodeId,
  type ConnectorRecord,
  type NodeRecord,
} from "../types";
import { PLATFORM_TEST_RECT_TYPE_ID } from "../render/testRect";
import { defaultDuplicateOffset } from "../commands/duplicateNode";

import {
  createPasteSelectionCommand,
  pasteSelectionConnectorIds,
  pasteSelectionNodeIds,
} from "./createPasteSelectionCommand";
import {
  SELECTION_CLIPBOARD_VERSION,
  type SelectionClipboardPayload,
} from "./types";

function emptyRegistry(): DefaultNodeRegistry {
  return new DefaultNodeRegistry();
}

function makeNode(
  id: string,
  bounds: { x: number; y: number; width: number; height: number },
  zIndex = 1,
): NodeRecord {
  return createNodeRecord({
    id: asNodeId(id),
    type: PLATFORM_TEST_RECT_TYPE_ID,
    bounds,
    zIndex,
  });
}

function makeConnector(
  id: string,
  sourceNodeId: string,
  targetNodeId: string,
  waypoints: readonly { x: number; y: number }[] = [],
): ConnectorRecord {
  return {
    id: asConnectorId(id),
    type: "straight",
    source: { kind: "port" as const, nodeId: asNodeId(sourceNodeId), portId: "E" },
    target: { kind: "port" as const, nodeId: asNodeId(targetNodeId), portId: "W" },
    routing: "straight",
    waypoints,
    zIndex: 0,
    style: { stroke: "#000", strokeWidth: 2, strokeDasharray: "solid", opacity: 1 },
  };
}

function payloadOf(
  nodes: readonly { node: NodeRecord; adapterPayload?: unknown }[],
  connectors: readonly ConnectorRecord[] = [],
): SelectionClipboardPayload {
  return {
    version: SELECTION_CLIPBOARD_VERSION,
    nodes: nodes.map((entry) => ({
      node: entry.node,
      adapterPayload: entry.adapterPayload ?? {},
    })),
    connectors,
  };
}

describe("createPasteSelectionCommand", () => {
  it("clones nodes with new ids and grid offset", () => {
    const store = new DocumentStore(createEmptyDocument());
    const source = makeNode("n1", { x: 10, y: 20, width: 40, height: 30 }, 2);
    const offset = defaultDuplicateOffset(16);
    const cmd = createPasteSelectionCommand(
      emptyRegistry(),
      store,
      payloadOf([{ node: source }]),
      offset,
    );
    expect(cmd).not.toBeNull();
    expect(cmd!.nodes).toHaveLength(1);
    const clone = cmd!.nodes[0]!;
    expect(clone.id).not.toBe(source.id);
    expect(clone.bounds).toEqual({
      x: 10 + offset.x,
      y: 20 + offset.y,
      width: 40,
      height: 30,
    });
    expect(clone.zIndex).toBe(1);
    expect(pasteSelectionNodeIds(cmd!)).toEqual([clone.id]);
  });

  it("rebinds adapter payload without a live source node", () => {
    const payloadById = new Map<string, number>();
    const registry = new DefaultNodeRegistry();
    registry.register({
      typeId: PLATFORM_TEST_RECT_TYPE_ID,
      createDefault: () =>
        createNodeRecord({ id: asNodeId("x"), type: PLATFORM_TEST_RECT_TYPE_ID, bounds: { x: 0, y: 0, width: 10, height: 10 } }),
      getPorts: () => [],
      renderers: {
        svg: { drawLocal() {} },
        canvas2d: { drawLocal() {} },
        json: {
          serialize() {
            return {};
          },
          deserialize(data, context) {
            if (context?.nodeId !== undefined && typeof data.value === "number") {
              payloadById.set(context.nodeId, data.value);
            }
            return {};
          },
        },
      },
    });

    const store = new DocumentStore(createEmptyDocument());
    const cmd = createPasteSelectionCommand(
      registry,
      store,
      payloadOf([
        {
          node: makeNode("gone", { x: 0, y: 0, width: 10, height: 10 }),
          adapterPayload: { value: 99 },
        },
      ]),
      { x: 8, y: 8 },
    )!;

    expect(payloadById.get(String(cmd.nodes[0]!.id))).toBe(99);
    expect(payloadById.has("gone")).toBe(false);
  });

  it("includes remappable connectors and skips half-open ones", () => {
    const store = new DocumentStore(createEmptyDocument());
    const n1 = makeNode("n1", { x: 0, y: 0, width: 10, height: 10 });
    const n2 = makeNode("n2", { x: 100, y: 0, width: 10, height: 10 });
    const good = makeConnector("c-good", "n1", "n2");
    const halfOpen = makeConnector("c-half", "n1", "n-missing");

    const cmd = createPasteSelectionCommand(
      emptyRegistry(),
      store,
      payloadOf([{ node: n1 }, { node: n2 }], [good, halfOpen]),
      { x: 16, y: 16 },
    )!;

    expect(cmd.connectors).toHaveLength(2);
    const pasted = cmd.connectors.find((c) => c.source.kind === "port" && c.target.kind === "port")!;
    expect(pasted.id).not.toBe(good.id);
    expect(pasted.source.kind === "port" && pasted.source.nodeId).toBe(cmd.nodes[0]!.id);
    expect(pasted.target.kind === "port" && pasted.target.nodeId).toBe(cmd.nodes[1]!.id);
    expect(pasteSelectionConnectorIds(cmd)).toEqual(cmd.connectors.map((c) => c.id));
  });

  it("offsets connector waypoints by the paste offset", () => {
    const store = new DocumentStore(createEmptyDocument());
    const n1 = makeNode("n1", { x: 0, y: 0, width: 10, height: 10 });
    const n2 = makeNode("n2", { x: 100, y: 0, width: 10, height: 10 });
    const connector = makeConnector("c1", "n1", "n2", [
      { x: 40, y: 10 },
      { x: 60, y: 20 },
    ]);
    const offset = { x: 16, y: 24 };

    const cmd = createPasteSelectionCommand(
      emptyRegistry(),
      store,
      payloadOf([{ node: n1 }, { node: n2 }], [connector]),
      offset,
    )!;

    expect(cmd.connectors[0]!.waypoints).toEqual([
      { x: 56, y: 34 },
      { x: 76, y: 44 },
    ]);
  });

  it("returns null for empty payload; connector-only orphans become free ends", () => {
    const store = new DocumentStore(createEmptyDocument());
    expect(
      createPasteSelectionCommand(
        emptyRegistry(),
        store,
        payloadOf([], []),
        { x: 1, y: 1 },
      ),
    ).toBeNull();

    const orphan = createPasteSelectionCommand(
      emptyRegistry(),
      store,
      payloadOf([], [makeConnector("c1", "a", "b")]),
      { x: 1, y: 1 },
    );
    expect(orphan).not.toBeNull();
    expect(orphan!.nodes).toHaveLength(0);
    expect(orphan!.connectors).toHaveLength(1);
    expect(orphan!.connectors[0]!.source.kind).toBe("free");
    expect(orphan!.connectors[0]!.target.kind).toBe("free");
  });

  it("apply / revert round-trips on a document store", () => {
    const store = new DocumentStore(createEmptyDocument());
    store.addNode(makeNode("existing", { x: 0, y: 0, width: 5, height: 5 }, 3));

    const n1 = makeNode("n1", { x: 10, y: 10, width: 20, height: 20 });
    const n2 = makeNode("n2", { x: 80, y: 10, width: 20, height: 20 });
    const connector = makeConnector("c1", "n1", "n2");

    const cmd = createPasteSelectionCommand(
      emptyRegistry(),
      store,
      payloadOf([{ node: n1 }, { node: n2 }], [connector]),
      { x: 16, y: 16 },
    )!;

    expect(cmd.isNoOp()).toBe(false);
    cmd.apply(store);
    expect(store.getDocument().nodes).toHaveLength(3);
    expect(store.getDocument().connectors).toHaveLength(1);

    cmd.revert(store);
    expect(store.getDocument().nodes).toHaveLength(1);
    expect(store.getDocument().connectors).toHaveLength(0);
    expect(store.getDocument().nodes[0]!.id).toBe(asNodeId("existing"));
  });
});
