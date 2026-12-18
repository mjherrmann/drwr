// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fc from "fast-check";

import { DiagramEngine } from "@drwr/core";

import { chordMatchesEvent } from "./matchKeyboardEvent";
import { ARROW_PAN_DELTA_PX, getChords } from "./shortcutRegistry";
import { useDiagramKeyboardShortcuts } from "./useDiagramKeyboardShortcuts";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function setPlatform(platform: string): void {
  Object.defineProperty(window.navigator, "platform", {
    value: platform,
    configurable: true,
  });
}

function Harness({ engine }: { readonly engine: DiagramEngine }) {
  useDiagramKeyboardShortcuts(engine);
  return <input data-testid="text-field" type="text" />;
}

function setupEngine(options: { canUndo: boolean; canRedo: boolean }) {
  const engine = new DiagramEngine();
  vi.spyOn(engine, "canUndo").mockReturnValue(options.canUndo);
  vi.spyOn(engine, "canRedo").mockReturnValue(options.canRedo);
  const undo = vi.spyOn(engine, "undo").mockImplementation(() => {});
  const redo = vi.spyOn(engine, "redo").mockImplementation(() => {});
  return { engine, undo, redo };
}

describe("useDiagramKeyboardShortcuts (Windows/Linux, ctrl)", () => {
  beforeEach(() => setPlatform("Win32"));

  it("Ctrl+Z calls undo when canUndo is true (Property 10a)", () => {
    const { engine, undo } = setupEngine({ canUndo: true, canRedo: false });
    render(<Harness engine={engine} />);

    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(undo).toHaveBeenCalledTimes(1);
  });

  it("Ctrl+Z does not call undo when canUndo is false", () => {
    const { engine, undo } = setupEngine({ canUndo: false, canRedo: false });
    render(<Harness engine={engine} />);

    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(undo).not.toHaveBeenCalled();
  });

  it("Ctrl+Shift+Z calls redo when canRedo is true", () => {
    const { engine, redo } = setupEngine({ canUndo: false, canRedo: true });
    render(<Harness engine={engine} />);

    fireEvent.keyDown(window, { key: "z", ctrlKey: true, shiftKey: true });
    expect(redo).toHaveBeenCalledTimes(1);
  });

  it("Ctrl+Y calls redo when canRedo is true", () => {
    const { engine, redo } = setupEngine({ canUndo: false, canRedo: true });
    render(<Harness engine={engine} />);

    fireEvent.keyDown(window, { key: "y", ctrlKey: true });
    expect(redo).toHaveBeenCalledTimes(1);
  });

  it("Ctrl+Y does not call redo when canRedo is false", () => {
    const { engine, redo } = setupEngine({ canUndo: false, canRedo: false });
    render(<Harness engine={engine} />);

    fireEvent.keyDown(window, { key: "y", ctrlKey: true });
    expect(redo).not.toHaveBeenCalled();
  });

  it("ignores undo when the event target is a text input (Property 10c)", () => {
    const { engine, undo } = setupEngine({ canUndo: true, canRedo: false });
    const { getByTestId } = render(<Harness engine={engine} />);

    const input = getByTestId("text-field");
    input.focus();
    fireEvent.keyDown(input, { key: "z", ctrlKey: true });
    expect(undo).not.toHaveBeenCalled();
  });
});

describe("useDiagramKeyboardShortcuts (macOS, meta)", () => {
  beforeEach(() => setPlatform("MacIntel"));

  it("Meta+Z calls undo when canUndo is true", () => {
    const { engine, undo } = setupEngine({ canUndo: true, canRedo: false });
    render(<Harness engine={engine} />);

    fireEvent.keyDown(window, { key: "z", metaKey: true });
    expect(undo).toHaveBeenCalledTimes(1);
  });

  it("Ctrl+Z does not trigger undo on macOS (meta required)", () => {
    const { engine, undo } = setupEngine({ canUndo: true, canRedo: false });
    render(<Harness engine={engine} />);

    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(undo).not.toHaveBeenCalled();
  });

  it("Meta+Shift+Z calls redo", () => {
    const { engine, redo } = setupEngine({ canUndo: false, canRedo: true });
    render(<Harness engine={engine} />);

    fireEvent.keyDown(window, { key: "z", metaKey: true, shiftKey: true });
    expect(redo).toHaveBeenCalledTimes(1);
  });
});

