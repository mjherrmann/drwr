/**
 * Unit tests for selection clipboard serialize / deserialize.
 */

import { describe, expect, it } from "vitest";

import { DefaultNodeRegistry } from "../plugins";
import { createNodeRecord } from "../store";
import { asNodeId } from "../types";
import { createExportTestEngine } from "../export/testFixtures";
import { PLATFORM_TEST_RECT_TYPE_ID } from "../render/testRect";

import { buildSelectionClipboardPayload } from "./serializeSelectionClipboard";
import { parseSelectionClipboardPayload } from "./deserializeSelectionClipboard";
import {
  SELECTION_CLIPBOARD_VERSION,
  type SelectionClipboardPayload,
} from "./types";

describe("buildSelectionClipboardPayload / parseSelectionClipboardPayload", () => {
  it("round-trips build → JSON → parse", () => {
    const { engine, n1, n2, c12 } = createExportTestEngine();
    engine.setSelection({ nodeIds: [n1.id, n2.id], connectorIds: [], groupIds: [] });

    const payload = buildSelectionClipboardPayload(
      engine.pluginHost.nodeRegistry,
      engine.documentStore.getDocument(),
      engine.getSelection(),
    );
    expect(payload).not.toBeNull();
    expect(payload!.version).toBe(SELECTION_CLIPBOARD_VERSION);
    expect(payload!.nodes.map((e) => e.node.id)).toEqual([n1.id, n2.id]);
    expect(payload!.connectors.map((c) => c.id)).toEqual([c12.id]);

    const parsed = parseSelectionClipboardPayload(JSON.stringify(payload));
    expect(parsed).toEqual(payload);
  });

  it("returns null for empty selection", () => {
    const { engine } = createExportTestEngine();
    engine.setSelection({ nodeIds: [], connectorIds: [], groupIds: [] });

    expect(
      buildSelectionClipboardPayload(
        engine.pluginHost.nodeRegistry,
        engine.documentStore.getDocument(),
        engine.getSelection(),
      ),
    ).toBeNull();
  });

  it("includes connector when both endpoints are selected", () => {
    const { engine, n1, n2, c12 } = createExportTestEngine();
    engine.setSelection({ nodeIds: [n1.id, n2.id], connectorIds: [], groupIds: [] });

    const payload = buildSelectionClipboardPayload(
      engine.pluginHost.nodeRegistry,
      engine.documentStore.getDocument(),
      engine.getSelection(),
    );
    expect(payload!.connectors.map((c) => c.id)).toEqual([c12.id]);
  });

  it("includes connector when explicitly selected", () => {
    const { engine, c23 } = createExportTestEngine();
    engine.setSelection({ nodeIds: [], connectorIds: [c23.id], groupIds: [] });

    const payload = buildSelectionClipboardPayload(
      engine.pluginHost.nodeRegistry,
      engine.documentStore.getDocument(),
      engine.getSelection(),
    );
    expect(payload).not.toBeNull();
    expect(payload!.nodes).toHaveLength(0);
    expect(payload!.connectors.map((c) => c.id)).toEqual([c23.id]);
  });

  it("excludes half-open connector when only one endpoint is selected", () => {
    const { engine, n1 } = createExportTestEngine();
    engine.setSelection({ nodeIds: [n1.id], connectorIds: [], groupIds: [] });

    const payload = buildSelectionClipboardPayload(
      engine.pluginHost.nodeRegistry,
      engine.documentStore.getDocument(),
      engine.getSelection(),
    );
    expect(payload!.nodes.map((e) => e.node.id)).toEqual([n1.id]);
    expect(payload!.connectors).toHaveLength(0);
  });

  it("deep-copies so later document edits do not mutate the payload", () => {
    const { engine, n1 } = createExportTestEngine();
    engine.setSelection({ nodeIds: [n1.id], connectorIds: [], groupIds: [] });

    const payload = buildSelectionClipboardPayload(
      engine.pluginHost.nodeRegistry,
      engine.documentStore.getDocument(),
      engine.getSelection(),
    )!;
    const entry = payload.nodes[0]!;
    const originalX = entry.node.bounds.x;

    engine.documentStore.updateNode(n1.id, {
      bounds: { ...n1.bounds, x: originalX + 999 },
    });

    expect(entry.node.bounds.x).toBe(originalX);
  });

  it("stores adapter serialize payload per node", () => {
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
          serialize(node) {
            return { value: payloadById.get(String(node.id)) ?? 0 };
          },
          deserialize() {
            return {};
          },
        },
      },
    });

    const { engine, n1 } = createExportTestEngine();
    payloadById.set(String(n1.id), 7);
    engine.setSelection({ nodeIds: [n1.id], connectorIds: [], groupIds: [] });

    const payload = buildSelectionClipboardPayload(
      registry,
      engine.documentStore.getDocument(),
      engine.getSelection(),
    )!;
    expect(payload.nodes[0]!.adapterPayload).toEqual({ value: 7 });
  });

  it("returns null for corrupt JSON", () => {
    expect(parseSelectionClipboardPayload("{not-json")).toBeNull();
    expect(parseSelectionClipboardPayload("null")).toBeNull();
    expect(parseSelectionClipboardPayload('"string"')).toBeNull();
  });

  it("returns null for wrong version or invalid shape", () => {
    const valid: SelectionClipboardPayload = {
      version: SELECTION_CLIPBOARD_VERSION,
      nodes: [],
      connectors: [],
    };
    expect(
      parseSelectionClipboardPayload(JSON.stringify({ ...valid, version: 2 })),
    ).toBeNull();
    expect(
      parseSelectionClipboardPayload(
        JSON.stringify({ version: 1, nodes: "bad", connectors: [] }),
      ),
    ).toBeNull();
    expect(
      parseSelectionClipboardPayload(
        JSON.stringify({ version: 1, nodes: [{ notNode: true }], connectors: [] }),
      ),
    ).toBeNull();
    expect(
      parseSelectionClipboardPayload(
        JSON.stringify({ version: 1, nodes: [], connectors: [1] }),
      ),
    ).toBeNull();
  });
});
