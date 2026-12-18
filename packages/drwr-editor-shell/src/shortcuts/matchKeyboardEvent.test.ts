// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";

import { chordMatchesEvent, matchShortcutAction } from "./matchKeyboardEvent";

function setPlatform(platform: string): void {
  Object.defineProperty(window.navigator, "platform", {
    value: platform,
    configurable: true,
  });
}

function keyEvent(
  init: KeyboardEventInit & { key: string },
): KeyboardEvent {
  return new KeyboardEvent("keydown", init);
}

describe("matchKeyboardEvent", () => {
  beforeEach(() => setPlatform("Win32"));

  describe("chordMatchesEvent", () => {
    it("matches undo chord on Windows/Linux", () => {
      const chord = { mod: true, key: "z" };
      expect(chordMatchesEvent(keyEvent({ key: "z", ctrlKey: true }), chord, false)).toBe(
        true,
      );
      expect(chordMatchesEvent(keyEvent({ key: "z", metaKey: true }), chord, false)).toBe(
        false,
      );
    });

    it("matches undo chord on macOS", () => {
      const chord = { mod: true, key: "z" };
      expect(chordMatchesEvent(keyEvent({ key: "z", metaKey: true }), chord, true)).toBe(
        true,
      );
      expect(chordMatchesEvent(keyEvent({ key: "z", ctrlKey: true }), chord, true)).toBe(
        false,
      );
    });

    it("rejects wrong modifiers", () => {
      const redoChord = { mod: true, shift: true, key: "z" };
      expect(
        chordMatchesEvent(keyEvent({ key: "z", ctrlKey: true }), redoChord, false),
      ).toBe(false);
      expect(
        chordMatchesEvent(keyEvent({ key: "z", ctrlKey: true, shiftKey: true }), redoChord, false),
      ).toBe(true);
    });

    it("matches delete chords without mod", () => {
      expect(chordMatchesEvent(keyEvent({ key: "Delete" }), { key: "Delete" }, false)).toBe(
        true,
      );
      expect(chordMatchesEvent(keyEvent({ key: "Backspace" }), { key: "Backspace" }, false)).toBe(
        true,
      );
      expect(
        chordMatchesEvent(keyEvent({ key: "Delete", ctrlKey: true }), { key: "Delete" }, false),
      ).toBe(false);
    });
  });

  describe("matchShortcutAction", () => {
    it("returns undo for Ctrl+Z on non-macOS", () => {
      expect(matchShortcutAction(keyEvent({ key: "z", ctrlKey: true }))).toBe("undo");
    });

    it("returns redo for Ctrl+Shift+Z and Ctrl+Y", () => {
      expect(matchShortcutAction(keyEvent({ key: "z", ctrlKey: true, shiftKey: true }))).toBe(
        "redo",
      );
      expect(matchShortcutAction(keyEvent({ key: "y", ctrlKey: true }))).toBe("redo");
    });

    it("returns delete for Delete and Backspace", () => {
      expect(matchShortcutAction(keyEvent({ key: "Delete" }))).toBe("delete");
      expect(matchShortcutAction(keyEvent({ key: "Backspace" }))).toBe("delete");
    });

    it("returns null when no chord matches", () => {
      expect(matchShortcutAction(keyEvent({ key: "a" }))).toBeNull();
      expect(matchShortcutAction(keyEvent({ key: "z" }))).toBeNull();
    });
  });
});
