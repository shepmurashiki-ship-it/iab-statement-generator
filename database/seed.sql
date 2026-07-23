-- iAB Statement Generator — seed
-- Run last: schema.sql -> policies.sql -> seed.sql
--
-- This file contains NO accounts, NO passwords and NO learner data.
-- Staff accounts are created in the Supabase dashboard (Authentication ->
-- Users -> Add user), which is the only place a password is ever set. This
-- file only promotes an already-created user to Administrator.

-- ---------------------------------------------------------------------------
-- 1. Keep staff_profiles in step with auth.users
-- ---------------------------------------------------------------------------
-- New users land as an inactive Viewer. An Administrator then grants the real
-- role and activates the account, so creating a login is never by itself
-- enough to read the register.
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.staff_profiles (id, email, full_name, role, is_active)
  values (
    new.id,
    new.email,
    nullif(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), ''),
    'Viewer',
    false
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- Backfill for users created before the trigger existed.
insert into public.staff_profiles (id, email, role, is_active)
select u.id, u.email, 'Viewer', false
  from auth.users u
 where not exists (select 1 from public.staff_profiles p where p.id = u.id)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Promote the first Administrator  << EDIT THIS >>
-- ---------------------------------------------------------------------------
-- Create the user in the dashboard first, then replace the placeholder address
-- below with that user's email and run this block. The address below is a
-- placeholder and does not exist.
--
--   update public.staff_profiles
--      set role = 'Administrator', is_active = true
--    where email = 'first.administrator@example.invalid';
--
-- Uncomment, edit, run. Verify with:
--
--   select email, role, is_active from public.staff_profiles order by created_at;

-- ---------------------------------------------------------------------------
-- 3. Non-secret application settings
-- ---------------------------------------------------------------------------
insert into public.application_settings (key, value)
values
  ('register_page_size', '25'::jsonb),
  ('storage_bucket', '"statements"'::jsonb)
on conflict (key) do nothing;
