import assert from "node:assert/strict";
import { describe, it } from "node:test";

// Inline topo helper (keep in sync with drwr-workspace.mjs)
function topologicalOrder(packages, onlyNames) {
  const byName = new Map(packages.map((p) => [p.name, p]));
  const workspaceNames = new Set(packages.map((p) => p.name));

  const depsOf = new Map(
    packages.map((p) => [
      p.name,
      (p.deps ?? []).filter((d) => workspaceNames.has(d)),
    ]),
  );

  let active = new Set(packages.map((p) => p.name));
  if (onlyNames?.length) {
    const needed = new Set(onlyNames);
    const stack = [...onlyNames];
    while (stack.length) {
      const name = stack.pop();
      for (const dep of depsOf.get(name) ?? []) {
        if (!needed.has(dep)) {
          needed.add(dep);
          stack.push(dep);
        }
      }
    }
    active = needed;
  }

  const order = [];
  const pending = new Set([...active]);
  while (pending.size > 0) {
    const ready = [...pending].filter((name) =>
      (depsOf.get(name) ?? []).every((d) => !pending.has(d)),
    );
    if (ready.length === 0) throw new Error("cycle");
    ready.sort();
    for (const name of ready) {
      pending.delete(name);
      order.push(byName.get(name).name);
    }
  }
  return order;
}

describe("workspace topological order", () => {
  const graph = [
    { name: "@drwr/doc-engine", deps: [] },
    { name: "@drwr/types", deps: [] },
    { name: "@drwr/core", deps: ["@drwr/types", "@drwr/doc-engine"] },
    { name: "@drwr/plugin-shapes-basic", deps: ["@drwr/core"] },
    { name: "@drwr/embed", deps: ["@drwr/core", "@drwr/plugin-shapes-basic"] },
    { name: "@drwr/remark-drwr", deps: ["@drwr/embed"] },
  ];

  it("orders dependencies before dependents", () => {
    const order = topologicalOrder(graph);
    const idx = (n) => order.indexOf(n);
    assert.ok(idx("@drwr/core") < idx("@drwr/embed"));
    assert.ok(idx("@drwr/embed") < idx("@drwr/remark-drwr"));
    assert.ok(idx("@drwr/doc-engine") < idx("@drwr/core"));
  });

  it("includes transitive deps for a target package", () => {
    const order = topologicalOrder(graph, ["@drwr/remark-drwr"]);
    assert.deepEqual(order, [
      "@drwr/doc-engine",
      "@drwr/types",
      "@drwr/core",
      "@drwr/plugin-shapes-basic",
      "@drwr/embed",
      "@drwr/remark-drwr",
    ]);
  });
});