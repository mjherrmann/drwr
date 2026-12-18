import { describe, expect, it, vi } from "vitest";

import { DefaultContextMenuContributionRegistry } from "./ContextMenuContributionRegistry";
import type { ContextMenuId } from "./ContextMenuContributionRegistry";
import type { IDiagramEngine } from "../engine/types";

function hostCtx(overrides: Partial<{ showToast: (m: string) => void; target: unknown }> = {}) {
  return {
    engine: {} as IDiagramEngine,
    ...(overrides.showToast !== undefined ? { showToast: overrides.showToast } : {}),
    ...(overrides.target !== undefined ? { target: overrides.target } : {}),
  };
}

describe("DefaultContextMenuContributionRegistry", () => {
  it("registers only on the menus listed in menus", () => {
    const registry = new DefaultContextMenuContributionRegistry();
    registry.register({
      id: "share",
      menus: ["documentTab"],
      order: 10,
      resolve: () => [{ id: "share", label: "Share", run: () => {} }],
    });

    expect(registry.list("documentTab").map((c) => c.id)).toEqual(["share"]);
    expect(registry.list("shape")).toEqual([]);
    expect(registry.resolve("shape", hostCtx())).toEqual([]);
  });

  it("can target multiple menus from one contribution", () => {
    const registry = new DefaultContextMenuContributionRegistry();
    registry.register({
      id: "multi",
      menus: ["shape", "templateTile"],
      resolve: () => [{ id: "x", label: "X", run: () => {} }],
    });

    expect(registry.list("shape").map((c) => c.id)).toEqual(["multi"]);
    expect(registry.list("templateTile").map((c) => c.id)).toEqual(["multi"]);
    expect(registry.list("documentTab")).toEqual([]);
  });

  it("registers and lists by menu ordered by order then id", () => {
    const registry = new DefaultContextMenuContributionRegistry();
    registry.register({
      id: "b",
      menus: ["documentTab"],
      order: 20,
      resolve: () => [{ id: "b-item", label: "B", run: () => {} }],
    });
    registry.register({
      id: "a",
      menus: ["documentTab"],
      order: 10,
      resolve: () => [{ id: "a-item", label: "A", run: () => {} }],
    });

    expect(registry.list("documentTab").map((c) => c.id)).toEqual(["a", "b"]);
  });

  it("keeps contributions isolated per menu id", () => {
    const registry = new DefaultContextMenuContributionRegistry();
    const menus: ContextMenuId[] = [
      "documentTab",
      "shape",
      "templateTile",
      "paletteGroup",
      "colorSwatch",
    ];
    for (const menu of menus) {
      registry.register({
        id: `${menu}.item`,
        menus: [menu],
        resolve: () => [{ id: menu, label: menu, run: () => {} }],
      });
    }
    for (const menu of menus) {
      expect(registry.list(menu).map((c) => c.id)).toEqual([`${menu}.item`]);
      expect(registry.resolve(menu, hostCtx()).map((i) => i.id)).toEqual([menu]);
    }
  });

  it("replaces a contribution with the same id across menus", () => {
    const registry = new DefaultContextMenuContributionRegistry();
    registry.register({
      id: "share",
      menus: ["documentTab", "shape"],
      resolve: () => [{ id: "v1", label: "V1", run: () => {} }],
    });
    registry.register({
      id: "share",
      menus: ["documentTab"],
      resolve: () => [{ id: "v2", label: "V2", run: () => {} }],
    });
    expect(registry.list("documentTab")).toHaveLength(1);
    expect(registry.resolve("documentTab", hostCtx()).map((i) => i.id)).toEqual(["v2"]);
    expect(registry.list("shape")).toEqual([]);
  });

  it("rejects an empty menus list", () => {
    const registry = new DefaultContextMenuContributionRegistry();
    expect(() =>
      registry.register({
        id: "bad",
        menus: [] as unknown as ["documentTab"],
        resolve: () => [],
      }),
    ).toThrow(/at least one ContextMenuId/);
  });

  it("flattens resolve results and skips empty contributions", () => {
    const registry = new DefaultContextMenuContributionRegistry();
    registry.register({
      id: "empty",
      menus: ["shape"],
      order: 5,
      resolve: () => [],
    });
    registry.register({
      id: "extra",
      menus: ["shape"],
      order: 10,
      resolve: () => [
        { id: "a", label: "A", run: () => {} },
        { id: "b", label: "B", run: () => {} },
      ],
    });

    expect(registry.resolve("shape", hostCtx({ target: { kind: "node" } })).map((i) => i.label)).toEqual([
      "A",
      "B",
    ]);
  });

  it("notifies subscribers on register", () => {
    const registry = new DefaultContextMenuContributionRegistry();
    const listener = vi.fn();
    const unsub = registry.subscribe(listener);
    registry.register({
      id: "share",
      menus: ["documentTab"],
      resolve: () => [],
    });
    expect(listener).toHaveBeenCalledTimes(1);
    unsub();
    registry.register({
      id: "other",
      menus: ["colorSwatch"],
      resolve: () => [],
    });
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
