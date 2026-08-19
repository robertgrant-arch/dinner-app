import { supabase } from '@/lib/supabase';
import type { AttendanceStatus } from '@/types/database';

/**
 * Sets one member's attendance for one meal. New meals already get every
 * current household member seeded to 'in' by a DB trigger (see
 * supabase/migrations/20260819183425_meal_attendance_defaults.sql) — this
 * is only called when someone actively changes their own (or, deliberately,
 * someone else's — see the migration comment on meal_attendance's RLS
 * policy) status away from that default.
 */
export async function setAttendance(
  mealId: string,
  memberId: string,
  status: AttendanceStatus
): Promise<void> {
  const { error } = await supabase
    .from('meal_attendance')
    .upsert({ meal_id: mealId, member_id: memberId, status }, { onConflict: 'meal_id,member_id' });
  if (error) throw error;
}
