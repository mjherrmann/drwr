import { describe, expect, it } from "vitest";
import fc from "fast-check";

import {
  createAddConnectorCommand,
  createAddNodeCommand,
  createAddWaypointCommand,
  createMoveNodeCommand,
  createMoveWaypointCommand,
  createRemoveConnectorCommand,
  createRemoveNodeCommand,
  createRemoveWaypointCommand,
  createRotateNodeByCommand,
  createScaleNodeByCommand,
  createSetConnectorLabelOffsetCommand,
  createSetConnectorLabelTextCommand,
  createSetNodeLabelAlignmentCommand,
  createSetNodeLabelColorCommand,
  createSetNodeLabelCommand,
  createSetNodeLabelFontWeightCommand,
  createSetNodeLabelOpacityCommand,
  createSetNodeLabelTextCommand,
  createSetNodeLabelVerticalAdjustCommand,
  createSetNodeRotationCommand,
  createUpdateConnectorArrowsCommand,
  createUpdateConnectorEndpointCommand,
  createUpdateConnectorRoutingCommand,
  createUpdateNodeStyleCommand,
  createUpdateNodeZIndexCommand,
} from "./factories";
import { DocumentStore, DEFAULT_NODE_LABEL, createEmptyDocument, createNodeRecord } from "../store";
import { DefaultNodeRegistry } from "../plugins";
import {
  asConnectorId,
  asNodeId,
  type ConnectorRecord,
  type ConnectorStyle,
  type NodeRecord,
} from "../types";

const CONNECTOR_STYLE: ConnectorStyle = {
  stroke: "#000",
  strokeWidth: 1,
  strokeDasharray: "solid",
  opacity: 1,
};

const DEFAULT_STORED_LABEL = { ...DEFAULT_NODE_LABEL, fontSize: 12, fontFamily: "sans-serif", fontWeight: 400, color: "#111827" };

function node(id = "n1", overrides: Partial<NodeRecord> = {}): NodeRecord {
  return createNodeRecord({
    id: asNodeId(id),
    type: "t",
    bounds: { x: 0, y: 0, width: 20, height: 20 },
    ...overrides,
  });
}

function connector(id = "c1", source = "n1", target = "n2"): ConnectorRecord {
  return {
    id: asConnectorId(id),
    type: "line",
    source: { kind: "port" as const, nodeId: asNodeId(source) },
    target: { kind: "port" as const, nodeId: asNodeId(target) },
    routing: "straight",
    waypoints: [],
    zIndex: 0,
    style: CONNECTOR_STYLE,
  };
}

function store(): DocumentStore {
  return new DocumentStore(createEmptyDocument());
}

describe("node commands", () => {
  it("addNode apply/revert", () => {
    const s = store();
    const cmd = createAddNodeCommand(node());
    cmd.apply(s);
    expect(s.getDocument().nodes).toHaveLength(1);
    cmd.revert(s);
    expect(s.getDocument().nodes).toHaveLength(0);
  });

  it("moveNode apply/revert and no-op detection", () => {
    const s = store();
    s.addNode(node());
    const cmd = createMoveNodeCommand(s, asNodeId("n1"), { x: 30, y: 40, width: 20, height: 20 });
    cmd.apply(s);
    expect(s.getDocument().nodes[0]!.bounds.x).toBe(30);
    cmd.revert(s);
    expect(s.getDocument().nodes[0]!.bounds.x).toBe(0);

    const noop = createMoveNodeCommand(s, asNodeId("n1"), { x: 0, y: 0, width: 20, height: 20 });
    expect(noop.isNoOp()).toBe(true);
  });

  it("moveNode merge folds consecutive drags", () => {
    const s = store();
    s.addNode(node());
    const first = createMoveNodeCommand(s, asNodeId("n1"), { x: 5, y: 0, width: 20, height: 20 });
    const second = createMoveNodeCommand(s, asNodeId("n1"), { x: 12, y: 0, width: 20, height: 20 });
    const merged = first.merge?.(second);
    expect(merged).not.toBeNull();
    merged!.apply(s);
    expect(s.getDocument().nodes[0]!.bounds.x).toBe(12);
    merged!.revert(s);
    expect(s.getDocument().nodes[0]!.bounds.x).toBe(0);
  });

  it("removeNode removes attached connectors and restores on undo", () => {
    const s = store();
    s.addNode(node("n1"));
    s.addNode(node("n2", { bounds: { x: 50, y: 0, width: 20, height: 20 } }));
    s.addConnector(connector("c1", "n1", "n2"));
    const registry = new DefaultNodeRegistry();
    const cmd = createRemoveNodeCommand(s, asNodeId("n1"), registry);
    cmd.apply(s);
    expect(s.getDocument().nodes).toHaveLength(1);
    expect(s.getDocument().connectors).toHaveLength(0);
    cmd.revert(s);
    expect(s.getDocument().nodes).toHaveLength(2);
    expect(s.getDocument().connectors).toHaveLength(1);
    expect(s.getDocument().connectors[0]!.source.kind).toBe("port");
  });
});

