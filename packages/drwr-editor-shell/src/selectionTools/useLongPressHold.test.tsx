// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  LOCK_HOLD_COMMIT_MIN_MS,
  LOCK_HOLD_MS,
  useLongPressHold,
} from "./useLongPressHold";

if (typeof globalThis.PointerEvent === "undefined") {
  class PointerEventPolyfill extends MouseEvent {
    readonly pointerId: number;
    constructor(type: string, params: PointerEventInit = {}) {
      super(type, params);
      this.pointerId = params.pointerId ?? 1;
    }
  }
  globalThis.PointerEvent = PointerEventPolyfill as typeof PointerEvent;
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function HoldProbe(props: {
  enabled?: boolean;
  onCommit: () => void;
  cancelToken?: string;
}) {
  const hold = useLongPressHold({
    enabled: props.enabled ?? true,
    onCommit: props.onCommit,
    ...(props.cancelToken !== undefined ? { cancelToken: props.cancelToken } : {}),
  });

  return (
    <button
      ref={hold.ref}
      type="button"
      aria-label="Probe"
      data-testid="hold-probe"
      data-progress={hold.progress}
      data-holding={hold.isHolding ? "1" : "0"}
      {...hold.keyBind}
    >
      hold
    </button>
  );
}

describe("useLongPressHold", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it("does not commit when released before 900ms", () => {
    const onCommit = vi.fn();
    render(<HoldProbe onCommit={onCommit} />);
    const btn = screen.getByTestId("hold-probe");

    fireEvent.pointerDown(btn, { button: 0, pointerId: 1 });
    act(() => {
      vi.advanceTimersByTime(LOCK_HOLD_COMMIT_MIN_MS - 50);
    });
    fireEvent.pointerUp(btn, { pointerId: 1 });

    expect(onCommit).not.toHaveBeenCalled();
    expect(btn).toHaveAttribute("data-holding", "0");
  });

  it("commits once when held to threshold and does not commit twice", () => {
    const onCommit = vi.fn();
    render(<HoldProbe onCommit={onCommit} />);
    const btn = screen.getByTestId("hold-probe");

    fireEvent.pointerDown(btn, { button: 0, pointerId: 1 });
    act(() => {
      vi.advanceTimersByTime(LOCK_HOLD_MS);
    });
    expect(onCommit).toHaveBeenCalledTimes(1);

    fireEvent.pointerUp(btn, { pointerId: 1 });
    act(() => {
      vi.advanceTimersByTime(LOCK_HOLD_MS);
    });
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it("commits on Space hold and cancels on Escape", () => {
    const onCommit = vi.fn();
    render(<HoldProbe onCommit={onCommit} />);
    const btn = screen.getByTestId("hold-probe");

    fireEvent.keyDown(btn, { key: " " });
    act(() => {
      vi.advanceTimersByTime(LOCK_HOLD_MS);
    });
    expect(onCommit).toHaveBeenCalledTimes(1);

    onCommit.mockClear();
    fireEvent.keyDown(btn, { key: " " });
    act(() => {
      vi.advanceTimersByTime(200);
    });
    fireEvent.keyDown(btn, { key: "Escape" });
    act(() => {
      vi.advanceTimersByTime(LOCK_HOLD_MS);
    });
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("does not commit on a short Space keypress", () => {
    const onCommit = vi.fn();
    render(<HoldProbe onCommit={onCommit} />);
    const btn = screen.getByTestId("hold-probe");

    fireEvent.keyDown(btn, { key: " " });
    act(() => {
      vi.advanceTimersByTime(100);
    });
    fireEvent.keyUp(btn, { key: " " });
    act(() => {
      vi.advanceTimersByTime(LOCK_HOLD_MS);
    });
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("cancels mid-hold when cancelToken changes", () => {
    const onCommit = vi.fn();
    const { rerender } = render(
      <HoldProbe onCommit={onCommit} cancelToken="a" />,
    );
    const btn = screen.getByTestId("hold-probe");

    fireEvent.pointerDown(btn, { button: 0, pointerId: 1 });
    act(() => {
      vi.advanceTimersByTime(200);
    });
    rerender(<HoldProbe onCommit={onCommit} cancelToken="b" />);
    act(() => {
      vi.advanceTimersByTime(LOCK_HOLD_MS);
    });
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("starts hold via native listeners even when a parent stops React bubble", () => {
    const onCommit = vi.fn();
    render(
      <div
        onPointerDown={(e) => {
          e.stopPropagation();
        }}
      >
        <HoldProbe onCommit={onCommit} />
      </div>,
    );
    const btn = screen.getByTestId("hold-probe");

    // Dispatch a real DOM event (native listener path), not only React's synthetic path.
    btn.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerId: 1 }),
    );
    act(() => {
      vi.advanceTimersByTime(LOCK_HOLD_MS);
    });
    expect(onCommit).toHaveBeenCalledTimes(1);
  });
});
