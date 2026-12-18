// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import {
  DocumentSerializer,
  DocumentStore,
  DefaultConnectorRegistry,
  DefaultNodeRegistry,
  createEmptyDocument,
  documentsDeepEqual,
  asNodeId,
} from "@drwr/core";

import {
  BASIC_SHAPE_TYPE_IDS,
  applyCornerRadiusPayload,
  createBasicShapeNodeTypes,
  getCornerRadius,
} from "../shapes";

function registryWithShapes(): DefaultNodeRegistry {
  const registry = new DefaultNodeRegistry();
  for (const def of createBasicShapeNodeTypes()) {
    registry.register(def);
  }
  return registry;
}

describe("basic shapes plugin — types and JSON", () => {
  it.each(BASIC_SHAPE_TYPE_IDS)("round-trips %s through DocumentSerializer", (typeId) => {
    const nodeRegistry = registryWithShapes();
    const connectorRegistry = new DefaultConnectorRegistry();
    const serializer = new DocumentSerializer(nodeRegistry, connectorRegistry);

    const def = nodeRegistry.get(typeId)!;
    const node = def.createDefault({
      id: asNodeId(`node-${typeId}`),
      bounds: { x: 32, y: 48, width: 80, height: 60 },
      rotation: 30,
      scaleX: 1.5,
      scaleY: 0.75,
    });
    if (
      typeId === "rectangle" ||
      typeId === "square" ||
      typeId === "diamond" ||
      typeId === "parallelogram" ||
      typeId === "triangle" ||
      typeId === "pentagon" ||
      typeId === "hexagon" ||
      typeId === "octagon"
    ) {
      applyCornerRadiusPayload(node, { cornerRadius: 8 });
    }

    const store = new DocumentStore(createEmptyDocument());
    store.addNode(node);

    const roundTripped = serializer.deserialize(serializer.serialize(store.getDocument()));
    expect(documentsDeepEqual(store.getDocument(), roundTripped)).toBe(true);
  });

  it.each(BASIC_SHAPE_TYPE_IDS)("JSON payload excludes rotation and scale for %s", (typeId) => {
    const nodeRegistry = registryWithShapes();
    const def = nodeRegistry.get(typeId)!;
    const node = def.createDefault({
      id: asNodeId("n1"),
      rotation: 45,
      scaleX: 2,
      scaleY: 0.5,
    });
    const payload = def.renderers.json.serialize(node);
    expect(payload).not.toHaveProperty("rotation");
    expect(payload).not.toHaveProperty("scaleX");
    expect(payload).not.toHaveProperty("scaleY");
  });

  it.each(BASIC_SHAPE_TYPE_IDS)("produces non-empty SVG output for %s", (typeId) => {
    const nodeRegistry = registryWithShapes();
    const def = nodeRegistry.get(typeId)!;
    const node = def.createDefault({ id: asNodeId("n1") });
    const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    def.renderers.svg.drawLocal(group, node, {
      document: createEmptyDocument(),
      nodeRegistry,
      connectorRegistry: new DefaultConnectorRegistry(),
    });
    expect(group.innerHTML.length).toBeGreaterThan(0);
  });

  it.each([
    "rectangle",
    "square",
    "diamond",
    "parallelogram",
    "triangle",
    "pentagon",
    "hexagon",
    "octagon",
  ] as const)(
    "%s cornerRadius round-trips through serialize when applied",
    (typeId) => {
      const nodeRegistry = registryWithShapes();
      const def = nodeRegistry.get(typeId)!;
      const node = def.createDefault({ id: asNodeId(`${typeId}-1`) });
      applyCornerRadiusPayload(node, { cornerRadius: 12 });
      const payload = def.renderers.json.serialize(node);
      expect(payload.cornerRadius).toBe(12);
      applyCornerRadiusPayload(node, { cornerRadius: 0 });
      expect(getCornerRadius(node)).toBe(0);
    },
  );

  it("deserializes cornered shapes when payload is omitted (lazy remote open)", () => {
    const nodeRegistry = registryWithShapes();
    const connectorRegistry = new DefaultConnectorRegistry();
    const serializer = new DocumentSerializer(nodeRegistry, connectorRegistry);
    const def = nodeRegistry.get("rectangle")!;
    const node = def.createDefault({ id: asNodeId("n-omit") });
    const serialized = serializer.serialize({
      ...createEmptyDocument({ id: "omit-payload" as never }),
      nodes: [node],
    });
    const withOmittedPayload = {
      ...serialized,
      nodes: serialized.nodes.map(({ payload: _payload, ...rest }) => rest),
    };

    const restored = serializer.deserialize(withOmittedPayload);
    expect(restored.nodes).toHaveLength(1);
    expect(getCornerRadius(restored.nodes[0]!)).toBe(0);
  });

  it.each([
    "diamond",
    "parallelogram",
    "triangle",
    "pentagon",
    "hexagon",
    "octagon",
  ] as const)(
    "%s SVG uses a rounded path when cornerRadius > 0",
    (typeId) => {
      const nodeRegistry = registryWithShapes();
      const def = nodeRegistry.get(typeId)!;
      const node = def.createDefault({ id: asNodeId(`${typeId}-round`) });
      applyCornerRadiusPayload(node, { cornerRadius: 10 });
      const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
      def.renderers.svg.drawLocal(group, node, {
        document: createEmptyDocument(),
        nodeRegistry,
        connectorRegistry: new DefaultConnectorRegistry(),
      });
      const path = group.querySelector("path");
      expect(path).not.toBeNull();
      expect(path!.getAttribute("d")).toContain("Q");
    },
  );

  it.each(["rectangle", "square"] as const)(
    "%s SVG compensates rx/ry for non-uniform scale",
    (typeId) => {
      const nodeRegistry = registryWithShapes();
      const def = nodeRegistry.get(typeId)!;
      const node = def.createDefault({
        id: asNodeId(`${typeId}-scaled`),
        scaleX: 2,
        scaleY: 0.5,
      });
      applyCornerRadiusPayload(node, { cornerRadius: 10 });
      const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
      def.renderers.svg.drawLocal(group, node, {
        document: createEmptyDocument(),
        nodeRegistry,
        connectorRegistry: new DefaultConnectorRegistry(),
      });
      const rect = group.querySelector("rect");
      expect(rect).not.toBeNull();
      expect(Number(rect!.getAttribute("rx"))).toBeCloseTo(5);
      expect(Number(rect!.getAttribute("ry"))).toBeCloseTo(20);
    },
  );

  it.each(BASIC_SHAPE_TYPE_IDS)(
    "canvas2d %s applies fillOpacity/strokeOpacity via globalAlpha (incl. zero)",
    (typeId) => {
      const nodeRegistry = registryWithShapes();
      const def = nodeRegistry.get(typeId)!;
      const fillOpacity = 0;
      const strokeOpacity = 0.4;
      const node = def.createDefault({
        id: asNodeId(`${typeId}-opacity`),
        style: {
          fill: "#ffffff",
          stroke: "#000000",
          strokeWidth: 2,
          strokeDasharray: "solid",
          fillOpacity,
          strokeOpacity,
        },
      });

      const fillAlphas: number[] = [];
      const strokeAlphas: number[] = [];
      const ctx = {
        fillStyle: "",
        strokeStyle: "",
        lineWidth: 0,
        globalAlpha: 1,
        font: "",
        textAlign: "left" as CanvasTextAlign,
        textBaseline: "top" as CanvasTextBaseline,
        setLineDash: () => {},
        beginPath: () => {},
        moveTo: () => {},
        lineTo: () => {},
        closePath: () => {},
        quadraticCurveTo: () => {},
        ellipse: () => {},
        arc: () => {},
        rect: () => {},
        roundRect: () => {},
        save: () => {},
        restore: () => {},
        translate: () => {},
        scale: () => {},
        fillText: () => {},
        measureText: () => ({ width: 0 }),
        fill: () => {
          fillAlphas.push(ctx.globalAlpha);
        },
        stroke: () => {
          strokeAlphas.push(ctx.globalAlpha);
        },
      } as unknown as CanvasRenderingContext2D;

      def.renderers.canvas2d.drawLocal(ctx, node, {
        document: createEmptyDocument(),
        nodeRegistry,
        connectorRegistry: new DefaultConnectorRegistry(),
      });

      expect(fillAlphas.length).toBeGreaterThan(0);
      expect(fillAlphas[0]).toBe(fillOpacity);
      expect(strokeAlphas.length).toBeGreaterThan(0);
      expect(strokeAlphas[0]).toBe(strokeOpacity);
      expect(ctx.globalAlpha).toBe(1);
    },
  );

  it("stickman draws a head circle and limb strokes", () => {
    const nodeRegistry = registryWithShapes();
    const def = nodeRegistry.get("stickman")!;
    const node = def.createDefault({ id: asNodeId("stick") });
    expect(def.palette).toEqual({ typeId: "stickman", label: "Stick man", category: "basic" });

    const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    def.renderers.svg.drawLocal(group, node, {
      document: createEmptyDocument(),
      nodeRegistry,
      connectorRegistry: new DefaultConnectorRegistry(),
    });
    expect(group.querySelector("circle")).not.toBeNull();
    const limbs = group.querySelector("path");
    expect(limbs).not.toBeNull();
    expect(limbs!.getAttribute("fill")).toBe("none");
    expect(limbs!.getAttribute("d")?.length ?? 0).toBeGreaterThan(0);
  });

  it("postit defaults to sticky-note yellow and draws a folded corner", () => {
    const nodeRegistry = registryWithShapes();
    const def = nodeRegistry.get("postit")!;
    const node = def.createDefault({ id: asNodeId("sticky") });
    expect(node.style.fill).toBe("#fde68a");
    expect(def.useDocumentStyleDefaults).toBe(false);

    const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    def.renderers.svg.drawLocal(group, node, {
      document: createEmptyDocument(),
      nodeRegistry,
      connectorRegistry: new DefaultConnectorRegistry(),
    });
    const paths = group.querySelectorAll("path");
    expect(paths.length).toBe(2);
    expect(paths[1]!.getAttribute("fill")).toBe("#cfbd71");
    expect(group.querySelector("line")).not.toBeNull();
  });

  it("text defaults to transparent chrome with visible label Text", () => {
    const nodeRegistry = registryWithShapes();
    const def = nodeRegistry.get("text")!;
    const node = def.createDefault({ id: asNodeId("label") });
    expect(node.style.fill).toBe("#ffffff");
    expect(node.style.fillOpacity).toBe(0);
    expect(node.style.strokeOpacity).toBe(0);
    expect(node.label.text).toBe("Text");
    expect(node.bounds).toEqual({ x: 0, y: 0, width: 160, height: 40 });
    expect(def.useDocumentStyleDefaults).toBe(false);
    expect(def.palette).toEqual({ typeId: "text", label: "Text", category: "common" });
    expect(def.palettePreview).toEqual({
      bounds: { width: 64, height: 40 },
      style: { fillOpacity: 0, strokeOpacity: 0 },
      label: { fontSize: 18 },
    });

    const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    def.renderers.svg.drawLocal(group, node, {
      document: createEmptyDocument(),
      nodeRegistry,
      connectorRegistry: new DefaultConnectorRegistry(),
    });
    const rect = group.querySelector("rect");
    expect(rect).not.toBeNull();
    expect(rect!.getAttribute("fill-opacity")).toBe("0");
    expect(rect!.getAttribute("stroke-opacity")).toBe("0");
    expect(group.querySelector("text")?.textContent).toBe("Text");
  });
});
