import { supabase } from '@/lib/supabase';
import type { Meal, MealWithDetails } from '@/types/database';

export async function fetchMealsForRange(
  householdId: string,
  startDate: string,
  endDate: string
): Promise<MealWithDetails[]> {
  // Attendance/ingredients/macros are embedded via PostgREST's nested-select
  // (following each table's meal_id -> meals.id foreign key) so the weekly
  // planner and edit sheet get everything in one round trip instead of
  // fetching per-meal on open.
  const { data, error } = await supabase
    .from('meals')
    .select('*, meal_attendance(member_id, status), meal_ingredients(*), meal_macros(*)')
    .eq('household_id', householdId)
    .gte('meal_date', startDate)
    .lte('meal_date', endDate)
    .order('meal_date', { ascending: true });

  if (error) throw error;
  return data as MealWithDetails[];
}

export interface MealInput {
  household_id: string;
  meal_date: string;
  title: string;
  notes: string | null;
  recipe_url: string | null;
  servings: number;
  cook_member_id: string | null;
  created_by: string;
}

export async function upsertMeal(input: MealInput & { id?: string }): Promise<Meal> {
  if (input.id) {
    // Never overwrite created_by on an edit — it should stay whoever
    // originally added the meal, not whoever's editing it today.
    const { id, created_by: _createdBy, ...rest } = input;
    const { data, error } = await supabase
      .from('meals')
      .update(rest)
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    return data as Meal;
  }

  // upsert (not insert) here matters: if two household members open the
  // same empty day at once, both saves land as inserts with no `id`. The DB
  // has a unique (household_id, meal_date) index (see the migration), so a
  // plain insert would throw a duplicate-key error for the second save.
  // Upserting on that same key makes the second save converge onto the
  // first save's row instead of failing outright — whoever saves second
  // simply overwrites the fields (including created_by, in this rare race),
  // which is an acceptable "last write wins" for a household-scale app
  // rather than a hard error mid-cooking-prep.
  const { data, error } = await supabase
    .from('meals')
    .upsert(input, { onConflict: 'household_id,meal_date' })
    .select()
    .single();
  if (error) throw error;
  return data as Meal;
}

export async function deleteMeal(mealId: string): Promise<void> {
  const { error } = await supabase.from('meals').delete().eq('id', mealId);
  if (error) throw error;
}

/**
 * Subscribes to realtime changes on `meals` for a household so every family
 * member's weekly planner updates live. Returns an unsubscribe function.
 */
export function subscribeToMeals(householdId: string, onChange: () => void): () => void {
  const channel = supabase
    .channel(`meals:${householdId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'meals', filter: `household_id=eq.${householdId}` },
      onChange
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

/**
 * Subscribes to realtime changes on `meal_attendance`. Unlike
 * subscribeToMeals, this can't filter by household_id server-side (the
 * column isn't on this table — see the migration) — but Supabase Realtime
 * still only delivers rows that pass the table's SELECT RLS policy, so a
 * client only ever receives its own household's attendance changes even
 * though the subscription itself is unfiltered.
 */
export function subscribeToMealAttendance(onChange: () => void): () => void {
  const channel = supabase
    .channel('meal_attendance:all')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'meal_attendance' }, onChange)
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}
