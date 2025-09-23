
// Listen for messages from popup
// Fetch PDF and extract text using PDF.js
async function fetchAndExtractPDF(url, options = {}) {
    try {
        console.log('[paper-summarizer] Fetching PDF from:', url);
        console.time('[paper-summarizer] fetchTime');
        
        // Load PDF.js dynamically
        await loadPDFJS();
        
        // Fetch the PDF file
        const response = await fetch(url);
        console.log('[paper-summarizer] Fetch response status:', response.status);
        try {
            console.log('[paper-summarizer] Content-Type:', response.headers.get('content-type'));
        } catch (e) {
            console.warn('[paper-summarizer] Could not read response headers', e);
        }
        if (!response.ok) {
            throw new Error(`Failed to fetch PDF: ${response.status}`);
        }
        
        const arrayBuffer = await response.arrayBuffer();
    const uint8Array = new Uint8Array(arrayBuffer);
    console.log('[paper-summarizer] PDF downloaded, bytes:', uint8Array.byteLength);
    console.timeEnd('[paper-summarizer] fetchTime');
        
        // Use PDF.js to extract text
    console.log('[paper-summarizer] Initializing PDF.js getDocument...');
    const pdf = await pdfjsLib.getDocument({data: uint8Array}).promise;
    console.log('[paper-summarizer] PDF.js loaded, numPages:', pdf.numPages);
        let fullText = '';

        // Paging options: allow callers to request a startPage and an end (maxPages).
        const totalPages = pdf.numPages;
        const defaultChunk = 8;
        const startPage = options && options.startPage ? Number(options.startPage) : 1;
        const requestedMax = options && options.maxPages ? Number(options.maxPages) : Math.min(totalPages, defaultChunk);
        // Normalize requested range
        const from = Math.max(1, Math.min(startPage, totalPages));
        const to = Math.max(from, Math.min(requestedMax, totalPages));
        console.log(`Extracting pages ${from} → ${to} (of ${totalPages})`);
        
        for (let pageNum = from; pageNum <= to; pageNum++) {
            const page = await pdf.getPage(pageNum);
            console.log(`[paper-summarizer] Getting page ${pageNum}`);
            const textContent = await page.getTextContent();
            
            let pageText = '';
            textContent.items.forEach(item => {
                if (item.str && item.str.trim()) {
                    // Filter out CSS-like content and formatting code
                    const text = item.str.trim();
                    if (!isCSSOrCode(text)) {
                        pageText += text + ' ';
                    }
                }
            });
            
            // Only add page if it has substantial content
            if (pageText.trim().length > 50) {
                // Prefix each page with a simple machine-readable page marker so the
                // downstream AI prompt can point users to the exact page to investigate.
                // Format: [[PAGE:3]] followed by the page text.
                fullText += `[[PAGE:${pageNum}]]\n` + pageText + '\n\n';
                console.log(`[paper-summarizer] Page ${pageNum}: extracted ${pageText.length} characters`);
            }
        }
        
        // Clean up the extracted text
        fullText = cleanExtractedText(fullText);
        
    console.log(`[paper-summarizer] Total cleaned text length: ${fullText.length} characters`);
        
        if (fullText.length < 200) {
            throw new Error('Could not extract meaningful text from this PDF');
        }
        
        // Check if the content looks like academic paper content
        if (!hasAcademicContent(fullText)) {
            throw new Error('Extracted content appears to be CSS code, not paper content');
        }
        
        // Return extracted text plus metadata about pages
        return {
            text: fullText,
            pagesExtracted: to >= from ? (to - from + 1) : 0,
            startPage: from,
            endPage: to,
            totalPages: totalPages
        };
        
    } catch (error) {
        console.error('[paper-summarizer] PDF fetch and extraction error:', error && error.stack ? error.stack : error);
        throw error;
    }
}

