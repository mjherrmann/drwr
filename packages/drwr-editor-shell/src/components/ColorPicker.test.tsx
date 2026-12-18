// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DiagramEngine, effectiveDocumentCustomColors } from "@drwr/core";
import { EngineProvider } from "@drwr/react";

import {
  ColorPicker,
  computePanelPosition,
  MAX_CUSTOM_COLORS,
  normalizeHex,
  SOFT_COLOR_PRESETS,
  toColorInputValue,
} from "./ColorPicker";

afterEach(() => {
  cleanup();
});

function renderPicker(
  ui: React.ReactElement,
  engine: DiagramEngine = new DiagramEngine(),
): DiagramEngine {
  render(<EngineProvider engine={engine}>{ui}</EngineProvider>);
  return engine;
}

describe("normalizeHex", () => {
  it("normalizes 6-digit hex with or without hash", () => {
    expect(normalizeHex("#AbCdEf")).toBe("#abcdef");
    expect(normalizeHex("ff0000")).toBe("#ff0000");
  });

  it("expands 3-digit hex", () => {
    expect(normalizeHex("#f0a")).toBe("#ff00aa");
    expect(normalizeHex("abc")).toBe("#aabbcc");
  });

  it("returns null for invalid input", () => {
    expect(normalizeHex("")).toBeNull();
    expect(normalizeHex("#gg0000")).toBeNull();
    expect(normalizeHex("red")).toBeNull();
    expect(normalizeHex("#12345")).toBeNull();
  });
});

describe("toColorInputValue", () => {
  it("falls back to black for invalid colours", () => {
    expect(toColorInputValue("nope")).toBe("#000000");
    expect(toColorInputValue("#e4e4e7")).toBe("#e4e4e7");
  });
});

describe("computePanelPosition", () => {
  const trigger = {
    left: 900,
    right: 928,
    top: 100,
    bottom: 128,
    width: 28,
    height: 28,
    x: 900,
    y: 100,
    toJSON: () => ({}),
  } as DOMRect;

  it("flips left when the panel would overflow the right edge", () => {
    const pos = computePanelPosition(trigger, 248, 280, 1000, 800);
    expect(pos.left).toBe(928 - 248);
    expect(pos.top).toBe(128 + 4);
  });

  it("flips above when the panel would overflow the bottom edge", () => {
    const lowTrigger = { ...trigger, top: 700, bottom: 728, y: 700 } as DOMRect;
    const pos = computePanelPosition(lowTrigger, 248, 280, 1000, 800);
    expect(pos.top).toBe(700 - 4 - 280);
  });
});

