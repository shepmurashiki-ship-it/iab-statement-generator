-- iAB Statement Generator — schema
-- Run order: schema.sql -> policies.sql -> seed.sql
-- Safe to re-run: every object is created IF NOT EXISTS or replaced.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Roles
-- ---------------------------------------------------------------------------
-- Exactly three roles. Stored here rather than in auth.users.raw_user_meta_data
-- because user metadata is writable by the user it belongs to — a learner-facing
-- privilege escalation if it ever gated access.
do $$
begin
  if not exists (select 1 from pg_type where typname = 'staff_role') then
    create type public.staff_role as enum ('Administrator', 'Statement Issuer', 'Viewer');
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- staff_profiles — one row per authenticated staff member
-- ---------------------------------------------------------------------------
create table if not exists public.staff_profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  email         text not null unique,
  full_name     text,
  role          public.staff_role not null default 'Viewer',
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

comment on table public.staff_profiles is
  'Authoritative staff role record. Never derived from user metadata.';

-- ---------------------------------------------------------------------------
-- statement_import_batches — one row per workbook processing run
-- ---------------------------------------------------------------------------
-- The workbook itself is never stored. Only counts and the file name are kept,
-- so a batch is auditable without holding learner data outside the statements.
create table if not exists public.statement_import_batches (
  id                uuid primary key default gen_random_uuid(),
  source_file_name  text,
  source_sheet_name text,
  intake            text,
  total_rows        integer not null default 0,
  succeeded_count   integer not null default 0,
  failed_count      integer not null default 0,
  status            text not null default 'in_progress'
                      check (status in ('in_progress', 'complete', 'cancelled', 'failed')),
  created_by        uuid not null references public.staff_profiles (id),
  created_at        timestamptz not null default now(),
  completed_at      timestamptz
);

-- ---------------------------------------------------------------------------
-- learner_statements — the register
-- ---------------------------------------------------------------------------
-- storage_path points into the PRIVATE `statements` bucket. statement_payload
-- holds the marks actually printed, so a reprint never needs the workbook.
create table if not exists public.learner_statements (
  id                  uuid primary key default gen_random_uuid(),
  batch_id            uuid references public.statement_import_batches (id) on delete set null,
  learner_name        text not null,
  identity_number     text not null,
  identity_type       text not null default 'omang' check (identity_type in ('omang', 'passport')),
  course_code         text not null check (course_code in ('LTI', 'STI', 'HCBA', 'WMT')),
  course_name         text not null,
  intake              text not null,
  formative_mark      numeric(5, 2),
  exam_mark           numeric(5, 2),
  resit_mark          numeric(5, 2),
  overall_mark        numeric(5, 2),
  overall_result      text check (overall_result in ('C', 'NYC')),
  statement_date      text,
  file_name           text not null,
  storage_path        text not null unique,
  statement_payload   jsonb not null,
  reprint_count       integer not null default 0,
  issued_by           uuid not null references public.staff_profiles (id),
  issued_at           timestamptz not null default now(),
  last_reprinted_at   timestamptz
);

-- Duplicate prevention: one statement per learner, per course, per intake.
-- Case- and whitespace-insensitive on the identity number so "123456789" and
-- " 123456789 " collide as they should.
create unique index if not exists learner_statements_identity_uniq
  on public.learner_statements (
    lower(btrim(identity_number)), course_code, lower(btrim(intake))
  );

create index if not exists learner_statements_issued_at_idx
  on public.learner_statements (issued_at desc);
create index if not exists learner_statements_name_idx
  on public.learner_statements (lower(learner_name));
create index if not exists learner_statements_batch_idx
  on public.learner_statements (batch_id);

-- ---------------------------------------------------------------------------
-- statement_events — append-only audit trail
-- ---------------------------------------------------------------------------
create table if not exists public.statement_events (
  id            uuid primary key default gen_random_uuid(),
  statement_id  uuid references public.learner_statements (id) on delete cascade,
  batch_id      uuid references public.statement_import_batches (id) on delete set null,
  event_type    text not null
                  check (event_type in ('issue', 'download', 'reprint', 'failure')),
  detail        text,
  actor_id      uuid references public.staff_profiles (id),
  created_at    timestamptz not null default now()
);

create index if not exists statement_events_statement_idx
  on public.statement_events (statement_id, created_at desc);

-- ---------------------------------------------------------------------------
-- application_settings — shared, non-secret configuration
-- ---------------------------------------------------------------------------
-- Never holds keys or credentials; the client only ever receives the project
-- URL and publishable key, which the operator enters in the browser.
create table if not exists public.application_settings (
  key         text primary key,
  value       jsonb not null,
  updated_by  uuid references public.staff_profiles (id),
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Helper functions (SECURITY DEFINER so policies can read staff_profiles
-- without recursing through its own RLS policies)
-- ---------------------------------------------------------------------------
create or replace function public.current_staff_role()
returns public.staff_role
language sql
stable
security definer
set search_path = public
as $$
  select role from public.staff_profiles
   where id = auth.uid() and is_active
$$;

create or replace function public.is_active_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.staff_profiles where id = auth.uid() and is_active
  )
$$;

create or replace function public.can_issue_statements()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.staff_profiles
     where id = auth.uid() and is_active
       and role in ('Administrator', 'Statement Issuer')
  )
$$;

create or replace function public.is_administrator()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.staff_profiles
     where id = auth.uid() and is_active and role = 'Administrator'
  )
$$;

-- Reprint counter. Runs as definer so a Viewer can record that they reprinted
-- a statement without being granted a general UPDATE on the register.
create or replace function public.register_reprint(p_statement_id uuid)
returns public.learner_statements
language plpgsql
security definer
set search_path = public
as $$
declare
  updated public.learner_statements;
begin
  if not public.is_active_staff() then
    raise exception 'not an active staff member';
  end if;

  update public.learner_statements
     set reprint_count = reprint_count + 1,
         last_reprinted_at = now()
   where id = p_statement_id
  returning * into updated;

  if updated.id is null then
    raise exception 'statement not found';
  end if;

  insert into public.statement_events (statement_id, event_type, detail, actor_id)
  values (p_statement_id, 'reprint',
          'Reprinted stored PDF (count ' || updated.reprint_count || ')', auth.uid());

  return updated;
end $$;

-- Keep updated_at honest on staff_profiles.
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists staff_profiles_touch on public.staff_profiles;
create trigger staff_profiles_touch
  before update on public.staff_profiles
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Row Level Security — enabled on every protected table.
-- Policies live in policies.sql; enabling here means a partial run fails
-- closed (no policies = no access) rather than open.
-- ---------------------------------------------------------------------------
alter table public.staff_profiles           enable row level security;
alter table public.statement_import_batches enable row level security;
alter table public.learner_statements       enable row level security;
alter table public.statement_events         enable row level security;
alter table public.application_settings     enable row level security;

alter table public.staff_profiles           force row level security;
alter table public.statement_import_batches force row level security;
alter table public.learner_statements       force row level security;
alter table public.statement_events         force row level security;
alter table public.application_settings     force row level security;
