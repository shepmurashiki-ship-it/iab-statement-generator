
class Component extends DCLogic {
  state = {
    step: 'upload', settingsOpen: false,
    fileName: '', fileType: '', fileError: '',
    sheetNames: [], activeSheet: '',
    headers: [], rows: [], totalRows: 0, populated: 0, blanks: 0,
    courseMode: 'row', sheetCourse: 'LTI',
    mapping: {}, moduleMap: {}, courseOverrides: {},
    filter: 'all', learners: [],
    previewIdx: 0, zoom: 0.75,
    busy: false, prog: null, genLog: [], overallSource: 'workbook',
    settings: this.defaultSettings(), tick: 0
  };

  // ---------- constants ----------
  get CONFIG() {
    const s = this.state.settings || this.defaultSettings();
    const num = (v, d) => { const n = parseFloat(v); return isNaN(n) ? d : n; };
    const wForm = num(s.wForm, 30), wExam = num(s.wExam, 70), passOverall = num(s.passOverall, 50), passExam = num(s.passExam, 40);
    return {
      institution: { name: s.instName, brand: s.brand, tagline: s.tagline },
      contact: { phone: s.phone, email: s.email, address: s.address, website: s.website },
      accreditation: { bqa: s.bqa, tvet: s.tvet, hrdc: s.hrdc, accredNo: 'ACCREDITATION NUMBER: ETP0198' },
      courseAliases: this.COURSE_ALIASES,
      assessmentPolicy: {
        notePara1: 'Any mark shown on your results is an indication of the standard achieved. Please note that your assignments contribute ' + wForm + '% to your final mark and that your exam contributes the remaining ' + wExam + '%.',
        notePara2: 'Your Overall Result is determined by calculating the weighted average of your overall formative assessment mark and your summative assessment mark. You must achieve a minimum of ' + passOverall + '% on your Overall Result to pass the course with a minimum final exam mark of ' + passExam + '%.',
        formativeWeight: wForm / 100, summativeWeight: wExam / 100, passOverall, passExamMin: passExam
      },
      settings: s
    };
  }
  defaultSettings() {
    return {
      instName: 'Insurance Academy of Botswana', brand: 'iAB', tagline: 'Study. Learn. Earn.',
      phone: '+267 311 7200', email: 'admin@iab.co.bw',
      address: 'Unit 1, Plot 102, Light Industrial, Commerce Park, Gaborone, Botswana',
      website: 'https://iab.co.bw',
      bqa: 'BQA ETP No.: ETP0198', tvet: 'TVET No.: TVET 000700', hrdc: 'HRDC ACCREDITED',
      wForm: '30', wExam: '70', passOverall: '50', passExam: '40',
      intake: 'March 2026', statementDate: this.todayStr(), examDate: '', resitDate: '', trainingFormat: 'Distance Learning',
      logoData: ''
    };
  }
  get COURSES() {
    const M = (m, l, k) => ({ module: m, label: l, key: k });
    return {
      LTI: { code: 'LTI', name: 'Introduction to Long Term Insurance', items: [
        M('Module 1','Apply the law of contract to insurance','1.1'),
        M('Module 1','Demonstrate knowledge of Insurable Risk','1.2'),
        M('Module 1','Demonstrate knowledge and insight of the Non-Bank Financial Institutions Regulatory Authority Act of 2008 (NBFIRA Act) and the Insurance Prudential Rules of 2014','1.3'),
        M('Module 2','Describe Life Insurance','2.1'),
        M('Module 2','Describe Funeral Insurance','2.2'),
        M('Module 3','Explain Credit Life Insurance','3.1'),
        M('Module 3','Describe disability insurance solutions in the context of financial planning','3.2'),
        M('Module 4','Investigate dread disease products and their place in Wealth Management','4.1'),
        M('Module 4','Describe Group Insured Benefits','4.2'),
        M('Module 5','Analyse the different products available in the long term insurance industry and the benefits of each','5.1'),
        M('Module 5','Investigate the need to provide financially for own retirement','5.2') ] },
      STI: { code: 'STI', name: 'Introduction to Short Term Insurance: Personal Lines', items: [
        M('Module 1','Apply the law of contract to insurance','1.1'),
        M('Module 1','Demonstrate knowledge of Insurable Risk','1.2'),
        M('Module 1','Demonstrate knowledge and insight of the Non-Bank Financial Institutions Regulatory Authority Act of 2008 (NBFIRA Act) and the Insurance Prudential Rules of 2014','1.3'),
        M('Module 2','Describe Short term Insurance','2.1'),
        M('Module 2','Short-Term Multi-Peril Insurance Policies','2.2'),
        M('Module 3','Apply Knowledge of Personal All Risks Insurance','3.1'),
        M('Module 3','Apply Knowledge & Understanding of Personal Accident Insurance','3.2'),
        M('Module 4','Apply Knowledge & Understanding of House Owners Insurance','4.1'),
        M('Module 4','Apply Knowledge of Insurance of Household Contents','4.2'),
        M('Module 5','Knowledge and Understanding of Personal Motor Insurance','5.1'),
        M('Module 5','Underwrite a Standard Risk in Short Term Personal Insurance','5.2') ] },
      HCBA: { code: 'HCBA', name: 'Introduction to Healthcare & Healthcare Benefits Administration', items: [
        M('Module 1','Describe healthcare cover in Botswana','1.1'),
        M('Module 1','Describe the control of fraud in Health Care Benefit Administration','1.2'),
        M('Module 2','Medical schemes administration subsector in Botswana','2.1'),
        M('Module 2','Managed care as it applied in medical scheme administration','2.2'),
        M('Module 3','Explain the use of coding in health care benefit Administration','3.1'),
        M('Module 4','Dread disease products & their place in Wealth Management','4.1'),
        M('Module 5','Products available in the long term insurance industry','5.1') ] },
      WMT: { code: 'WMT', name: 'Introduction to Wealth Management', items: [
        M('Module 1','Demonstrate knowledge and application of ethical conduct in a business environment','1.1'),
        M('Module 1','Explain Botswana money laundering legislation and the implications for accountable institutions in transacting with clients','1.2'),
        M('Module 2','Explain basic economics','2.1'),
        M('Module 2','Explain basic investment principles','2.2'),
        M('Module 3','Explain the structure of the financial services industry in Botswana','3.1'),
        M('Module 3','Investigate the range of options available for wealth management','3.2'),
        M('Module 4','Explain money markets and money market instruments','4.1'),
        M('Module 4','Explain Capital Markets and Capital Market Instruments','4.2'),
        M('Module 5','Explain Equity Markets and equity market instruments','5.1'),
        M('Module 5','Describe collective investment schemes','5.2') ] }
    };
  }
  get FIELDS() {
    return [
      { key:'name', label:'Student name', req:true, syn:['student name','learner name','full name','name'] },
      { key:'omang', label:'Omang number', syn:['omang','omang number','omang no','id','id number','id no'] },
      { key:'passport', label:'Passport number', syn:['passport','passport number','passport no'] },
      { key:'regId', label:'Registration ID', syn:['registration id','reg id','registration number','student number'] },
      { key:'addr1', label:'Address line 1', syn:['address line 1','home address','address','address 1','postal address'] },
      { key:'addr2', label:'Address line 2', syn:['address line 2','address 2'] },
      { key:'addr3', label:'Address line 3', syn:['address line 3','address 3'] },
      { key:'city', label:'Town or city', syn:['town','city','town or city','town/city'] },
      { key:'country', label:'Country', syn:['country'] },
      { key:'courseCode', label:'Course code', syn:['course code','programme code','program code'] },
      { key:'courseName', label:'Course name', syn:['course','course name','programme','programme name','program','qualification'] },
      { key:'intakeMonth', label:'Intake month', syn:['intake','intake month'] },
      { key:'intakeYear', label:'Intake year', syn:['intake year'] },
      { key:'trainingFormat', label:'Training format', syn:['training format','study mode','preferred training method','training method','mode of study','delivery mode'] },
      { key:'statementDate', label:'Statement date', syn:['statement date','date of statement'] },
      { key:'examDate', label:'Original examination date', syn:['exam date','examination date','date of exam'] },
      { key:'resitDate', label:'Reassessment date', syn:['resit date','rewrite date','reassessment date','re-assessment date'] },
      { key:'formativeTotal', label:'Overall formative mark', syn:['form tot','formative result','overall formative','assignment result','formative total','formative mark','assignment total'] },
      { key:'examMark', label:'Summative assessment mark', req:true, syn:['exam mark','exam result','summative result','summative assessment','exam','examination mark'] },
      { key:'resitMark', label:'Summative reassessment mark', syn:['resit mark','resit','rewrite','reassessment','resit result','rewrite mark','summative reassessment result','re-assessment mark'] },
      { key:'overallResult', label:'Overall course result', syn:['overall mark','overall result','final mark','final result','overall course result'] }
    ];
  }

