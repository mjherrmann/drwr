// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { RangeSlider } from "./RangeSlider";

afterEach(() => {
  cleanup();
});

describe("RangeSlider", () => {
  it("reports value changes from the range input", () => {
    const onChange = vi.fn();
    render(
      <RangeSlider
        aria-label="Stroke width"
        min={0}
        max={20}
        step={0.5}
        value={2}
        onChange={onChange}
      />,
    );

    fireEvent.change(screen.getByRole("slider", { name: "Stroke width" }), {
      target: { value: "3.5" },
    });
    expect(onChange).toHaveBeenCalledWith(3.5);
  });

  it("adjusts value on wheel and prevents page scroll", () => {
    const onChange = vi.fn();
    render(
      <RangeSlider
        aria-label="Stroke width"
        min={0}
        max={20}
        step={0.5}
        value={2}
        onChange={onChange}
      />,
    );

    const slider = screen.getByRole("slider", { name: "Stroke width" });
    const event = new WheelEvent("wheel", { deltaY: -1, bubbles: true, cancelable: true });
    const prevented = !slider.dispatchEvent(event);

    expect(prevented || event.defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenCalledWith(2.5);
  });

  it("does not adjust when disabled", () => {
    const onChange = vi.fn();
    render(
      <RangeSlider
        aria-label="Stroke width"
        min={0}
        max={20}
        step={0.5}
        value={2}
        disabled
        onChange={onChange}
      />,
    );

    const slider = screen.getByRole("slider", { name: "Stroke width" });
    slider.dispatchEvent(new WheelEvent("wheel", { deltaY: -1, bubbles: true, cancelable: true }));
    expect(onChange).not.toHaveBeenCalled();
  });
});
