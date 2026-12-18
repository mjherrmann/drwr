// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MovableFloatingPanel } from "./MovableFloatingPanel";
import { FloatingPanelGroup } from "./FloatingPanelGroup";

if (typeof globalThis.PointerEvent === "undefined") {
  class PointerEventPolyfill extends MouseEvent {
    readonly pointerId: number;
    constructor(type: string, params: PointerEventInit = {}) {
      super(type, params);
      this.pointerId = params.pointerId ?? 0;
    }
  }
  globalThis.PointerEvent = PointerEventPolyfill as typeof PointerEvent;
}

afterEach(() => {
  cleanup();
  document.querySelector('[data-testid="diagram-host"]')?.remove();
  try {
    localStorage.removeItem("drwr.floatingPropertyPanels.v1");
    localStorage.removeItem("drwr.floatingPropertyPanels.v2");
    localStorage.removeItem("drwr.floatingPropertyPanels.v3");
  } catch {
    // jsdom / private mode
  }
});

function mountHost(): HTMLElement {
  const host = document.createElement("div");
  host.className = "diagram-host-inner";
  host.setAttribute("data-testid", "diagram-host");
  Object.defineProperty(host, "clientWidth", { value: 800, configurable: true });
  Object.defineProperty(host, "clientHeight", { value: 600, configurable: true });
  document.body.appendChild(host);
  return host;
}

function dispatchPointer(
  el: Element,
  type: "pointerdown" | "pointermove" | "pointerup",
  init: PointerEventInit,
): void {
  act(() => {
    el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, ...init }));
  });
}

