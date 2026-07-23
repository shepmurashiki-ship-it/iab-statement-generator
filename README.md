# iAB Statement of Results Generator

Browser-based tool for Insurance Academy of Botswana administrators: upload an intake results workbook (Excel/CSV) and generate one A4 portrait PDF Statement of Results per learner — individually or as a batch ZIP.

**Live app:** enable GitHub Pages on this repository (Settings → Pages → Deploy from branch → `main` → `/ (root)`), then share the URL it gives you.
Current deployment: <https://shepmurashiki-ship-it.github.io/iab-statement-generator/>

## Usage

1. **Upload** the results workbook (.xlsx preferred; .xls/.csv accepted)
2. **Course & mapping** — confirm auto-detected column mappings (saved per workbook layout)
3. **Validate** — errors block affected learners only; CSV report available
4. **Preview** — page through fitted A4 statements
5. **Generate** — single PDF or batch ZIP (`{Intake} - {Code} - {Name} - {Omang/Passport}.pdf`)

Central settings (contact details, accreditation wording, weightings, pass marks, logo) live in the in-app Settings panel and persist in the browser.

## Supported programmes

- Introduction to Long Term Insurance (LTI)
- Introduction to Short Term Insurance: Personal Lines (STI)
- Introduction to Healthcare & Healthcare Benefits Administration (HCBA)
- Introduction to Wealth Management (WMT)

---

# Supabase integration

Supabase is **optional**. With no project configured the generator behaves
exactly as before: workbook in, PDFs out, nothing leaves the browser. Once a
project is connected it adds staff sign-in, a shared statement register,
private PDF storage and an audit trail.

## Setup, in order

### 1. Create the project

Create a Supabase project. Note the **Project URL** and the **publishable
(anon) key** from *Project Settings → API*.

### 2. Run the SQL

In the SQL editor, in this order — see [`database/README.md`](database/README.md):

1. `database/schema.sql`
2. `database/policies.sql`
3. `database/seed.sql`

### 3. Confirm the private bucket

`policies.sql` creates the Storage bucket `statements` with **Public = off** and
re-asserts that on every run. Check *Storage → statements* and confirm it is
**not** public. There must never be a public URL for a learner statement.

```sql
select id, public from storage.buckets where id = 'statements';  -- public = false
```

### 4. Create the first Administrator

*Authentication → Users → Add user*. This is the **only** place a password is
ever set — there are no accounts, passwords or demo users in this repository.

New users land as an **inactive Viewer**. Promote the first one by editing and
running the marked block in `database/seed.sql`.

### 5. Redirect URLs

Under *Authentication → URL Configuration*:

- **Site URL:** `https://shepmurashiki-ship-it.github.io/iab-statement-generator/`
- **Redirect URLs:** add the same URL, plus `http://127.0.0.1:8000/` if you test locally.

Sign-in is email and password only, so no OAuth callback is involved; these
values matter for password-recovery links.

### 6. Connect the app

Open the app. Before the login screen it asks for the **Project URL** and the
**publishable key** — and nothing else.

> **Never enter the secret key (`sb_secret_…`), the service-role key, your
> database password, a JWT secret or a `postgres://` connection string.** The
> app rejects all of them by shape. A service-role key bypasses every row-level
> security policy; in a browser it is equivalent to publishing your database.

## Roles

| Role | Register | Issue statements | Reprint | Delete | Manage staff |
|---|---|---|---|---|---|
| Administrator | ✓ | ✓ | ✓ | ✓ | ✓ |
| Statement Issuer | ✓ | ✓ | ✓ | — | — |
| Viewer | ✓ | — | ✓ | — | — |

Roles are stored in `staff_profiles`, never in editable user metadata. Setting
`is_active = false` blocks the account everywhere immediately.

## What gets stored

When a statement is generated successfully:

1. the finished **PDF only** is uploaded to the private `statements` bucket;
2. a register row is inserted with the learner's name, identity number, course,
   intake, marks, filename and storage path, plus a `statement_payload` holding
   exactly what was printed;
3. an `issue` event is recorded.

**The source workbook is never uploaded.** Neither is the batch ZIP. If the
upload fails, nothing is inserted. If the insert fails, the uploaded file is
deleted again — so there is never a register row for a statement that was not
issued, and never an orphaned file no row points at.

## Register and reprints

The register is shared, paginated and searchable by learner name, identity
number or intake, and filterable by programme. **Reprint** downloads the
original stored PDF — no workbook, no regeneration — then increments
`reprint_count` and records a `reprint` event.

If a learner already has a statement for the same **identity number + course +
intake**, the app offers **View existing**, **Reprint existing** or **Cancel**.
Nothing is ever silently overwritten. In batch mode already-issued learners are
skipped and reported in the summary; the rest of the batch continues, and the
local ZIP is still produced.

## Development

The deployed `index.html` is a compiled single-file bundle. Sources live in
`src/`, and `tools/bundle.py` re-emits the bundle **byte-exactly**:

```bash
python3 tools/bundle.py extract   # bundle  -> src/
python3 tools/bundle.py build     # src/    -> index.html
python3 tools/bundle.py check     # is index.html in step with src/?
```

### Tests

```bash
./tests/run_all.sh
```

Requires Python 3 and Node with Playwright. If Playwright is not installed
here, point at an existing copy:

```bash
PLAYWRIGHT_MODULE=/path/to/node_modules/playwright ./tests/run_all.sh
```

The suite proves the bundle round-trips byte-for-byte, generates real PDFs for
all four programmes plus the blank-module, zero-mark and Column AT
reassessment cases, and checks each is exactly one A4 portrait page with no
overflow. It uses fictional learner data only.

## Deployment

Static site, no build step at deploy time. Push `index.html`, `.nojekyll` and
`database/` to `main`; GitHub Pages serves from the repository root. All asset
references are relative so the site works from the `/iab-statement-generator/`
subpath. `.nojekyll` must stay — without it Pages would drop files beginning
with an underscore.

## Accreditation

BQA ETP No.: ETP0198 · TVET No.: TVET 000700 · HRDC ACCREDITED

See [PRIVACY.md](PRIVACY.md) for how learner data is handled.

© Insurance Academy of Botswana. Study. Learn. Earn.
