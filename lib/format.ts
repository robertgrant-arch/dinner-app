/**
 * Formats a quantity for display without a trailing ".00"/".50" artifact —
 * e.g. 2 -> "2", 1.5 -> "1.5", 0.333333 -> "0.33". Shared between the meal
 * edit sheet's ingredient rows and the merged grocery list so the two
 * screens never drift in how they render the same numbers.
 */
export function trimTrailingZero(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, '');
}
