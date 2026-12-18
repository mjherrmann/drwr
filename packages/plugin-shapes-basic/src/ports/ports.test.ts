import { describe, expect, it } from "vitest";
import fc from "fast-check";

import {
  DefaultNodeRegistry,
  adaptivePerimeterPorts,
  asConnectorId,
  asNodeId,
  buildRoutingContext,
  createEmptyDocument,
  createNodeRecord,
  DEFAULT_GRID_UNIT_PX,
  ellipseEqualChordRing,
  mapLocalToWorld,
  portOfferSpacing,
  type NodeRecord,
} from "@drwr/core";

import { DIAGRAM_MVP_CONFIG } from "../config";
import {
  BASIC_SHAPE_TYPE_IDS,
  createBasicShapeNodeTypes,
  cylinderSilhouetteRing,
  FLAT_TOP_START_ANGLE,
  parallelogramVertices,
  regularPolygonVertices,
} from "../shapes";
import {
  defaultEdgePorts,
  outlineOutwardNormal,
  perimeterPorts,
  portWorldTangent,
  projectPortAttachment,
  resolvePortWorld,
  resolvePortWorldFromRegistry,
} from "./ports";

const OUTLINE_RESOLVE_OPTIONS = {
  projectAttachment: projectPortAttachment,
  outwardNormal: outlineOutwardNormal,
} as const;

const EXPECTED_ORDER = [
  "nw",
  "n-q1",
  "north",
  "n-q2",
  "ne",
  "e-q1",
  "east",
  "e-q2",
  "se",
  "s-q2",
  "south",
  "s-q1",
  "sw",
  "w-q1",
  "west",
  "w-q2",
] as const;

const CARDINAL_IDS = ["north", "east", "south", "west"] as const;

function makeNode(width: number, height: number, type = "square"): NodeRecord {
  return createNodeRecord({
    id: asNodeId(`node-${width}x${height}`),
    type,
    bounds: { x: 0, y: 0, width, height },
  });
}

function poseNode(
  overrides: {
    type?: string;
    bounds?: { x: number; y: number; width: number; height: number };
    rotation?: number;
    scaleX?: number;
    scaleY?: number;
  } = {},
): NodeRecord {
  return createNodeRecord({
    id: asNodeId("pose"),
    type: overrides.type ?? "square",
    bounds: overrides.bounds ?? { x: 0, y: 0, width: 80, height: 60 },
    rotation: overrides.rotation ?? 0,
    scaleX: overrides.scaleX ?? 1,
    scaleY: overrides.scaleY ?? 1,
  });
}

function localOf(node: NodeRecord, portId: string) {
  const port = perimeterPorts(node).find((p) => p.id === portId);
  if (port === undefined) throw new Error(`missing port ${portId}`);
  return port.local;
}

function onPerimeter(x: number, y: number, w: number, h: number): boolean {
  const onVertical = x === 0 || x === w;
  const onHorizontal = y === 0 || y === h;
  const withinX = x >= 0 && x <= w;
  const withinY = y >= 0 && y <= h;
  return (onHorizontal && withinX) || (onVertical && withinY);
}

