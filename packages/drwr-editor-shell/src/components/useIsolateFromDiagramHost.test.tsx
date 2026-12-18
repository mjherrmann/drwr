// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";

import { useIsolateFromDiagramHost } from "./useIsolateFromDiagramHost";

afterEach(() => {
  cleanup();
});

function IsolateProbe(): React.ReactElement {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  useIsolateFromDiagramHost(el);
  return (
    <div ref={setEl} data-testid="panel">
      panel
    </div>
  );
}

describe("useIsolateFromDiagramHost", () => {
  it("stamps data-consume-wheel so host capture zoom skips the panel", () => {
    const { getByTestId } = render(<IsolateProbe />);
    expect(getByTestId("panel")).toHaveAttribute("data-consume-wheel");
  });

  it("stops pointer events from bubbling to the diagram host", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const hostDown = vi.fn();
    host.addEventListener("pointerdown", hostDown);

    const { getByTestId } = render(<IsolateProbe />, { container: host });
    const panel = getByTestId("panel");

    panel.dispatchEvent(new Event("pointerdown", { bubbles: true }));

    expect(hostDown).not.toHaveBeenCalled();
    host.remove();
  });

  it("still lets click bubble so React root onClick handlers can run", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const hostClick = vi.fn();
    host.addEventListener("click", hostClick);

    const { getByTestId } = render(<IsolateProbe />, { container: host });
    getByTestId("panel").dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(hostClick).toHaveBeenCalledTimes(1);
    host.remove();
  });

  it("consumes wheel over the panel without letting it reach the host", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const hostWheel = vi.fn();
    host.addEventListener("wheel", hostWheel);

    const { getByTestId } = render(<IsolateProbe />, { container: host });
    const panel = getByTestId("panel");

    const event = new WheelEvent("wheel", {
      bubbles: true,
      cancelable: true,
      deltaY: -100,
    });
    panel.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(hostWheel).not.toHaveBeenCalled();
    host.remove();
  });
});
