document.addEventListener('DOMContentLoaded', function() {
    const detectBtn = document.getElementById('detectBtn');
    const summarizeBtn = document.getElementById('summarizeBtn');
    const settingsBtn = document.getElementById('settingsBtn');
    const saveApiKey = document.getElementById('saveApiKey');
    const closeSettings = document.getElementById('closeSettings');
    const apiKeyInput = document.getElementById('apiKeyInput');
    const statusDiv = document.getElementById('status');
    const summaryContainer = document.getElementById('summaryContainer');
    const summaryText = document.getElementById('summaryText');
    const settingsSection = document.getElementById('settingsSection');
    const mainInterface = document.getElementById('mainInterface');
    const openRawPdfBtn = document.getElementById('openRawPdfBtn');
    const diveBtn = document.getElementById('diveBtn');
    const pagesStatus = document.getElementById('pagesStatus');

    // State for paged extraction
    let extractedTextSoFar = '';
    let lastEndPage = 0;
    let totalPdfPages = null;
    
    // Initialize - check if API key exists
    initializeApp();
    
    async function initializeApp() {
        // Do NOT pre-save or expose any API keys here. Require the user to enter their own key.
        const result = await chrome.storage.sync.get(['geminiApiKey']);
        if (result.geminiApiKey) {
            updateStatus('🤖 AI Ready! Detect a PDF to start analyzing.', 'success');
        } else {
            updateStatus('⚙️ Please set up your Gemini API key first.', 'info');
        }
    }
    
    // Settings handlers
    settingsBtn.addEventListener('click', function() {
        settingsSection.style.display = 'block';
        mainInterface.style.display = 'none';
        loadApiKey();
    });
    
    closeSettings.addEventListener('click', function() {
        settingsSection.style.display = 'none';
        mainInterface.style.display = 'block';
    });
    
    saveApiKey.addEventListener('click', async function() {
        const apiKey = apiKeyInput.value.trim();
        if (apiKey) {
            await chrome.storage.sync.set({ geminiApiKey: apiKey });
            updateStatus('✅ API key saved successfully!', 'success');
            closeSettings.click();
        } else {
            alert('Please enter a valid API key');
        }
    });
    
    async function loadApiKey() {
        const result = await chrome.storage.sync.get(['geminiApiKey']);
        if (result.geminiApiKey) {
            apiKeyInput.value = result.geminiApiKey;
        }
    }

    // Open raw PDF in new tab when user clicks the helper button
    openRawPdfBtn.addEventListener('click', async function() {
        let rawUrl = openRawPdfBtn.dataset.url;
        if (!rawUrl) {
            rawUrl = prompt('Paste the direct .pdf URL here:');
            if (!rawUrl) return;
        }

        try {
            await chrome.tabs.create({ url: rawUrl });
            updateStatus('Opened raw PDF in a new tab. Switch to that tab and click Detect → Summarize.', 'info');
            openRawPdfBtn.style.display = 'none';
        } catch (e) {
            console.error('Could not open raw PDF:', e);
            updateStatus('Could not open raw PDF automatically. Try copying the link manually: ' + rawUrl, 'error');
        }
    });
    
    // Check if current page is a PDF and whether the viewer supports injection
    detectBtn.addEventListener('click', async function() {
        try {
            const [tab] = await chrome.tabs.query({active: true, currentWindow: true});

            const url = tab && tab.url ? tab.url : '';

            // Basic PDF heuristics
            const isPDF = url.includes('.pdf') || url.includes('arxiv.org/pdf/') || url.toLowerCase().includes('pdf');

            // Viewers that commonly block script injection
            const isUnsupportedViewer = url.startsWith('chrome-extension://') || url.startsWith('blob:') || url.startsWith('view-source:');

            if (isPDF) {
                if (isUnsupportedViewer) {
                    updateStatus('⚠️ PDF viewer may block extraction. You can open the raw PDF in a new tab.', 'error');
                    summarizeBtn.disabled = true;
                    // Show the Open Raw button so the user can open or paste a raw PDF URL
                    openRawPdfBtn.style.display = 'block';
                    openRawPdfBtn.dataset.url = '';
                    // Try to find a raw PDF link on the page and attach it to the button if found
                            try {
                                const [result] = await chrome.scripting.executeScript({
                                    target: { tabId: tab.id },
                                    func: () => {
                                        try {
                                            // Look for embed/iframe with original-url attribute
                                            const emb = document.querySelector('embed[type="application/x-google-chrome-pdf"], embed[type="application/pdf"], iframe');
                                            if (emb) {
                                                const u = emb.getAttribute('original-url') || emb.src || emb.getAttribute('data') || null;
                                                if (u && u.includes('.pdf')) return u;
                                            }
                                            // Look for anchors with .pdf hrefs
                                            const anchors = Array.from(document.querySelectorAll('a'));
                                            for (const a of anchors) {
                                                const href = a.href || '';
                                                if (href && href.includes('.pdf')) return href;
                                            }
                                            // Look for meta or link tags
                                            const links = Array.from(document.querySelectorAll('link, meta'));
                                            for (const l of links) {
                                                const href = l.href || l.content || '';
                                                if (href && href.includes('.pdf')) return href;
                                            }
                                        } catch (e) {
                                            return null;
                                        }
                                        return null;
                                    }
                                });

                                const rawUrl = result && result.result ? result.result : null;
                                console.log('[paper-summarizer-popup] raw URL detection result:', rawUrl);
                                if (rawUrl) {
                                    openRawPdfBtn.dataset.url = rawUrl;
                                }
                            } catch (e) {
                                console.warn('[paper-summarizer-popup] Error looking for raw PDF link:', e && e.stack ? e.stack : e);
                                // Keep the button visible as a fallback so the user can paste the URL
                            }
                } else {
                    updateStatus('✅ PDF detected! Ready to summarize.', 'success');
                    summarizeBtn.disabled = false;
                    openRawPdfBtn.style.display = 'none';
                }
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
            updateStatus('🔄 Extracting PDF text...', 'info');
            summarizeBtn.disabled = true;
            summarizeBtn.textContent = 'Extracting...';
            
            // Send message to content script to extract PDF text
            const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
            
            // First, try to inject the content script if it's not already there
            try {
                await chrome.scripting.executeScript({
                    target: { tabId: tab.id },
                    files: ['content.js']
                });
                console.log('Content script injected successfully');
            } catch (injectError) {
                console.log('Content script might already be injected:', injectError.message);
            }
            
            // Wait a moment for the script to initialize
            await new Promise(resolve => setTimeout(resolve, 1000));

            // Try to auto-detect a raw PDF URL (original-url attribute, embed/iframe src, anchor hrefs, meta/link)
            let detectedRawUrl = null;
            try {
                const [rawResult] = await chrome.scripting.executeScript({
                    target: { tabId: tab.id },
                    func: () => {
                        try {
                            const emb = document.querySelector('embed[type="application/x-google-chrome-pdf"], embed[type="application/pdf"], iframe');
                            if (emb) {
                                const u = emb.getAttribute('original-url') || emb.src || emb.getAttribute('data') || null;
                                if (u && u.includes('.pdf')) return u;
                            }
                            const anchors = Array.from(document.querySelectorAll('a'));
                            for (const a of anchors) {
                                const href = a.href || '';
                                if (href && href.includes('.pdf')) return href;
                            }
                            const links = Array.from(document.querySelectorAll('link, meta'));
                            for (const l of links) {
                                const href = l.href || l.content || '';
                                if (href && href.includes('.pdf')) return href;
                            }
                        } catch (e) {
                            return null;
                        }
                        return null;
                    }
                });

                detectedRawUrl = rawResult && rawResult.result ? rawResult.result : null;
                if (detectedRawUrl) console.log('Detected raw PDF URL:', detectedRawUrl);
            } catch (e) {
                console.warn('Error detecting raw PDF URL:', e);
            }

            // Try to send message with timeout. chrome.tabs.sendMessage may not return a promise
            // Ensure pdfjs is available in the page context. The content script will not
            // attempt string eval; instead we inject the bundled 'pdfjs/pdf.min.js' via
            // the Scripting API when necessary. First, check if pdfjsLib exists by
            // executing a small probe in the page.
            let pdfjsPresent = false;
            try {
                const [probeResult] = await chrome.scripting.executeScript({
                    target: { tabId: tab.id },
                    func: () => typeof window.pdfjsLib !== 'undefined'
                });
                pdfjsPresent = probeResult && probeResult.result === true;
            } catch (e) {
                console.warn('[paper-summarizer-popup] probe for pdfjs failed:', e && e.stack ? e.stack : e);
            }

            if (!pdfjsPresent) {
                console.log('[paper-summarizer-popup] pdfjs not present, attempting to inject bundled pdf.min.js');
                try {
                    // Inject the bundled pdf.min.js (and then set workerSrc) into the page.
                    await chrome.scripting.executeScript({
                        target: { tabId: tab.id },
                        files: ['pdfjs/pdf.min.js']
                    });

                    // Set workerSrc to the extension worker file from the extension URL
                    const workerUrl = (chrome && chrome.runtime && chrome.runtime.getURL)
                        ? chrome.runtime.getURL('pdfjs/pdf.worker.min.js')
                        : 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js';

                    await chrome.scripting.executeScript({
                        target: { tabId: tab.id },
                        func: (wUrl) => {
                            try {
                                if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions) {
                                    window.pdfjsLib.GlobalWorkerOptions.workerSrc = wUrl;
                                }
                            } catch (e) {
                                // ignore
                            }
                        },
                        args: [workerUrl]
                    });

                    // Give the page a moment to initialize the library
                    await new Promise(r => setTimeout(r, 250));
                    console.log('[paper-summarizer-popup] pdfjs injection attempt finished');
                } catch (injErr) {
                    console.warn('[paper-summarizer-popup] pdfjs injection failed:', injErr && injErr.stack ? injErr.stack : injErr);
                }
            }

            const sendMessagePromise = new Promise((resolve, reject) => {
                try {
                    chrome.tabs.sendMessage(tab.id, { action: 'extractPDF', url: detectedRawUrl }, (res) => {
                        if (chrome.runtime.lastError) {
                            return reject(new Error(chrome.runtime.lastError.message));
                        }
                        resolve(res);
                    });
                } catch (e) {
                    reject(e);
                }
            });

            const response = await Promise.race([
                sendMessagePromise,
                new Promise((_, reject) => 
                    setTimeout(() => reject(new Error('Message timeout')), 10000)
                )
            ]).catch(async (err) => {
                console.warn('sendMessage failed or timed out:', err);
                // If we detected a raw URL earlier, open it as a fallback so the user can continue
                if (detectedRawUrl) {
                    try {
                        await chrome.tabs.create({ url: detectedRawUrl });
                        updateStatus('Opened raw PDF in a new tab as a fallback. Switch to that tab and click Detect → Summarize.', 'info');
                    } catch (e) {
                        console.error('Failed to open raw URL fallback:', e);
                        updateStatus('Could not open raw PDF fallback. Please open this URL manually: ' + detectedRawUrl, 'error');
                    }
                }
                throw err;
            });
            
            if (response && response.text) {
                updateStatus('🤖 AI is analyzing the paper...', 'info');
                summarizeBtn.textContent = 'Analyzing...';

                // Accept response could include metadata (pages)
                const respText = typeof response.text === 'string' ? response.text : (response.text && response.text.text ? response.text.text : '');
                // If response contains pages metadata, use it
                if (response.text && response.text.pagesExtracted) {
                    extractedTextSoFar = response.text.text;
                    lastEndPage = response.text.endPage;
                    totalPdfPages = response.text.totalPages;
                    // Show Dive deeper if there are more pages
                    if (lastEndPage < totalPdfPages) {
                        diveBtn.style.display = 'block';
                        pagesStatus.style.display = 'block';
                        pagesStatus.textContent = `Extracted pages ${response.text.startPage}–${response.text.endPage} of ${response.text.totalPages}`;
                    }
                } else {
                    // Fallback: treat response.text as raw string
                    extractedTextSoFar = respText || response.text;
                }

                // Send to AI for intelligent summarization
                const aiSummary = await generateAISummary(extractedTextSoFar);
                showSummary(aiSummary);
                updateStatus('✅ Summary complete!', 'success');
            } else {
                // Provide more helpful guidance based on response
                if (response && response.error) {
                    const err = response.error.toString().toLowerCase();
                    if (err.includes('failed to load pdf') || err.includes('csp') || err.includes('refused')) {
                        updateStatus('❌ Could not extract text: page blocks injection. Open the direct .pdf URL in a new tab and try again.', 'error');
                    } else if (err.includes('could not extract meaningful') || err.includes('appears to be css')) {
                        updateStatus('❌ Extraction succeeded but produced no meaningful text. Try a different PDF or open the raw .pdf URL.', 'error');
                    } else {
                        updateStatus('❌ Could not extract text from PDF: ' + response.error, 'error');
                    }
                } else {
                    updateStatus('❌ Could not extract text from PDF.', 'error');
                }
            }
        } catch (error) {
            console.error('Summarization error:', error);
            if (error.message.includes('Could not establish connection')) {
                updateStatus('❌ Extension not ready. Please refresh the page and try again.', 'error');
            } else if (error.message.includes('timeout')) {
                updateStatus('❌ PDF extraction timed out. The PDF might be too large or complex.', 'error');
            } else {
                updateStatus('❌ Error: ' + error.message, 'error');
            }
        } finally {
            summarizeBtn.disabled = false;
            summarizeBtn.textContent = '🤖 AI Summarize Paper';
        }
    });

    // Dive deeper - request next chunk of pages and append
    diveBtn.addEventListener('click', async () => {
        try {
            diveBtn.disabled = true;
            diveBtn.textContent = 'Loading more...';
            updateStatus('🔄 Extracting more pages...', 'info');

            const [tab] = await chrome.tabs.query({active: true, currentWindow: true});

            const nextStart = lastEndPage + 1;
            const chunkSize = 8; // next chunk size

            const sendMessagePromise = new Promise((resolve, reject) => {
                try {
                    chrome.tabs.sendMessage(tab.id, { action: 'extractPDF', url: null, options: { startPage: nextStart, maxPages: nextStart + chunkSize - 1 } }, (res) => {
                        if (chrome.runtime.lastError) {
                            return reject(new Error(chrome.runtime.lastError.message));
                        }
                        resolve(res);
                    });
                } catch (e) {
                    reject(e);
                }
            });

            const res = await Promise.race([
                sendMessagePromise,
                new Promise((_, reject) => setTimeout(() => reject(new Error('Message timeout')), 15000))
            ]);

            if (res && res.text) {
                // If res.text is an object with metadata (from content.js), merge
                if (res.text && typeof res.text === 'object' && res.text.text) {
                    extractedTextSoFar += '\n\n' + res.text.text;
                    lastEndPage = res.text.endPage;
                    totalPdfPages = res.text.totalPages;
                    pagesStatus.style.display = 'block';
                    pagesStatus.textContent = `Extracted pages 1–${lastEndPage} of ${totalPdfPages}`;
                } else if (typeof res.text === 'string') {
                    extractedTextSoFar += '\n\n' + res.text;
                }

                // Re-run AI summarization on the extended text
                updateStatus('🤖 Re-analyzing with additional pages...', 'info');
                const aiSummary = await generateAISummary(extractedTextSoFar);
                showSummary(aiSummary);

                if (lastEndPage < totalPdfPages) {
                    diveBtn.style.display = 'block';
                    diveBtn.disabled = false;
                    diveBtn.textContent = 'Dive deeper (more pages)';
                } else {
                    diveBtn.style.display = 'none';
                    pagesStatus.textContent = `Extracted all pages (1–${lastEndPage})`;
                }
                updateStatus('✅ More pages added', 'success');
            } else {
                updateStatus('❌ Could not extract additional pages.', 'error');
                diveBtn.disabled = false;
                diveBtn.textContent = 'Dive deeper (more pages)';
            }
        } catch (e) {
            console.error('Dive deeper failed:', e);
            updateStatus('❌ Failed to extract more pages: ' + e.message, 'error');
            diveBtn.disabled = false;
            diveBtn.textContent = 'Dive deeper (more pages)';
        }
    });
    
    function updateStatus(message, type) {
        statusDiv.textContent = message;
        statusDiv.className = `status ${type}`;
    }
    
    function showSummary(summary) {
        summaryText.innerHTML = summary;
        summaryContainer.style.display = 'block';

        // Add animation classes for a subtle entrance and flash
        summaryContainer.classList.remove('summary-animate');
        void summaryContainer.offsetWidth; // force reflow to restart animation
        summaryContainer.classList.add('summary-animate', 'summary-flash');

        // Briefly flash the background to draw attention, then remove the class
        setTimeout(() => {
            summaryContainer.classList.remove('summary-flash');
        }, 700);
    }

    // Copy-snippet feature removed.
    
    // AI-powered summary generator using Google Gemini
    async function generateAISummary(text) {
        try {
            updateStatus('🤖 Gemini is analyzing the paper...', 'info');
            
            // Get API key from storage
            const result = await chrome.storage.sync.get(['geminiApiKey']);
            
            if (!result.geminiApiKey) {
                return generateSetupMessage();
            }
            
            const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${result.geminiApiKey}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    contents: [{
                        parts: [{
                            text: createGeminiPrompt(text)
                        }]
                    }],
                    generationConfig: {
                        temperature: 0.3,
                        maxOutputTokens: 2048,
                    }
                })
            });
            
            if (!response.ok) {
                throw new Error(`Gemini API error: ${response.status}`);
            }
            
            const data = await response.json();
            
            if (data.candidates && data.candidates[0] && data.candidates[0].content) {
                const aiResponse = data.candidates[0].content.parts[0].text;
                return formatGeminiResponse(aiResponse, text);
            } else {
                throw new Error('Unexpected response format from Gemini');
            }
            
        } catch (error) {
            console.error('Gemini API error:', error);
            return `
                <div style="color: #e74c3c; padding: 15px; border: 1px solid #e74c3c; border-radius: 5px; margin: 10px 0;">
                    <h4>⚠️ AI Analysis Error</h4>
                    <p><strong>Error:</strong> ${error.message}</p>
                    <p>Please check your API key in settings.</p>
                </div>
            `;
        }
    }
    
    // Create a simple prompt for plain-language summaries
    function createGeminiPrompt(text) {
        return `Please read this research paper and explain the main ideas in simple, plain language that anyone can understand.

PAPER TEXT:
${text.substring(0, 5000)} ${text.length > 5000 ? '\n[Text truncated for analysis]' : ''}


IMPORTANT: The paper text includes markers like [[PAGE:3]] before each page's text. When you reference parts of the paper, prefer using short exact snippets (1-2 sentences) copied verbatim from the paper to help the user Ctrl+F to the relevant section. If an exact snippet is not possible, indicate a short paraphrase in quotes.

Please provide your response in this EXACT format (use the section headings exactly as below):

**WHAT_THIS_PAPER_IS_ABOUT**
[One clear sentence explaining what this paper is about in simple terms]

**MAIN_FINDINGS**
[2-3 bullet points explaining the key discoveries or conclusions in plain language]

**WHY_THIS_MATTERS**
[1-2 sentences explaining why this research is important or useful]

**SIMPLE_EXPLANATION**
[2-3 sentences that explain the main concept or method in everyday language]

**DISCUSSION_QUESTIONS**
- [Provide 3 discussion questions that a class or reading group could use to discuss this paper. For each question, include a 1–2 sentence exact snippet (copy verbatim from the paper) that best locates the relevant passage for this question. Put the snippet in quotes and keep it short (one or two sentences). Example: ("Snippet from paper...")]

**READING_RESPONSE_PROMPTS**
- [Provide 2 suggested prompts for a short reading response or reflection assignment. For each prompt, include a 1–2 sentence exact snippet (quoted) that the student can Ctrl+F to locate the passage, and a 1-2 sentence explanation of why that passage is relevant.]

Focus on making this accessible to anyone, not just academics. Use simple words and avoid jargon.`;
    }
    
    // Format the Gemini response into a simple, clean structure
    function formatGeminiResponse(aiResponse, originalText) {
        const wordCount = originalText.split(' ').length;
        const readingTime = Math.ceil(wordCount / 200);
        
        // Parse the AI response
        const sections = parseSimpleResponse(aiResponse);
            
            return `
                <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
                <h3 style="color: #2c3e50; border-bottom: 2px solid #3498db; padding-bottom: 5px;">📄 Paper Summary</h3>
                    
                <div style="background: #e8f4f8; padding: 10px; border-radius: 5px; margin-bottom: 15px; font-size: 12px;">
                    <strong>📊 Quick Stats:</strong> ${wordCount} words • ${readingTime} min read
                    <div style="margin-top:6px; font-size:11px; color:#555;">
                        ${(() => {
                            // If we've extracted pages metadata, show exact pages read; otherwise note default of first 8 pages
                            if (typeof lastEndPage === 'number' && lastEndPage > 0 && totalPdfPages) {
                                return `Pages read: 1–${lastEndPage} of ${totalPdfPages}`;
                            }
                            return 'Pages read: first 8 pages (use "Dive deeper" to read more)';
                        })()}
                    </div>
                    </div>
                    
                <h4 style="color: #27ae60; margin-top: 20px;">🎯 What This Paper Is About</h4>
                <p style="background: #f8f9fa; padding: 15px; border-left: 4px solid #27ae60; margin: 10px 0; border-radius: 3px; line-height: 1.5;">
                    ${sections.whatThisPaperIsAbout}
                </p>
                
                <h4 style="color: #2980b9; margin-top: 20px;">🔍 Main Findings</h4>
                <div style="background: #f8f9fa; padding: 15px; border-radius: 5px; margin: 10px 0; line-height: 1.5;">
                    ${sections.mainFindings}
                    </div>
                    
                <h4 style="color: #e74c3c; margin-top: 20px;">💡 Why This Matters</h4>
                <div style="background: #fdf2e9; border: 1px solid #f39c12; border-radius: 5px; padding: 15px; margin: 10px 0; line-height: 1.5;">
                    ${sections.whyThisMatters}
                    </div>
                    
                <h4 style="color: #8e44ad; margin-top: 20px;">📝 Simple Explanation</h4>
                <div style="background: #f4f3ff; padding: 15px; border-radius: 5px; margin: 10px 0; line-height: 1.5;">
                    ${sections.simpleExplanation}
                </div>

                <h4 class="section-title">❓ Discussion Questions (with locate snippets)</h4>
                <div style="margin: 6px 0;">
                    ${sections.discussionQuestions}
                </div>

                <h4 class="section-title">✍️ Reading Response Prompts (with locate snippets)</h4>
                <div style="margin: 6px 0;">
                    ${sections.readingResponsePrompts}
                </div>
                </div>
            `;
    }
    
    // Parse the simple response format
    function parseSimpleResponse(response) {
        const sections = {
            whatThisPaperIsAbout: "Analyzing paper content...",
            mainFindings: "Processing main findings...",
            whyThisMatters: "Understanding importance...",
            simpleExplanation: "Creating simple explanation..."
            ,discussionQuestions: 'No discussion questions were generated.'
            ,readingResponsePrompts: 'No reading response prompts were generated.'
        };
        
        try {
            // Extract sections using regex
            const whatMatch = response.match(/\*\*WHAT_THIS_PAPER_IS_ABOUT\*\*\s*\n(.*?)(?=\n\*\*|$)/s);
            if (whatMatch) sections.whatThisPaperIsAbout = whatMatch[1].trim();
            
            const findingsMatch = response.match(/\*\*MAIN_FINDINGS\*\*\s*\n(.*?)(?=\n\*\*|$)/s);
            if (findingsMatch) sections.mainFindings = findingsMatch[1].trim().replace(/\n/g, '<br>');
            
            const whyMatch = response.match(/\*\*WHY_THIS_MATTERS\*\*\s*\n(.*?)(?=\n\*\*|$)/s);
            if (whyMatch) sections.whyThisMatters = whyMatch[1].trim();
            
            const explanationMatch = response.match(/\*\*SIMPLE_EXPLANATION\*\*\s*\n(.*?)(?=\n\*\*|$)/s);
            if (explanationMatch) sections.simpleExplanation = explanationMatch[1].trim();

            const discussionMatch = response.match(/\*\*DISCUSSION_QUESTIONS\*\*\s*\n(.*?)(?=\n\*\*|$)/s);
            if (discussionMatch) sections.discussionQuestions = discussionMatch[1].trim().replace(/\n/g, '<br>');

            const readingMatch = response.match(/\*\*READING_RESPONSE_PROMPTS\*\*\s*\n(.*?)(?=\n\*\*|$)/s);
            if (readingMatch) sections.readingResponsePrompts = readingMatch[1].trim().replace(/\n/g, '<br>');
            
        } catch (error) {
            console.error('Error parsing response:', error);
            // Fallback to showing the raw response
            sections.whatThisPaperIsAbout = response.substring(0, 200) + '...';
        }
        
        return sections;
    }
    
    function generateSetupMessage() {
        return `
            <div style="text-align: center; padding: 20px;">
                <h4>🔧 Setup Required</h4>
                <p>Please set up your Google Gemini API key in settings to use AI summarization.</p>
                <button onclick="document.getElementById('settingsBtn').click()" 
                        style="padding: 10px 20px; background-color: #007bff; color: white; border: none; border-radius: 5px; cursor: pointer;">
                    Open Settings
                </button>
            </div>
        `;
    }
});