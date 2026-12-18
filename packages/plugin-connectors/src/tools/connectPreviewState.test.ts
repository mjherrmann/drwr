import { describe, expect, it, afterEach } from "vitest";

import { sampleConnectPreview } from "../testUtils";
import {
  clearConnectPreviewState,
  getConnectPreviewState,
  setConnectPreviewState,
} from "./connectPreviewState";

afterEach(() => {
  clearConnectPreviewState();
});

describe("connectPreviewState", () => {
  it("returns null before any state is set", () => {
    expect(getConnectPreviewState()).toBeNull();
  });

  it("round-trips a set state", () => {
    const state = sampleConnectPreview();
    setConnectPreviewState(state);
    expect(getConnectPreviewState()).toEqual(state);
  });

  it("clears back to null", () => {
    setConnectPreviewState(sampleConnectPreview());
    clearConnectPreviewState();
    expect(getConnectPreviewState()).toBeNull();
  });

  it("setConnectPreviewState(null) also clears", () => {
    setConnectPreviewState(sampleConnectPreview());
    setConnectPreviewState(null);
    expect(getConnectPreviewState()).toBeNull();
  });
});