describe("rotation and scale commands", () => {
  it("rotate keeps normalized angle and reverts", () => {
    const s = store();
    s.addNode(node());
    const cmd = createRotateNodeByCommand(s, asNodeId("n1"), 450);
    cmd.apply(s);
    expect(s.getDocument().nodes[0]!.rotation).toBe(90);
    cmd.revert(s);
    expect(s.getDocument().nodes[0]!.rotation).toBe(0);
  });

  it("scale mutates factors only, never Base_Bounds", () => {
    const s = store();
    s.addNode(node());
    const cmd = createScaleNodeByCommand(s, asNodeId("n1"), "both", 3, 2);
    cmd.apply(s);
    const n = s.getDocument().nodes[0]!;
    expect(n.scaleX).toBe(3);
    expect(n.scaleY).toBe(2);
    expect(n.bounds).toEqual({ x: 0, y: 0, width: 20, height: 20 });
    cmd.revert(s);
    expect(s.getDocument().nodes[0]!.scaleX).toBe(1);
  });
});

describe("style, z-order, and label commands", () => {
  it("updates and reverts style", () => {
    const s = store();
    s.addNode(node());
    const cmd = createUpdateNodeStyleCommand(s, asNodeId("n1"), { fill: "#f00" });
    cmd.apply(s);
    expect(s.getDocument().nodes[0]!.style.fill).toBe("#f00");
    cmd.revert(s);
    expect(s.getDocument().nodes[0]!.style.fill).toBe("#e4e4e7");
  });

  it("updates and reverts z-index", () => {
    const s = store();
    s.addNode(node());
    const cmd = createUpdateNodeZIndexCommand(s, asNodeId("n1"), 5);
    cmd.apply(s);
    expect(s.getDocument().nodes[0]!.zIndex).toBe(5);
    cmd.revert(s);
    expect(s.getDocument().nodes[0]!.zIndex).toBe(0);
  });

  it("sets and clears node label text", () => {
    const s = store();
    s.addNode(node());
    const cmd = createSetNodeLabelCommand(s, asNodeId("n1"), { text: "hi" });
    cmd.apply(s);
    expect(s.getDocument().nodes[0]!.label.text).toBe("hi");
    cmd.revert(s);
    expect(s.getDocument().nodes[0]!.label).toEqual(DEFAULT_STORED_LABEL);
  });

  it("text factory trims and preserves offset/alignment", () => {
    const s = store();
    s.addNode(
      node("n1", {
        label: { text: "old", align: "left", verticalAlign: "top", offset: { x: 2, y: 3 } },
      }),
    );
    const cmd = createSetNodeLabelTextCommand(s, asNodeId("n1"), "  new  ");
    cmd.apply(s);
    expect(s.getDocument().nodes[0]!.label).toEqual({
      text: "new",
      align: "left",
      verticalAlign: "top",
      offset: { x: 2, y: 3 },
      fontSize: 12, fontFamily: "sans-serif", fontWeight: 400, color: "#111827",
    });
    cmd.revert(s);
    expect(s.getDocument().nodes[0]!.label.text).toBe("old");
  });

  it("whitespace-only text commit clears label text", () => {
    const s = store();
    s.addNode(node("n1", { label: { text: "hi" } }));
    const cmd = createSetNodeLabelTextCommand(s, asNodeId("n1"), "   ");
    cmd.apply(s);
    expect(s.getDocument().nodes[0]!.label).toEqual(DEFAULT_STORED_LABEL);
  });

  it("alignment-only change preserves text and offset", () => {
    const s = store();
    s.addNode(
      node("n1", {
        label: { text: "label", offset: { x: 1, y: 2 } },
      }),
    );
    const cmd = createSetNodeLabelAlignmentCommand(s, asNodeId("n1"), "right", "bottom");
    expect(cmd).toBeDefined();
    cmd.apply(s);
    expect(s.getDocument().nodes[0]!.label).toEqual({
      text: "label",
      align: "right",
      verticalAlign: "bottom",
      offset: { x: 1, y: 2 },
      fontSize: 12, fontFamily: "sans-serif", fontWeight: 400, color: "#111827",
    });
    cmd.revert(s);
    expect(s.getDocument().nodes[0]!.label.align).toBeUndefined();
  });

  it("coerces locked label alignment to left/above", () => {
    const s = store();
    s.addNode(
      node("f1", {
        type: "frame",
        label: { text: "Frame", align: "left", verticalAlign: "above" },
      }),
    );
    const registry = {
      get: (typeId: string) =>
        typeId === "frame"
          ? { lockLabelAlignment: { align: "left", verticalAlign: "above" } }
          : undefined,
    } as never;
    const cmd = createSetNodeLabelAlignmentCommand(
      s,
      asNodeId("f1"),
      "right",
      "bottom",
      registry,
    );
    cmd.apply(s);
    expect(s.getDocument().nodes[0]!.label.align).toBe("left");
    expect(s.getDocument().nodes[0]!.label.verticalAlign).toBe("above");
  });

  it("allows text edits while label alignment stays locked", () => {
    const s = store();
    s.addNode(
      node("f1", {
        type: "frame",
        label: { text: "Frame", align: "left", verticalAlign: "above" },
      }),
    );
    const cmd = createSetNodeLabelTextCommand(s, asNodeId("f1"), "Section");
    cmd.apply(s);
    const label = s.getDocument().nodes[0]!.label;
    expect(label.text).toBe("Section");
    expect(label.align).toBe("left");
    expect(label.verticalAlign).toBe("above");
  });

  it("rotate factories are no-ops when supportsRotation is false", () => {
    const s = store();
    s.addNode(node("f1", { type: "frame", rotation: 0 }));
    const registry = {
      get: (typeId: string) =>
        typeId === "frame" ? { supportsRotation: false } : undefined,
    } as never;
    const by = createRotateNodeByCommand(s, asNodeId("f1"), 90, registry);
    expect(by.isNoOp()).toBe(true);
    by.apply(s);
    expect(s.getDocument().nodes[0]!.rotation).toBe(0);

    const set = createSetNodeRotationCommand(s, asNodeId("f1"), 45, registry);
    expect(set.isNoOp()).toBe(true);
    set.apply(s);
    expect(s.getDocument().nodes[0]!.rotation).toBe(0);
  });

  it("equal-value label commit is a no-op", () => {
    const s = store();
    s.addNode(node("n1", { label: { text: "same", align: "center" } }));
    const cmd = createSetNodeLabelTextCommand(s, asNodeId("n1"), "same");
    expect(cmd.isNoOp()).toBe(true);
  });

  it("color-only change is not a no-op and updates the label", () => {
    const s = store();
    s.addNode(node("n1", { label: { text: "hi", color: "#111827" } }));
    const cmd = createSetNodeLabelColorCommand(s, asNodeId("n1"), "#ff0000");
    expect(cmd.isNoOp()).toBe(false);
    cmd.apply(s);
    expect(s.getDocument().nodes[0]!.label.color).toBe("#ff0000");
    cmd.revert(s);
    expect(s.getDocument().nodes[0]!.label.color).toBe("#111827");
  });

  it("equal-value color commit is a no-op", () => {
    const s = store();
    s.addNode(node("n1", { label: { text: "hi", color: "#111827" } }));
    const cmd = createSetNodeLabelColorCommand(s, asNodeId("n1"), "#111827");
    expect(cmd.isNoOp()).toBe(true);
  });

  it("opacity-only change is not a no-op and updates the label", () => {
    const s = store();
    s.addNode(node("n1", { label: { text: "hi", opacity: 1 } }));
    const cmd = createSetNodeLabelOpacityCommand(s, asNodeId("n1"), 0.4);
    expect(cmd.isNoOp()).toBe(false);
    cmd.apply(s);
    expect(s.getDocument().nodes[0]!.label.opacity).toBe(0.4);
    cmd.revert(s);
    expect(s.getDocument().nodes[0]!.label.opacity).toBe(1);
  });

  it("equal-value opacity commit is a no-op", () => {
    const s = store();
    s.addNode(node("n1", { label: { text: "hi", opacity: 0.5 } }));
    const cmd = createSetNodeLabelOpacityCommand(s, asNodeId("n1"), 0.5);
    expect(cmd.isNoOp()).toBe(true);
  });

  it("font-weight-only change is not a no-op and updates the label", () => {
    const s = store();
    s.addNode(node("n1", { label: { text: "hi", fontWeight: 400 } }));
    const cmd = createSetNodeLabelFontWeightCommand(s, asNodeId("n1"), 700);
    expect(cmd.isNoOp()).toBe(false);
    cmd.apply(s);
    expect(s.getDocument().nodes[0]!.label.fontWeight).toBe(700);
    cmd.revert(s);
    expect(s.getDocument().nodes[0]!.label.fontWeight).toBe(400);
  });

  it("vertical-adjust change nudges the label and reverts", () => {
    const s = store();
    s.addNode(node("n1", { label: { text: "hi", verticalAdjust: 0 } }));
    const cmd = createSetNodeLabelVerticalAdjustCommand(s, asNodeId("n1"), -4);
    expect(cmd.isNoOp()).toBe(false);
    cmd.apply(s);
    expect(s.getDocument().nodes[0]!.label.verticalAdjust).toBe(-4);
    cmd.revert(s);
    expect(s.getDocument().nodes[0]!.label.verticalAdjust).toBe(0);
  });

  it("alignment factory sets alignment on empty label text", () => {
    const s = store();
    s.addNode(node());
    const cmd = createSetNodeLabelAlignmentCommand(s, asNodeId("n1"), "left", "top");
    cmd.apply(s);
    expect(s.getDocument().nodes[0]!.label).toEqual({
      text: "",
      align: "left",
      verticalAlign: "top",
      fontSize: 12, fontFamily: "sans-serif", fontWeight: 400, color: "#111827",
    });
  });

  it("connector text factory preserves offset", () => {
    const s = store();
    s.addConnector(connector());
    s.updateConnector(asConnectorId("c1"), { label: { text: "edge", offset: { x: 4, y: -1 } } });
    const cmd = createSetConnectorLabelTextCommand(s, asConnectorId("c1"), "flow");
    cmd.apply(s);
    expect(s.getDocument().connectors[0]!.label).toEqual({
      text: "flow",
      offset: { x: 4, y: -1 },
      fontSize: 12, fontFamily: "sans-serif", fontWeight: 400, color: "#111827",
    });
  });

  it("connector offset factory preserves text and returns null without label text", () => {
    const s = store();
    s.addConnector(connector());
    expect(createSetConnectorLabelOffsetCommand(s, asConnectorId("c1"), { x: 3, y: 4 })).toBeNull();

    s.updateConnector(asConnectorId("c1"), { label: { text: "edge", offset: { x: 1, y: 2 } } });
    const cmd = createSetConnectorLabelOffsetCommand(s, asConnectorId("c1"), { x: 8, y: -3 });
    expect(cmd).not.toBeNull();
    cmd!.apply(s);
    expect(s.getDocument().connectors[0]!.label).toEqual({
      text: "edge",
      offset: { x: 8, y: -3 },
    });
    cmd!.revert(s);
    expect(s.getDocument().connectors[0]!.label?.offset).toEqual({ x: 1, y: 2 });
  });
});

