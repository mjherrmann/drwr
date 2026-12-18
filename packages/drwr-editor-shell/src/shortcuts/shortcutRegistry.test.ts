import { describe, expect, it } from "vitest";

import {
  ARROW_PAN_DELTA_PX,
  getChords,
  getPrimaryChord,
  SHORTCUT_REGISTRY,
  type ShortcutActionId,
} from "./shortcutRegistry";

describe("shortcutRegistry", () => {
  it("maps undo to a single mod+Z chord", () => {
    expect(SHORTCUT_REGISTRY.undo).toHaveLength(1);
    expect(SHORTCUT_REGISTRY.undo[0]).toEqual({ mod: true, key: "z" });
    expect(getPrimaryChord("undo")).toEqual({ mod: true, key: "z" });
    expect(getChords("undo")).toEqual(SHORTCUT_REGISTRY.undo);
  });

  it("maps redo to two alternates (Shift+Z and Y)", () => {
    expect(SHORTCUT_REGISTRY.redo).toHaveLength(2);
    expect(SHORTCUT_REGISTRY.redo[0]).toEqual({ mod: true, shift: true, key: "z" });
    expect(SHORTCUT_REGISTRY.redo[1]).toEqual({ mod: true, key: "y" });
    expect(getPrimaryChord("redo")).toEqual({ mod: true, shift: true, key: "z" });
  });

  it("maps delete to Delete and Backspace without mod", () => {
    expect(SHORTCUT_REGISTRY.delete).toHaveLength(2);
    expect(SHORTCUT_REGISTRY.delete[0]).toEqual({ key: "Delete" });
    expect(SHORTCUT_REGISTRY.delete[1]).toEqual({ key: "Backspace" });
    for (const chord of SHORTCUT_REGISTRY.delete) {
      expect(chord.mod).toBeUndefined();
    }
  });

  it("maps copy to mod+C", () => {
    expect(SHORTCUT_REGISTRY.copy).toHaveLength(1);
    expect(SHORTCUT_REGISTRY.copy[0]).toEqual({ mod: true, key: "c" });
    expect(getPrimaryChord("copy")).toEqual({ mod: true, key: "c" });
  });

  it("maps cut to mod+X", () => {
    expect(SHORTCUT_REGISTRY.cut).toHaveLength(1);
    expect(SHORTCUT_REGISTRY.cut[0]).toEqual({ mod: true, key: "x" });
    expect(getPrimaryChord("cut")).toEqual({ mod: true, key: "x" });
  });

  it("maps arrow pan actions and exports ARROW_PAN_DELTA_PX", () => {
    expect(ARROW_PAN_DELTA_PX).toBe(40);
    expect(SHORTCUT_REGISTRY["pan-arrow-left"]).toEqual([{ key: "ArrowLeft" }]);
    expect(SHORTCUT_REGISTRY["pan-arrow-right"]).toEqual([{ key: "ArrowRight" }]);
    expect(SHORTCUT_REGISTRY["pan-arrow-up"]).toEqual([{ key: "ArrowUp" }]);
    expect(SHORTCUT_REGISTRY["pan-arrow-down"]).toEqual([{ key: "ArrowDown" }]);
    expect(SHORTCUT_REGISTRY["pan-space-drag"]).toEqual([{ key: " " }]);
  });

  it("keeps undo, redo, and delete chords unchanged", () => {
    expect(SHORTCUT_REGISTRY.undo).toEqual([{ mod: true, key: "z" }]);
    expect(SHORTCUT_REGISTRY.redo).toEqual([
      { mod: true, shift: true, key: "z" },
      { mod: true, key: "y" },
    ]);
    expect(SHORTCUT_REGISTRY.delete).toEqual([
      { key: "Delete" },
      { key: "Backspace" },
    ]);
  });

  it("exposes every action in the registry", () => {
    const actions: ShortcutActionId[] = [
      "undo",
      "redo",
      "delete",
      "copy",
      "cut",
      "pan-arrow-left",
      "pan-arrow-right",
      "pan-arrow-up",
      "pan-arrow-down",
      "pan-space-drag",
    ];
    for (const action of actions) {
      expect(getChords(action).length).toBeGreaterThan(0);
      expect(getPrimaryChord(action)).toEqual(getChords(action)[0]);
    }
  });
});