describe("Property 3: Arrow pan focus guard", () => {
  it("pans the viewport when the diagram host is focused", () => {
    const engine = new DiagramEngine();
    render(<Harness engine={engine} />);

    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(engine.documentStore.getDocument().viewport).toEqual({
      panX: ARROW_PAN_DELTA_PX,
      panY: 0,
      zoom: 1,
    });

    fireEvent.keyDown(window, { key: "ArrowDown" });
    expect(engine.documentStore.getDocument().viewport).toEqual({
      panX: ARROW_PAN_DELTA_PX,
      panY: ARROW_PAN_DELTA_PX,
      zoom: 1,
    });
  });

  it("does not pan when a text input is focused", () => {
    const engine = new DiagramEngine();
    const { getByTestId } = render(<Harness engine={engine} />);
    const input = getByTestId("text-field");
    input.focus();

    fireEvent.keyDown(input, { key: "ArrowLeft" });
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(engine.documentStore.getDocument().viewport).toEqual({
      panX: 0,
      panY: 0,
      zoom: 1,
    });
  });

  it("does not pan when a contenteditable element is focused", () => {
    const engine = new DiagramEngine();
    function EditableHarness() {
      useDiagramKeyboardShortcuts(engine);
      return (
        <div
          data-testid="editable"
          contentEditable="true"
          suppressContentEditableWarning
        />
      );
    }
    const { getByTestId } = render(<EditableHarness />);
    const editable = getByTestId("editable");
    editable.focus();

    fireEvent.keyDown(editable, { key: "ArrowRight" });
    expect(engine.documentStore.getDocument().viewport.panX).toBe(0);
  });

  it("applies pan per key-repeat event", () => {
    const engine = new DiagramEngine();
    render(<Harness engine={engine} />);

    fireEvent.keyDown(window, { key: "ArrowLeft", repeat: true });
    fireEvent.keyDown(window, { key: "ArrowLeft", repeat: true });
    expect(engine.documentStore.getDocument().viewport.panX).toBe(-2 * ARROW_PAN_DELTA_PX);
  });
});

describe("canvas-input-usability regression smoke (11.1 / Req 11.3)", () => {
  beforeEach(() => setPlatform("Win32"));

  it("existing undo shortcut still fires", () => {
    const { engine, undo } = setupEngine({ canUndo: true, canRedo: false });
    render(<Harness engine={engine} />);

    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(undo).toHaveBeenCalledTimes(1);
  });
});

describe("Property 1: Registry-handler parity (undo/redo)", () => {
  it("each registry chord triggers the correct engine method when guards pass", () => {
    fc.assert(
      fc.property(
        fc.constantFrom("undo", "redo") as fc.Arbitrary<"undo" | "redo">,
        fc.boolean(),
        (action, mac) => {
          setPlatform(mac ? "MacIntel" : "Win32");

          const canUndo = action === "undo";
          const canRedo = action === "redo";
          const { engine, undo, redo } = setupEngine({ canUndo, canRedo });
          render(<Harness engine={engine} />);

          for (const chord of getChords(action)) {
            undo.mockClear();
            redo.mockClear();

            const eventInit: KeyboardEventInit = {
              key: chord.key,
              shiftKey: Boolean(chord.shift),
              altKey: Boolean(chord.alt),
            };
            if (chord.mod) {
              if (mac) eventInit.metaKey = true;
              else eventInit.ctrlKey = true;
            }

            const event = new KeyboardEvent("keydown", eventInit);
            expect(chordMatchesEvent(event, chord, mac)).toBe(true);
            fireEvent.keyDown(window, eventInit);

            if (action === "undo") {
              expect(undo).toHaveBeenCalledTimes(1);
              expect(redo).not.toHaveBeenCalled();
            } else {
              expect(redo).toHaveBeenCalledTimes(1);
              expect(undo).not.toHaveBeenCalled();
            }
          }

          cleanup();
        },
      ),
      { numRuns: 16 },
    );
  });
});
