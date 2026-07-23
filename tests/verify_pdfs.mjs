/* Statement output verification.
 *
 * Loads the built index.html in a real browser, evaluates the REAL application
 * source (src/app.jsx) the same way the dc runtime does — new Function(...)
 * with a DCLogic base — and drives buildLearners() and renderPdfBlob() directly.
 *
 * That means these checks run the actual course configuration, the actual
 * mark calculations, the actual C/NYC rules, the actual fit presets, the actual
 * html2canvas capture and the actual jsPDF page setup. Nothing is reimplemented
 * here, so a regression in any of them fails this file.
 *
 * All learner data below is fictional.
 *
 * Usage: NODE_PATH=<playwright> node tests/verify_pdfs.mjs
 */
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Playwright is resolved through CommonJS so NODE_PATH (or PLAYWRIGHT_MODULE)
// can point at an existing install instead of forcing one into this repo.
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT = path.join(ROOT, 'verification-out');
const PORT = 8791;

const fail = [];
const pass = [];
function check(name, ok, detail = '') {
  (ok ? pass : fail).push(name);
  console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (detail ? '  — ' + detail : ''));
}

// ---------------------------------------------------------------------------
// Fictional workbook. Column AT deliberately carries the reassessment mark so
// the "Column AT reassessment" path is exercised literally.
// ---------------------------------------------------------------------------
const MODULE_COLS = ['P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z'];
const MAPPING = {
  name: 'B', omang: 'J', regId: 'A', addr1: 'K', city: 'L', country: 'M',
  courseName: 'N', trainingFormat: 'O',
  formativeTotal: 'AR', examMark: 'AS', resitMark: 'AT', overallResult: 'AU'
};

const CASES = [
  {
    id: 'LTI-standard', course: 'Introduction to Long Term Insurance',
    desc: 'LTI, all eleven assessments populated',
    marks: [77, 97, 87, 72, 90, 97, 80, 100, 88, 97, 76], exam: 82, resit: '', form: 86, overall: 85
  },
  {
    id: 'STI-blank-modules', course: 'Introduction to Short Term Insurance: Personal Lines',
    desc: 'STI with whole modules left blank (must be omitted, not printed as zero)',
    marks: [68, 74, '', '', 81, '', '', 77, 90, '', ''], exam: 64, resit: '', form: 78, overall: 68
  },
  {
    id: 'HCBA-zero-marks', course: 'Introduction to Healthcare & Healthcare Benefits Administration',
    desc: 'HCBA with genuine zero marks (0 is a real mark, not a blank)',
    marks: [0, 55, 0, 71, 0, 62, 48], exam: 41, resit: '', form: 34, overall: 39
  },
  {
    id: 'WMT-column-AT-resit', course: 'Introduction to Wealth Management',
    desc: 'WMT with a Column AT reassessment mark replacing a failed exam',
    marks: [61, 70, 58, 66, 72, 55, 69, 74, 63, 60], exam: 34, resit: 58, form: 65, overall: 60
  },
  {
    id: 'LTI-long-content', course: 'Introduction to Long Term Insurance',
    desc: 'LTI worst-case density — every assessment populated, longest wording',
    marks: [100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100], exam: 99, resit: 97, form: 100, overall: 99
  }
];

function buildRow(c, i) {
  const cells = {
    A: 'IAB-2026MAR-00000' + (i + 1),
    B: ['Thato Molefe', 'Neo Dintwe', 'Kagiso Serame', 'Lorato Phiri', 'Boitumelo Kgosi'][i],
    J: '10' + (i + 1) + '234567',
    K: 'Plot ' + (100 + i) + ', Example Ward',
    L: 'Gaborone', M: 'Botswana',
    N: c.course, O: 'Distance Learning',
    AR: c.form, AS: c.exam, AU: c.overall
  };
  if (c.resit !== '') cells.AT = c.resit;
  c.marks.forEach((m, idx) => { if (m !== '') cells[MODULE_COLS[idx]] = m; });
  return { rowNum: i + 2, cells, disp: {}, errs: {} };
}

