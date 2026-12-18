// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FontPicker, LABEL_FONT_OPTIONS } from "./FontPicker";

afterEach(() => {
  cleanup();
});

describe("FontPicker", () => {
  it("opens a font list and reports the chosen value", () => {
    const onChange = vi.fn();
    const target = LABEL_FONT_OPTIONS[1];
    expect(target).toBeDefined();

    render(
      <FontPicker aria-label="Font" value="sans-serif" onChange={onChange} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Font" }));
    fireEvent.click(screen.getByRole("option", { name: target!.label }));

    expect(onChange).toHaveBeenCalledWith(target!.value);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("cycles the selected font on wheel without opening", () => {
    const onChange = vi.fn();
    const next = LABEL_FONT_OPTIONS[1];
    expect(next).toBeDefined();

    render(
      <FontPicker aria-label="Font" value="sans-serif" onChange={onChange} />,
    );

    const trigger = screen.getByRole("button", { name: "Font" });
    const root = trigger.parentElement;
    expect(root).not.toBeNull();
    const event = new WheelEvent("wheel", { deltaY: -1, bubbles: true, cancelable: true });
    const prevented = !root!.dispatchEvent(event);

    expect(prevented || event.defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenCalledWith(next!.value);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("portals the panel to document.body so chrome overflow cannot clip it", () => {
    render(
      <FontPicker aria-label="Font" value="sans-serif" onChange={() => undefined} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Font" }));
    const listbox = screen.getByRole("listbox", { name: "Font" });
    expect(listbox.parentElement).toBe(document.body);
  });
});
