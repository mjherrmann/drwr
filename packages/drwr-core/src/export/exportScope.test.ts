import { describe, expect, it } from "vitest";

import { createExportTestEngine } from "./testFixtures";
import { resolveExportScope } from "./exportScope";

describe("resolveExportScope", () => {
  it("full scope includes every node and connector", () => {
    const { engine } = createExportTestEngine();
    const doc = engine.documentStore.getDocument();
    const scoped = resolveExportScope(doc, engine.getSelection(), "full");
    expect(scoped.nodes).toHaveLength(3);
    expect(scoped.connectors).toHaveLength(2);
  });

  it("selection scope includes only selected nodes", () => {
    const { engine, n2 } = createExportTestEngine();
    engine.setSelection({ nodeIds: [n2.id], connectorIds: [], groupIds: [] });
    const scoped = resolveExportScope(
      engine.documentStore.getDocument(),
      engine.getSelection(),
      "selection",
    );
    expect(scoped.nodes.map((n) => n.id)).toEqual([n2.id]);
  });

  it("selection scope includes connectors when both endpoints are selected", () => {
    const { engine, n1, n2, c12 } = createExportTestEngine();
    engine.setSelection({ nodeIds: [n1.id, n2.id], connectorIds: [], groupIds: [] });
    const scoped = resolveExportScope(
      engine.documentStore.getDocument(),
      engine.getSelection(),
      "selection",
    );
    expect(scoped.connectors.map((c) => c.id)).toEqual([c12.id]);
  });

  it("selection scope excludes connectors with only one selected endpoint", () => {
    const { engine, n1 } = createExportTestEngine();
    engine.setSelection({ nodeIds: [n1.id], connectorIds: [], groupIds: [] });
    const scoped = resolveExportScope(
      engine.documentStore.getDocument(),
      engine.getSelection(),
      "selection",
    );
    expect(scoped.connectors).toHaveLength(0);
  });

  it("selection scope includes a selected connector even when endpoints are not selected", () => {
    const { engine, c23 } = createExportTestEngine();
    engine.setSelection({ nodeIds: [], connectorIds: [c23.id], groupIds: [] });
    const scoped = resolveExportScope(
      engine.documentStore.getDocument(),
      engine.getSelection(),
      "selection",
    );
    expect(scoped.nodes).toHaveLength(0);
    expect(scoped.connectors.map((c) => c.id)).toEqual([c23.id]);
  });
});
