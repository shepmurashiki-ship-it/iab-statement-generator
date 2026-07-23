/* iAB Statement Generator — Supabase layer
 *
 * Owns everything that talks to Supabase: the pre-login setup gate, email and
 * password authentication, the staff role record, the private `statements`
 * bucket, the shared register, duplicate handling and the audit trail.
 *
 * Deliberately self-contained and framework-free. It mounts its own DOM over
 * the app rather than touching the declarative template, so the approved
 * statement layout, the html2canvas capture geometry, the jsPDF page setup and
 * the generated filenames are never involved.
 *
 * The app calls into this file through window.IABSupabase (see src/app.jsx).
 * When Supabase is not configured every entry point degrades to a no-op and the
 * generator keeps working exactly as it did before.
 */
(function () {
  'use strict';

  var CONFIG_KEY = 'iab_supabase_config_v1';
  var BUCKET = 'statements';
  var PAGE_SIZE = 25;

  var state = {
    client: null,
    session: null,
    profile: null,
    ready: false,
    configured: false,
    register: { rows: [], page: 0, total: 0, search: '', course: '', loading: false }
  };

  // ======================================================================
  // Credential validation
  // ======================================================================
  // The browser must only ever hold the Project URL and the publishable key.
  // Everything below is a credential that would grant far more than this app
  // needs, so each is rejected by shape before it can be stored.
  var FORBIDDEN = [
    { re: /^sb_secret_/i, msg: 'That is a secret key (sb_secret_…). Use the publishable key instead — the secret key bypasses every row-level security policy.' },
    { re: /^postgres(ql)?:\/\//i, msg: 'That is a database connection string. It contains your database password and must never be entered in a browser.' },
    { re: /^[A-Za-z0-9+/]{40,}={0,2}$/, msg: 'That looks like a JWT signing secret, not a publishable key.', only: 'key' }
  ];

  function decodeJwtPayload(token) {
    try {
      var parts = String(token).split('.');
      if (parts.length !== 3) return null;
      var b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      return JSON.parse(atob(b64));
    } catch (e) { return null; }
  }

  /** Returns '' when acceptable, otherwise the reason to show the operator. */
  function validateKey(key) {
    key = String(key || '').trim();
    if (!key) return 'Enter the publishable key.';
    if (/^sb_secret_/i.test(key)) return FORBIDDEN[0].msg;
    if (/^postgres(ql)?:\/\//i.test(key)) return FORBIDDEN[1].msg;
    if (/\s/.test(key)) return 'The key must not contain spaces.';

    // New-style publishable key.
    if (/^sb_publishable_/.test(key)) return '';

    // Legacy anon key: a JWT whose role claim must be exactly "anon".
    var payload = decodeJwtPayload(key);
    if (payload) {
      if (payload.role === 'service_role') {
        return 'That is the service-role key. It bypasses every row-level security policy and must never be used in a browser. Use the publishable (anon) key.';
      }
      if (payload.role && payload.role !== 'anon') {
        return 'That key carries the "' + payload.role + '" role. Only the publishable (anon) key may be used here.';
      }
      return '';
    }
    if (/service_role/i.test(key)) return 'That appears to be a service-role credential. Use the publishable (anon) key.';
    if (key.length < 30) return 'That does not look like a Supabase publishable key.';
    return 'Unrecognised key format. Paste the publishable (anon) key from Project Settings → API.';
  }

  function validateUrl(url) {
    url = String(url || '').trim().replace(/\/+$/, '');
    if (!url) return { error: 'Enter the Project URL.' };
    if (/^postgres(ql)?:\/\//i.test(url)) {
      return { error: 'That is a database connection string, not the Project URL. It contains your database password — do not paste it here.' };
    }
    if (!/^https:\/\//i.test(url)) return { error: 'The Project URL must start with https://' };
    try {
      var u = new URL(url);
      if (u.password || u.username) return { error: 'The Project URL must not contain credentials.' };
      return { url: u.origin };
    } catch (e) {
      return { error: 'That is not a valid URL.' };
    }
  }

  // ======================================================================
  // Configuration (stored locally — it is not a secret, but it is per-device)
  // ======================================================================
  function loadConfig() {
    try {
      var raw = localStorage.getItem(CONFIG_KEY);
      if (!raw) return null;
      var cfg = JSON.parse(raw);
      if (!cfg || !cfg.url || !cfg.key) return null;
      if (validateKey(cfg.key)) return null; // stored value no longer acceptable
      return cfg;
    } catch (e) { return null; }
  }

  function saveConfig(cfg) {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(cfg));
  }

  function clearConfig() {
    try { localStorage.removeItem(CONFIG_KEY); } catch (e) {}
  }

  // ======================================================================
  // Client + auth
  // ======================================================================
  function createClient(cfg) {
    if (!window.supabase || !window.supabase.createClient) {
      throw new Error('The Supabase library did not load.');
    }
    return window.supabase.createClient(cfg.url, cfg.key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
    });
  }

  /** Load the authoritative role record. An account with no profile row, or an
   *  inactive one, is refused here — never inferred from user metadata. */
  async function loadProfile() {
    if (!state.client || !state.session) { state.profile = null; return null; }
    var res = await state.client
      .from('staff_profiles')
      .select('id, email, full_name, role, is_active')
      .eq('id', state.session.user.id)
      .maybeSingle();
    if (res.error) throw res.error;
    state.profile = res.data || null;
    return state.profile;
  }

  async function signIn(email, password) {
    var res = await state.client.auth.signInWithPassword({
      email: String(email || '').trim(), password: String(password || '')
    });
    if (res.error) throw res.error;
    state.session = res.data.session;
    var profile = await loadProfile();
    if (!profile) {
      await state.client.auth.signOut();
      state.session = null;
      throw new Error('This account has no staff record. An Administrator must grant you a role before you can sign in.');
    }
    if (!profile.is_active) {
      await state.client.auth.signOut();
      state.session = null; state.profile = null;
      throw new Error('This account has been deactivated. Contact an Administrator.');
    }
    return profile;
  }

  async function signOut() {
    if (state.client) { try { await state.client.auth.signOut(); } catch (e) {} }
    state.session = null;
    state.profile = null;
    render();
  }

  function role() { return state.profile ? state.profile.role : null; }
  function isActive() { return !!(state.profile && state.profile.is_active); }
  function canIssue() { return isActive() && (role() === 'Administrator' || role() === 'Statement Issuer'); }
  function isAdmin() { return isActive() && role() === 'Administrator'; }
  function signedIn() { return !!(state.session && isActive()); }

  // ======================================================================
  // Storage + register
  // ======================================================================
  function storagePathFor(learner, fileName) {
    var safe = String(fileName).replace(/[^A-Za-z0-9 ._-]+/g, '');
    var stamp = new Date().toISOString().replace(/[:.]/g, '-');
    return [learner.courseCode, String(learner.intake).replace(/[^A-Za-z0-9]+/g, '-'),
            stamp + ' ' + safe].join('/');
  }

  /** The marks actually printed, so a reprint never needs the workbook.
   *  Deliberately excludes address, contact details and every workbook column
   *  that does not appear on the statement. */
  function statementPayload(learner) {
    return {
      learner_name: learner.name,
      identity_number: learner.idno,
      course_code: learner.courseCode,
      course_name: learner.courseName,
      intake: learner.intake,
      statement_date: learner.stmtDate,
      exam_date: learner.examDate || null,
      resit_date: learner.resitDate || null,
      training_format: learner.trainingFormat,
      marks: (learner.marks || []).map(function (m) {
        return { module: m.module, label: m.label, mark: m.mark };
      }),
      formative: learner.formative,
      exam: learner.exam,
      resit: learner.resit,
      overall: learner.overall
    };
  }

  async function findDuplicate(learner) {
    if (!signedIn()) return null;
    var res = await state.client
      .from('learner_statements')
      .select('id, learner_name, identity_number, course_code, course_name, intake, file_name, storage_path, issued_at, reprint_count, overall_mark, overall_result')
      .eq('course_code', learner.courseCode)
      .ilike('identity_number', String(learner.idno || '').trim())
      .ilike('intake', String(learner.intake || '').trim())
      .maybeSingle();
    if (res.error) {
      if (res.error.code === 'PGRST116') return null; // no rows
      throw res.error;
    }
    return res.data || null;
  }

  async function recordEvent(type, detail, statementId, batchId) {
    if (!signedIn()) return;
    try {
      await state.client.from('statement_events').insert({
        statement_id: statementId || null,
        batch_id: batchId || null,
        event_type: type,
        detail: detail || null,
        actor_id: state.session.user.id
      });
    } catch (e) {
      // The audit trail must never break statement delivery.
      console.warn('[iab] could not record ' + type + ' event:', e && e.message);
    }
  }

  /** Upload the finished PDF, then insert the register row.
   *
   *  Ordering matters: the PDF is uploaded only after it has been generated
   *  successfully, and the register row is written only after the upload
   *  succeeds. If the insert then fails, the just-uploaded object is removed so
   *  Storage is not left with a file no register row points at. A failed
   *  upload or insert therefore never produces a record claiming the statement
   *  was issued. */
  async function storeStatement(learner, blob, fileName, batchId) {
    if (!signedIn()) return { skipped: true };
    if (!canIssue()) {
      return { skipped: true, reason: 'Your role may not issue statements.' };
    }

    var path = storagePathFor(learner, fileName);
    var up = await state.client.storage.from(BUCKET).upload(path, blob, {
      contentType: 'application/pdf', upsert: false
    });
    if (up.error) {
      await recordEvent('failure', 'Storage upload failed for ' + learner.name + ': ' + up.error.message, null, batchId);
      throw new Error('Storage upload failed: ' + up.error.message);
    }

    var effectiveExam = learner.resit != null ? learner.resit : learner.exam;
    var row = {
      batch_id: batchId || null,
      learner_name: learner.name,
      identity_number: String(learner.idno || '').trim(),
      identity_type: learner.omang ? 'omang' : 'passport',
      course_code: learner.courseCode,
      course_name: learner.courseName,
      intake: learner.intake,
      formative_mark: learner.formative,
      exam_mark: learner.exam,
      resit_mark: learner.resit,
      overall_mark: learner.overall,
      overall_result: learner.overall == null ? null
        : (learner.overall >= 50 && effectiveExam != null && effectiveExam >= 40 ? 'C' : 'NYC'),
      statement_date: learner.stmtDate,
      file_name: fileName,
      storage_path: path,
      statement_payload: statementPayload(learner),
      issued_by: state.session.user.id
    };

    var ins = await state.client.from('learner_statements').insert(row).select().single();
    if (ins.error) {
      // Clean up the orphan we just created.
      try { await state.client.storage.from(BUCKET).remove([path]); } catch (e) {
        console.warn('[iab] orphaned storage object could not be removed:', path);
      }
      await recordEvent('failure', 'Register insert failed for ' + learner.name + ': ' + ins.error.message, null, batchId);
      throw new Error('Could not record the statement: ' + ins.error.message);
    }

    await recordEvent('issue', 'Issued ' + fileName, ins.data.id, batchId);
    return { stored: true, statement: ins.data, path: path };
  }

  // ---- batches -----------------------------------------------------------
  async function startBatch(meta) {
    if (!signedIn() || !canIssue()) return null;
    var res = await state.client.from('statement_import_batches').insert({
      source_file_name: meta.fileName || null,
      source_sheet_name: meta.sheetName || null,
      intake: meta.intake || null,
      total_rows: meta.total || 0,
      status: 'in_progress',
      created_by: state.session.user.id
    }).select().single();
    if (res.error) { console.warn('[iab] batch could not be created:', res.error.message); return null; }
    return res.data.id;
  }

  async function finishBatch(batchId, counts, status) {
    if (!batchId || !signedIn()) return;
    try {
      await state.client.from('statement_import_batches').update({
        succeeded_count: counts.done || 0,
        failed_count: counts.failed || 0,
        status: status || 'complete',
        completed_at: new Date().toISOString()
      }).eq('id', batchId);
    } catch (e) { console.warn('[iab] batch totals not updated:', e && e.message); }
  }

  // ---- reprint -----------------------------------------------------------
  /** Download the ORIGINAL stored PDF. No workbook, no regeneration — the file
   *  the learner already received is the file they receive again. */
  async function reprint(statementId) {
    if (!signedIn()) throw new Error('Sign in first.');
    var got = await state.client.from('learner_statements')
      .select('id, file_name, storage_path').eq('id', statementId).single();
    if (got.error) throw got.error;

    var dl = await state.client.storage.from(BUCKET).download(got.data.storage_path);
    if (dl.error) throw new Error('The stored PDF could not be retrieved: ' + dl.error.message);

    saveBlob(dl.data, got.data.file_name);

    var rpc = await state.client.rpc('register_reprint', { p_statement_id: statementId });
    if (rpc.error) console.warn('[iab] reprint not counted:', rpc.error.message);
    return rpc.data || null;
  }

  async function downloadStored(statementId) {
    var got = await state.client.from('learner_statements')
      .select('id, file_name, storage_path').eq('id', statementId).single();
    if (got.error) throw got.error;
    var dl = await state.client.storage.from(BUCKET).download(got.data.storage_path);
    if (dl.error) throw new Error(dl.error.message);
    saveBlob(dl.data, got.data.file_name);
    await recordEvent('download', 'Downloaded ' + got.data.file_name, statementId, null);
  }

  function saveBlob(blob, name) {
    if (window.saveAs) { window.saveAs(blob, name); return; }
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  // ---- register query ----------------------------------------------------
  async function loadRegister(opts) {
    opts = opts || {};
    var r = state.register;
    if (opts.page != null) r.page = opts.page;
    if (opts.search != null) { r.search = opts.search; r.page = 0; }
    if (opts.course != null) { r.course = opts.course; r.page = 0; }

    r.loading = true; render();
    try {
      var from = r.page * PAGE_SIZE;
      var q = state.client.from('learner_statements')
        .select('id, learner_name, identity_number, course_code, course_name, intake, overall_mark, overall_result, file_name, issued_at, reprint_count', { count: 'exact' })
        .order('issued_at', { ascending: false })
        .range(from, from + PAGE_SIZE - 1);
      if (r.course) q = q.eq('course_code', r.course);
      if (r.search) {
        var s = '%' + r.search.replace(/[%,]/g, '') + '%';
        q = q.or('learner_name.ilike.' + s + ',identity_number.ilike.' + s + ',intake.ilike.' + s);
      }
      var res = await q;
      if (res.error) throw res.error;
      r.rows = res.data || [];
      r.total = res.count || 0;
    } catch (e) {
      r.rows = []; r.total = 0; r.error = e.message;
    } finally {
      r.loading = false; render();
    }
  }

  // ======================================================================
  // UI  (own DOM overlay — the app's template is never modified)
  // ======================================================================
  var root = null;

  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) {
      if (k === 'style') n.style.cssText = attrs[k];
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2).toLowerCase(), attrs[k]);
      else if (k === 'text') n.textContent = attrs[k];
      else n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }

  var NAVY = '#0A1628', GOLD = '#C89B2D';
  var S = {
    overlay: 'position:fixed; inset:0; background:rgba(6,14,26,0.92); z-index:99998; display:flex; align-items:center; justify-content:center; font-family:Inter,"Segoe UI",Arial,sans-serif; overflow:auto; padding:24px;',
    card: 'background:#fff; border-radius:8px; padding:34px 38px; width:min(520px,100%); box-shadow:0 20px 60px rgba(0,0,0,.45);',
    h: 'font-size:19px; font-weight:800; color:' + NAVY + '; margin:0 0 6px;',
    p: 'font-size:13px; color:#5A6B84; line-height:1.5; margin:0 0 18px;',
    lbl: 'display:block; font-size:10px; letter-spacing:1.5px; text-transform:uppercase; color:#8A96A8; font-weight:700; margin:14px 0 5px;',
    inp: 'width:100%; box-sizing:border-box; padding:10px 12px; border:1px solid #C9C2B2; border-radius:4px; font-size:13px; font-family:inherit;',
    btn: 'background:' + NAVY + '; color:#fff; border:none; padding:11px 22px; font-size:14px; font-weight:700; border-radius:4px; cursor:pointer; margin-top:20px;',
    ghost: 'background:transparent; color:#5A6B84; border:1px solid #C9C2B2; padding:10px 18px; font-size:13px; border-radius:4px; cursor:pointer; margin-left:8px;',
    err: 'background:#FDECEC; border:1px solid #C0392B; color:#C0392B; padding:10px 12px; border-radius:4px; font-size:12.5px; margin-top:14px; line-height:1.45;'
  };

  function mount() {
    if (root) return root;
    root = el('div', { id: 'iab-supabase-root' });
    document.body.appendChild(root);
    return root;
  }

  function render() {
    mount();
    root.innerHTML = '';
    if (!state.ready) return;
    if (!state.configured) { root.appendChild(setupScreen()); return; }
    if (!signedIn()) { root.appendChild(loginScreen()); return; }
    root.appendChild(statusBar());
    applyRoleGating();
  }

  function setupScreen() {
    var url = el('input', { style: S.inp, placeholder: 'https://your-project.supabase.co', autocomplete: 'off' });
    var key = el('input', { style: S.inp, placeholder: 'Publishable (anon) key', autocomplete: 'off' });
    var errBox = el('div', { style: 'display:none' });

    function fail(msg) { errBox.style.cssText = S.err; errBox.textContent = msg; }

    var save = el('button', { style: S.btn, text: 'Connect', onclick: function () {
      var u = validateUrl(url.value);
      if (u.error) return fail(u.error);
      var kErr = validateKey(key.value);
      if (kErr) return fail(kErr);
      var cfg = { url: u.url, key: key.value.trim() };
      try {
        state.client = createClient(cfg);
      } catch (e) { return fail(e.message); }
      saveConfig(cfg);
      state.configured = true;
      render();
    }});

    return el('div', { style: S.overlay }, [
      el('div', { style: S.card }, [
        el('h2', { style: S.h, text: 'Connect to Supabase' }),
        el('p', { style: S.p, text: 'Enter the Project URL and the publishable key. Never enter the secret key, the service-role key, your database password or a database connection string — none of them belong in a browser.' }),
        el('label', { style: S.lbl, text: 'Project URL' }), url,
        el('label', { style: S.lbl, text: 'Publishable key' }), key,
        errBox,
        save
      ])
    ]);
  }

  function loginScreen() {
    var email = el('input', { style: S.inp, type: 'email', autocomplete: 'username' });
    var pw = el('input', { style: S.inp, type: 'password', autocomplete: 'current-password' });
    var errBox = el('div', { style: 'display:none' });
    var btn = el('button', { style: S.btn, text: 'Sign in' });

    btn.addEventListener('click', async function () {
      errBox.style.cssText = 'display:none';
      btn.disabled = true; btn.textContent = 'Signing in…';
      try {
        await signIn(email.value, pw.value);
        render();
      } catch (e) {
        errBox.style.cssText = S.err;
        errBox.textContent = e.message || 'Sign-in failed.';
        btn.disabled = false; btn.textContent = 'Sign in';
      }
    });

    var reconf = el('button', { style: S.ghost, text: 'Change connection', onclick: function () {
      clearConfig(); state.configured = false; state.client = null; render();
    }});

    return el('div', { style: S.overlay }, [
      el('div', { style: S.card }, [
        el('h2', { style: S.h, text: 'iAB Statement Generator' }),
        el('p', { style: S.p, text: 'Sign in with your staff account.' }),
        el('label', { style: S.lbl, text: 'Email' }), email,
        el('label', { style: S.lbl, text: 'Password' }), pw,
        errBox,
        el('div', {}, [btn, reconf])
      ])
    ]);
  }

  function statusBar() {
    var bar = el('div', { style: 'position:fixed; top:0; right:0; z-index:9997; display:flex; align-items:center; gap:12px; background:' + NAVY + '; color:#fff; padding:7px 14px; border-bottom-left-radius:6px; font:12px Inter,Arial,sans-serif;' });
    bar.appendChild(el('span', { text: state.profile.email }));
    bar.appendChild(el('span', { style: 'background:' + GOLD + '; color:' + NAVY + '; padding:2px 9px; border-radius:3px; font-weight:700;', text: state.profile.role }));
    bar.appendChild(el('button', { style: 'background:transparent; border:1px solid ' + GOLD + '; color:' + GOLD + '; padding:4px 10px; border-radius:3px; cursor:pointer; font-size:11px;', text: 'Register', onclick: openRegister }));
    bar.appendChild(el('button', { style: 'background:transparent; border:1px solid #5A6B84; color:#C9D2E0; padding:4px 10px; border-radius:3px; cursor:pointer; font-size:11px;', text: 'Sign out', onclick: signOut }));
    return bar;
  }

  /** Role-based interface control. A Viewer may read the register and reprint,
   *  but may not issue: the generate controls are disabled in place so the
   *  reason is visible rather than the buttons silently vanishing. */
  function applyRoleGating() {
    var allowed = canIssue();
    document.querySelectorAll('button').forEach(function (b) {
      var t = (b.textContent || '').toLowerCase();
      if (b.closest('#iab-supabase-root')) return;
      if (/generate|download all|zip/.test(t)) {
        b.disabled = !allowed;
        b.title = allowed ? '' : 'Your role (' + role() + ') may not issue statements.';
        b.style.opacity = allowed ? '' : '0.45';
        b.style.cursor = allowed ? '' : 'not-allowed';
      }
    });
  }

  // ---- register panel ----------------------------------------------------
  function openRegister() {
    var panel = el('div', { style: S.overlay, id: 'iab-register' });
    var card = el('div', { style: S.card.replace('520px', '960px') });
    panel.appendChild(card);
    root.appendChild(panel);
    renderRegisterInto(card);
    loadRegisterInto(card, {});
  }

  async function loadRegisterInto(card, opts) {
    await loadRegister(opts);
    renderRegisterInto(card);
  }

  function renderRegisterInto(card) {
    var r = state.register;
    card.innerHTML = '';
    card.appendChild(el('h2', { style: S.h, text: 'Statement register' }));
    card.appendChild(el('p', { style: S.p, text: r.total + ' statement(s) issued. Reprint sends the original stored PDF — no workbook needed.' }));

    var search = el('input', { style: S.inp + 'max-width:280px; display:inline-block;', placeholder: 'Search name, identity number or intake', value: r.search });
    var course = el('select', { style: S.inp + 'max-width:200px; display:inline-block; margin-left:8px;' });
    [['', 'All programmes'], ['LTI', 'LTI'], ['STI', 'STI'], ['HCBA', 'HCBA'], ['WMT', 'WMT']].forEach(function (o) {
      var op = el('option', { value: o[0], text: o[1] });
      if (r.course === o[0]) op.selected = true;
      course.appendChild(op);
    });
    search.addEventListener('change', function () { loadRegisterInto(card, { search: search.value }); });
    course.addEventListener('change', function () { loadRegisterInto(card, { course: course.value }); });
    card.appendChild(el('div', { style: 'margin-bottom:14px;' }, [search, course]));

    if (r.loading) { card.appendChild(el('p', { style: S.p, text: 'Loading…' })); return; }

    var tbl = el('table', { style: 'width:100%; border-collapse:collapse; font-size:12.5px;' });
    var head = el('tr', {});
    ['Learner', 'Identity', 'Programme', 'Intake', 'Result', 'Issued', 'Reprints', ''].forEach(function (h) {
      head.appendChild(el('td', { style: 'padding:6px 8px; border-bottom:2px solid ' + NAVY + '; font-size:9px; letter-spacing:1.4px; text-transform:uppercase; color:#8A96A8; font-weight:700;', text: h }));
    });
    tbl.appendChild(head);

    r.rows.forEach(function (row) {
      var tr = el('tr', {});
      [row.learner_name, row.identity_number, row.course_code, row.intake,
       (row.overall_mark == null ? '—' : row.overall_mark + '% ' + (row.overall_result || '')),
       String(row.issued_at || '').slice(0, 10), String(row.reprint_count)
      ].forEach(function (v) {
        tr.appendChild(el('td', { style: 'padding:7px 8px; border-bottom:1px solid #EFECE2;', text: String(v) }));
      });
      var act = el('td', { style: 'padding:7px 8px; border-bottom:1px solid #EFECE2; text-align:right;' });
      act.appendChild(el('button', {
        style: 'background:' + GOLD + '; color:' + NAVY + '; border:none; padding:5px 12px; border-radius:3px; cursor:pointer; font-size:11px; font-weight:700;',
        text: 'Reprint',
        onclick: async function (ev) {
          var b = ev.target; b.disabled = true; b.textContent = 'Retrieving…';
          try { await reprint(row.id); await loadRegisterInto(card, {}); }
          catch (e) { b.textContent = 'Failed'; alert(e.message); }
        }
      }));
      tr.appendChild(act);
      tbl.appendChild(tr);
    });
    card.appendChild(tbl);

    var pages = Math.max(1, Math.ceil(r.total / PAGE_SIZE));
    var nav = el('div', { style: 'margin-top:16px; display:flex; align-items:center; gap:10px;' });
    nav.appendChild(el('button', { style: S.ghost + 'margin:0;', text: 'Previous',
      onclick: function () { if (r.page > 0) loadRegisterInto(card, { page: r.page - 1 }); } }));
    nav.appendChild(el('span', { style: 'font-size:12px; color:#5A6B84;', text: 'Page ' + (r.page + 1) + ' of ' + pages }));
    nav.appendChild(el('button', { style: S.ghost + 'margin:0;', text: 'Next',
      onclick: function () { if (r.page + 1 < pages) loadRegisterInto(card, { page: r.page + 1 }); } }));
    nav.appendChild(el('button', { style: S.ghost, text: 'Close',
      onclick: function () { var p = document.getElementById('iab-register'); if (p) p.remove(); } }));
    card.appendChild(nav);
  }

  // ---- duplicate dialog --------------------------------------------------
  /** Resolves to 'view', 'reprint' or 'cancel'. Never overwrites silently. */
  function duplicateDialog(learner, existing) {
    return new Promise(function (resolve) {
      var panel = el('div', { style: S.overlay });
      function done(v) { panel.remove(); resolve(v); }
      var card = el('div', { style: S.card }, [
        el('h2', { style: S.h, text: 'Statement already issued' }),
        el('p', { style: S.p, text: existing.learner_name + ' (' + existing.identity_number + ') already has a ' + existing.course_code + ' statement for the ' + existing.intake + ' intake, issued on ' + String(existing.issued_at).slice(0, 10) + '. It has been reprinted ' + existing.reprint_count + ' time(s).' }),
        el('div', {}, [
          el('button', { style: S.btn, text: 'Reprint existing', onclick: async function () {
            try { await reprint(existing.id); } catch (e) { alert(e.message); }
            done('reprint');
          }}),
          el('button', { style: S.ghost, text: 'View existing', onclick: function () { done('view'); openRegister(); } }),
          el('button', { style: S.ghost, text: 'Cancel', onclick: function () { done('cancel'); } })
        ])
      ]);
      panel.appendChild(card);
      root.appendChild(panel);
    });
  }

  // ======================================================================
  // Boot
  // ======================================================================
  async function boot() {
    var cfg = loadConfig();
    if (cfg) {
      try {
        state.client = createClient(cfg);
        state.configured = true;
        var got = await state.client.auth.getSession();
        if (got.data && got.data.session) {
          state.session = got.data.session;
          try {
            var p = await loadProfile();
            // Session restore must re-check the role record: an account
            // deactivated since the token was minted is refused here.
            if (!p || !p.is_active) { await signOut(); }
          } catch (e) { await signOut(); }
        }
        state.client.auth.onAuthStateChange(function (evt, session) {
          state.session = session;
          if (!session) { state.profile = null; render(); }
        });
      } catch (e) {
        console.warn('[iab] Supabase could not be initialised:', e && e.message);
        state.configured = false;
      }
    }
    state.ready = true;
    render();
  }

  // ======================================================================
  // Public API consumed by src/app.jsx
  // ======================================================================
  window.IABSupabase = {
    // status
    isEnabled: function () { return state.configured; },
    isSignedIn: signedIn,
    canIssue: canIssue,
    isAdmin: isAdmin,
    role: role,
    profile: function () { return state.profile; },

    // flows
    findDuplicate: findDuplicate,
    duplicateDialog: duplicateDialog,
    storeStatement: storeStatement,
    startBatch: startBatch,
    finishBatch: finishBatch,
    recordEvent: recordEvent,
    reprint: reprint,
    downloadStored: downloadStored,
    loadRegister: loadRegister,
    openRegister: openRegister,
    signIn: signIn,
    signOut: signOut,

    // exposed for the automated checks in tests/
    _internal: {
      validateKey: validateKey,
      validateUrl: validateUrl,
      storagePathFor: storagePathFor,
      statementPayload: statementPayload,
      state: state,
      setClient: function (c) { state.client = c; state.configured = true; },
      setSession: function (s, p) { state.session = s; state.profile = p; }
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
