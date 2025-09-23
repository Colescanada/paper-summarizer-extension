PDF Extraction Diagnosis & Fixes

Summary
-------
This document explains the original CSP-related extraction failure, the fixes implemented, and the follow-up UX and feature changes added since the initial repair.

Problem (short)
---------------
Many PDF viewers and publisher pages enforce strict Content Security Policies (CSP). The extension originally tried to fetch `pdf.min.js` and evaluate it as a string inside the page (via `new Function` / `eval`), which is blocked by 'unsafe-eval' restrictions and caused runtime failures.

Root cause
----------
- The content script evaluated fetched JS as a string which triggers CSP failures on many viewers.
- That evaluation pattern is brittle on modern sites and blocked by common CSPs.

What changed (high level)
-------------------------
- Removed string-eval entirely from `content.js`.
- Switched to a popup-led injection strategy: the popup probes for `window.pdfjsLib` and, if absent, injects the bundled `pdfjs/pdf.min.js` using `chrome.scripting.executeScript`, then sets `GlobalWorkerOptions.workerSrc` to the extension-bundled worker.
- Added paged extraction and a "Dive deeper" flow: the content script now supports extracting a page range (startPage / maxPages) and returns metadata (startPage, endPage, pagesExtracted, totalPages). The popup uses that metadata to show pages status and request additional chunks on demand.
- UX refinements: removed the inline copy-snippet feature (it created layout complexity), added clearer Quick Stats that state which pages were read (defaults to the first chunk), and polished the popup visuals and micro-animations for smoother feedback.

Why this approach
------------------
- Injecting a concrete script file via the Scripting API avoids string evaluation issues that CSP blocks.
- Keeping PDF.js in the page context (with a worker URL) matches how PDF.js expects to run and avoids cross-context pitfalls.

New behaviors you should know about
----------------------------------
- Paged extraction / Dive deeper
  - The content script's extraction function accepts `options.startPage` and `options.maxPages` and returns an object containing extracted text plus page metadata: `{ text, pagesExtracted, startPage, endPage, totalPages }`.
  - The popup initially extracts the first chunk (default 8 pages) and displays Quick Stats including a pages-read note. If more pages exist, a "Dive deeper (more pages)" button appears. Clicking it requests the next chunk and appends the text, then re-runs the AI summarizer on the accumulated text.

- Quick Stats and page attribution
  - The Quick Stats area now explicitly states which pages were analyzed. Before any extraction it says "Pages read: first 8 pages (use 'Dive deeper' to read more)". After extraction it shows the actual pages read (for example: "Pages read: 1–8 of 24").

- Removed copy-snippet buttons
  - The UI no longer injects small copy buttons next to quoted locate snippets; this reduced layout complexity and avoided placement issues in the popup.

- Visual polish (non-functional)
  - The popup received cosmetic updates (softer spacing, glossy buttons, frosted/glass summary card, and a subtle entrance animation when the summary updates). These are purely visual and do not affect extraction or AI behavior.

How the injection and extraction flow works now (detailed)
-------------------------------------------------------
1. The popup probes the active tab for `window.pdfjsLib` using `chrome.scripting.executeScript`.
2. If not present, the popup injects the bundled `pdfjs/pdf.min.js` using the Scripting API and sets the worker URL to the extension resource: `chrome.runtime.getURL('pdfjs/pdf.worker.min.js')`.
3. The popup then sends a message to the content script: `{ action: 'extractPDF', url?, options? }`.
4. The content script uses `window.pdfjsLib` to load and parse the PDF, extracting text from the requested pages and returning the cleaned text plus page metadata. If the library is not loaded it returns an error code `PDFJS_NOT_LOADED`.

Limitations and edge-cases
--------------------------
- Viewers in `chrome-extension://`, `blob:` or other special frames can still block meaningful injection. For those, the popup shows an "Open raw PDF" helper which opens the direct .pdf URL in a new tab where extraction is more likely to succeed.
- Some PDFs may yield mostly layout/CSS text rather than meaningful academic prose (for scanned images or heavily CSS-styled pages); the extension attempts heuristics to detect and warn when extraction appears to be non-academic.
- A background-download-and-extract fallback (safer for stubborn viewers) is possible but requires extra permissions and UX decisions; it's not implemented by default.

How to test (updated)
---------------------
1. Ensure `pdfjs/pdf.min.js` and `pdfjs/pdf.worker.min.js` are present and that `manifest.json` exposes them in `web_accessible_resources`.
2. Load the unpacked extension in Chrome/Edge (Dev mode).
3. Visit a PDF on a site with or without strict CSP and open the popup.
   - Click "Detect PDF" then "AI Summarize Paper". The popup will inject pdf.js if needed and request extraction.
   - After the first extraction you should see the Quick Stats with a pages-read note and, if applicable, a "Dive deeper (more pages)" button.
   - Click "Dive deeper" to fetch the next chunk; the popup appends those pages and re-runs the AI summarizer on the combined text.
4. Check logs:
   - Popup console messages prefixed with `[paper-summarizer-popup]`.
   - Page console (content script) messages prefixed with `[paper-summarizer]`.

Files changed (recent)
----------------------
- `content.js` — removed string-eval loading, added paged extraction support and clear `PDFJS_NOT_LOADED` error, improved logging.
- `popup.js` — probe-and-inject logic for `pdfjs/pdf.min.js`, workerSrc setting, paged extraction orchestration (Dive deeper), Quick Stats pages reporting, and AI summarization orchestration.
- `popup.html` / `styles.css` — cosmetic UI polish, glossy buttons and micro-animations (visual only).
- `pdfjs/` — bundled `pdf.min.js` and `pdf.worker.min.js` (download helper at `scripts/fetch_pdfjs.sh`).

Security / developer notes
-------------------------
- Never hardcode API keys. The popup stores the user-provided Gemini API key in `chrome.storage.sync` (user provided). Avoid committing keys to source control.

Next steps and suggestions
-------------------------
- (Optional) Implement the background-download fallback to extract PDFs the popup cannot inject into automatically.
- (Optional) Implement an incremental summarization strategy where each chunk is summarized and only the summaries are merged, reducing token consumption.
- (Optional) If you'd like, I can add a small section describing how to commit and push the repo to GitHub safely, including ignoring secrets.

Contact / Notes
----------------
If you want me to add any of the optional features, or if you'd like the README updated with quick testing commands and a screenshot of the new UI, tell me which and I'll add it.
