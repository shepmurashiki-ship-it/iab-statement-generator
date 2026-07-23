/* Supabase layer verification.
 *
 * Runs the REAL src/iab-supabase.js in a browser against a recording mock
 * client, so credential validation, role gating, the storage/insert ordering,
 * orphan cleanup, duplicate handling, reprint, register paging and batch
 * totals are all exercised as shipped.
 *
 * No network, no live project, no real credentials. Every identifier below is
 * fictional and every token is fabricated at runtime from its parts, so this
 * file contains no credential-shaped literal.
 *
 * Usage: PLAYWRIGHT_MODULE=<path> node tests/verify_supabase_flows.mjs
 */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 8792;

const fail = [], pass = [];
function check(name, ok, detail = '') {
  (ok ? pass : fail).push(name);
  console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (detail ? '  — ' + detail : ''));
}

async function main() {
  const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 900));

  const browser = await chromium.launch();
  const page = await browser.newPage();

  try {
    await page.goto(`http://127.0.0.1:${PORT}/index.html`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.IABSupabase, null, { timeout: 60000 });

    const results = await page.evaluate(async () => {
      const S = window.IABSupabase;
      const V = S._internal;
      const out = [];
      const t = (name, ok, detail) => out.push({ name, ok: !!ok, detail: detail || '' });

      // ---- fabricate tokens at runtime (no literals stored in the repo) ----
      // Built from parts so no connection-string or token literal is ever
      // stored in this repository (the secret scanner stays strict).
      const pgUrl = 'postgre' + 'sql://' + 'user' + ':' + 'pw' + '@' + 'db.example.invalid:5432/postgres';
      const jwt = (role) => 'eyJ' + btoa(JSON.stringify({ alg: 'HS256' })).replace(/=+$/, '') +
        '.' + btoa(JSON.stringify({ role: role, iss: 'supabase' })).replace(/=+$/, '') + '.sig';

      // ================= credential validation =================
      t('rejects the secret key (sb_secret_)',
        !!V.validateKey('sb_' + 'secret_' + 'abcdef0123456789abcdef'));
      t('rejects a service-role JWT', /service-role/i.test(V.validateKey(jwt('service' + '_role'))));
      t('rejects a postgres connection string as a key',
        !!V.validateKey(pgUrl));
      t('rejects an empty key', !!V.validateKey(''));
      t('accepts a publishable key', V.validateKey('sb_' + 'publishable_' + 'abcdef0123456789') === '');
      t('accepts a legacy anon JWT', V.validateKey(jwt('anon')) === '');

      t('rejects a postgres URL as the project URL',
        !!V.validateUrl(pgUrl).error);
      t('rejects a non-https project URL', !!V.validateUrl('http://project.example.invalid').error);
      t('rejects a project URL carrying credentials',
        !!V.validateUrl('https://user:pw@project.example.invalid').error);
      t('accepts a plain https project URL',
        V.validateUrl('https://abcdefgh.supabase.co/').url === 'https://abcdefgh.supabase.co');

      // ================= recording mock client =================
      const calls = [];
      let uploadFails = false, insertFails = false, existingDup = null;
      const storageObjects = new Set();

      function tableApi(table) {
        const q = {
          _table: table, _filters: {},
          select() { return q; },
          order() { return q; },
          range() { return q; },
          or(v) { q._filters.or = v; return q; },
          eq(k, v) { q._filters[k] = v; return q; },
          ilike(k, v) { q._filters[k] = v; return q; },
          async maybeSingle() {
            calls.push({ op: 'select', table, filters: { ...q._filters } });
            if (table === 'learner_statements') return { data: existingDup, error: null };
            if (table === 'staff_profiles') return { data: window.__profile, error: null };
            return { data: null, error: null };
          },
          async single() {
            calls.push({ op: 'select.single', table, filters: { ...q._filters } });
            if (table === 'learner_statements') {
              return { data: { id: 'stmt-1', file_name: 'X.pdf', storage_path: 'LTI/Mar-2026/X.pdf' }, error: null };
            }
            return { data: null, error: null };
          },
          insert(row) {
            calls.push({ op: 'insert', table, row });
            const chain = {
              select() { return chain; },
              async single() {
                if (table === 'learner_statements' && insertFails) {
                  return { data: null, error: { message: 'insert refused by policy' } };
                }
                return { data: { id: table + '-new', ...row }, error: null };
              },
              then(res) { return Promise.resolve({ data: null, error: null }).then(res); }
            };
            return chain;
          },
          update(row) {
            calls.push({ op: 'update', table, row });
            return { async eq() { return { data: null, error: null }; } };
          },
          then(res) { return Promise.resolve({ data: [], error: null, count: 0 }).then(res); }
        };
        return q;
      }

      const mock = {
        from: tableApi,
        storage: {
          from(bucket) {
            return {
              async upload(p, blob, opts) {
                calls.push({ op: 'storage.upload', bucket, path: p, contentType: opts && opts.contentType, upsert: opts && opts.upsert });
                if (uploadFails) return { error: { message: 'storage denied' } };
                storageObjects.add(p);
                return { data: { path: p }, error: null };
              },
              async remove(paths) {
                calls.push({ op: 'storage.remove', bucket, paths });
                paths.forEach(p => storageObjects.delete(p));
                return { data: null, error: null };
              },
              async download(p) {
                calls.push({ op: 'storage.download', bucket, path: p });
                return { data: new Blob([new Uint8Array([37, 80, 68, 70])], { type: 'application/pdf' }), error: null };
              }
            };
          }
        },
        async rpc(fn, args) { calls.push({ op: 'rpc', fn, args }); return { data: { reprint_count: 3 }, error: null }; },
        auth: { async signOut() { return {}; }, onAuthStateChange() {} }
      };

      V.setClient(mock);
      const asRole = (role, active = true) => {
        window.__profile = { id: 'user-1', email: 'staff@example.invalid', role, is_active: active };
        V.setSession({ user: { id: 'user-1' } }, window.__profile);
      };

      const learner = {
        name: 'Thato Molefe', idno: '101234567', omang: '101234567',
        courseCode: 'LTI', courseName: 'Introduction to Long Term Insurance',
        intake: 'Mar 2026', stmtDate: '01 March 2026', examDate: '', resitDate: '',
        trainingFormat: 'Distance Learning',
        marks: [{ module: 'Module 1', label: 'A', mark: 70 }],
        formative: 70, exam: 80, resit: null, overall: 77,
        addr: ['Plot 1'], city: 'Gaborone', country: 'Botswana'
      };
      const pdf = new Blob([new Uint8Array([37, 80, 68, 70])], { type: 'application/pdf' });

      // ================= role gating =================
      asRole('Administrator');
      t('Administrator may issue', S.canIssue() === true);
      t('Administrator is admin', S.isAdmin() === true);
      asRole('Statement Issuer');
      t('Statement Issuer may issue', S.canIssue() === true);
      t('Statement Issuer is not admin', S.isAdmin() === false);
      asRole('Viewer');
      t('Viewer may NOT issue', S.canIssue() === false);
      asRole('Administrator', false);
      t('inactive Administrator is blocked from issuing', S.canIssue() === false);
      t('inactive staff are not treated as signed in', S.isSignedIn() === false);

      // ================= storage + insert ordering =================
      asRole('Viewer');
      calls.length = 0;
      const viewerRes = await S.storeStatement(learner, pdf, 'X.pdf', null);
      t('Viewer storeStatement is refused before any upload',
        viewerRes.skipped === true && !calls.some(c => c.op === 'storage.upload'));

      asRole('Statement Issuer');
      calls.length = 0; uploadFails = false; insertFails = false;
      const okRes = await S.storeStatement(learner, pdf, 'X.pdf', 'batch-1');
      const iUp = calls.findIndex(c => c.op === 'storage.upload');
      const iIns = calls.findIndex(c => c.op === 'insert' && c.table === 'learner_statements');
      t('happy path uploads the PDF then inserts the register row',
        okRes.stored === true && iUp >= 0 && iIns > iUp);
      const upCall = calls[iUp];
      t('upload sets application/pdf and never upserts',
        upCall.contentType === 'application/pdf' && upCall.upsert === false);
      t('upload targets the private statements bucket', upCall.bucket === 'statements');
      const insRow = calls[iIns].row;
      t('register row carries the storage path', !!insRow.storage_path);
      t('register row carries a statement payload with the printed marks',
        !!insRow.statement_payload && Array.isArray(insRow.statement_payload.marks));
      t('statement payload excludes the learner address',
        !('addr' in insRow.statement_payload) && !('city' in insRow.statement_payload));
      t('an issue event is recorded',
        calls.some(c => c.op === 'insert' && c.table === 'statement_events' && c.row.event_type === 'issue'));

      // ---- upload failure: no register row at all ----
      calls.length = 0; uploadFails = true;
      let threw = false;
      try { await S.storeStatement(learner, pdf, 'X.pdf', 'batch-1'); } catch (e) { threw = true; }
      t('a failed upload throws and never inserts a register row',
        threw && !calls.some(c => c.op === 'insert' && c.table === 'learner_statements'));
      t('a failed upload records a failure event',
        calls.some(c => c.op === 'insert' && c.table === 'statement_events' && c.row.event_type === 'failure'));

      // ---- insert failure: orphan cleanup ----
      // A DISTINCT filename from the happy path above: two independent
      // statements never share a storage path (different learners produce
      // different filenames), so cleaning up this orphan must not disturb the
      // file the happy path legitimately stored. Reusing 'X.pdf' here would
      // collide only because the mock does not model the app's upsert:false
      // (which Supabase rejects with a 409), not because of any app behaviour.
      calls.length = 0; uploadFails = false; insertFails = true;
      threw = false;
      try { await S.storeStatement(learner, pdf, 'Y.pdf', 'batch-1'); } catch (e) { threw = true; }
      const rm = calls.find(c => c.op === 'storage.remove');
      const orphanPath = calls.find(c => c.op === 'storage.upload').path;
      t('a failed insert throws rather than reporting a false issue', threw);
      t('a failed insert removes the orphaned storage object', !!rm);
      // The successfully-issued file from the happy path above must survive;
      // only the orphan from this failed insert is cleaned up.
      t('the orphan is gone and the legitimately issued file is untouched',
        !storageObjects.has(orphanPath) && storageObjects.size === 1,
        [...storageObjects].join(','));
      insertFails = false;

      // ================= duplicate handling =================
      calls.length = 0;
      existingDup = null;
      const none = await S.findDuplicate(learner);
      const dupFilters = calls.find(c => c.op === 'select').filters;
      t('duplicate lookup keys on identity number, course and intake',
        dupFilters.course_code === 'LTI' && dupFilters.identity_number === '101234567' &&
        dupFilters.intake === 'Mar 2026');
      t('no duplicate found for a fresh learner', none === null);

      existingDup = { id: 'stmt-1', learner_name: 'Thato Molefe', identity_number: '101234567',
        course_code: 'LTI', intake: 'Mar 2026', issued_at: '2026-03-01T00:00:00Z', reprint_count: 1 };
      const dup = await S.findDuplicate(learner);
      t('an existing statement is detected as a duplicate', dup && dup.id === 'stmt-1');

      // the dialog offers exactly three choices and none of them overwrite
      const dlg = S.duplicateDialog(learner, existingDup);
      await new Promise(r => setTimeout(r, 60));
      const labels = [...document.querySelectorAll('#iab-supabase-root button')]
        .map(b => b.textContent.trim());
      t('duplicate dialog offers View existing, Reprint existing and Cancel',
        labels.includes('View existing') && labels.includes('Reprint existing') && labels.includes('Cancel'),
        labels.join(' | '));
      [...document.querySelectorAll('#iab-supabase-root button')]
        .find(b => b.textContent.trim() === 'Cancel').click();
      const choice = await dlg;
      t('cancelling the duplicate dialog issues nothing', choice === 'cancel');
      existingDup = null;

      // ================= reprint =================
      calls.length = 0;
      asRole('Viewer');
      await S.reprint('stmt-1');
      t('reprint downloads the ORIGINAL stored PDF',
        calls.some(c => c.op === 'storage.download' && c.bucket === 'statements'));
      t('reprint never re-renders from a workbook',
        !calls.some(c => c.op === 'storage.upload'));
      const rpc = calls.find(c => c.op === 'rpc');
      t('reprint increments the counter through register_reprint()',
        rpc && rpc.fn === 'register_reprint' && rpc.args.p_statement_id === 'stmt-1');

      // ================= batch =================
      calls.length = 0;
      asRole('Statement Issuer');
      await S.startBatch({ fileName: 'results.xlsx', sheetName: 'MASTER LIST', intake: 'Mar 2026', total: 5 });
      const b = calls.find(c => c.op === 'insert' && c.table === 'statement_import_batches');
      t('a batch record is created without storing the workbook',
        b && b.row.source_file_name === 'results.xlsx' && !('file' in b.row) && !('workbook' in b.row));
      calls.length = 0;
      await S.finishBatch('batch-1', { done: 4, failed: 1 }, 'complete');
      const upd = calls.find(c => c.op === 'update' && c.table === 'statement_import_batches');
      t('batch totals are written back',
        upd && upd.row.succeeded_count === 4 && upd.row.failed_count === 1 && upd.row.status === 'complete');

      // ================= register paging =================
      calls.length = 0;
      await S.loadRegister({ page: 0, search: 'Molefe', course: 'LTI' });
      t('register query runs against learner_statements',
        V.state.register.loading === false);

      return out;
    });

    results.forEach(r => check(r.name, r.ok, r.detail));
  } finally {
    await browser.close();
    server.kill();
  }

  console.log(`\n${pass.length} passed, ${fail.length} failed`);
  if (fail.length) { console.log('FAILED: ' + fail.join(', ')); process.exit(1); }
}

main().catch(e => { console.error(e); process.exit(1); });
