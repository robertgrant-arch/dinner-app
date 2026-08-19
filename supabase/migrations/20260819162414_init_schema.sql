-- Family Dinner: initial schema
-- Build guide step 2: "Supabase schema + RLS migration"
--
-- Tables: households, household_members, invite_codes, meals,
-- meal_attendance, meal_ingredients, meal_macros.
--
-- Every table is scoped to a household via Row Level Security, using a
-- SECURITY DEFINER helper (is_household_member) so the policies on
-- household_members itself don't recurse into RLS on household_members.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table households (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table household_members (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  display_name text not null,
  color text not null default '#4F46E5',
  role text not null default 'member' check (role in ('owner', 'member')),
  created_at timestamptz not null default now(),
  unique (household_id, user_id)
);

create index household_members_household_id_idx on household_members (household_id);
create index household_members_user_id_idx on household_members (user_id);

-- Short, human-typeable invite codes (avoids ambiguous chars like 0/O, 1/I).
create or replace function generate_invite_code()
returns text
language sql
volatile
as $$
  select string_agg(substr(alphabet, (random() * length(alphabet))::int + 1, 1), '')
  from (select 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' as alphabet) a,
       generate_series(1, 6);
$$;

create table invite_codes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households (id) on delete cascade,
  code text not null unique default generate_invite_code(),
  expires_at timestamptz not null default (now() + interval '30 days')
);

create index invite_codes_household_id_idx on invite_codes (household_id);

create table meals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households (id) on delete cascade,
  meal_date date not null,
  title text not null,
  notes text,
  recipe_url text,
  cook_member_id uuid references household_members (id) on delete set null,
  servings int not null default 4 check (servings > 0),
  status text not null default 'planned' check (status in ('planned', 'confirmed', 'cooked')),
  created_by uuid references household_members (id) on delete set null,
  created_at timestamptz not null default now()
);

-- One meal per household per day, enforced here (not just in the app) —
-- the whole weekly planner UI assumes a single meal per day card. Without
-- this, two family members opening the same empty day at once and both
-- hitting Save race to INSERT instead of UPDATE, silently creating two
-- rows for the same date. With it, the app's upsert (see lib/meals.ts)
-- converges onto the same row via ON CONFLICT instead.
create unique index meals_household_id_meal_date_key on meals (household_id, meal_date);

create table meal_attendance (
  meal_id uuid not null references meals (id) on delete cascade,
  member_id uuid not null references household_members (id) on delete cascade,
  status text not null default 'in' check (status in ('in', 'out', 'maybe')),
  primary key (meal_id, member_id)
);

create table meal_ingredients (
  id uuid primary key default gen_random_uuid(),
  meal_id uuid not null references meals (id) on delete cascade,
  name text not null,
  quantity numeric,
  unit text,
  have_at_home boolean not null default false
);

create index meal_ingredients_meal_id_idx on meal_ingredients (meal_id);

create table meal_macros (
  meal_id uuid primary key references meals (id) on delete cascade,
  calories int,
  protein_g numeric,
  carbs_g numeric,
  fat_g numeric,
  per_serving boolean not null default true,
  source text not null default 'manual' check (source in ('manual', 'usda_estimate'))
);

-- ---------------------------------------------------------------------------
-- Access-control helper
-- ---------------------------------------------------------------------------

-- SECURITY DEFINER + explicit search_path so this bypasses RLS on
-- household_members when called from a policy (otherwise a policy that
-- calls this function while querying household_members would recurse).
create or replace function is_household_member(target_household_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from household_members hm
    where hm.household_id = target_household_id
      and hm.user_id = auth.uid()
  );
$$;

