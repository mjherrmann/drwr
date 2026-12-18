import { describe, expect, it } from "vitest";
import fc from "fast-check";

import type { KeyChord } from "./shortcutRegistry";
import { formatAriaKeyShortcuts, formatShortcutHint } from "./formatShortcutHint";

describe("formatShortcutHint", () => {
  it("formats macOS mod chords with symbols and uppercased keys", () => {
    expect(formatShortcutHint({ mod: true, key: "z" }, true)).toBe("⌘Z");
    expect(formatShortcutHint({ mod: true, shift: true, key: "z" }, true)).toBe("⌘⇧Z");
    expect(formatShortcutHint({ key: "Delete" }, true)).toBe("Delete");
  });

  it("formats non-macOS mod chords with Ctrl+ notation", () => {
    expect(formatShortcutHint({ mod: true, key: "z" }, false)).toBe("Ctrl+Z");
    expect(formatShortcutHint({ mod: true, shift: true, key: "z" }, false)).toBe(
      "Ctrl+Shift+Z",
    );
  });

  it("lists both redo chords in formatAriaKeyShortcuts", () => {
    const chords: KeyChord[] = [
      { mod: true, shift: true, key: "z" },
      { mod: true, key: "y" },
    ];
    expect(formatAriaKeyShortcuts(chords, false)).toBe("Control+Shift+Z Control+Y");
    expect(formatAriaKeyShortcuts(chords, true)).toBe("Meta+Shift+Z Meta+Y");
  });
});

describe("Property 3: Platform hint notation", () => {
  const modChordArb = fc.record({
    mod: fc.constant(true as const),
    shift: fc.boolean(),
    alt: fc.boolean(),
    key: fc.constantFrom("z", "y", "a"),
  });

  it("uses symbol concat on mac vs Ctrl+ joined notation elsewhere", () => {
    fc.assert(
      fc.property(modChordArb, (chord) => {
        const macHint = formatShortcutHint(chord, true);
        const nonMacHint = formatShortcutHint(chord, false);

        expect(macHint).toMatch(/^⌘/);
        expect(macHint).not.toContain("+");
        expect(nonMacHint).toMatch(/^Ctrl\+/);
        expect(nonMacHint).toContain("+");
      }),
      { numRuns: 32 },
    );
  });
});
