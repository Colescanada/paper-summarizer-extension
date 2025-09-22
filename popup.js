document.addEventListener('DOMContentLoaded', function() {
    const detectBtn = document.getElementById('detectBtn');
    const summarizeBtn = document.getElementById('summarizeBtn');
    const statusDiv = document.getElementById('status');
    const summaryContainer = document.getElementById('summaryContainer');
    const summaryText = document.getElementById('summaryText');
    
    // Check if current page is a PDF
    detectBtn.addEventListener('click', async function() {
        try {
            const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
            
            // Check if the URL contains .pdf or is a PDF viewer
            const isPDF = tab.url.includes('.pdf') || 
                         tab.url.includes('chrome-extension://') ||
                         tab.url.includes('pdf');
            
            if (isPDF) {
                updateStatus('✅ PDF detected! Ready to summarize.', 'success');
                summarizeBtn.disabled = false;
            } else {
                updateStatus('❌ No PDF found. Please navigate to a PDF file.', 'error');
                summarizeBtn.disabled = true;
            }
        } catch (error) {
            updateStatus('Error checking page. Make sure you\'re on a valid webpage.', 'error');
        }
    });
    
    // Summarize the PDF
    summarizeBtn.addEventListener('click', async function() {
        try {
            updateStatus('🔄 Analyzing PDF content...', 'info');
            summarizeBtn.disabled = true;
            summarizeBtn.textContent = 'Processing...';
            
            // Send message to content script to extract PDF text
            const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
            
            const response = await chrome.tabs.sendMessage(tab.id, {
                action: 'extractPDF'
            });
            
            if (response && response.text) {
                // For now, show a mock summary - we'll add real API later
                const mockSummary = generateMockSummary(response.text);
                showSummary(mockSummary);
                updateStatus('✅ Summary generated!', 'success');
            } else {
                updateStatus('❌ Could not extract text from PDF.', 'error');
            }
        } catch (error) {
            updateStatus('Error processing PDF: ' + error.message, 'error');
        } finally {
            summarizeBtn.disabled = false;
            summarizeBtn.textContent = 'Summarize Paper';
        }
    });
    
    function updateStatus(message, type) {
        statusDiv.textContent = message;
        statusDiv.className = `status ${type}`;
    }
    
    function showSummary(summary) {
        summaryText.innerHTML = summary;
        summaryContainer.style.display = 'block';
    }
    
    // Mock summary generator (we'll replace this with real AI later)
    function generateMockSummary(text) {
        const wordCount = text.split(' ').length;
        return `
            <h4>📊 Quick Analysis</h4>
            <p><strong>Document Length:</strong> ~${wordCount} words</p>
            <p><strong>Estimated Reading Time:</strong> ${Math.ceil(wordCount / 200)} minutes</p>
            
            <h4>🎯 Mock Summary</h4>
            <p>This appears to be an academic document. The full AI-powered summarization will be added in the next step!</p>
            
            <p><em>Preview of extracted text:</em></p>
            <div style="background: #fff; padding: 8px; border-left: 3px solid #007bff; font-size: 12px; max-height: 100px; overflow: hidden;">
                ${text.substring(0, 300)}${text.length > 300 ? '...' : ''}
            </div>
        `;
    }
});