async function main() {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });

  const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 900));

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 1200 } });
  const consoleErrors = [];
  page.on('pageerror', e => consoleErrors.push(String(e.message)));
  // Served from a subdirectory, exactly as GitHub Pages does: any absolute or
  // missing asset reference shows up here as a 4xx/5xx or a failed request.
  const badResponses = [];
  page.on('response', r => { if (r.status() >= 400) badResponses.push(r.status() + ' ' + r.url()); });
  page.on('requestfailed', r => badResponses.push('FAILED ' + r.url()));

  try {
    await page.goto(`http://127.0.0.1:${PORT}/index.html`, { waitUntil: 'load' });
    await page.waitForFunction(
      () => window.XLSX && window.jspdf && window.html2canvas && window.JSZip && window.saveAs,
      null, { timeout: 60000 }
    );
    check('bundle boots and all vendor libraries load', true);

    // The Supabase layer must be present and must NOT have auto-connected.
    const layer = await page.evaluate(() => ({
      present: !!window.IABSupabase,
      enabled: window.IABSupabase ? window.IABSupabase.isEnabled() : null,
      signedIn: window.IABSupabase ? window.IABSupabase.isSignedIn() : null
    }));
    check('Supabase layer is loaded from the bundle', layer.present);
    check('Supabase is not configured until an operator connects it', layer.enabled === false);
    check('no session is assumed on a fresh load', layer.signedIn === false);

    // Evaluate the real application source exactly as the dc runtime does.
    const setup = await page.evaluate(async () => {
      // Read the source from the live document, NOT from src/app.jsx on disk:
      // by this point the loader has rewritten every bundled-resource uuid to a
      // blob URL, so this is byte-for-byte what actually runs in production.
      const el = document.querySelector('script[data-dc-script]');
      if (!el) throw new Error('shipped application script not found in the DOM');
      const src = el.textContent;
      class DCLogic {
        constructor() { this.state = {}; }
        setState(patch, cb) {
          const p = typeof patch === 'function' ? patch(this.state) : patch;
          Object.assign(this.state, p);
          if (cb) cb();
        }
        forceUpdate() {}
      }
      const Component = new Function('DCLogic', 'React',
        src + '\n;return Component;')(DCLogic, window.React);
      const inst = new Component();
      inst.state = Object.assign({}, inst.state, {
        settings: inst.defaultSettings(), overallSource: 'workbook',
        rows: [], mapping: {}, moduleMap: {}, courseOverrides: {}, courseMode: 'row'
      });
      window.__inst = inst;
      return { courses: Object.keys(inst.COURSES) };
    });
    check('all four course configurations present', setup.courses.join(',') === 'LTI,STI,HCBA,WMT', setup.courses.join(','));

    // Run buildLearners over the fictional workbook.
    const learners = await page.evaluate(({ rows, mapping, moduleCols }) => {
      const inst = window.__inst;
      const moduleMap = {};
      for (const code of Object.keys(inst.COURSES)) {
        moduleMap[code] = inst.COURSES[code].items.map((_, i) => moduleCols[i] || '');
      }
      Object.assign(inst.state, { rows, mapping, moduleMap });
      const built = inst.buildLearners();
      window.__learners = built;
      return built.map(L => ({
        name: L.name, courseCode: L.courseCode, intake: L.intake, idno: L.idno,
        valid: L.valid, errors: L.errors,
        shownMarks: L.marks.filter(m => m.mark != null).length,
        totalMarks: L.marks.length,
        zeroMarks: L.marks.filter(m => m.mark === 0).length,
        formative: L.formative, exam: L.exam, resit: L.resit, overall: L.overall,
        fileName: inst.fileNameFor(L)
      }));
    }, { rows: CASES.map(buildRow), mapping: MAPPING, moduleCols: MODULE_COLS });

    // ---- behavioural assertions on the real calculation output -------------
    const byId = {};
    CASES.forEach((c, i) => { byId[c.id] = learners[i]; });

    check('every fictional learner validates', learners.every(l => l.valid),
      JSON.stringify(learners.filter(l => !l.valid).map(l => l.errors)));

    check('all four courses identified from the workbook',
      ['LTI', 'STI', 'HCBA', 'WMT'].every(c => learners.some(l => l.courseCode === c)),
      learners.map(l => l.courseCode).join(','));

    const blank = byId['STI-blank-modules'];
    check('blank modules are omitted, not printed as zero',
      blank.shownMarks === 5 && blank.totalMarks === 11,
      `shown ${blank.shownMarks} of ${blank.totalMarks}`);

    const zero = byId['HCBA-zero-marks'];
    check('zero is treated as a real mark, not a blank',
      zero.zeroMarks === 3 && zero.shownMarks === 7,
      `zeros ${zero.zeroMarks}, shown ${zero.shownMarks}`);

    const at = byId['WMT-column-AT-resit'];
    check('Column AT reassessment mark is read', at.resit === 58, `resit=${at.resit}`);
    check('Column AT reassessment replaces the failed exam in the overall result',
      at.exam === 34 && at.overall != null && at.overall >= 50,
      `exam=${at.exam} resit=${at.resit} overall=${at.overall}`);

    check('filenames keep the approved {Intake} - {Course} - {Name} - {ID} shape',
      learners.every(l => new RegExp(`^${l.intake} - ${l.courseCode} - .+ - ${l.idno}\\.pdf$`).test(l.fileName)),
      learners[0].fileName);

    // ---- generate the PDFs -------------------------------------------------
    for (let i = 0; i < CASES.length; i++) {
      const c = CASES[i];
      const res = await page.evaluate(async (idx) => {
        const inst = window.__inst;
        const L = window.__learners[idx];
        try {
          const blob = await inst.renderPdfBlob(L);
          const buf = new Uint8Array(await blob.arrayBuffer());
          let bin = '';
          for (let j = 0; j < buf.length; j += 0x8000) {
            bin += String.fromCharCode.apply(null, buf.subarray(j, j + 0x8000));
          }
          return { ok: true, b64: btoa(bin), bytes: buf.length };
        } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
      }, i);

      if (!res.ok) { check(`${c.id}: PDF generated`, false, res.error); continue; }
      const file = path.join(OUT, c.id + '.pdf');
      fs.writeFileSync(file, Buffer.from(res.b64, 'base64'));
      check(`${c.id}: PDF generated (${c.desc})`, true, `${res.bytes} bytes`);

      // pdfinfo is the independent check — the page count and media box come
      // from the file itself, not from anything the app claims.
      const info = execFileSync('pdfinfo', [file], { encoding: 'utf8' });
      const pages = /Pages:\s+(\d+)/.exec(info);
      const size = /Page size:\s+([\d.]+) x ([\d.]+) pts(?:\s+\(([^)]+)\))?/.exec(info);
      const w = size ? parseFloat(size[1]) : 0, h = size ? parseFloat(size[2]) : 0;

      check(`${c.id}: exactly one page`, pages && pages[1] === '1', info.match(/Pages:.*/)?.[0]);
      check(`${c.id}: A4 portrait (595 x 842 pt)`,
        Math.abs(w - 595.276) < 1.5 && Math.abs(h - 841.89) < 1.5,
        `${w} x ${h}` + (size && size[3] ? ` (${size[3]})` : ''));
    }

    // ---- no-overflow proof, measured in the DOM ---------------------------
    const fitAll = await page.evaluate(() => {
      const inst = window.__inst;
      const out = [];
      for (const L of window.__learners) {
        const host = document.createElement('div');
        host.style.cssText = 'position:fixed; left:0; top:0; width:794px; height:1120px; overflow:visible; z-index:-1;';
        document.body.appendChild(host);
        const lvl = inst.renderFittedInto(host, L);
        const el = host.firstElementChild;
        const pre = inst.preflightCheck(el);
        out.push({ name: L.name, level: lvl, ...pre, w: el.clientWidth, h: el.clientHeight });
        document.body.removeChild(host);
      }
      return out;
    });
    for (const f of fitAll) {
      check(`fit/preflight ${f.name}: no crop or overflow`,
        f.widthFits && f.heightFits && f.overflowingElements === 0 && f.w === 794 && f.h === 1120,
        `preset ${f.level}, ${f.w}x${f.h}, overflowing ${f.overflowingElements}`);
    }

    check('no uncaught page errors during generation', consoleErrors.length === 0,
      consoleErrors.slice(0, 3).join(' | '));
    check('no missing or failed assets over HTTP', badResponses.length === 0,
      badResponses.slice(0, 3).join(' | '));
  } finally {
    await browser.close();
    server.kill();
  }

  console.log(`\n${pass.length} passed, ${fail.length} failed`);
  if (fail.length) { console.log('FAILED: ' + fail.join(', ')); process.exit(1); }
  console.log('PDFs written to verification-out/');
}

main().catch(e => { console.error(e); process.exit(1); });