// Filter out CSS, HTML, and code-like content
function isCSSOrCode(text) {
    const cssIndicators = [
        'font-family:', 'margin:', 'padding:', 'background:', 'color:',
        'display:', 'position:', 'width:', 'height:', 'border:',
        'text-align:', 'vertical-align:', 'overflow:', 'z-index:',
        '{', '}', '/*', '*/', 'px', 'em', 'rem', '%'
    ];
    
    const htmlIndicators = [
        '<div', '<span', '<p>', '</div>', '</span>', '</p>',
        'class=', 'id=', 'style=', 'href=', 'src='
    ];
    
    const codeIndicators = [
        'function(', 'return ', 'var ', 'let ', 'const ',
        'if (', 'for (', 'while (', '=>', '===', '!=='
    ];
    
    const allIndicators = [...cssIndicators, ...htmlIndicators, ...codeIndicators];
    
    return allIndicators.some(indicator => 
        text.toLowerCase().includes(indicator.toLowerCase())
    );
}

// Clean up extracted text
function cleanExtractedText(text) {
    return text
        // Remove excessive whitespace
        .replace(/\s+/g, ' ')
        // Remove lines that are mostly numbers/symbols
        .replace(/^\s*[0-9\.\-\*\+\=\|\{\}\[\]]+\s*$/gm, '')
        // Remove very short lines (likely formatting artifacts)
        .split('\n')
        .filter(line => line.trim().length > 3)
        .join('\n')
        // Clean up spacing
        .trim();
}

// Check if content looks like academic paper content
function hasAcademicContent(text) {
    const academicKeywords = [
        'abstract', 'introduction', 'method', 'result', 'conclusion',
        'research', 'study', 'analysis', 'data', 'experiment',
        'hypothesis', 'theory', 'model', 'algorithm', 'paper',
        'we present', 'we propose', 'we show', 'we demonstrate',
        'figure', 'table', 'section', 'reference', 'citation'
    ];
    
    const lowerText = text.toLowerCase();
    const foundKeywords = academicKeywords.filter(keyword => 
        lowerText.includes(keyword)
    );
    
    // Should have at least 3 academic keywords and reasonable length
    return foundKeywords.length >= 3 && text.length > 500;
}

// Load PDF.js dynamically from CDN if it's not already present on the page.
// This returns when `window.pdfjsLib` is available and workerSrc is configured.
function loadPDFJS() {
    // Simplified loader: do NOT evaluate strings. String-eval (new Function / eval)
    // can be blocked by page CSP (unsafe-eval). Instead, we expect the extension
    // to inject the bundled `pdfjs/pdf.min.js` using the Scripting API before
    // calling extraction. If `pdfjsLib` is present we configure workerSrc and
    // resolve; otherwise we fail fast with a clear error so the popup can inject.
    return new Promise((resolve, reject) => {
        try {
            if (window.pdfjsLib) {
                try {
                    if (window.pdfjsLib.GlobalWorkerOptions && !window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
                        const localWorker = (chrome && chrome.runtime && chrome.runtime.getURL)
                            ? chrome.runtime.getURL('pdfjs/pdf.worker.min.js')
                            : 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js';
                        window.pdfjsLib.GlobalWorkerOptions.workerSrc = localWorker;
                    }
                } catch (e) {
                    console.warn('[paper-summarizer] Could not set workerSrc on pdfjsLib:', e);
                }
                return resolve();
            }

            // If pdfjs is not available, prefer that the popup/extension inject the
            // bundled script using chrome.scripting.executeScript({ files: [...] }).
            // Throw a clear, machine-detectable error so callers can attempt injection.
            const err = new Error('PDFJS_NOT_LOADED');
            err.code = 'PDFJS_NOT_LOADED';
            return reject(err);
        } catch (err) {
            return reject(err);
        }
    });
}

// Listen for messages from the popup to extract PDF text
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || message.action !== 'extractPDF') return;

    (async () => {
        try {
            console.log('[paper-summarizer] Received extractPDF message');

            // Use the current page URL by default
            const url = message && message.url ? message.url : window.location.href;
            const options = message && message.options ? message.options : undefined;

            if (message && message.url) console.log('[paper-summarizer] Using provided URL for extraction:', message.url);

            const result = await fetchAndExtractPDF(url, options);

            // result is an object { text, pagesExtracted, startPage, endPage, totalPages }
            sendResponse({ text: result, ok: true });
        } catch (err) {
            console.error('[paper-summarizer] Error extracting PDF:', err);
            sendResponse({ error: err.message || String(err) });
        }
    })();

    // Indicate we'll call sendResponse asynchronously
    return true;
});