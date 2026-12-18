// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  clampShapeToolbarWidth,
  loadShapeToolbarWidth,
  saveShapeToolbarWidth,
  SHAPE_TOOLBAR_DEFAULT_WIDTH_PX,
  SHAPE_TOOLBAR_MAX_WIDTH_PX,
  SHAPE_TOOLBAR_MIN_WIDTH_PX,
  SHAPE_TOOLBAR_WIDTH_STORAGE_KEY,
} from "./shapeToolbarWidth";

const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("shapeToolbarWidth", () => {
  it("clamps to min and max", () => {
    expect(clampShapeToolbarWidth(0)).toBe(SHAPE_TOOLBAR_MIN_WIDTH_PX);
    expect(clampShapeToolbarWidth(10_000)).toBe(SHAPE_TOOLBAR_MAX_WIDTH_PX);
    expect(clampShapeToolbarWidth(200.7)).toBe(201);
  });

  it("falls back to default for invalid values", () => {
    expect(clampShapeToolbarWidth(Number.NaN)).toBe(SHAPE_TOOLBAR_DEFAULT_WIDTH_PX);
    expect(loadShapeToolbarWidth()).toBe(SHAPE_TOOLBAR_DEFAULT_WIDTH_PX);
  });

  it("persists and reloads a clamped width", () => {
    saveShapeToolbarWidth(260);
    expect(loadShapeToolbarWidth()).toBe(260);
    expect(store.get(SHAPE_TOOLBAR_WIDTH_STORAGE_KEY)).toBe("260");
  });
});