describe("Property 2: Commit round-trip", () => {
  it("apply then revert restores text, offset, and alignment", () => {
    fc.assert(
      fc.property(
        fc.constantFrom("left", "center", "right"),
        fc.constantFrom("above", "top", "middle", "bottom"),
        (align, verticalAlign) => {
          const s = store();
          s.addNode(
            node("n1", {
              label: {
                text: "start",
                align: align as "left" | "center" | "right",
                verticalAlign: verticalAlign as "above" | "top" | "middle" | "bottom",
                offset: { x: 5, y: -3 },
              },
            }),
          );
          const cmd = createSetNodeLabelTextCommand(s, asNodeId("n1"), "updated");
          const before = s.getDocument().nodes[0]!.label;
          cmd.apply(s);
          cmd.revert(s);
          expect(s.getDocument().nodes[0]!.label).toEqual(before);
        },
      ),
    );
  });
});

describe("Property 6: Empty commit clears label text", () => {
  it("whitespace-only commit clears label text", () => {
    const s = store();
    s.addNode(node("n1", { label: { text: "remove me" } }));
    const cmd = createSetNodeLabelTextCommand(s, asNodeId("n1"), "  \t  ");
    cmd.apply(s);
    expect(s.getDocument().nodes[0]!.label).toEqual(DEFAULT_STORED_LABEL);
  });
});