describe("perimeterPorts — unit (Task 1.5)", () => {
  it("returns exactly 16 ports with unique ids", () => {
    const ports = perimeterPorts(makeNode(80, 60));
    expect(ports).toHaveLength(16);
    const ids = new Set(ports.map((p) => p.id));
    expect(ids.size).toBe(16);
  });

  it("emits ports in the documented stable order", () => {
    const ports = perimeterPorts(makeNode(80, 60));
    expect(ports.map((p) => p.id)).toEqual([...EXPECTED_ORDER]);
  });

  it("produces exact local coordinates for w=80, h=60", () => {
    const byId = new Map(perimeterPorts(makeNode(80, 60)).map((p) => [p.id, p.local]));
    expect(byId.get("nw")).toEqual({ x: 0, y: 0 });
    expect(byId.get("n-q1")).toEqual({ x: 20, y: 0 });
    expect(byId.get("north")).toEqual({ x: 40, y: 0 });
    expect(byId.get("n-q2")).toEqual({ x: 60, y: 0 });
    expect(byId.get("ne")).toEqual({ x: 80, y: 0 });
    expect(byId.get("e-q1")).toEqual({ x: 80, y: 15 });
    expect(byId.get("east")).toEqual({ x: 80, y: 30 });
    expect(byId.get("e-q2")).toEqual({ x: 80, y: 45 });
    expect(byId.get("se")).toEqual({ x: 80, y: 60 });
    expect(byId.get("s-q2")).toEqual({ x: 60, y: 60 });
    expect(byId.get("south")).toEqual({ x: 40, y: 60 });
    expect(byId.get("s-q1")).toEqual({ x: 20, y: 60 });
    expect(byId.get("sw")).toEqual({ x: 0, y: 60 });
    expect(byId.get("w-q1")).toEqual({ x: 0, y: 15 });
    expect(byId.get("west")).toEqual({ x: 0, y: 30 });
    expect(byId.get("w-q2")).toEqual({ x: 0, y: 45 });
  });

  it("produces exact local coordinates for w=100, h=50", () => {
    const byId = new Map(perimeterPorts(makeNode(100, 50)).map((p) => [p.id, p.local]));
    expect(byId.get("nw")).toEqual({ x: 0, y: 0 });
    expect(byId.get("n-q1")).toEqual({ x: 25, y: 0 });
    expect(byId.get("north")).toEqual({ x: 50, y: 0 });
    expect(byId.get("n-q2")).toEqual({ x: 75, y: 0 });
    expect(byId.get("ne")).toEqual({ x: 100, y: 0 });
    expect(byId.get("e-q1")).toEqual({ x: 100, y: 12.5 });
    expect(byId.get("east")).toEqual({ x: 100, y: 25 });
    expect(byId.get("e-q2")).toEqual({ x: 100, y: 37.5 });
    expect(byId.get("se")).toEqual({ x: 100, y: 50 });
    expect(byId.get("s-q2")).toEqual({ x: 75, y: 50 });
    expect(byId.get("south")).toEqual({ x: 50, y: 50 });
    expect(byId.get("s-q1")).toEqual({ x: 25, y: 50 });
    expect(byId.get("sw")).toEqual({ x: 0, y: 50 });
    expect(byId.get("w-q1")).toEqual({ x: 0, y: 12.5 });
    expect(byId.get("west")).toEqual({ x: 0, y: 25 });
    expect(byId.get("w-q2")).toEqual({ x: 0, y: 37.5 });
  });

  it("cardinal entries deep-equal defaultEdgePorts local coordinates", () => {
    const node = makeNode(80, 60);
    const perimeterById = new Map(perimeterPorts(node).map((p) => [p.id, p.local]));
    for (const edge of defaultEdgePorts(node)) {
      expect(perimeterById.get(edge.id)).toEqual(edge.local);
    }
  });
});

const positiveDim = () =>
  fc.double({ min: 1, max: 5000, noNaN: true, noDefaultInfinity: true });

describe("Property 1: sixteen unique perimeter ports (Task 1.6)", () => {
  it("returns 16 pairwise-distinct ports on the AABB perimeter", () => {
    fc.assert(
      fc.property(positiveDim(), positiveDim(), (w, h) => {
        const ports = perimeterPorts(makeNode(w, h));
        expect(ports).toHaveLength(16);
        const ids = new Set(ports.map((p) => p.id));
        expect(ids.size).toBe(16);
        for (const port of ports) {
          expect(onPerimeter(port.local.x, port.local.y, w, h)).toBe(true);
        }
      }),
    );
  });
});

describe("Property 2: cardinal port backward compatibility (Task 1.7)", () => {
  it("cardinal ports match defaultEdgePorts local coordinates for any bounds", () => {
    fc.assert(
      fc.property(positiveDim(), positiveDim(), (w, h) => {
        const node = makeNode(w, h);
        const perimeterById = new Map(perimeterPorts(node).map((p) => [p.id, p.local]));
        const edgeById = new Map(defaultEdgePorts(node).map((p) => [p.id, p.local]));
        for (const id of CARDINAL_IDS) {
          expect(perimeterById.get(id)).toEqual(edgeById.get(id));
        }
      }),
    );
  });
});

