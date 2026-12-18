import { describe, expect, it, vi } from "vitest";

import { asNodeId } from "../types";
import { createTestRectNodeType, PLATFORM_TEST_RECT_TYPE_ID } from "../render/testRect";
import type { NodeTypeDefinition } from "../plugins";
import { DefaultNodeRegistry } from "../plugins";
import { createNodeRecord, DocumentStore, createEmptyDocument } from "../store";
import {
  findNearestPort,
  findNearestPortForConnect,
  findNearestPortOnNode,
  findShapeBodyPortFallback,
  findTopmostNodeAt,
  portHitWithinClaim,
  portMagnetRadiusWorld,
  resolveDragConnectPreviewTarget,
  resolveDragConnectTarget,
} from "./portHitTest";
import { resolveHoveredNodeId } from "./InteractionController";
import { PORT_MAGNET_RADIUS, PORT_START_ARROW_CLAIM_PX } from "../config";
import { resolvePortAttachmentWorld } from "../render/scene";
import { resolvePortWorldFromRegistry } from "../ports";

function createProjectedTestNodeType(): NodeTypeDefinition {
  const base = createTestRectNodeType();
  return {
    ...base,
    typeId: "platform.projectedRect",
    projectPortAttachment: (node, markerLocal) => {
      const cx = node.bounds.width / 2;
      const cy = node.bounds.height / 2;
      const dx = cx - markerLocal.x;
      const dy = cy - markerLocal.y;
      const len = Math.hypot(dx, dy);
      if (len === 0) return markerLocal;
      const inset = 20;
      return {
        x: markerLocal.x + (dx / len) * inset,
        y: markerLocal.y + (dy / len) * inset,
      };
    },
  };
}

function makeFixture() {
  const nodeRegistry = new DefaultNodeRegistry();
  nodeRegistry.register(createTestRectNodeType());
  const store = new DocumentStore(createEmptyDocument());
  store.addNode(
    createNodeRecord({
      id: asNodeId("n1"),
      type: PLATFORM_TEST_RECT_TYPE_ID,
      bounds: { x: 0, y: 0, width: 80, height: 80 },
    }),
  );
  return { doc: store.getDocument(), nodeRegistry };
}

