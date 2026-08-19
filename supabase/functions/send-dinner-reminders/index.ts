// Supabase Edge Function (Deno runtime) — build guide step 10.
//
// Meant to run on a daily schedule (see functions/README.md for how to
// wire that up with pg_cron). For every meal dated "today", finds
// household members who are attending (status 'in', or no attendance row
// at all — same "no row = in" default the app itself uses) and who have a
// registered push token, and sends them a reminder via Expo's push API.
// The actual "who gets notified" logic lives in reminders.ts (kept free of
// Deno/Supabase imports so it can be exercised with a plain test runner);
// this file only wires that up to a real Supabase query and Expo's API.
//
// Uses the service role key (auto-injected as SUPABASE_SERVICE_ROLE_KEY by
// the Supabase platform for every Edge Function — not something you set
// yourself) to read across every household's data at once; RLS on
// push_tokens/meals/etc. is deliberately bypassed here, the same way any
// server-side batch job needs broader access than a single user's session.
//
// Known limitation: "today" is computed in UTC, since there's no
// per-household timezone stored anywhere in this schema yet. Pick your
// cron schedule's time with that in mind — a reminder scheduled for early
// morning in a US timezone can land on the wrong side of the UTC date
// boundary. An evening reminder (e.g. 4-6pm local time) is comfortably
// inside the same UTC calendar day for every US/Europe timezone and is the
// safest choice without adding a timezone column.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

import { buildReminderMessages, type ExpoPushMessage, type MealRow } from './reminders.ts';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_PUSH_BATCH_SIZE = 100; // Expo's own per-request cap.

function todayUtcDateString(): string {
  return new Date().toISOString().slice(0, 10); // "YYYY-MM-DD"
}

async function sendExpoPushBatch(messages: ExpoPushMessage[]): Promise<void> {
  if (messages.length === 0) return;
  for (let i = 0; i < messages.length; i += EXPO_PUSH_BATCH_SIZE) {
    const batch = messages.slice(i, i + EXPO_PUSH_BATCH_SIZE);
    const response = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: {
        host: 'exp.host',
        accept: 'application/json',
        'accept-encoding': 'gzip, deflate',
        'content-type': 'application/json',
      },
      body: JSON.stringify(batch),
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      console.error(`Expo push batch failed (${response.status}): ${text}`);
      // Don't throw — a failed batch shouldn't stop the remaining ones
      // from being attempted. This function's job is "try hard to notify
      // everyone today," not "all or nothing."
    }
  }
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) {
    return new Response(
      JSON.stringify({ error: 'Missing SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY' }),
      { status: 500 }
    );
  }
  const supabase = createClient(supabaseUrl, serviceRoleKey);

  const today = todayUtcDateString();

  // Every meal happening today, across every household, with its
  // attendance rows and the household's full member roster + push tokens
  // in one round trip. `households(...)` resolves via meals.household_id's
  // single FK to households; aliased to `household` (singular) to match
  // reminders.ts's MealRow type.
  const { data: meals, error: mealsError } = await supabase
    .from('meals')
    .select(
      `id, household_id, title, meal_date,
       meal_attendance ( member_id, status ),
       household:households (
         household_members ( id, display_name, push_tokens ( token ) )
       )`
    )
    .eq('meal_date', today);

  if (mealsError) {
    console.error('Failed to load meals for today:', mealsError);
    return new Response(JSON.stringify({ error: mealsError.message }), { status: 500 });
  }

  const { messages, mealsWithTitle } = buildReminderMessages((meals ?? []) as MealRow[]);
  await sendExpoPushBatch(messages);

  return new Response(
    JSON.stringify({
      date: today,
      mealsConsidered: meals?.length ?? 0,
      mealsWithTitle,
      notificationsSent: messages.length,
    }),
    { status: 200, headers: { 'content-type': 'application/json' } }
  );
});
