/**
 * Hand-written types matching the Supabase schema from build guide step 2.
 * Once the schema is applied, these can be replaced by running:
 *   npx supabase gen types typescript --project-id <ref> > types/database.ts
 * Keeping hand-written versions for now so the app compiles before Supabase
 * is wired up.
 */

export type AttendanceStatus = 'in' | 'out' | 'maybe';
export type MealStatus = 'planned' | 'confirmed' | 'cooked';
export type MacroSource = 'manual' | 'usda_estimate';

export interface Household {
  id: string;
  name: string;
  created_at: string;
}

export interface HouseholdMember {
  id: string;
  household_id: string;
  user_id: string;
  display_name: string;
  color: string;
  role: string;
  created_at: string;
}

export interface InviteCode {
  id: string;
  household_id: string;
  code: string;
  expires_at: string;
}

export interface Meal {
  id: string;
  household_id: string;
  meal_date: string; // YYYY-MM-DD
  title: string;
  notes: string | null;
  recipe_url: string | null;
  cook_member_id: string | null;
  servings: number;
  status: MealStatus;
  created_by: string;
  created_at: string;
}

export interface MealAttendance {
  meal_id: string;
  member_id: string;
  status: AttendanceStatus;
}

/**
 * A Meal with its attendance, ingredients, and macros embedded (via a
 * PostgREST nested select) — one round trip for everything the weekly
 * planner and the edit sheet need. meal_macros comes back as a single
 * object (or null), not an array, because meal_id is that table's primary
 * key — PostgREST detects the FK is unique and treats it as a one-to-one
 * relationship.
 */
export interface MealWithDetails extends Meal {
  meal_attendance: Pick<MealAttendance, 'member_id' | 'status'>[];
  meal_ingredients: MealIngredient[];
  meal_macros: MealMacros | null;
}

export interface MealIngredient {
  id: string;
  meal_id: string;
  name: string;
  quantity: number | null;
  unit: string | null;
  have_at_home: boolean;
}

export interface MealMacros {
  meal_id: string;
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  per_serving: boolean;
  source: MacroSource;
}
