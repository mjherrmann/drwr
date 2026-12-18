// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { buildButtonA11y, buildButtonTooltip } from "./buttonShortcut";
import { formatShortcutHint } from "./formatShortcutHint";
import { getPrimaryChord, type ShortcutActionId } from "./shortcutRegistry";

describe("buttonShortcut", () => {
  it("includes parenthetical hint for bound actions", () => {
    const undoTooltip = buildButtonTooltip("Undo", "undo");
    expect(undoTooltip).toMatch(/^Undo \(.+\)$/);

    const redoTooltip = buildButtonTooltip("Redo", "redo");
    expect(redoTooltip).toMatch(/^Redo \(.+\)$/);
  });

  it("returns label-only tooltip when no action is bound", () => {
    expect(buildButtonTooltip("Shapes")).toBe("Shapes");
    expect(buildButtonTooltip("Shapes")).not.toContain("(");
  });

  it("sets aria-label with hint and aria-keyshortcuts for bound actions", () => {
    Object.defineProperty(window.navigator, "platform", {
      value: "Win32",
      configurable: true,
    });

    const a11y = buildButtonA11y("Undo", "undo");
    expect(a11y["aria-label"]).toBe("Undo, Ctrl+Z");
    expect(a11y["aria-keyshortcuts"]).toBe("Control+Z");
  });
});

describe("Property 2: Tooltip derives from registry", () => {
  const actionArb = fc.constantFrom<ShortcutActionId>("undo", "redo", "delete");

  it("hint segment equals formatShortcutHint(getPrimaryChord(action))", () => {
    fc.assert(
      fc.property(actionArb, fc.boolean(), (action, mac) => {
        Object.defineProperty(window.navigator, "platform", {
          value: mac ? "MacIntel" : "Win32",
          configurable: true,
        });

        const expectedHint = formatShortcutHint(getPrimaryChord(action), mac);
        const tooltip = buildButtonTooltip("Action", action);
        expect(tooltip).toBe(`Action (${expectedHint})`);
      }),
      { numRuns: 32 },
    );
  });
});

describe("Property 4: No shortcut → label only", () => {
  it("buildButtonTooltip has no parenthetical segment without an action", () => {
    fc.assert(
      fc.property(
        fc
          .string({ minLength: 1, maxLength: 24 })
          .filter((label) => !/\(.+\)/.test(label)),
        (label) => {
          const tooltip = buildButtonTooltip(label);
          expect(tooltip).toBe(label);
          expect(tooltip).not.toMatch(/\(.+\)/);
        },
      ),
      { numRuns: 32 },
    );
  });
});