  // ---------- helpers ----------
  esc(v) { return String(v == null ? '' : v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
  norm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9.]+/g, ' ').trim(); }
  todayStr() { return new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' }); }
  fmtCell(v) {
    if (v == null || v === '') return '';
    if (typeof v === 'number' && v > 40000 && v < 60000 && Number.isFinite(v)) {
      const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
      if (!isNaN(d)) return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
    }
    return String(v).trim();
  }
  // Central percentage normaliser: blank/null/undefined -> null, non-numeric -> NaN,
  // Excel fraction 0.87 -> 87, "87%" -> 87, 0 stays 0 (a valid mark), decimals preserved.
  parseMark(v) {
    if (v == null || String(v).trim() === '') return null;
    const n = parseFloat(String(v).replace('%', '').trim());
    if (isNaN(n)) return NaN;
    if (n > 0 && n < 1) return n * 100; // Excel percentage-formatted cell
    return n;
  }
  // Read a mark from a cell: trust the Excel-formatted text when it ends in "%"
  // (so a percentage-formatted cell showing 100% is 100, not raw 1), else parse the raw value.
  markFromCol(row, col) {
    if (!col) return null;
    const w = row.disp && row.disp[col];
    if (w && /%\s*$/.test(String(w).trim())) {
      const n = parseFloat(String(w).replace('%', '').trim());
      return isNaN(n) ? NaN : n;
    }
    return this.parseMark(row.cells[col]);
  }
  fmtPct(n) {
    if (n == null || isNaN(n)) return '';
    const r = Math.round(n * 10) / 10;
    return (r % 1 === 0 ? String(Math.round(r)) : String(r)) + '%';
  }
  headerSignature() { return this.state.headers.map(h => h.label).join('|'); }
  persist() {
    try {
      localStorage.setItem('iab_sor_settings_v1', JSON.stringify(this.state.settings));
      const all = JSON.parse(localStorage.getItem('iab_sor_mappings_v1') || '{}');
      if (this.state.headers.length) {
        all[this.headerSignature()] = { mapping: this.state.mapping, moduleMap: this.state.moduleMap, courseMode: this.state.courseMode, sheetCourse: this.state.sheetCourse };
        localStorage.setItem('iab_sor_mappings_v1', JSON.stringify(all));
      }
    } catch (e) {}
  }

  componentDidMount() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem('iab_sor_settings_v1') || 'null'); } catch (e) {}
    this.setState({ settings: Object.assign(this.defaultSettings(), s || {}) });
    this.fileInputRef = React.createRef();
    this.settingsFileRef = React.createRef();
    this.logoFileRef = React.createRef();
    this.previewRef = React.createRef();
    this.previewScrollRef = React.createRef();
    this.cancelFlag = false;
    this.forceUpdate();
  }
  componentDidUpdate() {
    if (this.state.step === 'preview' && this.previewRef && this.previewRef.current) {
      const container = this.previewRef.current;
      const L = this.validLearners()[this.state.previewIdx];
      if (!L) { container.innerHTML = '<div style="padding:40px;font-family:Arial;">No valid learners.</div>'; return; }
      const key = JSON.stringify([L.rowNum, this.state.overallSource, this.state.settings]);
      if (container.__fitKey !== key) { container.__fitKey = key; this.renderFittedInto(container, L); }
    }
  }
  // Preflight: every child element's bounding box must sit inside the A4 page box (±1px)
  preflightCheck(el) {
    const page = el.getBoundingClientRect();
    let overflowing = 0;
    el.querySelectorAll('*').forEach(node => {
      const b = node.getBoundingClientRect();
      if (b.width === 0 && b.height === 0) return;
      if (b.left < page.left - 1 || b.right > page.right + 1 || b.top < page.top - 1 || b.bottom > page.bottom + 1) overflowing++;
    });
    return { widthFits: el.scrollWidth <= el.clientWidth + 1, heightFits: el.scrollHeight <= el.clientHeight + 1, overflowingElements: overflowing };
  }

  // ---------- file handling ----------
  handleFile(file) {
    if (!file) return;
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    if (!['xlsx', 'xls', 'csv'].includes(ext)) { this.setState({ fileError: 'Unsupported file type ".' + ext + '". Please upload .xlsx, .xls or .csv.' }); return; }
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const wb = ext === 'csv' ? XLSX.read(e.target.result, { type: 'string' }) : XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
        if (!wb.SheetNames || !wb.SheetNames.length) { this.setState({ fileError: 'The workbook is empty — no worksheets were found.', fileErrorDetail: '' }); return; }
        this.wb = wb;
        const visible = wb.SheetNames.filter(n => { const s = (wb.Workbook && wb.Workbook.Sheets || []).find(x => x.name === n); return !s || s.Hidden === 0 || s.Hidden == null; });
        if (!visible.length) { this.setState({ fileError: 'All worksheets in this workbook are hidden. Unhide the results worksheet in Excel and upload again.', fileErrorDetail: 'Sheets: ' + wb.SheetNames.join(', ') }); return; }
        const first = visible[0];
        this.setState({ fileName: file.name, fileType: ext === 'csv' ? 'CSV' : 'Excel (' + ext + ')', fileError: '', fileErrorDetail: '', sheetNames: wb.SheetNames, activeSheet: first, learners: [] }, () => this.loadSheet(first));
      } catch (err) {
        const msg = String(err && err.message || err);
        let friendly = 'Could not read this file. Please check that it is a valid Excel or CSV results workbook.';
        if (/password|encrypt|ecma-376|agile/i.test(msg)) friendly = 'This workbook is password-protected. Remove the password in Excel (File → Info → Protect Workbook) and upload it again.';
        else if (/unsupported|corrupt|cannot find|zip/i.test(msg)) friendly = 'This file appears to be damaged or is not a real Excel workbook. Re-save it from Excel as .xlsx and try again.';
        this.setState({ fileError: friendly, fileErrorDetail: msg });
      }
    };
    reader.onerror = () => this.setState({ fileError: 'The file could not be read from disk. Try again or copy the file locally first.', fileErrorDetail: '' });
    if (ext === 'csv') reader.readAsText(file); else reader.readAsArrayBuffer(file);
  }
  loadSheet(name) {
    // Walk cells directly so we keep raw value (v), formatted display text (w),
    // cached formula results, and formula errors (t === 'e'). Workbook is never modified.
    const ws = this.wb.Sheets[name];
    const ref = ws['!ref'] || 'A1';
    const range = XLSX.utils.decode_range(ref);
    const headers = [];
    for (let c = range.s.c; c <= range.e.c; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r: range.s.r, c })];
      if (cell && cell.v != null && String(cell.v).trim() !== '') headers.push({ col: XLSX.utils.encode_col(c), label: String(cell.w != null ? cell.w : cell.v).trim() });
    }
    const rows = []; let blanks = 0;
    for (let r = range.s.r + 1; r <= range.e.r; r++) {
      const cells = {}, disp = {}, errs = {};
      let any = false;
      for (let c = range.s.c; c <= range.e.c; c++) {
        const cell = ws[XLSX.utils.encode_cell({ r, c })];
        if (!cell) continue;
        const col = XLSX.utils.encode_col(c);
        if (cell.t === 'e') { errs[col] = true; any = true; continue; }
        if (cell.v == null || String(cell.v).trim() === '') continue;
        cells[col] = cell.v;
        disp[col] = cell.w != null ? String(cell.w) : String(cell.v);
        any = true;
      }
      if (any) rows.push({ rowNum: r + 1, cells, disp, errs }); else blanks++;
    }
    if (!headers.length) { this.setState({ activeSheet: name, headers: [], rows: [], fileError: 'No heading row was found in worksheet "' + name + '". The first row must contain the column headings.', fileErrorDetail: '' }); return; }
    const dupHdrs = headers.map(h => h.label.toLowerCase()).filter((l, i, a) => a.indexOf(l) !== i);
    const sheetNotice = dupHdrs.length ? 'Note: duplicate heading(s) found — ' + [...new Set(dupHdrs)].join(', ') + '. Use the Excel column letters in the mapping step to pick the correct one.' : '';
    // restore saved mapping or auto-map
    let saved = null;
    try { const all = JSON.parse(localStorage.getItem('iab_sor_mappings_v1') || '{}'); saved = all[headers.map(h => h.label).join('|')]; } catch (e) {}
    const auto = this.autoMap(headers);
    this.setState({
      activeSheet: name, headers, rows, totalRows: rows.length + blanks, populated: rows.length, blanks,
      mapping: saved ? Object.assign({}, auto.mapping, saved.mapping) : auto.mapping,
      moduleMap: this.mergeModuleMap(auto.moduleMap, saved ? saved.moduleMap : null),
      courseMode: saved ? saved.courseMode : (auto.mapping.courseName || auto.mapping.courseCode ? 'row' : 'sheet'),
      sheetCourse: saved ? saved.sheetCourse : 'LTI',
      courseOverrides: {}, learners: [], fileError: '', fileErrorDetail: '', sheetNotice
    });
  }
  // Saved module mappings may be stale (older course codes, partial keys) —
  // fall back to auto-detected columns for any course whose saved entry is missing or empty.
  mergeModuleMap(auto, saved) {
    const out = {};
    for (const code of Object.keys(this.COURSES)) {
      const sv = saved && saved[code];
      out[code] = (Array.isArray(sv) && sv.some(c => c)) ? sv : auto[code];
    }
    return out;
  }
  autoMap(headers) {
    const mapping = {};
    const used = {};
    for (const f of this.FIELDS) {
      for (const h of headers) {
        if (used[h.col]) continue;
        const n = this.norm(h.label);
        if (f.syn.some(s => n === s)) { mapping[f.key] = h.col; used[h.col] = 1; break; }
      }
      if (!mapping[f.key]) {
        for (const h of headers) {
          if (used[h.col]) continue;
          const n = this.norm(h.label);
          if (f.syn.some(s => s.length > 3 && n.includes(s))) { mapping[f.key] = h.col; used[h.col] = 1; break; }
        }
      }
    }
    // module columns: "Mod 1.1", "Module 2.2" etc.
    const modCols = {};
    for (const h of headers) {
      const m = /^mod(?:ule)?\s*(\d)\s*[._\s]\s*(\d)$/.exec(this.norm(h.label));
      if (m) modCols[m[1] + '.' + m[2]] = h.col;
    }
    const moduleMap = {};
    for (const [code, c] of Object.entries(this.COURSES)) moduleMap[code] = c.items.map(it => modCols[it.key] || '');
    return { mapping, moduleMap };
  }

  // ---------- learner extraction & validation ----------
  cellV(row, key) { const col = this.state.mapping[key]; return col ? row.cells[col] : undefined; }
  cellErr(row, key) { const col = this.state.mapping[key]; return col ? !!(row.errs && row.errs[col]) : false; }
  // Identification numbers are treated as text: no commas, no scientific notation,
  // no decimals, leading zeros and passport letters preserved.
  idText(row, key) {
    const col = this.state.mapping[key];
    if (!col) return '';
    if (row.errs && row.errs[col]) return '';
    const raw = row.cells[col], w = row.disp ? row.disp[col] : undefined;
    if (raw == null) return '';
    if (typeof raw === 'string') return raw.trim();
    if (w && !/[,e]/i.test(w) && /\d/.test(w)) return w.trim(); // formatted text keeps leading zeros
    return String(Math.round(raw));
  }
  get COURSE_ALIASES() {
    return {
      LTI: ['LTI', 'LT-INS', 'Introduction to Long Term Insurance', 'Introduction to Long-Term Insurance'],
      STI: ['STI', 'ST-PL', 'Introduction to Short Term Insurance', 'Introduction to Short-Term Insurance', 'Introduction to Short Term Insurance: Personal Lines', 'Introduction to Short-Term Insurance: Personal Lines'],
      HCBA: ['HCBA', 'MCA', 'Introduction to Healthcare & Healthcare Benefits Administration', 'Introduction to Healthcare and Healthcare Benefits Administration'],
      WMT: ['WMT', 'WLM', 'Introduction to Wealth Management']
    };
  }
  identifyCourse(row) {
    const ov = this.state.courseOverrides[row.rowNum];
    if (ov) return ov;
    if (this.state.courseMode === 'sheet') return this.state.sheetCourse;
    const raw = this.norm(String(this.cellV(row, 'courseName') || this.cellV(row, 'courseCode') || ''));
    if (!raw) return null;
    for (const [code, aliases] of Object.entries(this.COURSE_ALIASES)) {
      if (aliases.some(a => this.norm(a) === raw)) return code;
    }
    // fallback: exact code token or distinctive phrase
    if (/\blti\b|\blt ins\b/.test(raw) || raw.includes('long term')) return 'LTI';
    if (/\bsti\b|\bst pl\b/.test(raw) || raw.includes('short term')) return 'STI';
    if (/\bhcba\b|\bmca\b/.test(raw) || raw.includes('healthcare') || raw.includes('health care')) return 'HCBA';
    if (/\bwmt\b|\bwlm\b/.test(raw) || raw.includes('wealth')) return 'WMT';
    return null;
  }
  intakeFor(row) {
    const m = this.fmtCell(this.cellV(row, 'intakeMonth'));
    const y = this.fmtCell(this.cellV(row, 'intakeYear'));
    if (m && y) return m + ' ' + y;
    if (m && /\d{4}/.test(m)) return m;
    const reg = String(this.cellV(row, 'regId') || '');
    const rm = /(\d{4})(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)/i.exec(reg);
    if (rm) { const mo = rm[2][0].toUpperCase() + rm[2].slice(1).toLowerCase(); return mo + ' ' + rm[1]; }
    if (m) return m;
    return this.CONFIG.settings.intake;
  }
  buildLearners() {
    const s = this.state;
    const learners = [];
    const seen = {};
    for (const row of s.rows) {
      const errors = [], warnings = [];
      const name = this.fmtCell(this.cellV(row, 'name'));
      const omang = this.idText(row, 'omang');
      const passport = this.idText(row, 'passport');
      const courseCode = this.identifyCourse(row);
      const course = courseCode ? this.COURSES[courseCode] : null;
      if (!name) errors.push('Missing student name');
      if (!omang && !passport) errors.push('Missing both Omang and passport number');
      if (!courseCode) errors.push('Programme not identified — select the programme for this row');
      const dupKey = (name + '|' + (omang || passport)).toLowerCase();
      if (name && (omang || passport)) { if (seen[dupKey]) errors.push('Duplicate learner (same name and identification number as row ' + seen[dupKey] + ')'); else seen[dupKey] = row.rowNum; }
      // marks
      let marks = [], anyMark = false, badPct = false;
      const formulaErrCols = [];
      if (course) {
        const cols = s.moduleMap[courseCode] || [];
        marks = course.items.map((it, i) => {
          const col = cols[i];
          if (col && row.errs && row.errs[col]) { formulaErrCols.push(col); return { module: it.module, label: it.label, mark: null }; }
          const v = this.markFromCol(row, col);
          if (v != null && !isNaN(v)) { anyMark = true; if (v < 0 || v > 100) badPct = true; }
          if (v != null && isNaN(v)) badPct = true;
          return { module: it.module, label: it.label, mark: (v == null || isNaN(v)) ? null : v };
        });
      }
      for (const k of ['examMark', 'resitMark', 'formativeTotal', 'overallResult']) { if (this.cellErr(row, k)) formulaErrCols.push(this.state.mapping[k]); }
      if (formulaErrCols.length) errors.push('Formula error in workbook cell(s): column ' + formulaErrCols.join(', '));
      const mk = (key) => this.markFromCol(row, s.mapping[key]);
      const exam = mk('examMark');
      // Reassessment: only a valid parsed value > 0 counts; blank/0/text/formula errors hide the row
      const resitRaw = mk('resitMark');
      const resit = (resitRaw != null && !isNaN(resitRaw) && resitRaw > 0) ? resitRaw : null;
      const wbForm = mk('formativeTotal');
      const wbOverall = mk('overallResult');
      for (const v of [exam, wbForm, wbOverall]) { if (v != null && !isNaN(v) && (v < 0 || v > 100)) badPct = true; if (v != null && isNaN(v)) badPct = true; }
      if (resit != null && resit > 100) badPct = true;
      if (badPct) errors.push('Invalid percentage value (must be a number between 0 and 100)');
      if (!anyMark && (exam == null || isNaN(exam))) errors.push('No assessment marks found for this learner');
      // computed — average of populated marks only (zero counts, blank excluded)
      const present = marks.filter(m => m.mark != null);
      const calcForm = present.length ? Math.round(present.reduce((a, b) => a + b.mark, 0) / present.length) : null;
      const formative = (wbForm != null && !isNaN(wbForm)) ? wbForm : calcForm;
      // effective exam mark: reassessment > 0 replaces the original exam result
      const effectiveExam = resit != null ? resit : ((exam != null && !isNaN(exam)) ? exam : null);
      const P = this.CONFIG.assessmentPolicy;
      const calcOverall = (formative != null && effectiveExam != null) ? Math.round(P.formativeWeight * formative + P.summativeWeight * effectiveExam) : null;
      const useCalc = this.state.overallSource === 'calculated';
      const overall = useCalc ? (calcOverall != null ? calcOverall : wbOverall) : ((wbOverall != null && !isNaN(wbOverall)) ? wbOverall : calcOverall);
      if (wbOverall != null && !isNaN(wbOverall) && calcOverall != null && Math.abs(wbOverall - calcOverall) > 0.5)
        warnings.push('Workbook overall result (' + this.fmtPct(wbOverall) + ') differs from calculated result (' + this.fmtPct(calcOverall) + ') by more than 0.5 points');
      // address
      const addr = ['addr1', 'addr2', 'addr3'].map(k => this.fmtCell(this.cellV(row, k))).filter(Boolean);
      const city = this.fmtCell(this.cellV(row, 'city'));
      const country = this.fmtCell(this.cellV(row, 'country'));
      if (!addr.length && !city) warnings.push('Missing address');
      const trainingFormat = this.fmtCell(this.cellV(row, 'trainingFormat')) || this.CONFIG.settings.trainingFormat;
      if (!this.fmtCell(this.cellV(row, 'trainingFormat'))) warnings.push('Missing training format — default used');
      const stmtDate = this.fmtCell(this.cellV(row, 'statementDate')) || this.CONFIG.settings.statementDate;
      const examDate = this.fmtCell(this.cellV(row, 'examDate')) || this.CONFIG.settings.examDate;
      const resitDate = this.fmtCell(this.cellV(row, 'resitDate')) || this.CONFIG.settings.resitDate;
      if (!examDate) warnings.push('Missing examination date');
      if (resit != null && !resitDate) warnings.push('Reassessment result exists but reassessment date is blank');
      learners.push({
        rowNum: row.rowNum, name, omang, passport, idno: omang || passport,
        courseCode, courseName: course ? course.name : '', intake: this.intakeFor(row),
        addr, city, country, trainingFormat, stmtDate, examDate, resitDate,
        marks, formative, exam: (exam != null && !isNaN(exam)) ? exam : null, resit,
        overall, errors, warnings, valid: errors.length === 0
      });
    }
    return learners;
  }
  validLearners() { return this.state.learners.filter(l => l.valid); }

  // ---------- statement rendering ----------
  get FIT_PRESETS() {
    return [
      { name: 'standard', mastheadV: 20, stripV: 8, panelTop: 20, panelPad: 14, titleTop: 22, titleFont: 21, introFont: 10.5, tableTop: 18, tableFont: 10.5, cellV: 6, sumTop: 18, sumV: 8, ovV: 11, notesTop: 14, notesFont: 9.5, footTop: 14 },
      { name: 'compact', mastheadV: 16, stripV: 6, panelTop: 14, panelPad: 11, titleTop: 16, titleFont: 19, introFont: 10, tableTop: 13, tableFont: 10, cellV: 4.5, sumTop: 13, sumV: 6.5, ovV: 9, notesTop: 11, notesFont: 9, footTop: 10 },
      { name: 'dense', mastheadV: 13, stripV: 5, panelTop: 11, panelPad: 9, titleTop: 12, titleFont: 18, introFont: 9.5, tableTop: 10, tableFont: 9.5, cellV: 3.5, sumTop: 10, sumV: 5.5, ovV: 8, notesTop: 9, notesFont: 8.8, footTop: 8 },
      { name: 'maximum-fit', mastheadV: 11, stripV: 4, panelTop: 8, panelPad: 7.5, titleTop: 9, titleFont: 16.5, introFont: 9, tableTop: 8, tableFont: 9, cellV: 3, sumTop: 8, sumV: 5, ovV: 7, notesTop: 7, notesFont: 8.5, footTop: 6 }
    ];
  }
  // Render into container, trying density presets until the statement fits 794×1120 with no overflow.
  renderFittedInto(container, L) {
    for (let lvl = 0; lvl < 4; lvl++) {
      container.innerHTML = this.buildStatementHTML(L, lvl);
      const el = container.firstElementChild;
      if (el && el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1) return lvl;
    }
    return 3;
  }
  buildStatementHTML(L, fitLevel) {
    const F = this.FIT_PRESETS[Math.max(0, Math.min(3, fitLevel || 0))];
    const C = this.CONFIG, e = this.esc.bind(this);
    const P = C.assessmentPolicy;
    const comp = (v, th) => v == null ? '' : (v >= th ? 'C' : 'NYC');
    const effectiveExam = L.resit != null ? L.resit : L.exam;
    const overallComp = L.overall == null ? '' : ((L.overall >= P.passOverall && effectiveExam != null && effectiveExam >= P.passExamMin) ? 'C' : 'NYC');
    // Only populated assessments appear; whole modules with no marks are omitted (zero is a valid mark)
    const shown = L.marks.filter(m => m.mark != null);
    const modRows = shown.map((m, i) => {
      const first = i === 0 || shown[i - 1].module !== m.module;
      const markTxt = this.fmtPct(m.mark);
      const markColor = (m.mark < 50) ? '#C0392B' : '#0A1628';
      const longRow = m.label.length > 85; // long assessment wording gets compact row padding
      const pv = longRow ? Math.max(2, F.cellV * 0.7) : F.cellV;
      const lh = longRow ? 1.2 : 1.4;
      return '<tr style="background:' + ((i % 2 === 1) ? '#FAF8F3' : '#FFFFFF') + ';">' +
        '<td style="padding:' + pv + 'px 14px; font-weight:700; font-size:9px; letter-spacing:1.2px; text-transform:uppercase; color:#8A6D1C; white-space:nowrap; vertical-align:top; border-top:' + (first ? '1px solid #E3DFD5' : '1px solid transparent') + ';">' + (first ? e(m.module) : '') + '</td>' +
        '<td style="padding:' + pv + 'px 14px ' + pv + 'px 0; color:#2B3138; vertical-align:top; border-top:1px solid ' + (first ? '#E3DFD5' : '#F0EDE4') + '; line-height:' + lh + '; overflow-wrap:break-word; min-width:0;">' + e(m.label) + '</td>' +
        '<td style="padding:' + pv + 'px 14px; text-align:right; font-weight:700; color:' + markColor + '; vertical-align:top; border-top:1px solid ' + (first ? '#E3DFD5' : '#F0EDE4') + '; white-space:nowrap;">' + markTxt + '</td></tr>';
    }).join('');
    const pill = (compTxt, solid) => {
      if (!compTxt) return '';
      const col = compTxt === 'C' ? '#1E7A45' : '#C0392B';
      if (solid) return '<span style="display:inline-block; min-width:36px; text-align:center; margin-left:10px; padding:2px 8px; background:' + col + '; color:#FFFFFF; font-size:10px; font-weight:700; border-radius:3px; letter-spacing:0.5px;">' + compTxt + '</span>';
      return '<span style="display:inline-block; min-width:36px; text-align:center; margin-left:10px; padding:1px 7px; border:1px solid ' + col + '; color:' + col + '; font-size:10px; font-weight:700; border-radius:3px; letter-spacing:0.5px;">' + compTxt + '</span>';
    };
    const sumRow = (label, val, compTxt, dateTxt) =>
      '<div style="display:flex; justify-content:space-between; align-items:center; padding:' + F.sumV + 'px 18px; border-top:1px solid #EFECE2;">' +
        '<div style="font-size:11px; font-weight:600; color:#2B3138;">' + label + (dateTxt ? ' <span style="font-weight:400; color:#6B7A92;">&mdash; ' + e(dateTxt) + '</span>' : '') + '</div>' +
        '<div style="font-size:12px; font-weight:700; color:' + ((val != null && val < 50) ? '#C0392B' : '#0A1628') + '; white-space:nowrap;">' + (val == null ? '&mdash;' : this.fmtPct(val)) + pill(compTxt, false) + '</div>' +
      '</div>';
    let summary = sumRow('Overall formative assessment mark (assignments):', L.formative, comp(L.formative, P.passOverall), '');
    summary += sumRow('Summative Assessment Result (Exam):', L.exam, comp(L.exam, P.passExamMin), L.examDate);
    if (L.resit != null) summary += sumRow('Summative Re-assessment Result (Exam Resit):', L.resit, comp(L.resit, P.passExamMin), L.resitDate);
    summary +=
      '<div style="display:flex; justify-content:space-between; align-items:center; padding:' + F.ovV + 'px 18px; background:#0A1628;">' +
        '<div style="font-size:12px; font-weight:700; color:#FFFFFF; letter-spacing:0.4px;">Overall Result:</div>' +
        '<div style="font-size:15px; font-weight:800; color:' + ((L.overall != null && L.overall < 50) ? '#F0A79B' : '#FFFFFF') + '; white-space:nowrap;">' + (L.overall == null ? '&mdash;' : this.fmtPct(L.overall)) + pill(overallComp, true) + '</div>' +
      '</div>';
    const addrParts = [L.name, ...L.addr, L.city, L.country].filter(Boolean).map(x => e(x));
    // Institution address grouped into clean lines: street / area / town+country
    const ap = String(C.contact.address).split(/,\s*/).map(x => e(x.trim())).filter(Boolean);
    const addrLines = ap.length >= 5
      ? [ap[0] + ', ' + ap[1], ap.slice(2, ap.length - 2).join(', '), ap.slice(-2).join(', ')]
      : (ap.length >= 3 ? [ap[0], ap.slice(1, ap.length - 1).join(', '), ap[ap.length - 1]] : ap);
    const infoRow = (lbl, val) =>
      '<div style="display:flex; align-items:baseline; gap:12px;">' +
        '<div style="width:96px; flex-shrink:0; font-size:8.5px; letter-spacing:1.6px; text-transform:uppercase; color:#8A96A8; font-weight:700;">' + lbl + '</div>' +
        '<div style="font-size:11.5px; font-weight:700; color:#0A1628;">' + val + '</div>' +
      '</div>';
    const infoCell = (lbl, val) =>
      '<div style="min-width:118px;">' +
        '<div style="font-size:8.5px; letter-spacing:1.6px; text-transform:uppercase; color:#8A96A8; font-weight:700; margin-bottom:3px;">' + lbl + '</div>' +
        '<div style="font-size:11.5px; font-weight:700; color:#0A1628;">' + val + '</div>' +
      '</div>';
    return '' +
'<div style="width:794px; height:1120px; min-width:794px; max-width:794px; min-height:1120px; max-height:1120px; background:#FFFFFF; box-sizing:border-box; position:relative; font-family:Inter,\'Segoe UI\',Arial,sans-serif; color:#263142; overflow:hidden; margin:0; padding:0; display:flex; flex-direction:column;">' +
  // ---- Premium navy masthead (logo navy #00112D so the mark blends seamlessly) ----
  '<div style="background:#00112D;">' +
    '<div style="height:3px; background:#C89B2D;"></div>' +
    '<div style="padding:' + F.mastheadV + 'px 57px ' + Math.round(F.mastheadV * 0.9) + 'px 57px; display:grid; grid-template-columns:auto minmax(0,1fr) auto; gap:30px; align-items:center;">' +
      // The bundled iAB mark. This uuid is a manifest resource: the loader
      // rewrites it to a blob URL before the app runs. It previously pointed at
      // 'assets/iab-mark-navy.png', which does not exist in this repository or
      // on GitHub Pages — every statement rendered with a broken logo unless a
      // custom one had been uploaded in Settings.
      '<img src="' + (C.settings.logoData || 'a9cd2ffb-fceb-4a0c-af04-85ce47b875a3') + '" style="height:64px; width:auto; display:block;"/>' +
      '<div style="min-width:0;">' +
        '<div style="font-size:13px; color:#FFFFFF; font-weight:700; letter-spacing:2px; text-transform:uppercase; line-height:1.35; white-space:nowrap;">' + e(C.institution.name) + '</div>' +
        '<div style="font-size:11px; letter-spacing:2px; margin-top:6px; font-weight:600;"><span style="color:#EFEDE7;">Study.</span> <span style="color:#D4AF37;">Learn.</span> <span style="color:#EFEDE7;">Earn.</span></div>' +
        '<div style="display:inline-block; margin-top:10px; padding:3px 11px; border:1px solid #C89B2D; color:#D4AF37; font-size:8.5px; letter-spacing:2.4px; text-transform:uppercase; font-weight:700; border-radius:2px;">Statement of Results</div>' +
      '</div>' +
      '<div style="border-left:1px solid rgba(200,155,45,0.55); padding:4px 0 4px 24px; text-align:right; font-size:9.5px; line-height:1.75; color:#C9D2E0;">' +
        addrLines.join('<br/>') +
        '<div style="margin-top:8px;">' +
          '<span style="color:#EFEDE7;">' + e(C.contact.phone) + '</span><br/>' +
          '<span style="color:#EFEDE7;">' + e(C.contact.email) + '</span><br/>' +
          '<span style="color:#D4AF37; font-weight:600;">' + e(C.contact.website.replace(/^https?:\/\//, '')) + '</span>' +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div style="height:2px; background:#C89B2D;"></div>' +
  '</div>' +
  // ---- Warm transition strip: document meta ----
  '<div style="background:#F7F4ED; border-bottom:1px solid #E3DFD5; padding:' + F.stripV + 'px 57px; display:flex; justify-content:space-between; align-items:center;">' +
    '<div style="font-size:8.5px; letter-spacing:2px; text-transform:uppercase; color:#8A6D1C; font-weight:700;">' + e(L.intake) + ' intake</div>' +
    '<div style="font-size:8.5px; letter-spacing:2px; text-transform:uppercase; color:#8A96A8; font-weight:600;">Issued ' + e(L.stmtDate) + '</div>' +
  '</div>' +
  // ---- Learner information panel ----
  '<div style="margin:' + F.panelTop + 'px 57px 0 57px; border:1px solid #E3DFD5; border-radius:4px; background:#FFFFFF; display:grid; grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);">' +
    '<div style="padding:' + F.panelPad + 'px 18px; border-right:1px solid #EFECE2; min-width:0;">' +
      '<div style="font-size:8.5px; letter-spacing:1.8px; text-transform:uppercase; color:#8A96A8; font-weight:700; margin-bottom:5px;">Learner</div>' +
      '<div style="font-size:13px; font-weight:700; color:#0A1628; margin-bottom:3px;">' + (addrParts[0] || '') + '</div>' +
      '<div style="font-size:10.5px; line-height:1.65; color:#5A6B84;">' + (addrParts.length > 1 ? addrParts.slice(1).join('<br/>') : '') + '</div>' +
    '</div>' +
    '<div style="padding:' + F.panelPad + 'px 18px; display:flex; flex-direction:column; gap:' + Math.max(4, F.panelPad - 6) + 'px; justify-content:center; min-width:0;">' +
      infoRow('Identity No.', e(L.idno)) +
      infoRow('Training format', e(L.trainingFormat)) +
      infoRow('Statement date', e(L.stmtDate)) +
    '</div>' +
  '</div>' +
  '<div style="padding:' + F.titleTop + 'px 57px 0 57px;">' +
    '<div style="font-size:' + F.titleFont + 'px; color:#0A1628; font-weight:800; letter-spacing:-0.2px; line-height:1.25; overflow-wrap:break-word;">' + e(L.courseName) + '</div>' +
    '<div style="font-size:' + F.introFont + 'px; color:#5A6B84; margin-top:6px; line-height:1.45; max-width:620px;">The table below shows your statement of results for the assignments that have been submitted and marked as at the date of this letter. Please refer to the notes shown at the bottom of the table.</div>' +
  '</div>' +
  '<div style="padding:' + F.tableTop + 'px 57px 0 57px;">' +
    '<table style="width:100%; border-collapse:collapse; font-size:' + F.tableFont + 'px; table-layout:fixed;">' +
      '<colgroup><col style="width:13%;"/><col style="width:72%;"/><col style="width:15%;"/></colgroup>' +
      '<tr><td style="padding:0 14px 5px 14px; font-size:8.5px; letter-spacing:1.8px; text-transform:uppercase; color:#8A96A8; font-weight:700; border-bottom:2px solid #0A1628;">Module</td>' +
      '<td style="padding:0 14px 5px 0; font-size:8.5px; letter-spacing:1.8px; text-transform:uppercase; color:#8A96A8; font-weight:700; border-bottom:2px solid #0A1628;">Formative assessment item</td>' +
      '<td style="padding:0 14px 5px 14px; font-size:8.5px; letter-spacing:1.8px; text-transform:uppercase; color:#8A96A8; font-weight:700; text-align:right; border-bottom:2px solid #0A1628;">Result</td></tr>' +
      modRows +
    '</table>' +
  '</div>' +
  '<div style="margin:' + F.sumTop + 'px 57px 0 57px; border:1px solid #E3DFD5; border-radius:4px; overflow:hidden; break-inside:avoid; page-break-inside:avoid;">' + summary + '</div>' +
  '<div style="padding:' + F.notesTop + 'px 57px 0 57px; font-size:' + F.notesFont + 'px; color:#5A6B84; line-height:1.45;">' +
    '<b style="color:#0A1628;">Notes:</b>&nbsp;&nbsp;C &mdash; Competent / Passed&nbsp;&nbsp;&nbsp;NYC &mdash; Not Yet Competent / Failed' +
    '<div style="margin-top:6px;">' + e(P.notePara1) + '</div>' +
    '<div style="margin-top:5px;">' + e(P.notePara2) + '</div>' +
  '</div>' +
  '<div style="flex:1;"></div>' +
  // ---- Matching premium navy footer ----
  '<div style="background:#00112D; margin-top:' + F.footTop + 'px; flex-shrink:0;">' +
    '<div style="height:2px; background:#C89B2D;"></div>' +
    '<div style="padding:11px 57px 4px 57px; position:relative; display:flex; justify-content:center; align-items:center; font-size:8.5px;">' +
      '<div style="color:#C9D2E0; white-space:nowrap;"><b style="color:#FFFFFF;">' + e(C.accreditation.bqa) + '</b>&nbsp;&nbsp;&nbsp;' + e(C.accreditation.tvet) + '&nbsp;&nbsp;&nbsp;<b style="color:#D4AF37;">' + e(C.accreditation.hrdc) + '</b></div>' +
      '<div style="position:absolute; right:57px; top:50%; transform:translateY(-50%); color:#C9D2E0; letter-spacing:1px; white-space:nowrap;"><span style="color:#EFEDE7;">Study.</span> <span style="color:#D4AF37; font-weight:700;">Learn.</span> <span style="color:#EFEDE7;">Earn.</span></div>' +
    '</div>' +
    '<div style="padding:0 57px 12px 57px; font-size:8px; color:#8FA0BC; text-align:center; letter-spacing:0.4px;">' +
      e(L.intake) + ' intake&nbsp;|&nbsp;' + e(L.courseName) + '&nbsp;|&nbsp;Statement of Results&nbsp;|&nbsp;Page 1 of 1' +
    '</div>' +
  '</div>' +
'</div>';
  }

  // ---------- PDF generation ----------
  // {Intake} - {Course code} - {Student name} - {Omang or Passport}.pdf
  // Spaces in names preserved; invalid filename characters removed; no commas or row numbers.
  fileNameFor(L, usedNames) {
    const raw = [L.intake, L.courseCode, L.name, L.idno].join(' - ');
    const base = raw.replace(/[\\/:*?"<>|,]+/g, '').replace(/\s+/g, ' ').trim();
    if (!usedNames) return base + '.pdf';
    let name = base + '.pdf', n = 2;
    while (usedNames.has(name)) { name = base + ' - ' + n + '.pdf'; n++; }
    usedNames.add(name);
    return name;
  }
  async renderPdfBlob(L) {
    // Export wrapper at a neutral origin (0,0). The previous off-screen host (left:-2000px)
    // shifted html2canvas capture coordinates and cropped the left side of every PDF.
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed; left:0; top:0; width:794px; height:1120px; margin:0; padding:0; transform:none; overflow:visible; background:#ffffff; z-index:-1;';
    document.body.appendChild(host);
    window.scrollTo(0, 0);
    try {
      // Fit BEFORE generating: try density presets until scrollWidth/Height fit the fixed A4 canvas
      this.renderFittedInto(host, L);
      const el = host.firstElementChild;
      if (document.fonts && document.fonts.ready) { try { await document.fonts.ready; } catch (e) {} }
      const pre = this.preflightCheck(el);
      if (!pre.widthFits || !pre.heightFits) throw new Error('Statement could not be fitted to one A4 page without cropping (preflight: ' + JSON.stringify(pre) + ')');
      // Full-width assertions: header (first child) and footer (last child) must span the page
      const pageRect = el.getBoundingClientRect();
      const assertFullWidth = (node, name) => {
        const r = node.getBoundingClientRect();
        if (Math.abs(r.left - pageRect.left) > 1 || Math.abs(r.right - pageRect.right) > 1)
          throw new Error(name + ' is not full width (page ' + pageRect.width + 'px, ' + name + ' ' + r.width + 'px)');
      };
      assertFullWidth(el.firstElementChild, 'Statement header');
      assertFullWidth(el.lastElementChild, 'Statement footer');
      // Capture EXACTLY the statement page element, dimensions from its own bounding rect.
      const captureWidth = Math.round(pageRect.width), captureHeight = Math.round(pageRect.height);
      const canvas = await html2canvas(el, {
        scale: 2, useCORS: true, allowTaint: false, backgroundColor: '#ffffff',
        scrollX: 0, scrollY: 0, x: 0, y: 0,
        width: captureWidth, height: captureHeight,
        windowWidth: captureWidth, windowHeight: captureHeight, logging: false
      });
      // Canvas-width preflight: the navy masthead row must reach both canvas edges
      const ctx = canvas.getContext('2d');
      const rowY = Math.round(canvas.height * 0.04);
      const px = ctx.getImageData(0, rowY, canvas.width, 1).data;
      let firstNavy = null, lastNavy = null;
      for (let x = 0; x < canvas.width; x++) {
        const i4 = x * 4;
        if (px[i4] < 35 && px[i4 + 1] < 55 && px[i4 + 2] < 90) { if (firstNavy === null) firstNavy = x; lastNavy = x; }
      }
      if (firstNavy === null || firstNavy > 3 || lastNavy < canvas.width - 4)
        throw new Error('Export canvas failed the full-width header check (canvas ' + canvas.width + 'px, navy ' + firstNavy + '–' + lastNavy + ')');
      // One A4 portrait page, image placed at exactly (0,0) at 210×297mm — no offsets, no extra scaling
      const pdf = new window.jspdf.jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.98), 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
      while (pdf.getNumberOfPages() > 1) pdf.deletePage(pdf.getNumberOfPages());
      return pdf.output('blob');
    } finally { document.body.removeChild(host); }
  }
  // Supabase is optional: with no project configured every hook below is a
  // no-op and generation behaves exactly as it did before.
  sb() {
    const S = window.IABSupabase;
    return (S && S.isEnabled() && S.isSignedIn()) ? S : null;
  }
  async generateSelectedPdf() {
    const L = this.validLearners()[this.state.previewIdx];
    if (!L || this.state.busy) return;
    const S = this.sb();
    // Duplicate check happens BEFORE any work: identity number + course +
    // intake. The operator chooses; nothing is ever silently overwritten.
    if (S) {
      try {
        const existing = await S.findDuplicate(L);
        if (existing) {
          const choice = await S.duplicateDialog(L, existing);
          if (choice !== 'issue') {
            this.log('• ' + L.name + ' — already issued for ' + existing.intake + ' (' + choice + ')', false);
            return;
          }
        }
      } catch (err) { this.log('✗ Duplicate check failed — ' + err.message, true); return; }
    }
    this.setState({ busy: true, prog: { total: 1, done: 0, failed: 0, current: L.name, status: 'Generating…' }, genLog: [] });
    try {
      const blob = await this.renderPdfBlob(L);
      const fname = this.fileNameFor(L);
      // Store first: a download must never claim success for a statement the
      // register failed to record.
      if (S) await S.storeStatement(L, blob, fname, null);
      saveAs(blob, fname);
      this.log('✓ ' + fname + (S ? ' (stored)' : ''), false);
      this.setState({ prog: { total: 1, done: 1, failed: 0, current: '', status: 'Done' } });
    } catch (err) {
      this.log('✗ ' + L.name + ' — ' + err.message, true);
      if (S) S.recordEvent('failure', L.name + ': ' + err.message, null, null);
      this.setState({ prog: { total: 1, done: 0, failed: 1, current: '', status: 'Failed' } });
    }
    this.setState({ busy: false });
  }
  async generateAll() {
    if (this.state.busy) return;
    const list = this.validLearners();
    if (!list.length) return;
    this.cancelFlag = false;
    const zip = new JSZip();
    const usedNames = new Set();
    this.setState({ busy: true, genLog: [], prog: { total: list.length, done: 0, failed: 0, current: '', status: 'Starting…' } });
    const S = this.sb();
    let batchId = null, stored = 0, skipped = 0;
    if (S) {
      try {
        batchId = await S.startBatch({ fileName: this.state.fileName, sheetName: this.state.activeSheet, intake: list[0] && list[0].intake, total: list.length });
      } catch (err) { this.log('• Batch record could not be created — ' + err.message, true); }
    }
    let done = 0, failed = 0;
    for (let i = 0; i < list.length; i++) {
      if (this.cancelFlag) { this.setState({ prog: { total: list.length, done, failed, current: '', status: 'Cancelled — partial ZIP will still download' } }); break; }
      const L = list[i];
      this.setState({ prog: { total: list.length, done, failed, current: L.name, status: 'Generating ' + (i + 1) + ' of ' + list.length + ' — ' + L.name } });
      try {
        // An already-issued learner is skipped, not reissued and not
        // overwritten. The rest of the batch continues.
        if (S) {
          const existing = await S.findDuplicate(L);
          if (existing) { skipped++; this.log('• ' + L.name + ' — already issued for ' + existing.intake + ', skipped', false); continue; }
        }
        const blob = await this.renderPdfBlob(L);
        const fname = this.fileNameFor(L, usedNames);
        zip.file(fname, blob);
        // An isolated storage failure must not lose the local ZIP entry, so it
        // is logged and the batch carries on.
        if (S) {
          try { await S.storeStatement(L, blob, fname, batchId); stored++; }
          catch (err) { this.log('• ' + fname + ' — in ZIP but NOT stored: ' + err.message, true); }
        }
        done++; this.log('✓ ' + fname, false);
      } catch (err) {
        failed++;
        this.log('✗ ' + L.name + ' (row ' + L.rowNum + ') — the PDF could not be rendered. Technical: ' + String(err && err.message || err), true);
        if (S) S.recordEvent('failure', L.name + ' (row ' + L.rowNum + '): ' + String(err && err.message || err), null, batchId);
      }
      await new Promise(r => setTimeout(r, 30));
    }
    if (S && batchId) {
      await S.finishBatch(batchId, { done, failed }, this.cancelFlag ? 'cancelled' : 'complete');
      this.log('Batch summary: ' + done + ' generated, ' + stored + ' stored, ' + skipped + ' already issued, ' + failed + ' failed.', failed > 0);
    }
    if (done > 0) {
      this.setState({ prog: { total: list.length, done, failed, current: '', status: 'Packaging ZIP…' } });
      try {
        const zblob = await zip.generateAsync({ type: 'blob' });
        const intakes = [...new Set(list.map(l => l.intake))];
        const zipName = intakes.length === 1 ? 'iAB Statements - ' + intakes[0] + '.zip' : 'iAB Statements - Multiple Intakes.zip';
        saveAs(zblob, zipName.replace(/[\\/:*?"<>|,]+/g, ''));
      } catch (err) {
        this.log('✗ ZIP packaging failed — the batch may be too large for browser memory. Generate in smaller batches (filter the workbook) and try again.', true);
        this.log('Technical: ' + String(err && err.message || err), true);
      }
    }
    this.setState({ busy: false, prog: { total: list.length, done, failed, current: '', status: this.cancelFlag ? 'Cancelled' : 'Complete' } });
  }
  log(text, isErr) { this.setState(s => ({ genLog: [...s.genLog, { text, style: { color: isErr ? '#C0392B' : '#1E7A45' } }] })); }

  // ---------- downloads ----------
  downloadTemplateXlsx() {
    const headers = ['Registration ID','Full Name','Surname/Last name','First name (s)','Title/Prefix','Email address','Cell Phone No','Date of Birth','Gender','Omang No.','Home address','City','Country','Course','Preferred training method','Mod 1.1','Mod 1.2','Mod 1.3','Mod 2.1','Mod 2.2','Mod 3.1','Mod 3.2','Mod 4.1','Mod 4.2','Mod 5.1','Mod 5.2','Form Tot','Exam Mark','Resit Mark','Overall Mark'];
    const sample = ['IAB-2026MAR-000001','Thato Example','Example','Thato','Ms','thato@example.co.bw','+267 71 000 000','','Female','123456789','Plot 100, Example Ward','Gaborone','Botswana','Introduction to Long Term Insurance','Distance Learning',77,97,87,32,90,97,80,100,100,97,46,82,61,'',67];
    const ws = XLSX.utils.aoa_to_sheet([headers, sample]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'MASTER LIST');
    XLSX.writeFile(wb, 'iAB_Results_Template.xlsx');
  }
  downloadValidationCsv() {
    const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const lines = ['Excel row,Student name,Omang/Passport,Course,Intake,Status,Messages'];
    for (const L of this.state.learners) {
      const status = L.errors.length ? 'Error' : (L.warnings.length ? 'Warning' : 'Valid');
      lines.push([L.rowNum, L.name, L.idno, L.courseName || 'Not identified', L.intake, status, [...L.errors, ...L.warnings].join('; ')].map(q).join(','));
    }
    saveAs(new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), 'iAB_validation_report.csv');
  }

  // ---------- render ----------
  renderVals() {
    const s = this.state;
    const set = (patch, cb) => this.setState(patch, () => { this.persist(); if (cb) cb(); });
    const btn = (active, enabled) => ({
      background: active ? '#C89B2D' : 'transparent', color: active ? '#0A1628' : (enabled ? '#D5DCE8' : '#4A5A75'),
      border: '1px solid ' + (active ? '#C89B2D' : '#33415C'), padding: '7px 16px', fontSize: '12px', letterSpacing: '0.6px',
      borderRadius: '4px', cursor: enabled ? 'pointer' : 'default', fontWeight: active ? 'bold' : 'normal'
    });
    const stepsDef = [
      ['upload', 'Upload', true],
      ['mapping', 'Course & mapping', !!s.headers.length],
      ['validate', 'Validate', !!s.learners.length || !!s.headers.length],
      ['preview', 'Preview', this.validLearners().length > 0],
      ['generate', 'Generate', this.validLearners().length > 0]
    ];
    const go = (id) => () => {
      if (id === 'validate' && !s.learners.length) this.setState({ learners: this.buildLearners(), step: 'validate' });
      else this.setState({ step: id });
    };
    const steps = stepsDef.map(([id, label, enabled], i) => ({
      n: i + 1, label, disabled: !enabled, onClick: enabled ? go(id) : () => {},
      style: btn(s.step === id, enabled)
    }));
    const headerOptions = [{ v: '', label: '— Not mapped —' }, ...s.headers.map(h => ({ v: h.col, label: h.col + ' — ' + h.label }))];
    const mappingFields = this.FIELDS.map(f => ({
      key: f.key, label: f.label, req: f.req ? '*' : '', col: s.mapping[f.key] || '',
      onChange: (e) => { const v = e.target.value; set({ mapping: Object.assign({}, s.mapping, { [f.key]: v }), learners: [] }); }
    }));
    // module map UI: courses present (row mode → all; sheet mode → selected)
    const activeCourses = s.courseMode === 'sheet' ? [s.sheetCourse] : Object.keys(this.COURSES);
    const moduleMapCourses = activeCourses.map(code => {
      const c = this.COURSES[code];
      const cols = s.moduleMap[code] || c.items.map(() => '');
      return { name: c.name, items: c.items.map((it, i) => ({
        module: it.module + ' · ' + it.key, label: it.label, col: cols[i] || '',
        onChange: (e) => { const mm = Object.assign({}, s.moduleMap); mm[code] = [...(mm[code] || c.items.map(() => ''))]; mm[code][i] = e.target.value; set({ moduleMap: mm, learners: [] }); }
      })) };
    });
    const courseOptions = Object.values(this.COURSES).map(c => ({ v: c.code, label: c.name }));
    // validation rows
    const counts = { all: s.learners.length, valid: 0, warning: 0, error: 0 };
    for (const L of s.learners) { if (L.errors.length) counts.error++; else if (L.warnings.length) counts.warning++; else counts.valid++; }
    const filterButtons = [['all', 'All'], ['valid', 'Valid'], ['warning', 'Warnings'], ['error', 'Errors']].map(([id, label]) => ({
      label: label + ' (' + (id === 'all' ? counts.all : counts[id]) + ')',
      onClick: () => this.setState({ filter: id }),
      style: { background: s.filter === id ? '#0A1628' : '#FFFFFF', color: s.filter === id ? '#FFFFFF' : '#5A6B84', border: '1px solid ' + (s.filter === id ? '#0A1628' : '#C9C2B2'), padding: '8px 16px', fontSize: '12px', cursor: 'pointer', borderRadius: '4px', fontWeight: s.filter === id ? 'bold' : 'normal' }
    }));
    const badge = (kind) => ({
      display: 'inline-block', padding: '2px 10px', borderRadius: '3px', fontSize: '10.5px', fontWeight: 'bold', letterSpacing: '0.5px',
      background: kind === 'Valid' ? '#E8F5EC' : kind === 'Warning' ? '#FBF3DC' : '#FDECEC',
      color: kind === 'Valid' ? '#1E7A45' : kind === 'Warning' ? '#8A6D1C' : '#C0392B',
      border: '1px solid ' + (kind === 'Valid' ? '#1E7A45' : kind === 'Warning' ? '#C89B2D' : '#C0392B')
    });
    const visibleRows = s.learners.filter(L => {
      if (s.filter === 'valid') return !L.errors.length && !L.warnings.length;
      if (s.filter === 'warning') return !L.errors.length && L.warnings.length;
      if (s.filter === 'error') return L.errors.length;
      return true;
    }).map(L => {
      const status = L.errors.length ? 'Error' : (L.warnings.length ? 'Warning' : 'Valid');
      const needsCourse = !L.courseCode;
      return {
        rowNum: L.rowNum, name: L.name || '—', idno: L.idno || '—',
        course: L.courseName || '—', hasCourse: !needsCourse, needsCourse,
        courseOverride: s.courseOverrides[L.rowNum] || '',
        onCourse: (e) => { const co = Object.assign({}, this.state.courseOverrides, { [L.rowNum]: e.target.value }); this.setState({ courseOverrides: co }, () => this.setState({ learners: this.buildLearners() })); },
        intake: L.intake, status, badgeStyle: badge(status),
        msg: [...L.errors, ...L.warnings].join(' · ') || 'Ready'
      };
    });
    const valid = this.validLearners();
    const learnerOptions = valid.map((L, i) => ({ v: String(i), label: (i + 1) + '. ' + L.name + ' — ' + L.courseCode + ' (' + L.idno + ')' }));
    const prog = s.prog;
    const pct = prog && prog.total ? Math.round(((prog.done + prog.failed) / prog.total) * 100) : 0;
    const settingsMeta = [
      ['instName', 'Institution name'], ['brand', 'Brand name'], ['tagline', 'Tagline'], ['phone', 'Telephone'],
      ['email', 'Email'], ['website', 'Website'], ['address', 'Address'], ['bqa', 'BQA ETP number'],
      ['tvet', 'TVET number'], ['hrdc', 'HRDC wording'], ['wForm', 'Assignment weighting %'], ['wExam', 'Examination weighting %'],
      ['passOverall', 'Overall pass mark %'], ['passExam', 'Minimum exam mark %'], ['statementDate', 'Default statement date'], ['intake', 'Default intake'],
      ['trainingFormat', 'Default training format'], ['examDate', 'Examination date'], ['resitDate', 'Reassessment date']
    ];
    const st = s.settings || this.defaultSettings();
    const settingFields = settingsMeta.map(([key, label]) => ({
      label, value: st[key] || '',
      onChange: (e) => { const ns = Object.assign({}, st, { [key]: e.target.value }); set({ settings: ns, learners: s.learners.length ? this.buildLearners() : [] }); }
    }));
    const fileStats = s.headers.length ? [
      { label: 'File', value: s.fileName }, { label: 'Type', value: s.fileType },
      { label: 'Worksheets', value: s.sheetNames.join(', ') }, { label: 'Rows found', value: String(s.totalRows) },
      { label: 'Learner rows', value: String(s.populated) }, { label: 'Blank rows ignored', value: String(s.blanks) }
    ] : [];
    return {
      // header/nav
      steps, toggleSettings: () => this.setState({ settingsOpen: !s.settingsOpen }),
      clearSession: () => { this.wb = null; this.setState({ step: 'upload', fileName: '', fileError: '', sheetNames: [], activeSheet: '', headers: [], rows: [], learners: [], previewIdx: 0, prog: null, genLog: [], busy: false }); },
      settingsOpen: s.settingsOpen, settingFields,
      resetSettings: () => set({ settings: this.defaultSettings(), settingsMsg: 'Settings reset to approved defaults.', learners: s.learners.length ? this.buildLearners() : [] }),
      saveSettings: () => { this.persist(); this.setState({ settingsMsg: 'Settings saved on this computer.' }); },
      settingsMsg: s.settingsMsg || '',
      hasSettingsMsg: !!s.settingsMsg,
      exportSettings: () => { const blob = new Blob([JSON.stringify(st, null, 2)], { type: 'application/json' }); saveAs(blob, 'iAB_settings.json'); },
      pickSettingsFile: () => this.settingsFileRef && this.settingsFileRef.current && this.settingsFileRef.current.click(),
      settingsFileRef: this.settingsFileRef,
      onSettingsFile: (e) => {
        const file = e.target.files[0]; e.target.value = '';
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
          try {
            const data = JSON.parse(ev.target.result);
            if (typeof data !== 'object' || data == null) throw new Error('not an object');
            set({ settings: Object.assign(this.defaultSettings(), st, data), settingsMsg: 'Settings imported from ' + file.name + '.', learners: s.learners.length ? this.buildLearners() : [] });
          } catch (err) { this.setState({ settingsMsg: 'Import failed — the file is not valid settings JSON.' }); }
        };
        reader.readAsText(file);
      },
      pickLogo: () => this.logoFileRef && this.logoFileRef.current && this.logoFileRef.current.click(),
      logoFileRef: this.logoFileRef,
      onLogoFile: (e) => {
        const file = e.target.files[0]; e.target.value = '';
        if (!file) return;
        if (!/^image\//.test(file.type)) { this.setState({ settingsMsg: 'Logo must be an image file (PNG recommended).' }); return; }
        const reader = new FileReader();
        reader.onload = (ev) => set({ settings: Object.assign({}, st, { logoData: ev.target.result }), settingsMsg: 'Logo updated.' });
        reader.readAsDataURL(file);
      },
      resetLogo: () => set({ settings: Object.assign({}, st, { logoData: '' }), settingsMsg: 'Official iAB logo restored.' }),
      logoPreviewStyle: { width: '110px', height: '34px', backgroundImage: 'url("' + (st.logoData || 'a9cd2ffb-fceb-4a0c-af04-85ce47b875a3') + '")', backgroundSize: 'contain', backgroundRepeat: 'no-repeat', backgroundPosition: 'center' },
      // upload
      showUpload: s.step === 'upload',
      dropzoneStyle: { border: '2px dashed #C89B2D', background: '#FFFFFF', borderRadius: '6px', padding: '52px 30px', textAlign: 'center', cursor: 'pointer', maxWidth: '640px' },
      pickFile: () => this.fileInputRef && this.fileInputRef.current && this.fileInputRef.current.click(),
      onDragOver: (e) => e.preventDefault(),
      onDrop: (e) => { e.preventDefault(); this.handleFile(e.dataTransfer.files[0]); },
      onFileInput: (e) => { this.handleFile(e.target.files[0]); e.target.value = ''; },
      fileInputRef: this.fileInputRef, fileError: s.fileError, hasErrorDetail: !!s.fileErrorDetail, fileErrorDetail: s.fileErrorDetail || '', sheetNotice: s.sheetNotice || '', hasFile: !!s.headers.length,
      fileStats, activeSheet: s.activeSheet,
      sheetOptions: s.sheetNames.map(n => ({ v: n, label: n })),
      onSheetSelect: (e) => this.loadSheet(e.target.value),
      downloadTemplate: () => this.downloadTemplateXlsx(),
      goMapping: () => set({ step: 'mapping' }),
      // mapping
      showMapping: s.step === 'mapping',
      modeRow: s.courseMode === 'row', modeSheet: s.courseMode === 'sheet',
      setModeRow: () => set({ courseMode: 'row', learners: [] }),
      setModeSheet: () => set({ courseMode: 'sheet', learners: [] }),
      sheetCourse: s.sheetCourse, onSheetCourse: (e) => set({ sheetCourse: e.target.value, learners: [] }),
      courseOptions, courseOptionsWithBlank: [{ v: '', label: 'Select programme…' }, ...courseOptions],
      headerOptions, mappingFields, moduleMapCourses,
      resetMapping: () => { try { const all = JSON.parse(localStorage.getItem('iab_sor_mappings_v1') || '{}'); delete all[this.headerSignature()]; localStorage.setItem('iab_sor_mappings_v1', JSON.stringify(all)); } catch (e) {} const auto = this.autoMap(s.headers); this.setState({ mapping: auto.mapping, moduleMap: auto.moduleMap, learners: [] }); },
      goUpload: () => this.setState({ step: 'upload' }),
      runValidation: () => { this.persist(); this.setState({ learners: this.buildLearners(), step: 'validate', filter: 'all' }); },
      // validation
      showValidate: s.step === 'validate', filterButtons, visibleRows,
      downloadReport: () => this.downloadValidationCsv(),
      noValid: valid.length === 0,
      previewBtnStyle: { background: valid.length ? '#0A1628' : '#B8C0CC', color: '#FFFFFF', border: 'none', padding: '11px 26px', fontSize: '14px', cursor: valid.length ? 'pointer' : 'default', borderRadius: '4px', fontWeight: 'bold' },
      goPreview: () => valid.length && this.setState({ step: 'preview', previewIdx: Math.min(s.previewIdx, valid.length - 1) }),
      goValidate: () => this.setState({ step: 'validate' }),
      // preview
      showPreview: s.step === 'preview',
      previewIdx: String(Math.min(s.previewIdx, Math.max(0, valid.length - 1))),
      learnerOptions,
      onLearnerSelect: (e) => this.setState({ previewIdx: parseInt(e.target.value, 10) || 0 }),
      prevLearner: () => this.setState({ previewIdx: (s.previewIdx - 1 + valid.length) % Math.max(1, valid.length) }),
      nextLearner: () => this.setState({ previewIdx: (s.previewIdx + 1) % Math.max(1, valid.length) }),
      zoomIn: () => this.setState({ zoom: Math.min(2, s.zoom + 0.1) }),
      zoomOut: () => this.setState({ zoom: Math.max(0.3, s.zoom - 0.1) }),
      fitPage: () => { const el = this.previewScrollRef && this.previewScrollRef.current; const w = el ? el.clientWidth - 68 : 700; this.setState({ zoom: Math.min(1.6, w / 794) }); },
      zoomLabel: Math.round(s.zoom * 100) + '%',
      previewFrameStyle: { width: (794 * s.zoom) + 'px', height: (1120 * s.zoom) + 'px', margin: '0 auto', boxShadow: '0 8px 30px rgba(10,22,40,0.35)', background: '#FFFFFF' },
      previewInnerStyle: { transform: 'scale(' + s.zoom + ')', transformOrigin: 'top left', width: '794px' },
      previewRef: this.previewRef, previewScrollRef: this.previewScrollRef,
      generateSelected: () => this.generateSelectedPdf(),
      goGenerate: () => this.setState({ step: 'generate' }),
      // generate
      showGenerate: s.step === 'generate',
      generateSummary: valid.length + ' valid learner statement' + (valid.length === 1 ? '' : 's') + ' ready. ' + (s.learners.length - valid.length) + ' row(s) blocked by errors. Statements are generated one at a time to keep browser memory low, then packaged into a single ZIP.',
      srcWorkbook: s.overallSource === 'workbook', srcCalculated: s.overallSource === 'calculated',
      setSrcWorkbook: () => this.setState({ overallSource: 'workbook' }, () => this.setState({ learners: this.buildLearners() })),
      setSrcCalculated: () => this.setState({ overallSource: 'calculated' }, () => this.setState({ learners: this.buildLearners() })),
      busy: s.busy, notBusy: !s.busy,
      genAllStyle: { background: s.busy ? '#B8C0CC' : '#0A1628', color: '#FFFFFF', border: 'none', padding: '12px 26px', fontSize: '14px', fontWeight: 'bold', cursor: s.busy ? 'default' : 'pointer', borderRadius: '4px' },
      genOneStyle: { background: s.busy ? '#EDE7D8' : '#C89B2D', color: '#0A1628', border: 'none', padding: '12px 22px', fontSize: '14px', fontWeight: 'bold', cursor: s.busy ? 'default' : 'pointer', borderRadius: '4px' },
      cancelStyle: { background: 'transparent', border: '1px solid ' + (s.busy ? '#C0392B' : '#C9C2B2'), color: s.busy ? '#C0392B' : '#B8C0CC', padding: '12px 22px', fontSize: '14px', cursor: s.busy ? 'pointer' : 'default', borderRadius: '4px' },
      generateAllZip: () => this.generateAll(),
      cancelBatch: () => { this.cancelFlag = true; },
      progressVisible: !!prog,
      progressLabel: prog ? (prog.current ? 'Processing: ' + prog.current : prog.status) : '',
      progressPct: pct,
      progressBarStyle: { height: '100%', width: pct + '%', background: 'linear-gradient(90deg,#C89B2D,#D4AF37)', transition: 'width 0.2s' },
      progTotal: prog ? prog.total : 0, progDone: prog ? prog.done : 0, progFailed: prog ? prog.failed : 0,
      progStatus: prog ? prog.status : '',
      hasLog: s.genLog.length > 0, genLog: s.genLog
    };
  }
}
