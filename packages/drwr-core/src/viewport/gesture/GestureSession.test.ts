import { describe, expect, it, vi } from "vitest";

import { GestureSession } from "./GestureSession";
import { DocumentStore, createEmptyDocument, createNodeRecord, type IDocumentStore } from "../../store";
import { MoveNodeCommand } from "../../commands";
import type { ExecutionCommand } from "../../history";
import { asNodeId, type NodeId } from "../../types";

function setup(): { store: DocumentStore; execute: ReturnType<typeof vi.fn>; session: GestureSession; nodeId: NodeId } {
  const store = new DocumentStore(createEmptyDocument());
  const nodeId = asNodeId("n1");
  store.addNode(createNodeRecord({ id: nodeId, type: "t", bounds: { x: 0, y: 0, width: 20, height: 20 } }));
  const execute = vi.fn((command: ExecutionCommand) => command.apply(store));
  const session = new GestureSession(store, execute);
  return { store, execute, session, nodeId };
}

function moveTo(store: IDocumentStore, nodeId: NodeId, x: number): void {
  store.updateNode(nodeId, { bounds: { x, y: 0, width: 20, height: 20 } });
}

describe("GestureSession", () => {
  it("tracks active state across begin/commit", () => {
    const { session, nodeId } = setup();
    expect(session.isActive()).toBe(false);
    session.begin("moveNode", nodeId);
    expect(session.isActive()).toBe(true);
    expect(session.kind).toBe("moveNode");
    session.commit(null);
    expect(session.isActive()).toBe(false);
  });

  it("rejects a second begin while active", () => {
    const { session, nodeId } = setup();
    session.begin("moveNode", nodeId);
    expect(() => session.begin("moveNode", nodeId)).toThrow(/already active/);
  });

  it("coalesces N previews into a single committed command", () => {
    const { store, execute, session, nodeId } = setup();
    session.begin("moveNode", nodeId);
    for (let i = 1; i <= 5; i += 1) {
      session.preview((s) => moveTo(s, nodeId, i * 10));
    }
    session.commit(new MoveNodeCommand(nodeId, { x: 0, y: 0, width: 20, height: 20 }, { x: 50, y: 0, width: 20, height: 20 }));
    expect(execute).toHaveBeenCalledTimes(1);
    expect(store.getDocument().nodes[0]!.bounds.x).toBe(50);
  });

  it("commit(null) ends the session without executing", () => {
    const { execute, session, nodeId } = setup();
    session.begin("moveNode", nodeId);
    session.preview((s) => moveTo(s, nodeId, 99));
    session.commit(null);
    expect(execute).not.toHaveBeenCalled();
  });

  it("cancel restores the pre-gesture snapshot without a history entry", () => {
    const { store, execute, session, nodeId } = setup();
    session.begin("moveNode", nodeId);
    session.preview((s) => moveTo(s, nodeId, 77));
    expect(store.getDocument().nodes[0]!.bounds.x).toBe(77);
    session.cancel();
    expect(store.getDocument().nodes[0]!.bounds.x).toBe(0);
    expect(execute).not.toHaveBeenCalled();
    expect(session.isActive()).toBe(false);
  });

  it("preview before begin throws", () => {
    const { session, nodeId } = setup();
    expect(() => session.preview((s) => moveTo(s, nodeId, 1))).toThrow(/no gesture is active/);
  });
});
