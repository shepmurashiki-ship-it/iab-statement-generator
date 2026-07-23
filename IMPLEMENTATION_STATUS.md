# Implementation status — Supabase integration

Last updated: 2026-07-23. **Status: implemented and verified locally. Not committed, not pushed, no live Supabase project touched.**

## Context (do not re-derive)

The repository contains **no conventional source tree** — every commit holds
only `index.html`, `README.md`, `.nojekyll`.

`index.html` (2.7 MB) is a **compiled single-file bundle**: a loader that
decodes a `__bundler/manifest` (uuid → gzip+base64) into blob URLs and
substitutes those uuids inside a JSON-encoded `__bundler/template`. It embeds
SheetJS, jsPDF 2.5.1, html2canvas 1.4.1, JSZip 3.10.1, React 18 and FileSaver,
plus the application itself — a 916-line `class Component extends DCLogic`
inside a `<script type="text/x-dc">` block driven by a `data-dc-*` template.

Four findings worth keeping:

- The dc runtime evaluates the app source with `new Function(...)`, so
  `Component` is **not** a global — it is reachable only through the runtime
  registry. That is why integration is done in `src/app.jsx` rather than by
  patching a prototype at runtime.
- The publisher's template encoding is `json.dumps(ensure_ascii=False)` with
  **only** the `/` of a closing tag escaped (`</` → `</`); the manifest
  uses compact separators. `tools/bundle.py` reproduces both exactly.
- Script tags injected **after** `</x-dc>` never execute. Vendored libraries
  must go inside `<helmet>`, which the runtime hoists into `<head>`.
- At runtime the loader rewrites bundled-resource uuids to `blob:` URLs inside
  the app source itself. Referencing a uuid from `src/app.jsx` therefore works,
  and is how the statement logo is resolved.

## Architecture

- `src/app.jsx` — the real application source, edited directly with surgical
  hooks (**+56 / −3 lines** against the original). `buildStatementHTML`, the
  four fit presets, `renderPdfBlob`'s html2canvas capture geometry, the jsPDF
  page setup and `fileNameFor` are **untouched**.
- `src/iab-supabase.js` — everything Supabase: setup gate, auth, roles,
  storage, register, duplicates, reprint, events. Mounts its own DOM overlay
  rather than touching the `x-dc` template DSL.
- `src/vendor/supabase-js.min.js` — v2.58.0 UMD, vendored into the bundle so
  there is no CDN call at runtime.
- `tools/bundle.py` — `extract` / `build` / `check`, byte-exact.

With no project configured every hook is a no-op and the generator behaves
exactly as before.

## Completed

- [x] Graphify invoked first; `.graphifyignore` written; graph rebuilt after the
      structural change — **531 nodes / 1261 edges / 24 communities** (it was 6
      nodes when the repo was a single compiled file).
- [x] `tools/bundle.py` + `tests/test_bundle_roundtrip.py` — byte-exact rebuild
      from unmodified sources.
- [x] `database/schema.sql`, `policies.sql`, `seed.sql`, `README.md` — 5 tables,
      `staff_role` enum, RLS enabled **and forced** on all five, duplicate
      unique index, helper functions, `register_reprint()`.
- [x] Auth: email/password, three roles in `staff_profiles`, session restore,
      sign-out, inactive-user blocking, role-based UI.
- [x] Setup gate accepting only Project URL + publishable key; rejects
      `sb_secret_`, service-role JWTs, `postgres://` strings and credentialled
      URLs. No demo users, no hard-coded passwords.
- [x] Private `statements` bucket + 4 storage policies.
- [x] Upload-then-insert ordering, orphan cleanup on insert failure, no false
      issued record on any failure, event recording.
- [x] Paginated register with search + programme filter.
- [x] Duplicate prevention (identity + course + intake) with the three-way
      dialog; DB unique index as backstop.
- [x] Reprint from the stored PDF, `register_reprint()` counter + event.
- [x] Batch: per-statement storage, skips already-issued, continues past
      isolated failures, keeps the local ZIP, writes a summary.
- [x] `README.md`, `PRIVACY.md`, `database/README.md`.
- [x] **Fixed a pre-existing live defect:** the statement masthead referenced
      `assets/iab-mark-navy.png`, which does not exist in this repository and
      returns HTTP 404 on the deployed site — every statement rendered with a
      missing logo unless one had been uploaded in Settings. It now resolves to
      the mark already bundled in the manifest. The Settings logo preview had
      the same broken reference and was fixed with it. **This changes rendered
      output and should be confirmed by the owner.**

## Test results (all green)

```
════ bundle round-trip (byte-exactness) ════   exit=0
════ index.html is in step with src/ ════      exit=0
════ secret + deployment scan ════             exit=0
════ statement output (real PDFs) ════         34 passed, 0 failed   exit=0
════ supabase flows + role permissions ════    41 passed, 0 failed   exit=0
ALL SUITES PASSED
```

```bash
PLAYWRIGHT_MODULE=/path/to/node_modules/playwright ./tests/run_all.sh
```

`tests/verify_pdfs.mjs` evaluates the application source read from the **live
DOM**, not from `src/app.jsx` on disk, so bundled-resource URLs are already
resolved — it exercises exactly what ships. It covers all four courses plus the
blank-module, zero-mark and Column AT reassessment cases. Five representative
PDFs land in `verification-out/`, each confirmed by `pdfinfo` as `Pages: 1`,
`595.28 x 841.89 pts (A4)`, with zero overflowing elements.

`tests/verify_supabase_flows.mjs` runs the real `src/iab-supabase.js` against a
recording mock client: credential validation, role gating, storage/insert
ordering, orphan cleanup, duplicates, reprint, batch totals and register paging.

## Known limitations

- **Not covered by an automated test:** the live sign-in round trip, session
  restore from a stored token, and the password-recovery redirect — all need a
  real Supabase project. Role gating, inactive blocking and the profile-refusal
  paths *are* covered, against a mock.
- The RLS and storage policies have **not** been executed against a live
  Postgres. They are reviewed SQL, not test-run SQL. Verify with the queries in
  `database/README.md` after running them.
- `applyRoleGating()` matches generate/download buttons by their visible text.
  It is a UI convenience; real enforcement is RLS plus the `canIssue()` check
  inside `storeStatement`. If button wording changes, update that matcher.
- Playwright is not a dependency of this repo; the suite borrows an existing
  install via `PLAYWRIGHT_MODULE`.

## Manual steps — Supabase

1. Create the Supabase project.
2. SQL editor, in order: `schema.sql`, `policies.sql`, `seed.sql`.
3. Confirm Storage → `statements` shows **Public = off**.
4. Authentication → Users → Add user. This is the only place a password is set.
5. Edit and run the promote block in `seed.sql` for that user (new users land as
   an inactive Viewer).
6. Authentication → URL Configuration → set Site URL and Redirect URLs to
   `https://shepmurashiki-ship-it.github.io/iab-statement-generator/`.
7. In the app's setup screen paste the **Project URL** and **publishable key**
   only.

## Manual steps — GitHub

Nothing has been committed, pushed or deployed; all of this is the owner's call.

1. Review the diff, in particular the logo change to the rendered statement.
2. Commit and push to `main`.
3. Settings → Pages → Deploy from branch → `main` → `/ (root)`.
4. Keep `.nojekyll` — without it Pages drops files beginning with an underscore.
5. `graphify-out/` and `verification-out/` are gitignored build artefacts and
   should stay untracked.
