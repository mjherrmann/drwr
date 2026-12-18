import { describe, expect, it, vi } from "vitest";

import { createDelegatingSlot } from "./delegatingSlot";

describe("createDelegatingSlot", () => {
  it("delegates to default when nothing is registered", () => {
    const defaultFn = vi.fn(() => "default");
    const slot = createDelegatingSlot(() => ({
      run: defaultFn,
    }));

    expect(slot.surface.run()).toBe("default");
    expect(defaultFn).toHaveBeenCalledTimes(1);
    expect(slot.isDefault()).toBe(true);
  });

  it("delegates to registered implementation", () => {
    const defaultFn = vi.fn(() => "default");
    const registeredFn = vi.fn(() => "live");
    const slot = createDelegatingSlot(() => ({
      run: defaultFn,
    }));

    slot.register({ run: registeredFn });
    expect(slot.surface.run()).toBe("live");
    expect(registeredFn).toHaveBeenCalledTimes(1);
    expect(defaultFn).not.toHaveBeenCalled();
    expect(slot.isDefault()).toBe(false);
  });

  it("reverts to default after deregister", () => {
    const defaultFn = vi.fn(() => "default");
    const slot = createDelegatingSlot(() => ({
      run: defaultFn,
    }));
    slot.register({ run: vi.fn(() => "live") });
    slot.deregister();
    expect(slot.surface.run()).toBe("default");
    expect(slot.isDefault()).toBe(true);
  });
});