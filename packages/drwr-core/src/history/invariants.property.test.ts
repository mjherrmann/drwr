import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { CommandHistory } from "./CommandHistory";
import type { ExecutionCommand } from "./types";
import { DiagramEngine } from "../engine";
import {
  createMoveNodeCommand,
  createRotateNodeByCommand,
  createScaleNodeByCommand,
} from "../commands";
import { createNodeRecord } from "../store";
import { asNodeId, type NodeId, type Rect } from "../types";

const finite = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

function engineWithNode(): { engine: DiagramEngine; nodeId: NodeId } {
  const engine = new DiagramEngine();
  const nodeId = asNodeId("n1");
  engine.documentStore.addNode(
    createNodeRecord({ id: nodeId, type: "t", bounds: { x: 0, y: 0, width: 40, height: 30 } }),
  );
  return { engine, nodeId };
}

function boundsOf(engine: DiagramEngine, id: NodeId): Rect {
  return engine.documentStore.getDocument().nodes.find((n) => n.id === id)!.bounds;
}

const rectArb = fc.record({
  x: finite(-500, 500),
  y: finite(-500, 500),
  width: finite(1, 400),
  height: finite(1, 400),
});

describe("Property 9: command apply/revert inverse", () => {
  it("moveNode revert restores the previous bounds", () => {
    fc.assert(
      fc.property(rectArb, (target) => {
        const { engine, nodeId } = engineWithNode();
        const before = boundsOf(engine, nodeId);
        const cmd = createMoveNodeCommand(engine.documentStore, nodeId, target);
        cmd.apply(engine.documentStore);
        cmd.revert(engine.documentStore);
        expect(boundsOf(engine, nodeId)).toEqual(before);
      }),
    );
  });
});

describe("Property 9a/12: undo then redo equality; future clearing", () => {
  it("undo restores and redo re-applies the same state", () => {
    fc.assert(
      fc.property(rectArb, (target) => {
        const { engine, nodeId } = engineWithNode();
        const before = boundsOf(engine, nodeId);
        engine.execute(createMoveNodeCommand(engine.documentStore, nodeId, target));
        const after = boundsOf(engine, nodeId);
        engine.undo();
        expect(boundsOf(engine, nodeId)).toEqual(before);
        engine.redo();
        expect(boundsOf(engine, nodeId)).toEqual(after);
      }),
    );
  });

  it("executing after an undo clears the redo branch", () => {
    const { engine, nodeId } = engineWithNode();
    engine.execute(createMoveNodeCommand(engine.documentStore, nodeId, { x: 5, y: 5, width: 40, height: 30 }));
    engine.undo();
    expect(engine.canRedo()).toBe(true);
    engine.execute(createMoveNodeCommand(engine.documentStore, nodeId, { x: 9, y: 9, width: 40, height: 30 }));
    expect(engine.canRedo()).toBe(false);
  });
});

describe("Property 7c/7d: scale and rotate round-trip", () => {
  it("scale apply/revert restores factors", () => {
    fc.assert(
      fc.property(finite(0.2, 5), finite(0.2, 5), (sx, sy) => {
        const { engine, nodeId } = engineWithNode();
        engine.execute(createScaleNodeByCommand(engine.documentStore, nodeId, "both", sx, sy));
        engine.undo();
        const n = engine.documentStore.getDocument().nodes[0]!;
        expect(n.scaleX).toBe(1);
        expect(n.scaleY).toBe(1);
        expect(n.bounds).toEqual({ x: 0, y: 0, width: 40, height: 30 });
      }),
    );
  });

  it("rotate apply/revert restores angle", () => {
    fc.assert(
      fc.property(finite(-720, 720), (delta) => {
        const { engine, nodeId } = engineWithNode();
        const cmd = createRotateNodeByCommand(engine.documentStore, nodeId, delta);
        engine.execute(cmd);
        engine.undo();
        expect(engine.documentStore.getDocument().nodes[0]!.rotation).toBe(0);
      }),
    );
  });
});

describe("Property 14: max depth enforcement", () => {
  it("never retains more than maxDepth entries", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 10 }), fc.integer({ min: 0, max: 40 }), (maxDepth, count) => {
        const h = new CommandHistory({ maxDepth });
        const cmd: ExecutionCommand<"addNode"> = { kind: "addNode", apply: () => {}, revert: () => {} };
        for (let i = 0; i < count; i += 1) h.execute(cmd);
        expect(h.pastCount).toBe(Math.min(maxDepth, count));
      }),
    );
  });
});

describe("Property 15: history:changed payload accuracy", () => {
  it("payload matches stack state after every op", () => {
    const { engine, nodeId } = engineWithNode();
    const seen: { canUndo: boolean; canRedo: boolean; pastCount: number }[] = [];
    engine.eventBus.on("history:changed", (p) => seen.push(p));

    engine.execute(createMoveNodeCommand(engine.documentStore, nodeId, { x: 1, y: 1, width: 40, height: 30 }));
    engine.execute(createMoveNodeCommand(engine.documentStore, nodeId, { x: 2, y: 2, width: 40, height: 30 }));
    engine.undo();

    for (const p of seen) {
      expect(p.canUndo).toBe(p.pastCount > 0);
    }
    const last = seen[seen.length - 1]!;
    expect(last.canRedo).toBe(true);
    expect(last.pastCount).toBe(1);
  });
});
