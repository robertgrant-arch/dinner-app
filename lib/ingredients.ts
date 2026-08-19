import { supabase } from '@/lib/supabase';
import type { MealIngredient } from '@/types/database';

export async function addIngredient(
  mealId: string,
  name: string,
  quantity: number | null,
  unit: string | null
): Promise<MealIngredient> {
  const { data, error } = await supabase
    .from('meal_ingredients')
    .insert({ meal_id: mealId, name, quantity, unit })
    .select()
    .single();
  if (error) throw error;
  return data as MealIngredient;
}

export async function updateIngredient(
  id: string,
  patch: Partial<Pick<MealIngredient, 'name' | 'quantity' | 'unit' | 'have_at_home'>>
): Promise<void> {
  const { error } = await supabase.from('meal_ingredients').update(patch).eq('id', id);
  if (error) throw error;
}

export async function deleteIngredient(id: string): Promise<void> {
  const { error } = await supabase.from('meal_ingredients').delete().eq('id', id);
  if (error) throw error;
}

/**
 * Subscribes to realtime changes on `meal_ingredients` so the grocery list
 * stays in sync as ingredients are added/edited/removed/checked-off from
 * the meal edit sheet — on this device or anyone else's. Same shape as
 * `subscribeToMealAttendance` in lib/meals.ts: this table has no
 * household_id column to filter on server-side, but Realtime still only
 * delivers rows that pass the table's SELECT RLS policy, so a client only
 * ever receives its own household's ingredient changes.
 */
export function subscribeToMealIngredients(onChange: () => void): () => void {
  const channel = supabase
    .channel('meal_ingredients:all')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'meal_ingredients' }, onChange)
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}
