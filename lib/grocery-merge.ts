import type { MealWithDetails } from '@/types/database';

export interface GroceryItem {
  key: string;
  name: string;
  quantity: number | null;
  unit: string | null;
  // True if at least one contributing ingredient row had no quantity set —
  // the summed `quantity` above (if any) is a lower bound in that case, not
  // the true total, since an unmeasured amount contributes 0 to the sum.
  hasUnmeasuredContribution: boolean;
  ingredientIds: string[];
  mealTitles: string[];
  // "Checked" (already have it / already bought) only when every
  // contributing ingredient row across the week is marked have_at_home —
  // if two meals need onions and only one meal's onions are marked as
  // already on hand, the household still needs to buy more.
  checked: boolean;
}

/**
 * Merges every meal's ingredients for a date range into a single shopping
 * list, grouping by ingredient name + unit (case/whitespace-insensitive) and
 * summing quantities within each group. Ingredients with different units
 * (e.g. "2 cups flour" and "1 bag flour") intentionally stay as separate
 * list entries rather than guessing a conversion between them.
 *
 * Pure/no I/O by design (unlike setGroceryItemChecked in lib/grocery.ts) so
 * it can be exercised directly without pulling in the Supabase/React
 * Native import chain.
 */
export function mergeGroceryItems(meals: MealWithDetails[]): GroceryItem[] {
  const byKey = new Map<string, GroceryItem>();

  for (const meal of meals) {
    for (const ingredient of meal.meal_ingredients) {
      const trimmedName = ingredient.name.trim();
      if (!trimmedName) continue;
      const trimmedUnit = ingredient.unit?.trim() || null;
      const key = `${trimmedName.toLowerCase()}|${trimmedUnit?.toLowerCase() ?? ''}`;

      const existing = byKey.get(key);
      if (existing) {
        if (ingredient.quantity === null) {
          existing.hasUnmeasuredContribution = true;
        } else {
          existing.quantity = (existing.quantity ?? 0) + ingredient.quantity;
        }
        existing.ingredientIds.push(ingredient.id);
        if (!existing.mealTitles.includes(meal.title)) {
          existing.mealTitles.push(meal.title);
        }
        // AND across contributing rows: one still-needed row means the
        // merged item isn't fully checked, even if others are.
        if (!ingredient.have_at_home) {
          existing.checked = false;
        }
      } else {
        byKey.set(key, {
          key,
          name: trimmedName,
          quantity: ingredient.quantity,
          unit: trimmedUnit,
          hasUnmeasuredContribution: ingredient.quantity === null,
          ingredientIds: [ingredient.id],
          mealTitles: [meal.title],
          checked: ingredient.have_at_home,
        });
      }
    }
  }

  return Array.from(byKey.values()).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Returns a new meals array with have_at_home set to `checked` on exactly
 * the ingredient rows whose id is in `ingredientIds`, leaving every other
 * row untouched. Used to apply (and, on partial failure, scope a revert
 * for) a single grocery item's optimistic toggle without clobbering a
 * different item's concurrently in-flight optimistic update — see
 * app/(tabs)/grocery-list.tsx's handleToggleItem.
 */
export function applyHaveAtHome(
  meals: MealWithDetails[],
  ingredientIds: string[],
  checked: boolean
): MealWithDetails[] {
  if (ingredientIds.length === 0) return meals;
  const idSet = new Set(ingredientIds);
  return meals.map((meal) => ({
    ...meal,
    meal_ingredients: meal.meal_ingredients.map((ingredient) =>
      idSet.has(ingredient.id) ? { ...ingredient, have_at_home: checked } : ingredient
    ),
  }));
}