describe("ColorPicker", () => {
  it("opens and closes the panel from the trigger", () => {
    renderPicker(<ColorPicker aria-label="Fill" value="#e4e4e7" onChange={vi.fn()} />);

    const trigger = screen.getByLabelText("Fill");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(trigger);
    expect(screen.getByRole("dialog", { name: "Fill" })).toBeInTheDocument();

    fireEvent.click(trigger);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("portals the panel to document.body so chrome overflow cannot clip it", () => {
    renderPicker(<ColorPicker aria-label="Fill" value="#e4e4e7" onChange={vi.fn()} />);
    fireEvent.click(screen.getByLabelText("Fill"));
    const dialog = screen.getByRole("dialog", { name: "Fill" });
    expect(dialog.parentElement).toBe(document.body);
  });

  it("applies a soft preset colour without enabling hex editing", () => {
    const onChange = vi.fn();
    renderPicker(<ColorPicker aria-label="Fill" value="#123456" onChange={onChange} />);

    fireEvent.click(screen.getByLabelText("Fill"));
    fireEvent.click(screen.getByLabelText(`Select ${SOFT_COLOR_PRESETS[0]}`));

    expect(onChange).toHaveBeenCalledWith(SOFT_COLOR_PRESETS[0]);
    expect(screen.getByLabelText("Fill hex")).toBeDisabled();
    expect(screen.getByLabelText("Fill RGB")).toBeDisabled();
  });

  it("adds a custom colour to the diagram and edits it via hex", () => {
    const engine = new DiagramEngine();

    function Controlled(): React.ReactElement {
      const [value, setValue] = useState("#123456");
      return <ColorPicker aria-label="Fill" value={value} onChange={setValue} />;
    }

    renderPicker(<Controlled />, engine);

    fireEvent.click(screen.getByLabelText("Fill"));
    fireEvent.click(screen.getByLabelText("Add custom colour"));

    expect(effectiveDocumentCustomColors(engine.documentStore.getDocument())).toEqual(["#123456"]);
    expect(screen.getByLabelText("Fill hex")).not.toBeDisabled();

    const hex = screen.getByLabelText("Fill hex");
    fireEvent.change(hex, { target: { value: "#abcdef" } });
    fireEvent.keyDown(hex, { key: "Enter" });

    expect(effectiveDocumentCustomColors(engine.documentStore.getDocument())).toEqual(["#abcdef"]);
    expect(hex).toHaveValue("#abcdef");
  });

  it("updates the selected custom colour from the RGB picker", () => {
    const engine = new DiagramEngine();
    engine.documentStore.updateCustomColors(["#112233"]);
    const onChange = vi.fn();

    renderPicker(<ColorPicker aria-label="Fill" value="#112233" onChange={onChange} />, engine);

    fireEvent.click(screen.getByLabelText("Fill"));
    fireEvent.click(screen.getByLabelText("Select custom #112233"));
    fireEvent.change(screen.getByLabelText("Fill RGB"), { target: { value: "#445566" } });

    expect(onChange).toHaveBeenCalledWith("#445566");
    expect(effectiveDocumentCustomColors(engine.documentStore.getDocument())).toEqual(["#445566"]);
  });

  it("shares custom colours across pickers on the same diagram", () => {
    const engine = new DiagramEngine();
    const onFill = vi.fn();
    const onStroke = vi.fn();

    render(
      <EngineProvider engine={engine}>
        <ColorPicker aria-label="Fill" value="#e4e4e7" onChange={onFill} />
        <ColorPicker aria-label="Stroke" value="#171717" onChange={onStroke} />
      </EngineProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Fill" }));
    fireEvent.click(screen.getByLabelText("Add custom colour"));
    fireEvent.keyDown(document, { key: "Escape" });

    fireEvent.click(screen.getByRole("button", { name: "Stroke" }));
    expect(screen.getByLabelText("Select custom #e4e4e7")).toBeInTheDocument();
  });

  it("removes a custom colour from the swatch context menu", () => {
    const engine = new DiagramEngine();
    engine.documentStore.updateCustomColors(["#112233", "#445566", "#778899"]);

    renderPicker(<ColorPicker aria-label="Fill" value="#445566" onChange={vi.fn()} />, engine);
    fireEvent.click(screen.getByLabelText("Fill"));

    fireEvent.contextMenu(screen.getByLabelText("Select custom #445566"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Remove" }));

    expect(effectiveDocumentCustomColors(engine.documentStore.getDocument())).toEqual([
      "#112233",
      "#778899",
    ]);
    expect(screen.queryByLabelText("Select custom #445566")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Fill hex")).toBeDisabled();
  });

  it("caps custom colours at MAX_CUSTOM_COLORS", () => {
    const engine = new DiagramEngine();
    const many = Array.from({ length: MAX_CUSTOM_COLORS }, (_, i) =>
      `#${(i + 1).toString(16).padStart(6, "0")}`,
    );
    engine.documentStore.updateCustomColors(many);

    renderPicker(<ColorPicker aria-label="Fill" value="#e4e4e7" onChange={vi.fn()} />, engine);
    fireEvent.click(screen.getByLabelText("Fill"));

    expect(screen.getByLabelText("Add custom colour")).toBeDisabled();
    expect(screen.getByLabelText("Select custom #000001")).toBeInTheDocument();
    expect(
      screen.getByLabelText(`Select custom #${MAX_CUSTOM_COLORS.toString(16).padStart(6, "0")}`),
    ).toBeInTheDocument();
  });

  it("closes on Escape and outside pointerdown", () => {
    renderPicker(<ColorPicker aria-label="Fill" value="#e4e4e7" onChange={vi.fn()} />);

    fireEvent.click(screen.getByLabelText("Fill"));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Fill"));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    // Capture-phase outside click (e.g. canvas / other chrome).
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes when pointerdown hits another control that stops bubbling", () => {
    render(
      <EngineProvider engine={new DiagramEngine()}>
        <ColorPicker aria-label="Fill" value="#e4e4e7" onChange={vi.fn()} />
        <button
          type="button"
          aria-label="Other control"
          onPointerDown={(event) => event.stopPropagation()}
        >
          Other
        </button>
      </EngineProvider>,
    );

    fireEvent.click(screen.getByLabelText("Fill"));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    fireEvent.pointerDown(screen.getByLabelText("Other control"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("applies opacity to the trigger swatch when provided", () => {
    renderPicker(
      <ColorPicker aria-label="Fill" value="#e4e4e7" onChange={vi.fn()} opacity={0.4} />,
    );

    const swatch = screen.getByLabelText("Fill").querySelector(".color-picker__trigger-swatch");
    expect(swatch).toHaveStyle({ opacity: "0.4" });
  });

  it("does not show an opacity slider without onOpacityChange", () => {
    renderPicker(
      <ColorPicker aria-label="Fill" value="#e4e4e7" onChange={vi.fn()} opacity={0.8} />,
    );
    fireEvent.click(screen.getByLabelText("Fill"));
    expect(screen.queryByLabelText("Fill opacity")).not.toBeInTheDocument();
  });

  it("edits opacity inside the colour panel when onOpacityChange is provided", () => {
    const onOpacityChange = vi.fn();
    renderPicker(
      <ColorPicker
        aria-label="Fill"
        value="#e4e4e7"
        onChange={vi.fn()}
        opacity={0.8}
        onOpacityChange={onOpacityChange}
      />,
    );
    fireEvent.click(screen.getByLabelText("Fill"));
    fireEvent.change(screen.getByLabelText("Fill opacity"), { target: { value: "0.4" } });
    expect(onOpacityChange).toHaveBeenCalledWith(0.4);
  });
});
