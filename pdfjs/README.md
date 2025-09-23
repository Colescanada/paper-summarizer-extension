Place the following files into this folder to bundle PDF.js with the extension:

1) pdf.min.js
   - From the official pdf.js builds. Example CDN (for reference only):
     https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.min.js

2) pdf.worker.min.js
   - Example CDN (for reference only):
     https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js

Why bundle locally?
- Avoids Content-Security-Policy failures on pages that block external scripts.
- Avoids runtime dependency on external CDNs.

How to get the files:
- Download the latest stable release from https://github.com/mozilla/pdf.js/releases
- Or fetch the two files from a CDN and save them into this folder.

After adding these files, reload the extension in chrome://extensions to use the local copies.