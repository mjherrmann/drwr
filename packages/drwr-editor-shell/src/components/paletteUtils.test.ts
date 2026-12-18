import { describe, expect, it } from "vitest";
import fc from "fast-check";

import type { PaletteItem } from "@drwr/core";

import { groupPaletteItems, humanizeCategory, isGroupExpanded } from "./paletteUtils";

function item(typeId: string, category: string): PaletteItem {
  return { typeId, label: typeId, category };
}

function compareCategories(a: string, b: string): number {
  if (a === b) return 0;
  const pinned = ["basic", "common", "content", "templates"];
  const isCustom = (c: string) => c.startsWith("custom:");
  const rank = (c: string) => {
    const i = pinned.indexOf(c);
    return i === -1 ? pinned.length : i;
  };
  const aPinned = rank(a) < pinned.length;
  const bPinned = rank(b) < pinned.length;
  if (aPinned && bPinned) return rank(a) - rank(b);
  if (aPinned) return -1;
  if (bPinned) return 1;
  if (isCustom(a) && isCustom(b)) return a.localeCompare(b);
  if (isCustom(a)) return -1;
  if (isCustom(b)) return 1;
  return a.localeCompare(b);
}

describe("groupPaletteItems", () => {
  it("returns an empty list for empty input", () => {
    expect(groupPaletteItems([])).toEqual([]);
  });

  it("groups items by category while preserving insertion order within each bucket", () => {
    const items = [
      item("square", "basic"),
      item("rect", "basic"),
      item("start", "flowchart"),
      item("end", "flowchart"),
    ];

    expect(groupPaletteItems(items)).toEqual([
      { category: "basic", items: [items[0], items[1]] },
      { category: "flowchart", items: [items[2], items[3]] },
    ]);
  });

  it("orders basic, common, content, templates first, remaining categories alphabetically", () => {
    const items = [
      item("z", "zebra"),
      item("a", "alpha"),
      item("i", "content"),
      item("p", "common"),
      item("s", "basic"),
      item("b", "basic"),
      item("t", "templates"),
    ];

    expect(groupPaletteItems(items).map((group) => group.category)).toEqual([
      "basic",
      "common",
      "content",
      "templates",
      "alpha",
      "zebra",
    ]);
  });

  it("orders custom template groups after templates and before other plugin categories", () => {
    const items = [
      item("z", "zebra"),
      item("t", "templates"),
      item("c2", "custom:bbb"),
      item("c1", "custom:aaa"),
      item("s", "basic"),
    ];
    expect(
      groupPaletteItems(items, {
        labelForCategory: (category) =>
          category === "custom:bbb"
            ? "Zebras"
            : category === "custom:aaa"
              ? "Apples"
              : category,
      }).map((group) => group.category),
    ).toEqual(["basic", "templates", "custom:aaa", "custom:bbb", "zebra"]);
  });
});

describe("humanizeCategory", () => {
  it("title-cases category labels", () => {
    expect(humanizeCategory("flowchart")).toBe("Flowchart");
    expect(humanizeCategory("basic")).toBe("Basic");
    expect(humanizeCategory("common")).toBe("Common");
    expect(humanizeCategory("content")).toBe("Content");
  });
});

describe("isGroupExpanded", () => {
  it("defaults basic, common, content, templates, and custom template groups to expanded", () => {
    expect(isGroupExpanded("basic", {})).toBe(true);
    expect(isGroupExpanded("common", {})).toBe(true);
    expect(isGroupExpanded("content", {})).toBe(true);
    expect(isGroupExpanded("templates", {})).toBe(true);
    expect(isGroupExpanded("custom:tpg_1", {})).toBe(true);
    expect(isGroupExpanded("flowchart", {})).toBe(false);
  });

  it("uses explicit state when present", () => {
    expect(isGroupExpanded("basic", { basic: false })).toBe(false);
    expect(isGroupExpanded("common", { common: false })).toBe(false);
    expect(isGroupExpanded("content", { content: false })).toBe(false);
    expect(isGroupExpanded("custom:tpg_1", { "custom:tpg_1": false })).toBe(false);
    expect(isGroupExpanded("flowchart", { flowchart: true })).toBe(true);
  });
});

describe("Property 6: Deterministic group order", () => {
  it("always places basic, common, content, templates first, then sorts remaining alphabetically", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.string({ minLength: 1, maxLength: 12 }), {
          minLength: 1,
          maxLength: 8,
        }),
        (categories) => {
          const items = categories.map((category, index) => item(`type-${index}`, category));
          const groups = groupPaletteItems(items);
          const groupCategories = groups.map((group) => group.category);

          const expected = [...new Set(categories)].sort(compareCategories);

          expect(groupCategories).toEqual(expected);

          for (const group of groups) {
            const expectedItems = items.filter((entry) => entry.category === group.category);
            expect(group.items).toEqual(expectedItems);
          }
        },
      ),
    );
  });
});
