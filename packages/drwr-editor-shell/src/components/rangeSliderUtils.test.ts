import { describe, expect, it } from "vitest";

import { nextRangeValueFromWheel } from "./rangeSliderUtils";

describe("nextRangeValueFromWheel", () => {
  it("increases on scroll up and decreases on scroll down", () => {
    expect(nextRangeValueFromWheel(10, -1, 0, 20, 1)).toBe(11);
    expect(nextRangeValueFromWheel(10, 1, 0, 20, 1)).toBe(9);
  });

  it("respects min and max bounds", () => {
    expect(nextRangeValueFromWheel(0, 1, 0, 20, 1)).toBe(0);
    expect(nextRangeValueFromWheel(20, -1, 0, 20, 1)).toBe(20);
  });

  it("uses fractional steps without floating-point drift", () => {
    expect(nextRangeValueFromWheel(1, -1, 0, 20, 0.5)).toBe(1.5);
    expect(nextRangeValueFromWheel(0.1, -1, 0, 1, 0.05)).toBe(0.15);
    expect(nextRangeValueFromWheel(0.95, -1, 0, 1, 0.05)).toBe(1);
  });

  it("ignores zero delta and invalid step", () => {
    expect(nextRangeValueFromWheel(5, 0, 0, 10, 1)).toBe(5);
    expect(nextRangeValueFromWheel(5, -1, 0, 10, 0)).toBe(5);
  });
});
