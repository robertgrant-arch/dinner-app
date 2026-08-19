-- Build guide step 10: "Dinner push notifications"
--
-- One row per (household member, device) — a member who has the app
-- installed on two phones gets two rows. Keyed uniquely by `token` rather
-- than by member_id: an Expo push token is tied to the physical device/app
-- install, not to whoever's currently signed in, so if a different
-- household member later signs in on the *same* phone, that phone's token
-- needs to move to point at them instead of accumulating a stale duplicate
-- still pointing at whoever signed in first.
create table push_tokens (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references household_members (id) on delete cascade,
  token text not null,
  created_at timestamptz not null default now()
);

create unique index push_tokens_token_key on push_tokens (token);
create index push_tokens_member_id_idx on push_tokens (member_id);

alter table push_tokens enable row level security;

-- Members can view/remove their own device tokens directly (e.g. a future
-- "forget this device" setting), but NOT insert/update directly — see
-- register_push_token() below for why writes go through an RPC instead.
create policy "members view their own push tokens"
  on push_tokens for select
  using (
    member_id in (select id from household_members where user_id = auth.uid())
  );

create policy "members delete their own push tokens"
  on push_tokens for delete
  using (
    member_id in (select id from household_members where user_id = auth.uid())
  );

-- SECURITY DEFINER + explicit search_path so this can reassign a token away
-- from a *different* member's row — same pattern as redeem_invite_code()
-- in the init migration. This matters for exactly the "same phone, two
-- family members" scenario above: if member A signs out and member B signs
-- in on that phone, B's re-registration needs to move that token off A's
-- row and onto B's. A plain client-side upsert can't do this: RLS would
-- require UPDATE rights on the existing (A-owned) conflicting row, which B
-- correctly doesn't have. This function does its own authorization check
-- (the caller must own p_member_id) and then bypasses RLS to do the
-- reassignment atomically, rather than the app needing two separate calls
-- (delete-if-exists, then insert) with a race between them.
create or replace function register_push_token(p_member_id uuid, p_token text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from household_members
    where id = p_member_id and user_id = auth.uid()
  ) then
    raise exception 'p_member_id does not belong to the calling user';
  end if;

  delete from push_tokens where token = p_token and member_id <> p_member_id;

  insert into push_tokens (member_id, token)
  values (p_member_id, p_token)
  on conflict (token) do update set member_id = excluded.member_id;
end;
$$;

revoke all on function register_push_token(uuid, text) from public;
grant execute on function register_push_token(uuid, text) to authenticated;