describe("MovableFloatingPanel", () => {
  let host: HTMLElement;

  beforeEach(() => {
    host = mountHost();
  });

  it("renders a collapsible chrome heading", () => {
    render(
      <MovableFloatingPanel panelId="test-style" stackIndex={0} title="Style" host={host}>
        <div>body</div>
      </MovableFloatingPanel>,
    );

    expect(screen.getByRole("region", { name: "Style" })).toBeInTheDocument();
    expect(screen.getByText("body")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Collapse Style" }));
    expect(screen.queryByText("body")).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Style" })).toHaveAttribute(
      "data-collapsed",
      "true",
    );
  });

  it("defaults to floating on the right (not side-wall attached)", () => {
    render(
      <MovableFloatingPanel panelId="test-label" stackIndex={1} title="Label" host={host}>
        <div>fields</div>
      </MovableFloatingPanel>,
    );
    expect(screen.getByRole("region", { name: "Label" })).toHaveAttribute(
      "data-wall",
      "floating",
    );
  });

  it("keeps an upright header when collapsed while floating", () => {
    render(
      <MovableFloatingPanel panelId="test-style-grip" stackIndex={0} title="Style" host={host}>
        <div>body</div>
      </MovableFloatingPanel>,
    );

    expect(screen.getByRole("button", { name: "Move Style" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Collapse Style" }));
    const panel = screen.getByRole("region", { name: "Style" });
    expect(panel).toHaveAttribute("data-collapsed", "true");
    expect(panel).toHaveAttribute("data-wall", "floating");
    expect(panel).not.toHaveClass("movable-floating-panel--wall-left");
    expect(panel).not.toHaveClass("movable-floating-panel--wall-right");
    expect(screen.getByRole("button", { name: "Move Style" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Style" })).toBeVisible();
  });

  it("keeps an upright header when collapsed on a side wall", () => {
    render(
      <MovableFloatingPanel panelId="test-side-collapse" stackIndex={0} title="Label" host={host}>
        <div>body</div>
      </MovableFloatingPanel>,
    );

    const panel = screen.getByRole("region", { name: "Label" });
    const chrome = panel.querySelector(".movable-floating-panel__chrome")!;
    const startLeft = Number.parseFloat(panel.style.left);
    const startTop = Number.parseFloat(panel.style.top);

    dispatchPointer(chrome, "pointerdown", {
      button: 0,
      pointerId: 10,
      clientX: startLeft,
      clientY: startTop,
    });
    dispatchPointer(chrome, "pointermove", {
      button: 0,
      pointerId: 10,
      clientX: 12,
      clientY: startTop + 40,
    });
    dispatchPointer(chrome, "pointerup", {
      button: 0,
      pointerId: 10,
      clientX: 12,
      clientY: startTop + 40,
    });

    expect(panel).toHaveAttribute("data-wall", "left");
    fireEvent.click(screen.getByRole("button", { name: "Collapse Label" }));
    expect(panel).toHaveAttribute("data-collapsed", "true");
    expect(panel).toHaveClass("movable-floating-panel--wall-left");
    expect(panel).toHaveClass("movable-floating-panel--collapsed");
    expect(Number.parseFloat(panel.style.width)).toBeGreaterThan(40);
    expect(screen.getByRole("heading", { name: "Label" })).toBeVisible();
  });

  it("keeps the full Connector heading when collapsed while floating", () => {
    render(
      <MovableFloatingPanel
        panelId="test-connector-tab"
        stackIndex={2}
        title="Connector"
        host={host}
      >
        <div>body</div>
      </MovableFloatingPanel>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Collapse Connector" }));
    const panel = screen.getByRole("region", { name: "Connector" });
    expect(panel).toHaveAttribute("data-collapsed", "true");
    expect(panel).toHaveAttribute("data-wall", "floating");
    expect(screen.getByRole("heading", { name: "Connector" })).toHaveTextContent("Connector");
  });

  it("isolates wheel from the diagram host so scrolling the panel does not zoom", () => {
    render(
      <MovableFloatingPanel panelId="test-style-wheel" stackIndex={0} title="Style" host={host}>
        <div>body</div>
      </MovableFloatingPanel>,
    );

    const panel = screen.getByRole("region", { name: "Style" });
    expect(panel).toHaveAttribute("data-consume-wheel");

    const hostWheel = vi.fn();
    host.addEventListener("wheel", hostWheel);
    const event = new WheelEvent("wheel", {
      bubbles: true,
      cancelable: true,
      deltaY: -80,
    });
    panel.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(hostWheel).not.toHaveBeenCalled();
  });

  it("drags via native chrome pointers even when host isolation stops React handlers", () => {
    render(
      <MovableFloatingPanel panelId="test-drag" stackIndex={0} title="Style" host={host}>
        <div>body</div>
      </MovableFloatingPanel>,
    );

    const panel = screen.getByRole("region", { name: "Style" });
    const chrome = panel.querySelector(".movable-floating-panel__chrome");
    expect(chrome).toBeInstanceOf(HTMLElement);
    const startLeft = Number.parseFloat(panel.style.left);
    const startTop = Number.parseFloat(panel.style.top);

    dispatchPointer(chrome!, "pointerdown", {
      button: 0,
      pointerId: 1,
      clientX: 400,
      clientY: 200,
    });
    dispatchPointer(chrome!, "pointermove", {
      button: 0,
      pointerId: 1,
      clientX: 280,
      clientY: 260,
    });

    expect(Number.parseFloat(panel.style.left)).toBe(startLeft - 120);
    expect(Number.parseFloat(panel.style.top)).toBe(startTop + 60);
    expect(panel).toHaveAttribute("data-wall", "floating");

    dispatchPointer(chrome!, "pointerup", {
      button: 0,
      pointerId: 1,
      clientX: 280,
      clientY: 260,
    });
    expect(panel).toHaveAttribute("data-wall", "floating");
  });

  it("snaps to a wall on release near the edge and unpins when dragged away", () => {
    render(
      <MovableFloatingPanel panelId="test-snap" stackIndex={0} title="Label" host={host}>
        <div>body</div>
      </MovableFloatingPanel>,
    );

    const panel = screen.getByRole("region", { name: "Label" });
    const chrome = panel.querySelector(".movable-floating-panel__chrome")!;
    const startLeft = Number.parseFloat(panel.style.left);
    const startTop = Number.parseFloat(panel.style.top);

    dispatchPointer(chrome, "pointerdown", {
      button: 0,
      pointerId: 2,
      clientX: startLeft,
      clientY: startTop,
    });
    dispatchPointer(chrome, "pointermove", {
      button: 0,
      pointerId: 2,
      clientX: 12,
      clientY: startTop + 40,
    });
    dispatchPointer(chrome, "pointerup", {
      button: 0,
      pointerId: 2,
      clientX: 12,
      clientY: startTop + 40,
    });

    expect(panel).toHaveAttribute("data-wall", "left");
    expect(Number.parseFloat(panel.style.left)).toBe(12);

    const attachedTop = Number.parseFloat(panel.style.top);
    dispatchPointer(chrome, "pointerdown", {
      button: 0,
      pointerId: 3,
      clientX: 12,
      clientY: attachedTop,
    });
    dispatchPointer(chrome, "pointermove", {
      button: 0,
      pointerId: 3,
      clientX: 200,
      clientY: attachedTop,
    });
    expect(panel).toHaveAttribute("data-wall", "floating");

    dispatchPointer(chrome, "pointerup", {
      button: 0,
      pointerId: 3,
      clientX: 200,
      clientY: attachedTop,
    });
    expect(panel).toHaveAttribute("data-wall", "floating");
    expect(Number.parseFloat(panel.style.left)).toBeGreaterThan(40);
  });

  it("stacks below a peer by default and shifts children when the peer collapses", () => {
    render(
      <FloatingPanelGroup hostSize={{ width: 800, height: 600 }}>
        <MovableFloatingPanel panelId="style" stackIndex={0} title="Style" host={host}>
          <div style={{ height: 100 }}>style-body</div>
        </MovableFloatingPanel>
        <MovableFloatingPanel
          panelId="label"
          stackIndex={1}
          title="Label"
          host={host}
          defaultBelowPeerId="style"
        >
          <div>label-body</div>
        </MovableFloatingPanel>
      </FloatingPanelGroup>,
    );

    const style = screen.getByRole("region", { name: "Style" });
    const label = screen.getByRole("region", { name: "Label" });
    expect(label).toHaveAttribute("data-stack-peer", "style");
    expect(label).toHaveAttribute("data-stack-side", "below");
    const stackedTop = Number.parseFloat(label.style.top);
    expect(stackedTop).toBeGreaterThan(Number.parseFloat(style.style.top));

    fireEvent.click(screen.getByRole("button", { name: "Collapse Style" }));
    expect(style).toHaveAttribute("data-collapsed", "true");
    expect(Number.parseFloat(label.style.top)).toBeLessThan(stackedTop);
    expect(label).toHaveAttribute("data-stack-peer", "style");
  });
});
