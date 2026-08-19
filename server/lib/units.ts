/**
 * Rough, water-density-based unit -> gram conversions for common cooking
 * units. Deliberately approximate — the guide is explicit that this doesn't
 * need to be lab-precise, just good enough for a "here's a starting
 * estimate, edit if needed" macro badge. Actual ingredient density varies
 * a lot (a cup of flour isn't a cup of olive oil), which is exactly why the
 * app always lets the user override the estimate before saving it.
 */
const GRAMS_PER_UNIT: Record<string, number> = {
  g: 1,
  gram: 1,
  grams: 1,
  kg: 1000,
  kilogram: 1000,
  oz: 28.35,
  ounce: 28.35,
  ounces: 28.35,
  lb: 453.6,
  lbs: 453.6,
  pound: 453.6,
  pounds: 453.6,
  cup: 240,
  cups: 240,
  tbsp: 15,
  tablespoon: 15,
  tablespoons: 15,
  tsp: 5,
  teaspoon: 5,
  teaspoons: 5,
  ml: 1,
  milliliter: 1,
  milliliters: 1,
  l: 1000,
  liter: 1000,
  liters: 1000,
};

/**
 * Converts a quantity + unit to grams. Returns null when the unit is
 * missing/unrecognized (e.g. "2 cans", "3 cloves") or the quantity is
 * missing — callers should skip that ingredient's contribution rather than
 * guess, since a wrong guess is worse than an honest gap the user can fill
 * in manually.
 */
export function toGrams(
  quantity: number | null | undefined,
  unit: string | null | undefined
): number | null {
  if (quantity === null || quantity === undefined || !Number.isFinite(quantity) || quantity < 0) {
    return null;
  }
  if (!unit) return null;
  const normalized = unit.trim().toLowerCase();
  const gramsPerUnit = GRAMS_PER_UNIT[normalized];
  if (!gramsPerUnit) return null;
  return quantity * gramsPerUnit;
}
