import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { trackEvent } from "./trackEvent";

describe("trackEvent", () => {
  beforeEach(() => {
    Reflect.deleteProperty(window, "gtag");
  });

  afterEach(() => {
    Reflect.deleteProperty(window, "gtag");
  });

  it("does not throw when gtag is missing", () => {
    expect(() => trackEvent("diagram_created", { source: "tab" })).not.toThrow();
  });

  it("forwards cleaned params to gtag", () => {
    const gtag = vi.fn();
    window.gtag = gtag;
    trackEvent("shape_added", {
      shape_type: "rect",
      shape_category: "basic",
      unused: undefined,
    });
    expect(gtag).toHaveBeenCalledWith("event", "shape_added", {
      shape_type: "rect",
      shape_category: "basic",
    });
  });
});
