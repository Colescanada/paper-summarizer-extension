// Content script for PDF text extraction
console.log('Paper Summarizer: Content script loaded');

// Listen for messages from popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'extractPDF') {
        extractPDFText()
            .then(text => {
                sendResponse({text: text, success: true});
            })
            .catch(error => {
                sendResponse({error: error.message, success: false});
            });
        
        // Return true to indicate we'll send a response asynchronously
        return true;
    }
});

async function extractPDFText() {
    try {
        // Method 1: Try to get text from Chrome's built-in PDF viewer
        const textLayers = document.querySelectorAll('.textLayer');
        if (textLayers.length > 0) {
            let extractedText = '';
            textLayers.forEach(layer => {
                const textSpans = layer.querySelectorAll('span');
                textSpans.forEach(span => {
                    extractedText += span.textContent + ' ';
                });
                extractedText += '\n';
            });
            
            if (extractedText.trim().length > 50) {
                return extractedText.trim();
            }
        }
        
        // Method 2: Try to get text from PDF.js viewer
        if (window.PDFViewerApplication && window.PDFViewerApplication.pdfDocument) {
            const pdfDoc = window.PDFViewerApplication.pdfDocument;
            let fullText = '';
            
            // Extract text from first few pages (to avoid overwhelming the API)
            const maxPages = Math.min(pdfDoc.numPages, 10);
            
            for (let i = 1; i <= maxPages; i++) {
                const page = await pdfDoc.getPage(i);
                const textContent = await page.getTextContent();
                
                let pageText = '';
                textContent.items.forEach(item => {
                    pageText += item.str + ' ';
                });
                
                fullText += pageText + '\n\n';
            }
            
            return fullText.trim();
        }
        
        // Method 3: Fallback - look for any text content on the page
        const bodyText = document.body.innerText;
        if (bodyText && bodyText.length > 100) {
            return bodyText.substring(0, 5000); // Limit to first 5000 chars
        }
        
        throw new Error('Could not extract text from this PDF');
        
    } catch (error) {
        console.error('PDF extraction error:', error);
        throw new Error('Failed to extract PDF text: ' + error.message);
    }
}

// Add visual indicator when extension is active
function addVisualIndicator() {
    if (document.querySelector('#paperSummarizerIndicator')) return;
    
    const indicator = document.createElement('div');
    indicator.id = 'paperSummarizerIndicator';
    indicator.innerHTML = '📄 Paper Summarizer Active';
    indicator.style.cssText = `
        position: fixed;
        top: 10px;
        right: 10px;
        background: #007bff;
        color: white;
        padding: 5px 10px;
        border-radius: 5px;
        font-size: 12px;
        z-index: 10000;
        font-family: system-ui;
        opacity: 0.9;
    `;
    
    document.body.appendChild(indicator);
    
    // Remove after 3 seconds
    setTimeout(() => {
        indicator.remove();
    }, 3000);
}

// Show indicator when script loads on a PDF page
if (window.location.href.includes('.pdf') || 
    document.querySelector('.textLayer') || 
    window.PDFViewerApplication) {
    addVisualIndicator();
}