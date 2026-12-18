/**
 * Property 1: Export-scope membership parity for selection clipboard payloads.
 */

import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { resolveExportScope } from "../export/exportScope";
import { createExportTestEngine } from "../export/testFixtures";
import { asConnectorId, asNodeId, type ConnectorId, type NodeId } from "../types";

import { buildSelectionClipboardPayload } from "./serializeSelectionClipboard";

describe("Property 1: Export-scope membership parity", () => {
  it("payload id sets equal resolveExportScope id sets for random selections", () => {
    const { engine, n1, n2, n3, c12, c23 } = createExportTestEngine();
    const allNodeIds = [n1.id, n2.id, n3.id];
    const allConnectorIds = [c12.id, c23.id];

    fc.assert(
      fc.property(
        fc.subarray(allNodeIds.map(String), { minLength: 0 }),
        fc.subarray(allConnectorIds.map(String), { minLength: 0 }),
        (nodeIdStrs, connectorIdStrs) => {
          const nodeIds = nodeIdStrs.map((id) => asNodeId(id));
          const connectorIds = connectorIdStrs.map((id) => asConnectorId(id));
          engine.setSelection({ nodeIds, connectorIds, groupIds: [] });

          const doc = engine.documentStore.getDocument();
          const selection = engine.getSelection();
          const scope = resolveExportScope(doc, selection, "selection");
          const payload = buildSelectionClipboardPayload(
            engine.pluginHost.nodeRegistry,
            doc,
            selection,
          );

          if (scope.nodes.length === 0 && scope.connectors.length === 0) {
            expect(payload).toBeNull();
            return;
          }

          expect(payload).not.toBeNull();
          const payloadNodeIds = new Set(
            payload!.nodes.map((entry) => entry.node.id as NodeId),
          );
          const payloadConnectorIds = new Set(
            payload!.connectors.map((c) => c.id as ConnectorId),
          );
          expect(payloadNodeIds).toEqual(new Set(scope.nodes.map((n) => n.id)));
          expect(payloadConnectorIds).toEqual(
            new Set(scope.connectors.map((c) => c.id)),
          );
        },
      ),
      { numRuns: 64 },
    );
  });
});
