// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Select } from "./Select";

afterEach(() => {
  cleanup();
});

describe("Select", () => {
  it("reports value changes from the native select", () => {
    const onChange = vi.fn();
    render(
      <Select aria-label="Backend" value="svg" onChange={onChange}>
        <option value="svg">SVG</option>
        <option value="canvas2d">Canvas 2D</option>
      </Select>,
    );

    fireEvent.change(screen.getByRole("combobox", { name: "Backend" }), {
      target: { value: "canvas2d" },
    });
    expect(onChange).toHaveBeenCalledWith("canvas2d");
  });

  it("cycles options on wheel and prevents page scroll", () => {
    const onChange = vi.fn();
    render(
      <Select aria-label="Backend" value="svg" onChange={onChange}>
        <option value="svg">SVG</option>
        <option value="canvas2d">Canvas 2D</option>
      </Select>,
    );

    const select = screen.getByRole("combobox", { name: "Backend" });
    const event = new WheelEvent("wheel", { deltaY: -1, bubbles: true, cancelable: true });
    const prevented = !select.dispatchEvent(event);

    expect(prevented || event.defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenCalledWith("canvas2d");
  });

  it("does not cycle when disabled", () => {
    const onChange = vi.fn();
    render(
      <Select aria-label="Backend" value="svg" disabled onChange={onChange}>
        <option value="svg">SVG</option>
        <option value="canvas2d">Canvas 2D</option>
      </Select>,
    );

    const select = screen.getByRole("combobox", { name: "Backend" });
    select.dispatchEvent(new WheelEvent("wheel", { deltaY: -1, bubbles: true, cancelable: true }));
    expect(onChange).not.toHaveBeenCalled();
  });
});
