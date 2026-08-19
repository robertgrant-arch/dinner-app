// Pure logic (no Deno/Supabase imports) so it can be exercised with a plain
// TS test runner — see reminders.test-manual.ts during development. Kept
// separate from index.ts's Deno.serve handler, which only wires this up to
// a real Supabase query and Expo's push API.

export interface PushTokenRow {
  token: string;
}

export interface MemberRow {
  id: string;
  display_name: string;
  push_tokens: PushTokenRow[];
}

export interface AttendanceRow {
  member_id: string;
  status: string;
}

export interface MealRow {
  id: string;
  household_id: string;
  title: string | null;
  meal_attendance: AttendanceRow[];
  household: { household_members: MemberRow[] } | null;
}

export interface ExpoPushMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

/**
 * Builds the Expo push messages to send for a given day's meals: skips a
 * meal with an empty-string title (meals.title is NOT NULL in the schema,
 * and the app's own UI never creates a row for an unplanned day at all —
 * this guard is defensive against an edge case the DB doesn't otherwise
 * prevent, not a normal "no dinner planned" path), and for each planned meal,
 * notifies every household member who is attending — status 'in', or no
 * attendance row at all, matching the same "no row = in" default the
 * mobile app's own UI uses (see app/(tabs)/index.tsx) — and who has at
 * least one registered device.
 */
export function buildReminderMessages(meals: MealRow[]): {
  messages: ExpoPushMessage[];
  mealsWithTitle: number;
} {
  const messages: ExpoPushMessage[] = [];
  let mealsWithTitle = 0;

  for (const meal of meals) {
    if (!meal.title) continue;
    mealsWithTitle++;

    const statusByMember = new Map<string, string>();
    for (const row of meal.meal_attendance ?? []) {
      statusByMember.set(row.member_id, row.status);
    }

    const members = meal.household?.household_members ?? [];
    for (const member of members) {
      const status = statusByMember.get(member.id) ?? 'in';
      if (status !== 'in') continue;

      for (const { token } of member.push_tokens ?? []) {
        messages.push({
          to: token,
          title: "Tonight's dinner",
          body: meal.title,
          data: { mealId: meal.id, householdId: meal.household_id },
        });
      }
    }
  }

  return { messages, mealsWithTitle };
}
