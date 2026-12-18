/**
 * Property-based test: NodeIndex and ConnectorIndex stay consistent with
 * reference arrays after random mutation sequences.
 *
 * Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.5
 */
import { describe, expect, it } from "vitest";
import fc from "fast-check";

import type {
  ConnectorId,
  ConnectorRecord,
  NodeId,
  NodeRecord,
} from "../types";

import { NodeIndex } from "./NodeIndex";
import { ConnectorIndex } from "./ConnectorIndex";

// ---------------------------------------------------------------------------
// Helpers — minimal record factories
// ---------------------------------------------------------------------------

function makeNode(id: string): NodeRecord {
  return {
    id: id as NodeId,
    type: "test",
    bounds: { x: 0, y: 0, width: 100, height: 50 },
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    zIndex: 0,
    style: {} as NodeRecord["style"],
    label: {} as NodeRecord["label"],
  };
}

function makeConnector(id: string): ConnectorRecord {
  return {
    id: id as ConnectorId,
    type: "straight",
    source: { kind: "port", nodeId: "src" as NodeId, portId: "E" },
    target: { kind: "port", nodeId: "tgt" as NodeId, portId: "W" },
    routing: "straight",
    waypoints: [],
    zIndex: 0,
    style: { stroke: "#000", strokeWidth: 1, strokeDasharray: "solid", opacity: 1 },
  } as ConnectorRecord;
}

// ---------------------------------------------------------------------------
// Operation model — command types applied to both index and reference
// ---------------------------------------------------------------------------

type NodeOp =
  | { kind: "add"; id: string }
  | { kind: "remove"; id: string }
  | { kind: "update"; id: string }
  | { kind: "rebuild"; ids: string[] };

type ConnectorOp =
  | { kind: "add"; id: string }
  | { kind: "remove"; id: string }
  | { kind: "update"; id: string }
  | { kind: "rebuild"; ids: string[] };

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------

const ID_POOL_SIZE = 10;

const arbId = fc.integer({ min: 0, max: ID_POOL_SIZE - 1 }).map((n) => `id-${n}`);

const arbNodeOp: fc.Arbitrary<NodeOp> = fc.oneof(
  fc.record({ kind: fc.constant("add" as const), id: arbId }),
  fc.record({ kind: fc.constant("remove" as const), id: arbId }),
  fc.record({ kind: fc.constant("update" as const), id: arbId }),
  fc.record({
    kind: fc.constant("rebuild" as const),
    ids: fc.array(arbId, { minLength: 0, maxLength: 6 }),
  }),
);

const arbConnectorOp: fc.Arbitrary<ConnectorOp> = fc.oneof(
  fc.record({ kind: fc.constant("add" as const), id: arbId }),
  fc.record({ kind: fc.constant("remove" as const), id: arbId }),
  fc.record({ kind: fc.constant("update" as const), id: arbId }),
  fc.record({
    kind: fc.constant("rebuild" as const),
    ids: fc.array(arbId, { minLength: 0, maxLength: 6 }),
  }),
);

// ---------------------------------------------------------------------------
// Property: NodeIndex
// ---------------------------------------------------------------------------

describe("NodeIndex property test", () => {
  it("index stays consistent with reference after random mutation sequences", () => {
    fc.assert(
      fc.property(
        fc.array(arbNodeOp, { minLength: 1, maxLength: 30 }),
        (ops) => {
          const index = new NodeIndex();
          const reference = new Map<string, NodeRecord>();

          for (const op of ops) {
            switch (op.kind) {
              case "add": {
                const node = makeNode(op.id);
                reference.set(op.id, node);
                index.add(node);
                break;
              }
              case "remove": {
                reference.delete(op.id);
                index.remove(op.id as NodeId);
                break;
              }
              case "update": {
                if (reference.has(op.id)) {
                  const updated = { ...makeNode(op.id), rotation: 42 };
                  reference.set(op.id, updated);
                  index.update(op.id as NodeId, updated);
                }
                break;
              }
              case "rebuild": {
                const nodes = op.ids.map(makeNode);
                // rebuild with dedup: last wins (matches Map.set behavior in NodeIndex)
                reference.clear();
                for (const n of nodes) {
                  reference.set(n.id, n);
                }
                index.rebuild(nodes);
                break;
              }
            }
          }

          // Verify consistency
          expect(index.size).toBe(reference.size);

          for (const [id, node] of reference) {
            expect(index.get(id as NodeId)).toBe(node);
            expect(index.has(id as NodeId)).toBe(true);
          }

          // Verify removed IDs are not present
          for (let i = 0; i < ID_POOL_SIZE; i++) {
            const id = `id-${i}`;
            if (!reference.has(id)) {
              expect(index.get(id as NodeId)).toBeUndefined();
              expect(index.has(id as NodeId)).toBe(false);
            }
          }
        },
      ),
      { numRuns: 1000 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property: ConnectorIndex
// ---------------------------------------------------------------------------

describe("ConnectorIndex property test", () => {
  it("index stays consistent with reference after random mutation sequences", () => {
    fc.assert(
      fc.property(
        fc.array(arbConnectorOp, { minLength: 1, maxLength: 30 }),
        (ops) => {
          const index = new ConnectorIndex();
          const reference = new Map<string, ConnectorRecord>();

          for (const op of ops) {
            switch (op.kind) {
              case "add": {
                const connector = makeConnector(op.id);
                reference.set(op.id, connector);
                index.add(connector);
                break;
              }
              case "remove": {
                reference.delete(op.id);
                index.remove(op.id as ConnectorId);
                break;
              }
              case "update": {
                if (reference.has(op.id)) {
                  const updated = { ...makeConnector(op.id), zIndex: 99 };
                  reference.set(op.id, updated);
                  index.update(op.id as ConnectorId, updated);
                }
                break;
              }
              case "rebuild": {
                const connectors = op.ids.map(makeConnector);
                reference.clear();
                for (const c of connectors) {
                  reference.set(c.id, c);
                }
                index.rebuild(connectors);
                break;
              }
            }
          }

          // Verify consistency
          expect(index.size).toBe(reference.size);

          for (const [id, connector] of reference) {
            expect(index.get(id as ConnectorId)).toBe(connector);
            expect(index.has(id as ConnectorId)).toBe(true);
          }

          // Verify removed IDs are not present
          for (let i = 0; i < ID_POOL_SIZE; i++) {
            const id = `id-${i}`;
            if (!reference.has(id)) {
              expect(index.get(id as ConnectorId)).toBeUndefined();
              expect(index.has(id as ConnectorId)).toBe(false);
            }
          }
        },
      ),
      { numRuns: 1000 },
    );
  });
});
