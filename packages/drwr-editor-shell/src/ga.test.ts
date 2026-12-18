import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("initGoogleAnalytics", () => {
  beforeEach(() => {
    vi.resetModules();
    document.head.replaceChildren();
    Reflect.deleteProperty(window, "dataLayer");
    Reflect.deleteProperty(window, "gtag");
  });

  afterEach(() => {
    document.head.replaceChildren();
    Reflect.deleteProperty(window, "dataLayer");
    Reflect.deleteProperty(window, "gtag");
  });

  it("exports the measurement id and loads gtag.js once", async () => {
    const { GA_MEASUREMENT_ID, initGoogleAnalytics } = await import("./ga");

    expect(GA_MEASUREMENT_ID).toBe("G-SWFWLYLBTD");
    expect(window.dataLayer.length).toBeGreaterThan(0);
    expect(typeof window.gtag).toBe("function");

    const scripts = document.head.querySelectorAll(
      `script[src="https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}"]`,
    );
    expect(scripts).toHaveLength(1);

    initGoogleAnalytics();
    expect(
      document.head.querySelectorAll(
        `script[src="https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}"]`,
      ),
    ).toHaveLength(1);
  });
});