describe("connector and waypoint commands", () => {
  it("adds and removes a connector", () => {
    const s = store();
    const add = createAddConnectorCommand(connector());
    add.apply(s);
    expect(s.getDocument().connectors).toHaveLength(1);
    const remove = createRemoveConnectorCommand(s, asConnectorId("c1"));
    remove.apply(s);
    expect(s.getDocument().connectors).toHaveLength(0);
  });

  it("changes routing and reverts", () => {
    const s = store();
    s.addConnector(connector());
    const cmd = createUpdateConnectorRoutingCommand(s, asConnectorId("c1"), "orthogonal", [{ x: 5, y: 5 }]);
    cmd.apply(s);
    expect(s.getDocument().connectors[0]!.routing).toBe("orthogonal");
    expect(s.getDocument().connectors[0]!.waypoints).toHaveLength(1);
    cmd.revert(s);
    expect(s.getDocument().connectors[0]!.routing).toBe("straight");
    expect(s.getDocument().connectors[0]!.waypoints).toHaveLength(0);
  });

  it("sets, reverts, and no-ops connector arrow heads", () => {
    const s = store();
    s.addConnector(connector());
    const cmd = createUpdateConnectorArrowsCommand(s, asConnectorId("c1"), "diamond", "triangle");
    cmd.apply(s);
    expect(s.getDocument().connectors[0]!.arrowStart).toBe("diamond");
    expect(s.getDocument().connectors[0]!.arrowEnd).toBe("triangle");
    cmd.revert(s);
    expect(s.getDocument().connectors[0]!.arrowStart).toBeUndefined();
    expect(s.getDocument().connectors[0]!.arrowEnd).toBeUndefined();

    const noop = createUpdateConnectorArrowsCommand(s, asConnectorId("c1"), undefined, undefined);
    expect(noop.isNoOp()).toBe(true);
  });

  it("reconnects a connector endpoint and reverts", () => {
    const s = store();
    s.addConnector(connector());
    s.updateConnector(asConnectorId("c1"), {
      source: { kind: "port" as const, nodeId: asNodeId("n1"), portId: "east" },
      target: { kind: "port" as const, nodeId: asNodeId("n2"), portId: "west" },
    });
    const cmd = createUpdateConnectorEndpointCommand(s, asConnectorId("c1"), "source", {
      kind: "port" as const,
      nodeId: asNodeId("n1"),
      portId: "north",
    });
    expect(cmd).not.toBeNull();
    cmd!.apply(s);
    const source = s.getDocument().connectors[0]!.source;
    expect(source.kind === "port" && source.portId).toBe("north");
    cmd!.revert(s);
    const reverted = s.getDocument().connectors[0]!.source;
    expect(reverted.kind === "port" && reverted.portId).toBe("east");
  });

  it("adds, moves (merge), and removes waypoints", () => {
    const s = store();
    s.addConnector(connector());
    createAddWaypointCommand(asConnectorId("c1"), 0, { x: 1, y: 1 }).apply(s);
    expect(s.getDocument().connectors[0]!.waypoints[0]).toEqual({ x: 1, y: 1 });

    const move1 = createMoveWaypointCommand(s, asConnectorId("c1"), 0, { x: 2, y: 2 });
    const move2 = createMoveWaypointCommand(s, asConnectorId("c1"), 0, { x: 3, y: 3 });
    const merged = move1.merge?.(move2);
    merged!.apply(s);
    expect(s.getDocument().connectors[0]!.waypoints[0]).toEqual({ x: 3, y: 3 });

    createRemoveWaypointCommand(s, asConnectorId("c1"), 0).apply(s);
    expect(s.getDocument().connectors[0]!.waypoints).toHaveLength(0);
  });
});

