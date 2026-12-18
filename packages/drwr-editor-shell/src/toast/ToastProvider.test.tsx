// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import * as trackEventModule from "../analytics/trackEvent";
import { ToastProvider, useToast } from "./ToastProvider";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function Probe(): React.ReactElement {
  const { showToast } = useToast();
  return (
    <button type="button" onClick={() => showToast("Save failed")}>
      toast
    </button>
  );
}

describe("ToastProvider analytics", () => {
  it("fires app_error with error_source toast when showToast is called", () => {
    const trackSpy = vi.spyOn(trackEventModule, "trackEvent");
    render(
      <ToastProvider>
        <Probe />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "toast" }));
    expect(trackSpy).toHaveBeenCalledWith("app_error", {
      error_source: "toast",
      error_message: "Save failed",
    });
    expect(screen.getByText("Save failed")).toBeInTheDocument();
  });
});
