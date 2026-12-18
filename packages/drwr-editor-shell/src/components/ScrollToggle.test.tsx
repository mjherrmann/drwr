// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ScrollToggle } from "./ScrollToggle";

afterEach(() => {
  cleanup();
});

describe("ScrollToggle", () => {
  it("adjusts value on wheel and prevents page scroll", () => {
    const onChange = vi.fn();
    render(
      <ScrollToggle
        aria-label="Side inset"
        min={0}
        max={0.45}
        step={0.05}
        value={0.1}
        onChange={onChange}
      />,
    );

    const group = screen.getByRole("group", { name: "Side inset" });
    const event = new WheelEvent("wheel", { deltaY: -1, bubbles: true, cancelable: true });
    const prevented = !group.dispatchEvent(event);

    expect(prevented || event.defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenCalledWith(0.15);
  });

  it("clamps at max when scrolling up", () => {
    const onChange = vi.fn();
    render(
      <ScrollToggle
        aria-label="Side inset"
        min={0}
        max={0.45}
        step={0.05}
        value={0.45}
        onChange={onChange}
      />,
    );

    const group = screen.getByRole("group", { name: "Side inset" });
    group.dispatchEvent(
      new WheelEvent("wheel", { deltaY: -1, bubbles: true, cancelable: true }),
    );
    expect(onChange).not.toHaveBeenCalled();
  });

  it("clamps at min when scrolling down", () => {
    const onChange = vi.fn();
    render(
      <ScrollToggle
        aria-label="Side inset"
        min={0}
        max={0.45}
        step={0.05}
        value={0}
        onChange={onChange}
      />,
    );

    const group = screen.getByRole("group", { name: "Side inset" });
    group.dispatchEvent(
      new WheelEvent("wheel", { deltaY: 1, bubbles: true, cancelable: true }),
    );
    expect(onChange).not.toHaveBeenCalled();
  });

  it("does not adjust when disabled", () => {
    const onChange = vi.fn();
    render(
      <ScrollToggle
        aria-label="Side inset"
        min={0}
        max={0.45}
        step={0.05}
        value={0.1}
        disabled
        onChange={onChange}
      />,
    );

    const group = screen.getByRole("group", { name: "Side inset" });
    group.dispatchEvent(
      new WheelEvent("wheel", { deltaY: -1, bubbles: true, cancelable: true }),
    );
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Increase Side inset" }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("steps via ± buttons and formats the label", () => {
    const onChange = vi.fn();
    render(
      <ScrollToggle
        aria-label="Side inset"
        min={0}
        max={0.45}
        step={0.05}
        value={0.1}
        formatLabel={(v) => `${Math.round(v * 100)}%`}
        onChange={onChange}
      />,
    );

    expect(screen.getByText("10%")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Increase Side inset" }));
    expect(onChange).toHaveBeenCalledWith(0.15);
  });
});
