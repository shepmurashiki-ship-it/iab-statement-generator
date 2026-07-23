# Database setup

Run these in the Supabase SQL editor **in this order**. Each file is safe to
re-run.

| Order | File | What it creates |
|---|---|---|
| 1 | `schema.sql` | `staff_role` enum, the five tables, indexes, helper functions, RLS **enabled and forced** |
| 2 | `policies.sql` | RLS policies for all five tables, the private `statements` bucket and its four storage policies |
| 3 | `seed.sql` | the `auth.users` → `staff_profiles` trigger and non-secret settings |

`schema.sql` enables RLS *before* any policy exists, so a partial run fails
closed — no policies means no access, rather than an open table.

## Tables

| Table | Holds | Notes |
|---|---|---|
| `staff_profiles` | one row per staff login | the authoritative role record |
| `statement_import_batches` | one row per workbook run | counts and file name only — **the workbook is never stored** |
| `learner_statements` | the register | marks, filename, private storage path, `statement_payload` |
| `statement_events` | audit trail | `issue`, `download`, `reprint`, `failure` — append-only |
| `application_settings` | shared non-secret config | never holds keys or credentials |

## Roles

Exactly three, as the `staff_role` enum:

| Role | Register | Issue | Reprint | Delete | Manage staff |
|---|---|---|---|---|---|
| Administrator | ✓ | ✓ | ✓ | ✓ | ✓ |
| Statement Issuer | ✓ | ✓ | ✓ | — | — |
| Viewer | ✓ | — | ✓ | — | — |

Roles live in `staff_profiles`, **not** in `auth.users.raw_user_meta_data`.
User metadata is writable by the user it belongs to, so gating on it would let
any account promote itself. Every policy routes through `is_active_staff()`,
which means setting `is_active = false` revokes access everywhere at once.

`register_reprint()` is `SECURITY DEFINER` so a Viewer can increment
`reprint_count` without being granted a general `UPDATE` on the register. It
only ever touches `reprint_count` and `last_reprinted_at`, and writes the
matching `reprint` event.

## Duplicate prevention

```sql
create unique index learner_statements_identity_uniq
  on learner_statements (lower(btrim(identity_number)), course_code, lower(btrim(intake)));
```

One statement per learner, per course, per intake — case- and
whitespace-insensitive, so `"123456789"` and `" 123456789 "` collide as they
should. The app checks before generating and offers **View existing**,
**Reprint existing** or **Cancel**; the index is the backstop if two operators
act at once.

## Storage

`policies.sql` creates the bucket with `public = false` and re-asserts that on
every run. There is no public object URL for any learner statement — reads
require a signed URL minted for an authenticated, active staff member.

| Action | Who |
|---|---|
| upload | Administrator, Statement Issuer |
| read | any active staff |
| update | Administrator |
| delete | Administrator |

## First Administrator

Accounts are created in the dashboard (**Authentication → Users → Add user**) —
the only place a password is ever set. `seed.sql` contains no accounts and no
passwords.

New users land as an **inactive Viewer**, so creating a login is not by itself
enough to read the register. Promote the first one by editing and running the
block near the end of `seed.sql`:

```sql
update public.staff_profiles
   set role = 'Administrator', is_active = true
 where email = 'the.address.you.created@example.com';
```

Verify:

```sql
select email, role, is_active from public.staff_profiles order by created_at;
```

## Verifying RLS

```sql
select tablename, rowsecurity
  from pg_tables
 where schemaname = 'public'
   and tablename in ('staff_profiles','statement_import_batches',
                     'learner_statements','statement_events','application_settings');
```

All five must show `rowsecurity = true`. Then confirm the bucket:

```sql
select id, public from storage.buckets where id = 'statements';  -- public must be false
```
