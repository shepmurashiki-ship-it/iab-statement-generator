# Privacy

How the iAB Statement of Results Generator handles learner information.

## Two modes

The tool behaves differently depending on whether a Supabase project is
connected. Both modes are covered below; check which one your deployment uses.

### Without Supabase (default)

Everything happens in the browser. The workbook is read locally, statements are
rendered locally and PDFs are saved straight to the operator's computer. No
learner information is transmitted anywhere. There is no backend, no database,
no account and no sign-in.

### With Supabase connected

Staff sign in, generated statements are stored, and a shared register records
who issued what. The sections below describe exactly what is and is not held.

## What is stored

| Stored | Where |
|---|---|
| The finished statement PDF | private `statements` Storage bucket |
| Learner name, identity number, course, intake | `learner_statements` |
| The marks printed on the statement | `learner_statements.statement_payload` |
| Filename, storage path, issue date, reprint count | `learner_statements` |
| Who issued, downloaded, reprinted or failed, and when | `statement_events` |
| Workbook file name, sheet name and row counts | `statement_import_batches` |

## What is never stored

- **The source workbook.** It is read in the browser and never uploaded. Only
  its file name and row counts are recorded.
- **The batch ZIP.** Individual PDFs are stored; the ZIP is a local download.
- **Learner addresses, contact details, dates of birth, gender** or any other
  workbook column that does not appear on the statement. `statement_payload`
  carries only what was printed.
- **Analytics, tracking, session recording** of any kind.
- **Application logs containing learner data.** Failures are recorded as an
  event against the statement, not as free-text dumps of learner records.

## Access

The register and the PDF bucket are **not public**. There is no anonymous read
policy on any table and no public object URL for any statement. Reading
anything requires an authenticated session belonging to an **active** staff
member, enforced by row-level security in the database rather than by the
interface.

| Role | Can see the register | Can issue | Can reprint | Can delete |
|---|---|---|---|---|
| Administrator | ✓ | ✓ | ✓ | ✓ |
| Statement Issuer | ✓ | ✓ | ✓ | — |
| Viewer | ✓ | — | ✓ | — |

Deactivating a staff member (`is_active = false`) revokes all of it at once.

Credentials: the browser only ever receives the Project URL and the publishable
key. The secret key, service-role key, database password, JWT secret and
`postgres://` connection strings are rejected by the app and must never be
entered. Passwords are held by Supabase Auth and are never stored by this
application.

## Retention and deletion

Statements are retained until an Administrator deletes them. Deleting a
register row does not automatically remove the stored PDF — remove the object
from the `statements` bucket as well. `statement_events` is append-only through
the application, so an audit trail cannot be edited to hide an action.

## Third-party requests

The application bundles its libraries (SheetJS, jsPDF, html2canvas, JSZip,
FileSaver, React and the Supabase client), so no CDN request is made at
runtime. Fonts may be requested from Google Fonts; those requests never contain
learner data. With Supabase connected the browser communicates only with your
own Supabase project.

## Responsibilities

The Insurance Academy of Botswana is the data controller. Supabase acts as a
processor for whatever the deployment stores. Choose a project region
appropriate to your obligations, keep the `statements` bucket private, review
`staff_profiles` regularly and deactivate staff who no longer need access.
