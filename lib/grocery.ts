import { updateIngredient } from '@/lib/ingredients';

export type { GroceryItem } from '@/lib/grocery-merge';
export { applyHaveAtHome, mergeGroceryItems } from '@/lib/grocery-merge';

import type { GroceryItem } from '@/lib/grocery-merge';

/**
 * Toggles a merged grocery item's checked state by writing have_at_home to
 * every ingredient row it represents. Reuses the same column the meal edit
 * sheet's per-ingredient checkbox writes to — "already have it" and
 * "already bought it on this trip" are the same fact from the grocery
 * list's point of view, so there's no need for a second status column.
 *
 * Uses allSettled (not all) and returns the ids that failed, rather than
 * throwing on the first rejection — a merged item can span several
 * ingredient rows across different meals, and a partial failure (e.g. one
 * PATCH hits a network blip) should only require the caller to revert the
 * rows that actually didn't persist, not every row this call touched.
 */
export async function setGroceryItemChecked(
  item: GroceryItem,
  checked: boolean
): Promise<string[]> {
  const results = await Promise.allSettled(
    item.ingredientIds.map((id) => updateIngredient(id, { have_at_home: checked }))
  );
  return item.ingredientIds.filter((_, index) => results[index].status === 'rejected');
}