describe("Property 3: corner and quarter-edge coordinates (Task 1.8)", () => {
  it("corners sit at AABB corners and quarter-edge ports at documented fractions", () => {
    fc.assert(
      fc.property(positiveDim(), positiveDim(), (w, h) => {
        const byId = new Map(perimeterPorts(makeNode(w, h)).map((p) => [p.id, p.local]));
        expect(byId.get("nw")).toEqual({ x: 0, y: 0 });
        expect(byId.get("ne")).toEqual({ x: w, y: 0 });
        expect(byId.get("se")).toEqual({ x: w, y: h });
        expect(byId.get("sw")).toEqual({ x: 0, y: h });

        expect(byId.get("n-q1")).toEqual({ x: w / 4, y: 0 });
        expect(byId.get("n-q2")).toEqual({ x: (3 * w) / 4, y: 0 });
        expect(byId.get("e-q1")).toEqual({ x: w, y: h / 4 });
        expect(byId.get("e-q2")).toEqual({ x: w, y: (3 * h) / 4 });
        expect(byId.get("s-q2")).toEqual({ x: (3 * w) / 4, y: h });
        expect(byId.get("s-q1")).toEqual({ x: w / 4, y: h });
        expect(byId.get("w-q1")).toEqual({ x: 0, y: h / 4 });
        expect(byId.get("w-q2")).toEqual({ x: 0, y: (3 * h) / 4 });
      }),
    );
  });
});

describe("Property 4: type-independent layout (Task 2.6)", () => {
  const types = BASIC_SHAPE_TYPE_IDS;

  it("identical bounds yield identical perimeterPorts regardless of type", () => {
    const reference = perimeterPorts(makeNode(80, 60, "square"));
    for (const type of types) {
      expect(perimeterPorts(makeNode(80, 60, type))).toEqual(reference);
    }
  });

  it("port layout is type-independent for arbitrary bounds", () => {
    fc.assert(
      fc.property(
        positiveDim(),
        positiveDim(),
        fc.constantFrom(...types),
        fc.constantFrom(...types),
        (w, h, typeA, typeB) => {
          expect(perimeterPorts(makeNode(w, h, typeA))).toEqual(
            perimeterPorts(makeNode(w, h, typeB)),
          );
        },
      ),
    );
  });
});

describe("resolvePortWorld — world transform (Task 3.1)", () => {
  it.each([
    ["nw", 0],
    ["nw", 45],
    ["nw", 90],
    ["s-q1", 0],
    ["s-q1", 45],
    ["s-q1", 90],
    ["east", 0],
    ["east", 45],
    ["east", 90],
  ] as const)("square %s at %i° matches marker world position", (portId, rotation) => {
    const node = poseNode({ bounds: { x: 10, y: 20, width: 80, height: 60 }, rotation });
    const resolved = resolvePortWorld(node, portId, perimeterPorts);
    const expected = mapLocalToWorld(localOf(node, portId), node);
    expect(resolved.position.x).toBeCloseTo(expected.x, 6);
    expect(resolved.position.y).toBeCloseTo(expected.y, 6);
  });

  it("resolves ports on a scaled rectangle (scaleX=2)", () => {
    const node = poseNode({
      type: "rectangle",
      bounds: { x: 0, y: 0, width: 100, height: 50 },
      scaleX: 2,
      scaleY: 1,
    });
    for (const portId of ["east", "nw", "s-q1"] as const) {
      const resolved = resolvePortWorld(node, portId, perimeterPorts);
      const expected = mapLocalToWorld(localOf(node, portId), node);
      expect(resolved.position.x).toBeCloseTo(expected.x, 6);
      expect(resolved.position.y).toBeCloseTo(expected.y, 6);
    }
  });
});

