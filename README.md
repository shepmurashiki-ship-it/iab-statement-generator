# iAB Statement of Results Generator

Browser-based tool for Insurance Academy of Botswana administrators: upload an intake results workbook (Excel/CSV) and generate one A4 portrait PDF Statement of Results per learner — individually or as a batch ZIP.

**Live app:** enable GitHub Pages on this repository (Settings → Pages → Deploy from branch → `main` → `/ (root)`), then share the URL it gives you.

## Privacy

Student information is processed locally in this browser and is not uploaded to an external server. The app is fully static: no backend, no database, no API keys, no analytics, no tracking. External requests are limited to loading open-source libraries (SheetJS, jsPDF, html2canvas, JSZip, FileSaver) and fonts from public CDNs — these requests never contain learner data.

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

## Accreditation

BQA ETP No.: ETP0198 · TVET No.: TVET 000700 · HRDC ACCREDITED

© Insurance Academy of Botswana. Study. Learn. Earn.
