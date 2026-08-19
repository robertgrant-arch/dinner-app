import { supabase } from '@/lib/supabase';
import type { MacroSource, MealMacros } from '@/types/database';

export interface MacrosInput {
  meal_id: string;
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  per_serving: boolean;
  source: MacroSource;
}

export async function upsertMacros(input: MacrosInput): Promise<MealMacros> {
  const { data, error } = await supabase
    .from('meal_macros')
    .upsert({ ...input }, { onConflict: 'meal_id' })
    .select()
    .single();
  if (error) throw error;
  return data as MealMacros;
}

/**
 * Normalizes stored macros (which may be logged as "whole recipe" totals)
 * into per-serving numbers for display, so a badge always reads as "per
 * person" regardless of how it was entered.
 */
export function toPerServingDisplay(
  macros: Pick<MealMacros, 'calories' | 'protein_g' | 'carbs_g' | 'fat_g' | 'per_serving'>,
  servings: number
): {
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
} {
  const divisor = macros.per_serving ? 1 : Math.max(1, servings);
  const scale = (value: number | null) => (value === null ? null : Math.round(value / divisor));
  return {
    calories: scale(macros.calories),
    protein_g: scale(macros.protein_g),
    carbs_g: scale(macros.carbs_g),
    fat_g: scale(macros.fat_g),
  };
}
