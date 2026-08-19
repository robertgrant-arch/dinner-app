# Supabase Edge Functions

One function so far: `send-dinner-reminders` (build guide step 10). For
every meal dated "today" (UTC — see the caveat in `index.ts`), it notifies
every attending household member (status `'in'`, or no attendance row at
all — the same default the app's own UI uses) who has a registered device,
via Expo's push notification service.

`index.ts` is the Deno entry point (queries Supabase with the service role
key, then calls Expo's push API). `reminders.ts` holds the actual "who
gets notified" logic with zero Deno/Supabase imports, specifically so it
can be exercised with a plain TypeScript test runner rather than needing a
full Deno + Supabase local stack to check the logic is right.

**What was actually validated, and what wasn't:** `reminders.ts`'s logic
was run against several hand-built scenarios with `npx tsx` (a temporary,
now-deleted test script) — confirmed it correctly defaults a missing
attendance row to "in", excludes an explicit "out", skips a day with no
meal planned (null title), sends one message per registered device when a
member has more than one, and doesn't crash if the household embed comes
back null. What was **not** validated: the actual Supabase query in
`index.ts` against a real project (this repo's dev sandbox has no Deno
runtime and no live Supabase project to run `supabase functions serve`
against), and end-to-end delivery to a real device (push notifications
need a physical device + development build — see the root README). Treat
`index.ts`'s query shape as reviewed-by-reading, not tested; double check
it once you have a real project to deploy against.

## Deploying

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase functions deploy send-dinner-reminders
```

The function reads `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` — both
are injected automatically for every Edge Function by the Supabase
platform, you don't set them yourself.

## Scheduling it

Supabase doesn't run this on its own — something needs to call it daily.
The simplest built-in option is `pg_cron` + `pg_net`, run once from your
project's SQL Editor:

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'send-dinner-reminders-daily',
  '0 22 * * *', -- 22:00 UTC; pick a time that's still "today" in your household's local timezone (see index.ts's caveat)
  $$
  select net.http_post(
    url := 'https://<your-project-ref>.supabase.co/functions/v1/send-dinner-reminders',
    headers := jsonb_build_object(
      'Authorization', 'Bearer <your-service-role-key>',
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb
  );
  $$
);
```

Replace `<your-project-ref>` and `<your-service-role-key>` (Project
Settings → API). The service role key is required here because Edge
Functions reject unauthenticated requests by default (`Authorization` must
be a valid anon or service role key) — using the service role key is fine
since this call originates from inside your own project's database, not
from the mobile app.

If you'd rather not touch SQL directly, the Supabase dashboard's Database →
Cron Jobs page wraps the same `pg_cron`/`pg_net` setup in a form.