describe("portHitTest", () => {
  it("findNearestPort returns closest port within radius", () => {
    const { doc, nodeRegistry } = makeFixture();
    const hit = findNearestPort(doc, nodeRegistry, { x: 80, y: 40 }, PORT_MAGNET_RADIUS);
    expect(hit).not.toBeNull();
    expect(hit!.endpoint).toEqual({ kind: "port" as const, nodeId: asNodeId("n1"), portId: "E" });
  });

  it("findNearestPort returns null outside radius", () => {
    const { doc, nodeRegistry } = makeFixture();
    expect(findNearestPort(doc, nodeRegistry, { x: 500, y: 500 }, PORT_MAGNET_RADIUS)).toBeNull();
  });

  it("findNearestPortOnNode scopes to one node", () => {
    const { doc, nodeRegistry } = makeFixture();
    const hit = findNearestPortOnNode(
      doc,
      nodeRegistry,
      { x: 80, y: 40 },
      asNodeId("n1"),
      PORT_MAGNET_RADIUS,
    );
    expect(hit).not.toBeNull();
    expect(hit!.endpoint.nodeId).toBe(asNodeId("n1"));
  });

  it("findNearestPortOnNode returns null for unknown node", () => {
    const { doc, nodeRegistry } = makeFixture();
    expect(
      findNearestPortOnNode(doc, nodeRegistry, { x: 80, y: 40 }, asNodeId("missing"), PORT_MAGNET_RADIUS),
    ).toBeNull();
  });

  it("findNearestPort uses outline attachment position when node type projects ports", () => {
    const nodeRegistry = new DefaultNodeRegistry();
    const projected = createProjectedTestNodeType();
    nodeRegistry.register(projected);
    const store = new DocumentStore(createEmptyDocument());
    const node = createNodeRecord({
      id: asNodeId("n1"),
      type: projected.typeId,
      bounds: { x: 0, y: 0, width: 80, height: 80 },
    });
    store.addNode(node);
    const doc = store.getDocument();

    const eastMarker = { x: 80, y: 40 };
    const attachment = resolvePortAttachmentWorld(nodeRegistry, node, eastMarker);
    expect(attachment.x).toBeCloseTo(60, 5);

    const hitOnAttachment = findNearestPort(doc, nodeRegistry, attachment, PORT_MAGNET_RADIUS);
    expect(hitOnAttachment).not.toBeNull();
    expect(hitOnAttachment!.endpoint.portId).toBe("E");

    // Outside magnet radius of the perimeter attachment (attachment ≈ 60wu).
    expect(findNearestPort(doc, nodeRegistry, { x: 90, y: 40 }, PORT_MAGNET_RADIUS)).toBeNull();
  });

  it("findNearestPortForConnect keeps center clicks free at low zoom", () => {
    const { doc, nodeRegistry } = makeFixture();
    // 80×80 shape; center is 40wu from edge ports. At zoom 0.15 magnet is 80wu,
    // but interior claim is capped to minSide/3 ≈ 26.7 so the center is free.
    expect(
      findNearestPortForConnect(doc, nodeRegistry, { x: 40, y: 40 }, 0.15),
    ).toBeNull();
    expect(
      findNearestPortForConnect(doc, nodeRegistry, { x: 80, y: 40 }, 0.15)?.endpoint.portId,
    ).toBe("E");
  });

  it("passes GetPortsContext with effectiveGridUnit into getPorts", () => {
    const nodeRegistry = new DefaultNodeRegistry();
    const getPorts = vi.fn((_node: unknown, _ctx?: unknown) => [
      { id: "E", local: { x: 80, y: 40 } },
    ]);
    nodeRegistry.register({
      ...createTestRectNodeType(),
      getPorts,
    });
    const store = new DocumentStore(createEmptyDocument());
    store.addNode(
      createNodeRecord({
        id: asNodeId("n1"),
        type: PLATFORM_TEST_RECT_TYPE_ID,
        bounds: { x: 0, y: 0, width: 80, height: 80 },
      }),
    );
    const doc = store.getDocument();
    findNearestPortForConnect(doc, nodeRegistry, { x: 80, y: 40 }, 1);
    expect(getPorts).toHaveBeenCalled();
    const ctx = getPorts.mock.calls[0]![1] as { effectiveGridUnit: number } | undefined;
    expect(ctx).toEqual({ effectiveGridUnit: expect.any(Number) });
    expect(ctx!.effectiveGridUnit).toBeGreaterThan(0);
  });

  it("portMagnetRadiusWorld scales inversely with zoom", () => {
    expect(portMagnetRadiusWorld(1)).toBe(PORT_MAGNET_RADIUS);
    expect(portMagnetRadiusWorld(2)).toBe(PORT_MAGNET_RADIUS / 2);
    expect(portMagnetRadiusWorld(0.5)).toBe(PORT_MAGNET_RADIUS * 2);
  });

  it("findNearestPortForConnect keeps hover claim over the start-arrow tip", () => {
    const { doc, nodeRegistry } = makeFixture();
    // East attachment at (80, 40); claim covers tip for cardinals.
    const tip = { x: 80 + PORT_START_ARROW_CLAIM_PX, y: 40 };
    const hit = findNearestPortForConnect(doc, nodeRegistry, tip, 1);
    expect(hit).not.toBeNull();
    expect(hit!.endpoint).toEqual({
      kind: "port" as const,
      nodeId: asNodeId("n1"),
      portId: "E",
    });
    // Just past the claim must not steal mid-edge resize / free canvas.
    expect(
      findNearestPortForConnect(
        doc,
        nodeRegistry,
        { x: tip.x + 1, y: tip.y },
        1,
      ),
    ).toBeNull();
  });

  it("portHitWithinClaim rejects deep interior clicks but accepts the rim band", () => {
    const { doc, nodeRegistry } = makeFixture();
    const node = doc.nodes[0]!;
    const east = resolvePortWorldFromRegistry(nodeRegistry, node, "E");
    expect(
      portHitWithinClaim({ x: 40, y: 40 }, east.position, east.tangent, 1, 80, {
        startArrowPort: true,
      }),
    ).toBe(false);
    expect(
      portHitWithinClaim({ x: 75, y: 40 }, east.position, east.tangent, 1, 80, {
        startArrowPort: true,
      }),
    ).toBe(true);
  });

  it("resolveHoveredNodeId hovers when pointer is just outside the outline", () => {
    const { doc, nodeRegistry } = makeFixture();
    const slop = PORT_MAGNET_RADIUS * 0.5;
    const outsideEast = { x: 80 + slop, y: 40 };
    expect(
      resolveHoveredNodeId(outsideEast, null, doc, nodeRegistry, 1),
    ).toBe(asNodeId("n1"));
  });

  it("does not expand outside claim for non-cardinal ports", () => {
    const nodeRegistry = new DefaultNodeRegistry();
    nodeRegistry.register({
      ...createTestRectNodeType(),
      getPorts: (node) => [
        { id: "nw", local: { x: 0, y: 0 } },
        { id: "E", local: { x: node.bounds.width, y: node.bounds.height / 2 } },
      ],
    });
    const store = new DocumentStore(createEmptyDocument());
    store.addNode(
      createNodeRecord({
        id: asNodeId("n1"),
        type: PLATFORM_TEST_RECT_TYPE_ID,
        bounds: { x: 16, y: 16, width: 60, height: 60 },
      }),
    );
    const doc = store.getDocument();
    // NW corner at (16,16); (0,0) is ~22.6 away — beyond magnet, must not claim.
    expect(findNearestPortForConnect(doc, nodeRegistry, { x: 0, y: 0 }, 1)).toBeNull();
  });

  it("findTopmostNodeAt returns the highest zIndex node under the pointer", () => {
    const nodeRegistry = new DefaultNodeRegistry();
    nodeRegistry.register(createTestRectNodeType());
    const store = new DocumentStore(createEmptyDocument());
    store.addNode(
      createNodeRecord({
        id: asNodeId("bottom"),
        type: PLATFORM_TEST_RECT_TYPE_ID,
        bounds: { x: 0, y: 0, width: 80, height: 80 },
        zIndex: 0,
      }),
    );
    store.addNode(
      createNodeRecord({
        id: asNodeId("top"),
        type: PLATFORM_TEST_RECT_TYPE_ID,
        bounds: { x: 20, y: 20, width: 80, height: 80 },
        zIndex: 1,
      }),
    );
    const doc = store.getDocument();
    expect(findTopmostNodeAt(doc, nodeRegistry, { x: 40, y: 40 })?.id).toBe(asNodeId("top"));
    expect(findTopmostNodeAt(doc, nodeRegistry, { x: 5, y: 5 })?.id).toBe(asNodeId("bottom"));
  });

  it("findNearestPort ignores buried ports when pointer is over a higher node", () => {
    const nodeRegistry = new DefaultNodeRegistry();
    nodeRegistry.register(createTestRectNodeType());
    const store = new DocumentStore(createEmptyDocument());
    // Bottom node's east port sits at (80, 40); top node covers that area.
    store.addNode(
      createNodeRecord({
        id: asNodeId("bottom"),
        type: PLATFORM_TEST_RECT_TYPE_ID,
        bounds: { x: 0, y: 0, width: 80, height: 80 },
        zIndex: 0,
      }),
    );
    store.addNode(
      createNodeRecord({
        id: asNodeId("top"),
        type: PLATFORM_TEST_RECT_TYPE_ID,
        bounds: { x: 40, y: 0, width: 80, height: 80 },
        zIndex: 1,
      }),
    );
    const doc = store.getDocument();

    // Over the overlap at bottom's east attachment — must not claim bottom.
    expect(
      findNearestPort(doc, nodeRegistry, { x: 80, y: 40 }, PORT_MAGNET_RADIUS)?.endpoint.nodeId,
    ).not.toBe(asNodeId("bottom"));

    // Near top's west rim (shared with bottom's east) — only top competes.
    const hit = findNearestPort(doc, nodeRegistry, { x: 45, y: 40 }, PORT_MAGNET_RADIUS);
    expect(hit).not.toBeNull();
    expect(hit!.endpoint).toEqual({ kind: "port" as const, nodeId: asNodeId("top"), portId: "W" });
  });

  it("findNearestPortForConnect does not claim buried ports under a top shape", () => {
    const nodeRegistry = new DefaultNodeRegistry();
    nodeRegistry.register(createTestRectNodeType());
    const store = new DocumentStore(createEmptyDocument());
    store.addNode(
      createNodeRecord({
        id: asNodeId("bottom"),
        type: PLATFORM_TEST_RECT_TYPE_ID,
        bounds: { x: 0, y: 0, width: 80, height: 80 },
        zIndex: 0,
      }),
    );
    store.addNode(
      createNodeRecord({
        id: asNodeId("top"),
        type: PLATFORM_TEST_RECT_TYPE_ID,
        bounds: { x: 40, y: 0, width: 80, height: 80 },
        zIndex: 1,
      }),
    );
    const doc = store.getDocument();

    // Center of top shape — should move/select, not connect to bottom's ports.
    expect(findNearestPortForConnect(doc, nodeRegistry, { x: 80, y: 40 }, 1)).toBeNull();

    // Top shape's own east rim remains claimable.
    expect(
      findNearestPortForConnect(doc, nodeRegistry, { x: 120, y: 40 }, 1)?.endpoint,
    ).toEqual({ kind: "port" as const, nodeId: asNodeId("top"), portId: "E" });
  });

  it("findNearestPort ignores occluded attachments from empty space", () => {
    const nodeRegistry = new DefaultNodeRegistry();
    nodeRegistry.register(createTestRectNodeType());
    const store = new DocumentStore(createEmptyDocument());
    store.addNode(
      createNodeRecord({
        id: asNodeId("bottom"),
        type: PLATFORM_TEST_RECT_TYPE_ID,
        bounds: { x: 0, y: 0, width: 80, height: 80 },
        zIndex: 0,
      }),
    );
    // Covers bottom's east port at (80, 40) without extending past x=90.
    store.addNode(
      createNodeRecord({
        id: asNodeId("cover"),
        type: PLATFORM_TEST_RECT_TYPE_ID,
        bounds: { x: 70, y: 20, width: 20, height: 40 },
        zIndex: 1,
      }),
    );
    const doc = store.getDocument();

    // Outside cover, still within magnet of the buried east port.
    const hit = findNearestPort(doc, nodeRegistry, { x: 95, y: 40 }, PORT_MAGNET_RADIUS);
    expect(hit?.endpoint.nodeId).not.toBe(asNodeId("bottom"));
    expect(hit?.endpoint.nodeId).toBe(asNodeId("cover"));
  });

  it("upper start-arrow claim wins over a lower body under the tip", () => {
    const nodeRegistry = new DefaultNodeRegistry();
    nodeRegistry.register(createTestRectNodeType());
    const store = new DocumentStore(createEmptyDocument());
    // Bottom fills the canvas under top's westward start-arrow tip.
    store.addNode(
      createNodeRecord({
        id: asNodeId("bottom"),
        type: PLATFORM_TEST_RECT_TYPE_ID,
        bounds: { x: 0, y: 0, width: 80, height: 80 },
        zIndex: 0,
      }),
    );
    store.addNode(
      createNodeRecord({
        id: asNodeId("top"),
        type: PLATFORM_TEST_RECT_TYPE_ID,
        bounds: { x: 40, y: 0, width: 80, height: 80 },
        zIndex: 1,
      }),
    );
    const doc = store.getDocument();
    // Top west attachment at (40, 40); tip sits inside bottom's body.
    const tip = { x: 40 - PORT_START_ARROW_CLAIM_PX, y: 40 };
    expect(findTopmostNodeAt(doc, nodeRegistry, tip)?.id).toBe(asNodeId("bottom"));

    expect(findNearestPortForConnect(doc, nodeRegistry, tip, 1)?.endpoint).toEqual({
      kind: "port" as const,
      nodeId: asNodeId("top"),
      portId: "W",
    });
    expect(
      resolveHoveredNodeId(tip, { kind: "node", nodeId: asNodeId("bottom") }, doc, nodeRegistry, 1),
    ).toBe(asNodeId("top"));
  });
});

