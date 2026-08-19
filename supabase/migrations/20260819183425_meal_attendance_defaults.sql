-- Build guide step 5: "Cook assignment and attendance"
--
-- New meals default every current household member to attendance status
-- 'in' automatically, server-side, the moment the meal is created — rather
-- than the app doing N separate inserts (which could partially fail, or
-- race with a member joining mid-save). The app only needs to write an
-- attendance row when someone actively changes their status away from the
-- default.

create or replace function seed_meal_attendance()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into meal_attendance (meal_id, member_id, status)
  select new.id, hm.id, 'in'
  from household_members hm
  where hm.household_id = new.household_id
  on conflict (meal_id, member_id) do nothing;
  return new;
end;
$$;

create trigger meals_seed_attendance
  after insert on meals
  for each row execute function seed_meal_attendance();
