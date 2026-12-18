import { describe, expect, it, vi } from "vitest";

import { DefaultUiContributionRegistry } from "./UiContributionRegistry";

describe("DefaultUiContributionRegistry", () => {
  it("registers and lists by slot ordered by order", () => {
    const registry = new DefaultUiContributionRegistry();
    registry.register({
      id: "b",
      slot: "canvas.chrome",
      order: 20,
      component: "B",
    });
    registry.register({
      id: "a",
      slot: "canvas.chrome",
      order: 10,
      component: "A",
    });
    registry.register({
      id: "other",
      slot: "topBar.actions",
      component: "X",
    });

    expect(registry.list("canvas.chrome").map((c) => c.id)).toEqual(["a", "b"]);
    expect(registry.list("topBar.actions")).toHaveLength(1);
    expect(registry.list("canvas.overlay")).toEqual([]);
  });

  it("replaces a contribution with the same id", () => {
    const registry = new DefaultUiContributionRegistry();
    registry.register({
      id: "share",
      slot: "canvas.chrome",
      component: "v1",
    });
    registry.register({
      id: "share",
      slot: "canvas.chrome",
      component: "v2",
    });
    expect(registry.list("canvas.chrome")).toHaveLength(1);
    expect(registry.list("canvas.chrome")[0]!.component).toBe("v2");
  });

  it("notifies subscribers on register", () => {
    const registry = new DefaultUiContributionRegistry();
    const listener = vi.fn();
    const unsub = registry.subscribe(listener);
    registry.register({
      id: "share",
      slot: "canvas.chrome",
      component: null,
    });
    expect(listener).toHaveBeenCalledTimes(1);
    unsub();
    registry.register({
      id: "share-2",
      slot: "canvas.chrome",
      component: null,
    });
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