describe("outline attachment projection (Requirement 2)", () => {
  it("circle e-q1 attachment lies on the ellipse, not the AABB marker", () => {
    const node = makeNode(80, 80, "circle");
    const marker = localOf(node, "e-q1");
    const attachment = projectPortAttachment(node, marker);
    expect(attachment.x).not.toBeCloseTo(marker.x, 1);
    expect(attachment.y).not.toBeCloseTo(marker.y, 1);

    const cx = 40;
    const cy = 40;
    const rx = 40;
    const ry = 40;
    const dx = (attachment.x - cx) / rx;
    const dy = (attachment.y - cy) / ry;
    expect(dx * dx + dy * dy).toBeCloseTo(1, 4);
  });

  it("triangle n-q1 attachment lies on the triangle edge", () => {
    const node = makeNode(100, 100 * (Math.sqrt(3) / 2), "triangle");
    const marker = localOf(node, "n-q1");
    const attachment = projectPortAttachment(node, marker);
    expect(attachment.y).toBeGreaterThan(0);
    expect(attachment.x).toBeGreaterThan(marker.x);
  });

  it("square and rectangle ports project to their markers", () => {
    for (const type of ["square", "rectangle"] as const) {
      const node = makeNode(80, 60, type);
      for (const portId of ["north", "nw", "e-q1"] as const) {
        const marker = localOf(node, portId);
        expect(projectPortAttachment(node, marker)).toEqual(marker);
      }
    }
  });

  it("resolvePortWorld attachment differs from marker world position for circle quarter-edge", () => {
    const node = makeNode(80, 80, "circle");
    const markerWorld = mapLocalToWorld(localOf(node, "e-q1"), node);
    const attachmentWorld = resolvePortWorld(
      node,
      "e-q1",
      perimeterPorts,
      OUTLINE_RESOLVE_OPTIONS,
    ).position;
    expect(attachmentWorld.x).not.toBeCloseTo(markerWorld.x, 1);
    expect(attachmentWorld.y).not.toBeCloseTo(markerWorld.y, 1);
  });
});

describe("portWorldTangent — unit tests (Task 3.2)", () => {
  const SQRT_HALF = Math.SQRT1_2;

  function tangent(portId: string, rotation: number) {
    const node = poseNode({ bounds: { x: 0, y: 0, width: 80, height: 60 }, rotation });
    const port = perimeterPorts(node).find((p) => p.id === portId)!;
    return portWorldTangent(node, port);
  }

  it("all tangents are unit length", () => {
    for (const portId of ["north", "east", "nw", "n-q1"]) {
      for (const rotation of [0, 45, 90]) {
        const t = tangent(portId, rotation);
        expect(Math.hypot(t.x, t.y)).toBeCloseTo(1, 6);
      }
    }
  });

  it("north points up and east points right at 0°", () => {
    const north = tangent("north", 0);
    expect(north.x).toBeCloseTo(0, 6);
    expect(north.y).toBeCloseTo(-1, 6);

    const east = tangent("east", 0);
    expect(east.x).toBeCloseTo(1, 6);
    expect(east.y).toBeCloseTo(0, 6);
  });

  it("cardinal tangents rotate clockwise by 45°", () => {
    const north = tangent("north", 45);
    expect(north.x).toBeCloseTo(SQRT_HALF, 6);
    expect(north.y).toBeCloseTo(-SQRT_HALF, 6);

    const east = tangent("east", 45);
    expect(east.x).toBeCloseTo(SQRT_HALF, 6);
    expect(east.y).toBeCloseTo(SQRT_HALF, 6);
  });

  it("nw corner points along the outward diagonal at 0°", () => {
    const nw = tangent("nw", 0);
    expect(nw.x).toBeCloseTo(-SQRT_HALF, 6);
    expect(nw.y).toBeCloseTo(-SQRT_HALF, 6);
  });

  it("n-q1 quarter-edge shares the north outward normal at 0° on square", () => {
    const nq1 = tangent("n-q1", 0);
    expect(nq1.x).toBeCloseTo(0, 6);
    expect(nq1.y).toBeCloseTo(-1, 6);
  });

  it("circle e-q1 tangent is radially outward at 0°", () => {
    const node = poseNode({ type: "circle", bounds: { x: 0, y: 0, width: 80, height: 80 }, rotation: 0 });
    const port = perimeterPorts(node).find((p) => p.id === "e-q1")!;
    const attachment = projectPortAttachment(node, port.local);
    const t = portWorldTangent(node, port, attachment, outlineOutwardNormal);
    const expectedLocal = localNormalize({
      x: attachment.x - 40,
      y: attachment.y - 40,
    });
    expect(t.x).toBeCloseTo(expectedLocal.x, 4);
    expect(t.y).toBeCloseTo(expectedLocal.y, 4);
  });

  it("diamond north vertex tangent bisects the two top edges at 0°", () => {
    const node = poseNode({ type: "diamond", bounds: { x: 0, y: 0, width: 80, height: 80 }, rotation: 0 });
    const port = perimeterPorts(node).find((p) => p.id === "north")!;
    const attachment = projectPortAttachment(node, port.local);
    const t = portWorldTangent(node, port, attachment, outlineOutwardNormal);
    expect(t.x).toBeCloseTo(0, 6);
    expect(t.y).toBeCloseTo(-1, 6);
  });

  it("triangle north vertex tangent bisects the two upper edges at 0°", () => {
    const height = 80 * (Math.sqrt(3) / 2);
    const node = poseNode({
      type: "triangle",
      bounds: { x: 0, y: 0, width: 80, height },
      rotation: 0,
    });
    const port = perimeterPorts(node).find((p) => p.id === "north")!;
    const attachment = projectPortAttachment(node, port.local);
    const t = portWorldTangent(node, port, attachment, outlineOutwardNormal);
    expect(t.x).toBeCloseTo(0, 6);
    expect(t.y).toBeCloseTo(-1, 6);
  });
});

