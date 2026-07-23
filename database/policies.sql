-- iAB Statement Generator — Row Level Security and Storage policies
-- Run after schema.sql, before seed.sql. Safe to re-run.
--
-- Role summary
--   Administrator     full read, issue, delete, manage staff
--   Statement Issuer  read register, issue statements, reprint
--   Viewer            read register, reprint (download an already-issued PDF)
--   inactive / anon   nothing
--
-- Every policy funnels through is_active_staff(), so deactivating a staff
-- member in staff_profiles revokes access everywhere at once.

-- ---------------------------------------------------------------------------
-- staff_profiles
-- ---------------------------------------------------------------------------
drop policy if exists staff_profiles_select on public.staff_profiles;
create policy staff_profiles_select on public.staff_profiles
  for select to authenticated
  using (id = auth.uid() or public.is_active_staff());

-- Self-service is limited to the display name. Role and is_active are
-- deliberately NOT updatable here — that is what makes the role record
-- authoritative. The WITH CHECK re-reads the stored row to block a user
-- promoting themselves in the same statement.
drop policy if exists staff_profiles_update_self on public.staff_profiles;
create policy staff_profiles_update_self on public.staff_profiles
  for update to authenticated
  using (id = auth.uid() and is_active)
  with check (
    id = auth.uid()
    and role = (select role from public.staff_profiles p where p.id = auth.uid())
    and is_active = (select is_active from public.staff_profiles p where p.id = auth.uid())
  );

drop policy if exists staff_profiles_admin_all on public.staff_profiles;
create policy staff_profiles_admin_all on public.staff_profiles
  for all to authenticated
  using (public.is_administrator())
  with check (public.is_administrator());

-- ---------------------------------------------------------------------------
-- statement_import_batches
-- ---------------------------------------------------------------------------
drop policy if exists batches_select on public.statement_import_batches;
create policy batches_select on public.statement_import_batches
  for select to authenticated
  using (public.is_active_staff());

drop policy if exists batches_insert on public.statement_import_batches;
create policy batches_insert on public.statement_import_batches
  for insert to authenticated
  with check (public.can_issue_statements() and created_by = auth.uid());

drop policy if exists batches_update on public.statement_import_batches;
create policy batches_update on public.statement_import_batches
  for update to authenticated
  using (public.can_issue_statements() and created_by = auth.uid())
  with check (public.can_issue_statements() and created_by = auth.uid());

drop policy if exists batches_delete on public.statement_import_batches;
create policy batches_delete on public.statement_import_batches
  for delete to authenticated
  using (public.is_administrator());

-- ---------------------------------------------------------------------------
-- learner_statements  (the shared register)
-- ---------------------------------------------------------------------------
-- Read is staff-wide and authenticated-only. There is deliberately no anon
-- policy: the register must never be publicly readable.
drop policy if exists statements_select on public.learner_statements;
create policy statements_select on public.learner_statements
  for select to authenticated
  using (public.is_active_staff());

drop policy if exists statements_insert on public.learner_statements;
create policy statements_insert on public.learner_statements
  for insert to authenticated
  with check (public.can_issue_statements() and issued_by = auth.uid());

-- Direct UPDATE is Administrator-only. Reprint counting for everyone else goes
-- through public.register_reprint(), which is SECURITY DEFINER and only ever
-- touches reprint_count / last_reprinted_at.
drop policy if exists statements_update_admin on public.learner_statements;
create policy statements_update_admin on public.learner_statements
  for update to authenticated
  using (public.is_administrator())
  with check (public.is_administrator());

drop policy if exists statements_delete_admin on public.learner_statements;
create policy statements_delete_admin on public.learner_statements
  for delete to authenticated
  using (public.is_administrator());

-- ---------------------------------------------------------------------------
-- statement_events  (append-only)
-- ---------------------------------------------------------------------------
drop policy if exists events_select on public.statement_events;
create policy events_select on public.statement_events
  for select to authenticated
  using (public.is_active_staff());

-- Any active staff member may record what they did (a Viewer downloads and
-- reprints too). actor_id is pinned to the caller so events cannot be forged
-- against another staff member.
drop policy if exists events_insert on public.statement_events;
create policy events_insert on public.statement_events
  for insert to authenticated
  with check (public.is_active_staff() and actor_id = auth.uid());

-- No UPDATE policy and no DELETE policy: the audit trail is append-only for
-- everyone, including Administrators, through the client API.

-- ---------------------------------------------------------------------------
-- application_settings
-- ---------------------------------------------------------------------------
drop policy if exists settings_select on public.application_settings;
create policy settings_select on public.application_settings
  for select to authenticated
  using (public.is_active_staff());

drop policy if exists settings_write on public.application_settings;
create policy settings_write on public.application_settings
  for all to authenticated
  using (public.is_administrator())
  with check (public.is_administrator());

-- ---------------------------------------------------------------------------
-- Storage — private bucket `statements`
-- ---------------------------------------------------------------------------
-- The bucket is created private (public = false). Reads therefore require a
-- signed URL minted for an authenticated, active staff member; there is no
-- public object URL for any learner statement.
insert into storage.buckets (id, name, public)
values ('statements', 'statements', false)
on conflict (id) do update set public = false;

drop policy if exists statements_objects_read on storage.objects;
create policy statements_objects_read on storage.objects
  for select to authenticated
  using (bucket_id = 'statements' and public.is_active_staff());

drop policy if exists statements_objects_insert on storage.objects;
create policy statements_objects_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'statements' and public.can_issue_statements());

-- Overwriting an issued statement is not part of any approved flow; an
-- Administrator deletes and re-issues instead.
drop policy if exists statements_objects_update on storage.objects;
create policy statements_objects_update on storage.objects
  for update to authenticated
  using (bucket_id = 'statements' and public.is_administrator())
  with check (bucket_id = 'statements' and public.is_administrator());

drop policy if exists statements_objects_delete on storage.objects;
create policy statements_objects_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'statements' and public.is_administrator());