describe("shape-body port fallback", () => {
  function twoNodeFixture() {
    const nodeRegistry = new DefaultNodeRegistry();
    nodeRegistry.register(createTestRectNodeType());
    const store = new DocumentStore(createEmptyDocument());
    store.addNode(
      createNodeRecord({
        id: asNodeId("n1"),
        type: PLATFORM_TEST_RECT_TYPE_ID,
        bounds: { x: 0, y: 0, width: 80, height: 80 },
      }),
    );
    store.addNode(
      createNodeRecord({
        id: asNodeId("n2"),
        type: PLATFORM_TEST_RECT_TYPE_ID,
        bounds: { x: 200, y: 0, width: 80, height: 80 },
      }),
    );
    return { store, nodeRegistry, doc: store.getDocument() };
  }

  it("picks the top-layer port closest to connection origin", () => {
    const { doc, nodeRegistry } = twoNodeFixture();
    const origin = { x: 80, y: 40 }; // n1 east
    const bodyCenter = { x: 240, y: 40 }; // n2 interior

    const hit = findShapeBodyPortFallback(doc, nodeRegistry, bodyCenter, origin, 1);
    expect(hit?.endpoint).toEqual({
      kind: "port" as const,
      nodeId: asNodeId("n2"),
      portId: "W",
    });
  });

  it("ignores occluded shapes under the top layer", () => {
    const nodeRegistry = new DefaultNodeRegistry();
    nodeRegistry.register(createTestRectNodeType());
    const store = new DocumentStore(createEmptyDocument());
    store.addNode(
      createNodeRecord({
        id: asNodeId("bottom"),
        type: PLATFORM_TEST_RECT_TYPE_ID,
        bounds: { x: 200, y: 0, width: 80, height: 80 },
        zIndex: 0,
      }),
    );
    store.addNode(
      createNodeRecord({
        id: asNodeId("top"),
        type: PLATFORM_TEST_RECT_TYPE_ID,
        bounds: { x: 200, y: 0, width: 80, height: 80 },
        zIndex: 1,
      }),
    );
    const doc = store.getDocument();
    const origin = { x: 80, y: 40 };
    const bodyCenter = { x: 240, y: 40 };

    const hit = findShapeBodyPortFallback(doc, nodeRegistry, bodyCenter, origin, 1);
    expect(hit?.endpoint.nodeId).toBe(asNodeId("top"));
  });

  it("resolveDragConnectTarget prefers port claim over body fallback", () => {
    const { doc, nodeRegistry } = twoNodeFixture();
    const origin = { x: 80, y: 40 };
    // Pointer on n2 north attachment — claim wins even if west is closer to origin.
    const north = { x: 240, y: 0 };
    const hit = resolveDragConnectTarget(doc, nodeRegistry, north, origin, 1);
    expect(hit?.endpoint).toEqual({
      kind: "port" as const,
      nodeId: asNodeId("n2"),
      portId: "N",
    });
  });

  it("resolveDragConnectTarget returns null on an excluded port claim (no body fallthrough)", () => {
    const { doc, nodeRegistry } = twoNodeFixture();
    const origin = { x: 0, y: 40 };
    const east = { x: 80, y: 40 };
    expect(
      resolveDragConnectTarget(doc, nodeRegistry, east, origin, 1, [
        { kind: "port", nodeId: asNodeId("n1"), portId: "E" },
      ]),
    ).toBeNull();
  });

  it("resolveDragConnectTarget returns null over empty canvas", () => {
    const { doc, nodeRegistry } = twoNodeFixture();
    expect(
      resolveDragConnectTarget(doc, nodeRegistry, { x: 500, y: 500 }, { x: 80, y: 40 }, 1),
    ).toBeNull();
  });

  it("preview resolve does not apply body fallback over a shape interior", () => {
    const { doc, nodeRegistry } = twoNodeFixture();
    const bodyCenter = { x: 240, y: 40 };
    expect(
      resolveDragConnectPreviewTarget(doc, nodeRegistry, bodyCenter, 1),
    ).toBeNull();
    expect(
      resolveDragConnectTarget(doc, nodeRegistry, bodyCenter, { x: 80, y: 40 }, 1)?.endpoint
        .portId,
    ).toBe("W");
  });

  it("excludes listed endpoints from body fallback", () => {
    const { doc, nodeRegistry } = twoNodeFixture();
    const origin = { x: 200, y: 40 };
    const bodyCenter = { x: 40, y: 40 };
    const hit = findShapeBodyPortFallback(doc, nodeRegistry, bodyCenter, origin, 1, [
      { kind: "port", nodeId: asNodeId("n1"), portId: "E" },
    ]);
    expect(hit?.endpoint.portId).not.toBe("E");
    expect(hit?.endpoint.nodeId).toBe(asNodeId("n1"));
  });
});