function localNormalize(p: { x: number; y: number }) {
  const len = Math.hypot(p.x, p.y);
  return len === 0 ? p : { x: p.x / len, y: p.y / len };
}

const finite = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

const ALL_PORT_IDS = [...EXPECTED_ORDER] as const;
const POSE_ROTATIONS = [0, 30, 45, 90, 135, 180] as const;

describe("Property 5: World position under transform (Task 3.3)", () => {
  it("square resolvePortWorld matches marker world position for arbitrary bounds and rotation", () => {
    fc.assert(
      fc.property(
        positiveDim(),
        positiveDim(),
        finite(-200, 200),
        finite(-200, 200),
        fc.constantFrom(...POSE_ROTATIONS),
        fc.constantFrom(...ALL_PORT_IDS),
        (w, h, x, y, rotation, portId) => {
          const node = poseNode({
            type: "square",
            bounds: { x, y, width: w, height: h },
            rotation,
          });
          const resolved = resolvePortWorld(node, portId, perimeterPorts);
          const expected = mapLocalToWorld(localOf(node, portId), node);
          expect(resolved.position.x).toBeCloseTo(expected.x, 6);
          expect(resolved.position.y).toBeCloseTo(expected.y, 6);
        },
      ),
      { numRuns: 60 },
    );
  });
});

describe("Property 7: Tangent unit length and class correctness (Task 3.4)", () => {
  const SQRT_HALF = Math.SQRT1_2;

  it("square perimeter port tangents are unit length with expected AABB class at 0°", () => {
    fc.assert(
      fc.property(positiveDim(), positiveDim(), fc.constantFrom(...ALL_PORT_IDS), (w, h, portId) => {
        const node = poseNode({ type: "square", bounds: { x: 0, y: 0, width: w, height: h }, rotation: 0 });
        const port = perimeterPorts(node).find((p) => p.id === portId)!;
        const t = portWorldTangent(node, port);
        expect(Math.hypot(t.x, t.y)).toBeCloseTo(1, 6);

        if (portId === "north" || portId === "n-q1" || portId === "n-q2") {
          expect(t.y).toBeCloseTo(-1, 6);
          expect(t.x).toBeCloseTo(0, 6);
        } else if (portId === "east" || portId === "e-q1" || portId === "e-q2") {
          expect(t.x).toBeCloseTo(1, 6);
          expect(t.y).toBeCloseTo(0, 6);
        } else if (portId === "south" || portId === "s-q1" || portId === "s-q2") {
          expect(t.y).toBeCloseTo(1, 6);
          expect(t.x).toBeCloseTo(0, 6);
        } else if (portId === "west" || portId === "w-q1" || portId === "w-q2") {
          expect(t.x).toBeCloseTo(-1, 6);
          expect(t.y).toBeCloseTo(0, 6);
        } else if (portId === "nw") {
          expect(t.x).toBeCloseTo(-SQRT_HALF, 6);
          expect(t.y).toBeCloseTo(-SQRT_HALF, 6);
        }
      }),
      { numRuns: 50 },
    );
  });
});

