/**
 * Single-slot registry: a stable dispatch surface delegates to the registered
 * implementation, or to a default when no implementation has been registered.
 */

export interface DelegatingSlot<T extends object> {
  /** Callable surface — always safe; uses default when nothing is registered. */
  readonly surface: Readonly<T>;
  /** Replace the active implementation (last write wins). */
  register(implementation: T): void;
  /** Clear registration so calls use the default again. */
  deregister(): void;
  /** True when no non-default implementation is registered. */
  isDefault(): boolean;
  /** Current target (registered or default). */
  getActive(): T;
}

export function createDelegatingSlot<T extends object>(createDefault: () => T): DelegatingSlot<T> {
  let implementation: T | undefined;
  let defaultImpl: T | undefined;
  const surface = {} as T;

  const ensureDefault = (): T => {
    if (defaultImpl === undefined) {
      defaultImpl = createDefault();
    }
    return defaultImpl;
  };

  const active = (): T => implementation ?? ensureDefault();

  for (const key of Object.keys(ensureDefault()) as Array<keyof T>) {
    const methodKey = key as string;
    const sample = ensureDefault()[key];
    if (typeof sample !== "function") {
      throw new Error(
        `createDelegatingSlot: "${methodKey}" is not a function — only method bags are supported`,
      );
    }
    (surface as Record<string, unknown>)[methodKey] = (...args: unknown[]) => {
      const target = active();
      const fn = (target as Record<string, unknown>)[methodKey];
      if (typeof fn !== "function") {
        throw new Error(`createDelegatingSlot: active implementation missing "${methodKey}"`);
      }
      return fn.apply(target, args);
    };
  }

  return {
    surface: Object.freeze(surface),
    register(impl: T) {
      implementation = impl;
    },
    deregister() {
      implementation = undefined;
    },
    isDefault() {
      return implementation === undefined;
    },
    getActive() {
      return active();
    },
  };
}