describe("Property 8: Connector offset drag round-trip", () => {
  it("apply then revert restores exact prior offset and text", () => {
    fc.assert(
      fc.property(fc.integer({ min: -40, max: 40 }), fc.integer({ min: -40, max: 40 }), (dx, dy) => {
        const s = store();
        s.addConnector(connector());
        s.updateConnector(asConnectorId("c1"), {
          label: { text: "flow", offset: { x: 2, y: -1 } },
        });
        const before = s.getDocument().connectors[0]!.label;
        const cmd = createSetConnectorLabelOffsetCommand(s, asConnectorId("c1"), {
          x: 2 + dx,
          y: -1 + dy,
        });
        expect(cmd).not.toBeNull();
        cmd!.apply(s);
        cmd!.revert(s);
        expect(s.getDocument().connectors[0]!.label).toEqual(before);
      }),
    );
  });
});

describe("Property 7: label alignment stays locked", () => {
  it("any alignment mutation on a locked type remains left/above", () => {
    const registry = {
      get: (typeId: string) =>
        typeId === "frame"
          ? { lockLabelAlignment: { align: "left" as const, verticalAlign: "above" as const } }
          : undefined,
    } as never;
    const aligns = ["left", "center", "right"] as const;
    const verticals = ["above", "top", "middle", "bottom"] as const;
    fc.assert(
      fc.property(fc.constantFrom(...aligns), fc.constantFrom(...verticals), (align, verticalAlign) => {
        const s = store();
        s.addNode(
          node("f1", {
            type: "frame",
            label: { text: "Frame", align: "left", verticalAlign: "above" },
          }),
        );
        createSetNodeLabelAlignmentCommand(
          s,
          asNodeId("f1"),
          align,
          verticalAlign,
          registry,
        ).apply(s);
        const label = s.getDocument().nodes[0]!.label;
        expect(label.align).toBe("left");
        expect(label.verticalAlign).toBe("above");
      }),
      { numRuns: 20 },
    );
  });
});