describe("Property 6: Cardinal connector endpoint stability (Task 3.5)", () => {
  it("cardinal resolvePortWorld matches defaultEdgePorts on square and rectangle", () => {
    fc.assert(
      fc.property(
        positiveDim(),
        positiveDim(),
        finite(-100, 100),
        finite(-100, 100),
        fc.constantFrom(...POSE_ROTATIONS),
        fc.constantFrom(...CARDINAL_IDS),
        fc.double({ min: 0.5, max: 3, noNaN: true, noDefaultInfinity: true }),
        fc.constantFrom("square", "rectangle"),
        (w, h, x, y, rotation, portId, scale, type) => {
          const node = poseNode({
            type,
            bounds: { x, y, width: w, height: h },
            rotation,
            scaleX: scale,
            scaleY: scale,
          });
          const fromPerimeter = resolvePortWorld(node, portId, perimeterPorts).position;
          const fromLegacy = resolvePortWorld(node, portId, defaultEdgePorts).position;
          expect(fromPerimeter.x).toBeCloseTo(fromLegacy.x, 6);
          expect(fromPerimeter.y).toBeCloseTo(fromLegacy.y, 6);
        },
      ),
      { numRuns: 50 },
    );
  });
});

describe("connector path endpoint regression (Task 4.2)", () => {
  it("straight connector endpoints attach on circle outline for quarter-edge ports", () => {
    const nodeRegistry = new DefaultNodeRegistry();
    for (const def of createBasicShapeNodeTypes()) {
      nodeRegistry.register(def);
    }

    const circleDef = nodeRegistry.get("circle")!;
    const triangleDef = nodeRegistry.get("triangle")!;
    const sourceNode = circleDef.createDefault({
      id: asNodeId("circle-src"),
      bounds: { x: 0, y: 0, width: 80, height: 80 },
    });
    const targetNode = triangleDef.createDefault({
      id: asNodeId("triangle-tgt"),
      bounds: { x: 200, y: 0, width: 100, height: 100 * (Math.sqrt(3) / 2) },
    });

    const document = {
      ...createEmptyDocument(),
      nodes: [sourceNode, targetNode],
      connectors: [
        {
          id: asConnectorId("c-circle"),
          type: "default",
          source: { kind: "port" as const, nodeId: sourceNode.id, portId: "e-q1" },
          target: { kind: "port" as const, nodeId: targetNode.id, portId: "w-q1" },
          routing: "straight" as const,
          waypoints: [],
          zIndex: 0,
          style: {
            stroke: "#000",
            strokeWidth: 2,
            strokeDasharray: "solid" as const,
            opacity: 1,
            sourceDecoration: "none" as const,
            targetDecoration: "arrow" as const,
          },
        },
      ],
    };

    const routing = buildRoutingContext(document, nodeRegistry, document.connectors[0]!)!;
    const sourceExpected = resolvePortWorldFromRegistry(nodeRegistry, sourceNode, "e-q1").position;
    const targetExpected = resolvePortWorldFromRegistry(nodeRegistry, targetNode, "w-q1").position;
    const tol = DIAGRAM_MVP_CONFIG.renderParityTolerance;

    expect(Math.abs(routing.sourcePoint.x - sourceExpected.x)).toBeLessThanOrEqual(tol);
    expect(Math.abs(routing.sourcePoint.y - sourceExpected.y)).toBeLessThanOrEqual(tol);
    expect(Math.abs(routing.targetPoint.x - targetExpected.x)).toBeLessThanOrEqual(tol);
    expect(Math.abs(routing.targetPoint.y - targetExpected.y)).toBeLessThanOrEqual(tol);

    const markerWorld = mapLocalToWorld(localOf(sourceNode, "e-q1"), sourceNode);
    expect(Math.abs(routing.sourcePoint.x - markerWorld.x)).toBeGreaterThan(tol);
  });

  it("straight connector routing endpoints match resolvePortWorld on rotated/scaled nodes", () => {
    const nodeRegistry = new DefaultNodeRegistry();
    for (const def of createBasicShapeNodeTypes()) {
      nodeRegistry.register(def);
    }

    const square = nodeRegistry.get("square")!;
    const target = nodeRegistry.get("rectangle")!;
    const sourceNode = square.createDefault({
      id: asNodeId("src"),
      bounds: { x: 0, y: 0, width: 80, height: 60 },
      rotation: 45,
      scaleX: 2,
      scaleY: 1,
    });
    const targetNode = target.createDefault({
      id: asNodeId("tgt"),
      bounds: { x: 200, y: 40, width: 100, height: 50 },
      rotation: 30,
      scaleX: 1,
      scaleY: 1.5,
    });

    const document = {
      ...createEmptyDocument(),
      nodes: [sourceNode, targetNode],
      connectors: [
        {
          id: asConnectorId("c1"),
          type: "default",
          source: { kind: "port" as const, nodeId: sourceNode.id, portId: "east" },
          target: { kind: "port" as const, nodeId: targetNode.id, portId: "west" },
          routing: "straight" as const,
          waypoints: [],
          zIndex: 0,
          style: {
            stroke: "#000",
            strokeWidth: 2,
            strokeDasharray: "solid" as const,
            opacity: 1,
            sourceDecoration: "none" as const,
            targetDecoration: "arrow" as const,
          },
        },
      ],
    };

    const routing = buildRoutingContext(document, nodeRegistry, document.connectors[0]!)!;
    const pathPoints = [routing.sourcePoint, routing.targetPoint];
    const tol = DIAGRAM_MVP_CONFIG.renderParityTolerance;

    const sourceExpected = resolvePortWorldFromRegistry(nodeRegistry, sourceNode, "east").position;
    const targetExpected = resolvePortWorldFromRegistry(nodeRegistry, targetNode, "west").position;
    const start = pathPoints[0]!;
    const end = pathPoints[pathPoints.length - 1]!;

    expect(Math.abs(start.x - sourceExpected.x)).toBeLessThanOrEqual(tol);
    expect(Math.abs(start.y - sourceExpected.y)).toBeLessThanOrEqual(tol);
    expect(Math.abs(end.x - targetExpected.x)).toBeLessThanOrEqual(tol);
    expect(Math.abs(end.y - targetExpected.y)).toBeLessThanOrEqual(tol);
  });

  it.each(BASIC_SHAPE_TYPE_IDS)(
    "resolvePortWorld succeeds for nw on %s",
    (typeId) => {
      const def = createBasicShapeNodeTypes().find((d) => d.typeId === typeId)!;
      const node = def.createDefault({
        id: asNodeId(`nw-${typeId}`),
        bounds: { x: 5, y: 10, width: 80, height: 60 },
        rotation: 15,
      });
      const opts = {
        ...(def.projectPortAttachment ? { projectAttachment: def.projectPortAttachment.bind(def) } : {}),
        ...(def.portOutwardNormal ? { outwardNormal: def.portOutwardNormal.bind(def) } : {}),
      };
      expect(() =>
        resolvePortWorld(node, "nw", def.getPorts, opts),
      ).not.toThrow();
      const nw = resolvePortWorld(node, "nw", def.getPorts, opts);
      expect(Number.isFinite(nw.position.x)).toBe(true);
      expect(Number.isFinite(nw.position.y)).toBe(true);
    },
  );
});

