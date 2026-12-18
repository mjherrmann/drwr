/**
 * Agreed_Value helper for multi-target property controls.
 *
 * Callers collect values from Eligible_Targets only, then classify whether they
 * share one common value, differ (mixed), or there are no values.
 */

export type AgreedValue<T> =
  | { readonly kind: "common"; readonly value: T }
  | { readonly kind: "mixed" }
  | { readonly kind: "empty" };

/**
 * Classify a list of values as common, mixed, or empty.
 * Uses `Object.is` when `equals` is omitted.
 */
export function agreeOn<T>(
  values: readonly T[],
  equals: (a: T, b: T) => boolean = Object.is,
): AgreedValue<T> {
  if (values.length === 0) {
    return { kind: "empty" };
  }
  const first = values[0] as T;
  for (let i = 1; i < values.length; i++) {
    if (!equals(first, values[i] as T)) {
      return { kind: "mixed" };
    }
  }
  return { kind: "common", value: first };
}
