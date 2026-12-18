// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  LabelAlignmentGrid,
  WHEEL_ALIGN_ORDER,
  nextWheelAlignIndex,
  zoneFromPadPoint,
} from "./LabelAlignmentGrid";

afterEach(() => {
  cleanup();
});

describe("zoneFromPadPoint", () => {
  it("maps pad corners and center to the twelve zones", () => {
    expect(zoneFromPadPoint(0.1, 0.05)).toEqual({
      horizontalAlign: "left",
      verticalAlign: "above",
    });
    expect(zoneFromPadPoint(0.1, 0.3)).toEqual({
      horizontalAlign: "left",
      verticalAlign: "top",
    });
    expect(zoneFromPadPoint(0.5, 0.5)).toEqual({
      horizontalAlign: "center",
      verticalAlign: "middle",
    });
    expect(zoneFromPadPoint(0.9, 0.9)).toEqual({
      horizontalAlign: "right",
      verticalAlign: "bottom",
    });
  });
});

describe("WHEEL_ALIGN_ORDER", () => {
  it("scans left-to-right, top-to-bottom including outside-top first", () => {
    expect(WHEEL_ALIGN_ORDER.map((z) => `${z.verticalAlign}-${z.horizontalAlign}`)).toEqual([
      "above-left",
      "above-center",
      "above-right",
      "top-left",
      "top-center",
      "top-right",
      "middle-left",
      "middle-center",
      "middle-right",
      "bottom-left",
      "bottom-center",
      "bottom-right",
    ]);
  });
});

describe("nextWheelAlignIndex", () => {
  it("advances through the grid on scroll up and wraps", () => {
    expect(nextWheelAlignIndex(0, -1, 12)).toBe(1);
    expect(nextWheelAlignIndex(11, -1, 12)).toBe(0);
    expect(nextWheelAlignIndex(0, 1, 12)).toBe(11);
  });
});

describe("LabelAlignmentGrid", () => {
  it("renders a Align pad with a joystick surface", () => {
    render(
      <LabelAlignmentGrid
        label={{ text: "", align: "right", verticalAlign: "bottom" }}
        onSelect={() => undefined}
      />,
    );

    expect(screen.getByText("Align")).toBeInTheDocument();
    const surface = screen.getByRole("button", { name: "Align: right bottom" });
    expect(surface).toHaveAttribute("data-align", "right");
    expect(surface).toHaveAttribute("data-vertical", "bottom");
  });

  it("selects a zone from a click position on the pad", () => {
    const onSelect = vi.fn();
    render(
      <LabelAlignmentGrid
        label={{ text: "", align: "center", verticalAlign: "middle" }}
        onSelect={onSelect}
      />,
    );

    const surface = screen.getByRole("button", { name: /Align:/ });
    Object.defineProperty(surface, "getBoundingClientRect", {
      value: () => ({
        left: 0,
        top: 0,
        width: 100,
        height: 100,
        right: 100,
        bottom: 100,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }),
    });

    fireEvent.click(surface, { clientX: 10, clientY: 50 });
    expect(onSelect).toHaveBeenCalledWith("left", "middle");
  });

  it("cycles row-major on wheel scroll up", () => {
    const onSelect = vi.fn();
    render(
      <LabelAlignmentGrid
        label={{ text: "", align: "right", verticalAlign: "top" }}
        onSelect={onSelect}
      />,
    );

    const surface = screen.getByRole("button", { name: /Align:/ });
    const event = new WheelEvent("wheel", { deltaY: -1, bubbles: true, cancelable: true });
    surface.dispatchEvent(event);

    // After top-right comes middle-left in L→R / T→B order (4×3).
    expect(onSelect).toHaveBeenCalledWith("left", "middle");
  });

  it("selects outside-top from the first row of the pad", () => {
    const onSelect = vi.fn();
    render(
      <LabelAlignmentGrid
        label={{ text: "", align: "center", verticalAlign: "middle" }}
        onSelect={onSelect}
      />,
    );

    const surface = screen.getByRole("button", { name: /Align:/ });
    Object.defineProperty(surface, "getBoundingClientRect", {
      value: () => ({
        left: 0,
        top: 0,
        width: 100,
        height: 100,
        right: 100,
        bottom: 100,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }),
    });

    fireEvent.click(surface, { clientX: 50, clientY: 10 });
    expect(onSelect).toHaveBeenCalledWith("center", "above");
  });
});
