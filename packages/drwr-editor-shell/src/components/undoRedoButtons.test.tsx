// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fc from "fast-check";

import { DiagramEngine } from "@drwr/core";
import { EngineProvider } from "@drwr/react";

import { buildButtonTooltip } from "../shortcuts/buttonShortcut";
import { UndoRedoButtons } from "./UndoRedoButtons";

afterEach(() => {
  cleanup();
});

function setPlatform(platform: string): void {
  Object.defineProperty(window.navigator, "platform", {
    value: platform,
    configurable: true,
  });
}

function renderButtons(engine: DiagramEngine) {
  return render(
    <EngineProvider engine={engine}>
      <UndoRedoButtons />
    </EngineProvider>,
  );
}

describe("UndoRedoButtons", () => {
  beforeEach(() => setPlatform("Win32"));

  it("disables both buttons when history is empty", () => {
    const engine = new DiagramEngine();
    renderButtons(engine);

    expect(screen.getByRole("button", { name: /Undo/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Redo/ })).toBeDisabled();
  });

  it("enables undo and calls engine.undo on click when canUndo is true", () => {
    const engine = new DiagramEngine();
    const undo = vi.spyOn(engine, "undo").mockImplementation(() => {});
    renderButtons(engine);

    act(() => {
      engine.eventBus.emit("history:changed", {
        canUndo: true,
        canRedo: false,
        pastCount: 1,
      });
    });

    const undoButton = screen.getByRole("button", { name: /Undo/ });
    expect(undoButton).toBeEnabled();
    expect(screen.getByRole("button", { name: /Redo/ })).toBeDisabled();

    fireEvent.click(undoButton);
    expect(undo).toHaveBeenCalledTimes(1);
  });

  it("enables redo and calls engine.redo on click when canRedo is true", () => {
    const engine = new DiagramEngine();
    const redo = vi.spyOn(engine, "redo").mockImplementation(() => {});
    renderButtons(engine);

    act(() => {
      engine.eventBus.emit("history:changed", {
        canUndo: false,
        canRedo: true,
        pastCount: 0,
      });
    });

    const redoButton = screen.getByRole("button", { name: /Redo/ });
    expect(redoButton).toBeEnabled();

    fireEvent.click(redoButton);
    expect(redo).toHaveBeenCalledTimes(1);
  });

  it("exposes a labelled group for accessibility", () => {
    const engine = new DiagramEngine();
    renderButtons(engine);
    expect(screen.getByRole("group", { name: "Undo and redo" })).toBeInTheDocument();
  });
});

describe("UndoRedoButtons shortcut hints", () => {
  it("shows platform-appropriate undo hint on Windows/Linux", () => {
    setPlatform("Win32");
    const engine = new DiagramEngine();
    renderButtons(engine);

    const undoButton = screen.getByRole("button", { name: /Undo/ });
    expect(undoButton).toHaveAttribute("title", "Undo (Ctrl+Z)");
    expect(undoButton).toHaveAttribute("aria-label", "Undo, Ctrl+Z");
    expect(undoButton).toHaveAttribute("aria-keyshortcuts", "Control+Z");
  });

  it("shows platform-appropriate undo hint on macOS", () => {
    setPlatform("MacIntel");
    const engine = new DiagramEngine();
    renderButtons(engine);

    const undoButton = screen.getByRole("button", { name: /Undo/ });
    expect(undoButton).toHaveAttribute("title", "Undo (⌘Z)");
    expect(undoButton).toHaveAttribute("aria-label", "Undo, ⌘Z");
    expect(undoButton).toHaveAttribute("aria-keyshortcuts", "Meta+Z");
  });

  it("shows primary redo hint in title", () => {
    setPlatform("Win32");
    const engine = new DiagramEngine();
    renderButtons(engine);

    const redoButton = screen.getByRole("button", { name: /Redo/ });
    expect(redoButton).toHaveAttribute("title", "Redo (Ctrl+Shift+Z)");
    expect(redoButton).toHaveAttribute("aria-keyshortcuts", "Control+Shift+Z Control+Y");
  });

  it("keeps shortcut hints when disabled", () => {
    setPlatform("Win32");
    const engine = new DiagramEngine();
    renderButtons(engine);

    const undoButton = screen.getByRole("button", { name: /Undo/ });
    expect(undoButton).toBeDisabled();
    expect(undoButton.getAttribute("title")).toContain("Ctrl+Z");
    expect(undoButton.getAttribute("aria-label")).toContain("Ctrl+Z");
  });
});

describe("Property 5: Disabled buttons still hint", () => {
  it("title and aria-label include hint when disabled", () => {
    fc.assert(
      fc.property(fc.constantFrom("undo", "redo") as fc.Arbitrary<"undo" | "redo">, (action) => {
        setPlatform("Win32");
        const engine = new DiagramEngine();
        renderButtons(engine);

        const label = action === "undo" ? "Undo" : "Redo";
        const expectedTooltip = buildButtonTooltip(label, action);
        const button = screen.getByRole("button", { name: new RegExp(label) });

        expect(button).toBeDisabled();
        expect(button.getAttribute("title")).toBe(expectedTooltip);
        expect(button.getAttribute("aria-label")).toMatch(new RegExp(`${label},`));

        cleanup();
      }),
      { numRuns: 8 },
    );
  });
});