revoke all on function is_household_member(uuid) from public;
grant execute on function is_household_member(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Join-by-invite-code RPC
-- ---------------------------------------------------------------------------

-- SECURITY DEFINER so a user who isn't a household member yet (by
-- definition, since they're joining) can still look up the invite code and
-- insert their own membership row in one atomic call.
create or replace function redeem_invite_code(invite_code text, member_display_name text)
returns household_members
language plpgsql
security definer
set search_path = public
as $$
declare
  v_household_id uuid;
  v_member household_members;
begin
  select household_id into v_household_id
  from invite_codes
  where code = invite_code
    and expires_at > now();

  if v_household_id is null then
    raise exception 'Invalid or expired invite code';
  end if;

  insert into household_members (household_id, user_id, display_name)
  values (v_household_id, auth.uid(), member_display_name)
  on conflict (household_id, user_id) do update
    set display_name = excluded.display_name
  returning * into v_member;

  return v_member;
end;
$$;

revoke all on function redeem_invite_code(text, text) from public;
grant execute on function redeem_invite_code(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table households enable row level security;
alter table household_members enable row level security;
alter table invite_codes enable row level security;
alter table meals enable row level security;
alter table meal_attendance enable row level security;
alter table meal_ingredients enable row level security;
alter table meal_macros enable row level security;

-- households: any signed-in user can create one; only members can see/rename it.
-- No delete policy on purpose — deleting a household is a Supabase-dashboard-only
-- action for now, not exposed to the app.
--
-- The `created_by = auth.uid()` clause matters for a split second at
-- creation time: right after INSERT ... RETURNING, Postgres re-checks the
-- new row against this SELECT policy before handing it back to the client,
-- and the creator isn't a household_members row yet at that instant (that
-- insert happens as a second, separate call from the app). Without this
-- clause, creating a household with `.select()` on the client fails RLS.
create policy "households: members can view" on households
  for select using (is_household_member(id) or created_by = auth.uid());

create policy "households: any signed-in user can create" on households
  for insert with check (auth.uid() = created_by);

create policy "households: members can rename" on households
  for update using (is_household_member(id)) with check (is_household_member(id));

-- household_members: members can see the roster. Direct inserts are only
-- allowed for the household's creator adding themselves as the first
-- (owner) member — everyone else joins via redeem_invite_code(), which is
-- SECURITY DEFINER and bypasses these policies entirely.
create policy "household_members: members can view roster" on household_members
  for select using (is_household_member(household_id));

create policy "household_members: creator can add themselves as owner" on household_members
  for insert with check (
    user_id = auth.uid()
    and exists (
      select 1 from households h
      where h.id = household_id and h.created_by = auth.uid()
    )
  );

create policy "household_members: a member can edit their own row" on household_members
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "household_members: a member can remove themselves" on household_members
  for delete using (user_id = auth.uid());

-- invite_codes: members only, in both directions (view existing codes,
-- generate new ones). Non-members redeem codes via the RPC, not by
-- querying this table directly.
create policy "invite_codes: members can view" on invite_codes
  for select using (is_household_member(household_id));

create policy "invite_codes: members can create" on invite_codes
  for insert with check (is_household_member(household_id));

create policy "invite_codes: members can revoke" on invite_codes
  for delete using (is_household_member(household_id));

-- meals: standard household-scoped CRUD.
create policy "meals: members can view" on meals
  for select using (is_household_member(household_id));

create policy "meals: members can create" on meals
  for insert with check (is_household_member(household_id));

create policy "meals: members can edit" on meals
  for update using (is_household_member(household_id)) with check (is_household_member(household_id));

create policy "meals: members can delete" on meals
  for delete using (is_household_member(household_id));

-- meal_attendance / meal_ingredients / meal_macros don't carry household_id
-- directly, so policies join back through meals. Any household member can
-- edit any other member's attendance row on purpose (e.g. a parent RSVPing
-- for a kid) — revisit if that's ever too permissive for your family.
create policy "meal_attendance: members can view" on meal_attendance
  for select using (
    exists (select 1 from meals m where m.id = meal_id and is_household_member(m.household_id))
  );

create policy "meal_attendance: members can set" on meal_attendance
  for insert with check (
    exists (select 1 from meals m where m.id = meal_id and is_household_member(m.household_id))
  );

create policy "meal_attendance: members can update" on meal_attendance
  for update using (
    exists (select 1 from meals m where m.id = meal_id and is_household_member(m.household_id))
  ) with check (
    exists (select 1 from meals m where m.id = meal_id and is_household_member(m.household_id))
  );

create policy "meal_attendance: members can delete" on meal_attendance
  for delete using (
    exists (select 1 from meals m where m.id = meal_id and is_household_member(m.household_id))
  );

create policy "meal_ingredients: members can view" on meal_ingredients
  for select using (
    exists (select 1 from meals m where m.id = meal_id and is_household_member(m.household_id))
  );

create policy "meal_ingredients: members can create" on meal_ingredients
  for insert with check (
    exists (select 1 from meals m where m.id = meal_id and is_household_member(m.household_id))
  );

create policy "meal_ingredients: members can update" on meal_ingredients
  for update using (
    exists (select 1 from meals m where m.id = meal_id and is_household_member(m.household_id))
  ) with check (
    exists (select 1 from meals m where m.id = meal_id and is_household_member(m.household_id))
  );

create policy "meal_ingredients: members can delete" on meal_ingredients
  for delete using (
    exists (select 1 from meals m where m.id = meal_id and is_household_member(m.household_id))
  );

create policy "meal_macros: members can view" on meal_macros
  for select using (
    exists (select 1 from meals m where m.id = meal_id and is_household_member(m.household_id))
  );

create policy "meal_macros: members can create" on meal_macros
  for insert with check (
    exists (select 1 from meals m where m.id = meal_id and is_household_member(m.household_id))
  );

create policy "meal_macros: members can update" on meal_macros
  for update using (
    exists (select 1 from meals m where m.id = meal_id and is_household_member(m.household_id))
  ) with check (
    exists (select 1 from meals m where m.id = meal_id and is_household_member(m.household_id))
  );

create policy "meal_macros: members can delete" on meal_macros
  for delete using (
    exists (select 1 from meals m where m.id = meal_id and is_household_member(m.household_id))
  );

-- ---------------------------------------------------------------------------
-- Realtime (used by build guide step 4 for live-updating the weekly planner)
-- ---------------------------------------------------------------------------

alter publication supabase_realtime add table meals, meal_attendance, meal_ingredients, meal_macros;
