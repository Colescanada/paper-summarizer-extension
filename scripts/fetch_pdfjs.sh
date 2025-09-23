#!/usr/bin/env bash
# Simple script to download pdf.js builds into the extension's pdfjs/ folder.
# Usage: ./scripts/fetch_pdfjs.sh

set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p pdfjs

PDFJS_VERSION="2.16.105"
CDN_BASE="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VERSION}"

echo "Downloading pdf.min.js and pdf.worker.min.js (version ${PDFJS_VERSION}) into ./pdfjs/"

curl -fsSL "${CDN_BASE}/pdf.min.js" -o pdfjs/pdf.min.js
curl -fsSL "${CDN_BASE}/pdf.worker.min.js" -o pdfjs/pdf.worker.min.js

echo "Downloaded to pdfjs/"

echo "Note: if the CDN fails due to network or CSP restrictions, download the files manually from https://github.com/mozilla/pdf.js/releases and place them in the pdfjs/ folder."}{