describe("Property 8: Hit test coverage (Task 4.4)", () => {
  const types = BASIC_SHAPE_TYPE_IDS;

  function expectedOffer(node: NodeRecord, unit: number, typeId: string) {
    if (typeId === "triangle") {
      const w = node.bounds.width;
      const h = node.bounds.height;
      return adaptivePerimeterPorts(node, unit, {
        outlineRing: [
          { x: w / 2, y: 0 },
          { x: w, y: h },
          { x: 0, y: h },
        ],
      });
    }
    if (typeId === "diamond") {
      const w = node.bounds.width;
      const h = node.bounds.height;
      return adaptivePerimeterPorts(node, unit, {
        outlineRing: [
          { x: w / 2, y: 0 },
          { x: w, y: h / 2 },
          { x: w / 2, y: h },
          { x: 0, y: h / 2 },
        ],
      });
    }
    if (typeId === "parallelogram") {
      return adaptivePerimeterPorts(node, unit, {
        outlineRing: parallelogramVertices(node.bounds.width, node.bounds.height),
      });
    }
    if (typeId === "pentagon") {
      return adaptivePerimeterPorts(node, unit, {
        outlineRing: regularPolygonVertices(node.bounds.width, node.bounds.height, 5),
      });
    }
    if (typeId === "hexagon") {
      return adaptivePerimeterPorts(node, unit, {
        outlineRing: regularPolygonVertices(
          node.bounds.width,
          node.bounds.height,
          6,
          FLAT_TOP_START_ANGLE(6),
        ),
      });
    }
    if (typeId === "octagon") {
      return adaptivePerimeterPorts(node, unit, {
        outlineRing: regularPolygonVertices(
          node.bounds.width,
          node.bounds.height,
          8,
          FLAT_TOP_START_ANGLE(8),
        ),
      });
    }
    if (typeId === "circle") {
      return adaptivePerimeterPorts(node, unit, {
        outlineRing: ellipseEqualChordRing(
          node.bounds.width,
          node.bounds.height,
          portOfferSpacing(unit),
        ),
        ringIsSampleSet: true,
      });
    }
    if (typeId === "cylinder") {
      return adaptivePerimeterPorts(node, unit, {
        outlineRing: cylinderSilhouetteRing(
          node.bounds.width,
          node.bounds.height,
          portOfferSpacing(unit),
        ),
        ringIsSampleSet: true,
      });
    }
    return adaptivePerimeterPorts(node, unit);
  }

  it("getPorts matches adaptivePerimeterPorts under DEFAULT_GRID_UNIT_PX", () => {
    for (const typeId of types) {
      const def = createBasicShapeNodeTypes().find((d) => d.typeId === typeId)!;
      const node = def.createDefault({ id: asNodeId(`ports-${typeId}`) });
      const ports = def.getPorts(node);
      const expected = expectedOffer(node, DEFAULT_GRID_UNIT_PX, typeId);
      expect(ports.map((p) => p.id)).toEqual(expected.map((p) => p.id));
      expect(new Set(ports.map((p) => p.id)).size).toBe(ports.length);
    }
  });

  it("every basic type exposes adaptive offer ports for arbitrary bounds", () => {
    fc.assert(
      fc.property(
        positiveDim(),
        positiveDim(),
        fc.constantFrom(...types),
        (w, h, typeId) => {
          const def = createBasicShapeNodeTypes().find((d) => d.typeId === typeId)!;
          const node = def.createDefault({
            id: asNodeId("hit"),
            bounds: { x: 0, y: 0, width: w, height: h },
          });
          const unit = DEFAULT_GRID_UNIT_PX;
          const ports = def.getPorts(node, { effectiveGridUnit: unit });
          const expected = expectedOffer(node, unit, typeId);
          expect(ports.map((p) => p.id)).toEqual(expected.map((p) => p.id));
          expect(new Set(ports.map((p) => p.id)).size).toBe(ports.length);
        },
      ),
      { numRuns: 30 },
    );
  });
});
