Paper Summarizer — Browser Extension
=====================================

A lightweight browser extension that extracts text from PDF pages (using PDF.js) and generates plain-language paper summaries using an AI model.

Quick status
------------
- Extraction fixes: The extension avoids evaluating fetched JS strings (avoids CSP 'unsafe-eval' errors) and instead injects a bundled `pdf.min.js` from `pdfjs/` via the Scripting API.
- Local PDF.js: `pdfjs/pdf.min.js` and `pdfjs/pdf.worker.min.js` should live in the `pdfjs/` directory (a helper script is provided to fetch them).

Install (developer / unpacked)
------------------------------
1. Clone or download this repository.
2. Ensure `pdfjs/pdf.min.js` and `pdfjs/pdf.worker.min.js` exist in the `pdfjs/` folder. You can fetch them with the provided script:

```bash
# from the project root
chmod +x scripts/fetch_pdfjs.sh
./scripts/fetch_pdfjs.sh
```

3. Open Chrome (or Edge) and go to chrome://extensions. Enable Developer mode.
4. Click "Load unpacked" and select the project folder.

Usage
-----
- Navigate to a PDF in your browser.
- Open the extension popup.
- Click "Detect" to have the extension inspect the page and (if possible) locate the raw PDF URL.
- Click "Summarize" to extract text and generate an AI summary. If the extension detects the page is a viewer that may block injection, it will suggest (or open) the raw PDF URL in a new tab and retry extraction there.

Developer notes
---------------
- Extraction logic: `content.js` contains `fetchAndExtractPDF(url)` and `loadPDFJS()`.
  - `loadPDFJS()` no longer evaluates JS strings; it expects the page to already have `window.pdfjsLib` (injected by the popup via `chrome.scripting.executeScript({ files: [...] })`). If `pdfjsLib` is missing, it rejects with `PDFJS_NOT_LOADED`.
  - This avoids CSP eval errors.
- Popup logic: `popup.js` probes the page for `pdfjsLib`, injects `pdfjs/pdf.min.js` when needed, sets `window.pdfjsLib.GlobalWorkerOptions.workerSrc` to `pdfjs/pdf.worker.min.js`, and then asks the content script to extract.

Troubleshooting
---------------
- "Refused to evaluate a string as JavaScript" errors:
  - This indicates the page blocks `unsafe-eval`. The extension avoids this now; make sure you have the local `pdfjs/` files and that the extension is reloaded in chrome://extensions.
- Extraction returns no meaningful text:
  - Open DevTools in the PDF tab (not the popup) and look for logs prefixed with `[paper-summarizer]`.
  - If the content is CSS or an image-based PDF, PDF.js may not extract text. Try a different paper or check the raw PDF URL.

Files of interest
-----------------
- `content.js` — content script that fetches PDF data and extracts text via PDF.js.
- `popup.js` — popup UI and injection logic.
- `styles.css`, `popup.html` — UI.
- `scripts/fetch_pdfjs.sh` — downloads `pdf.min.js` and `pdf.worker.min.js` into `pdfjs/`.
- `docs/EXTRACTION.md` — in-depth notes on the CSP issue and fixes.

Next improvements
-----------------
- Automatic open-and-extract fallback when injection fails (optional automation).
- Background download + extraction fallback (requires additional permissions and UX changes).
- Improved heuristics to find raw PDF links on complex pages.

License & disclaimers
---------------------
- This project is provided as-is for personal use and experimentation. Be mindful of copyright when extracting and summarizing papers.

Feedback
--------
If you'd like refinements to the UI, better heuristics, or a hosted proxy fallback, tell me which and I'll prototype it.