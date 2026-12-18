// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { VisualSelect } from "./VisualSelect";
import { dashOptions, routingOptions } from "./visualSelectIcons";
import { ROUTING_MODES, STROKE_DASH_KINDS } from "../constants";

afterEach(() => {
  cleanup();
});

describe("VisualSelect", () => {
  it("opens a visual option panel and reports the chosen value", () => {
    const onChange = vi.fn();
    render(
      <VisualSelect
        aria-label="Dash"
        value="solid"
        options={dashOptions(STROKE_DASH_KINDS)}
        onChange={onChange}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Dash" }));
    expect(screen.getByRole("option", { name: "Dashed" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("option", { name: "Dashed" }));

    expect(onChange).toHaveBeenCalledWith("dashed");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("marks the active routing option as selected", () => {
    render(
      <VisualSelect
        aria-label="Routing"
        value="orthogonal"
        options={routingOptions(ROUTING_MODES)}
        onChange={() => undefined}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Routing" }));
    expect(screen.getByRole("option", { name: "Orthogonal" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("option", { name: "Straight" })).toHaveAttribute(
      "aria-selected",
      "false",
    );
  });

  it("cycles the selected option on wheel", () => {
    const onChange = vi.fn();
    const options = dashOptions(STROKE_DASH_KINDS);
    render(
      <VisualSelect
        aria-label="Dash"
        value="solid"
        options={options}
        onChange={onChange}
      />,
    );

    const trigger = screen.getByRole("button", { name: "Dash" });
    const root = trigger.parentElement;
    expect(root).not.toBeNull();
    const event = new WheelEvent("wheel", { deltaY: -1, bubbles: true, cancelable: true });
    const prevented = !root!.dispatchEvent(event);

    expect(prevented || event.defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenCalledWith(options[1]?.value);
  });

  it("renders an inline palette without a dropdown trigger", () => {
    const onChange = vi.fn();
    render(
      <VisualSelect
        variant="palette"
        aria-label="Stroke type"
        value="solid"
        options={dashOptions(STROKE_DASH_KINDS)}
        onChange={onChange}
      />,
    );

    expect(screen.queryByRole("button", { name: "Stroke type" })).not.toBeInTheDocument();
    expect(screen.getByRole("listbox", { name: "Stroke type" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("option", { name: "Dashed" }));
    expect(onChange).toHaveBeenCalledWith("dashed");
  });

  it("portals the panel to document.body so chrome overflow cannot clip it", () => {
    render(
      <VisualSelect
        aria-label="Routing"
        value="orthogonal"
        options={routingOptions(ROUTING_MODES)}
        onChange={() => undefined}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Routing" }));
    const listbox = screen.getByRole("listbox", { name: "Routing" });
    expect(listbox.parentElement).toBe(document.body);
  });
});
