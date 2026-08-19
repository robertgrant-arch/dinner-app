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
