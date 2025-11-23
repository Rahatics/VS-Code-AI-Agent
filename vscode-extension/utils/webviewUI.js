function getHtmlContent(webviewUri) {
    return `<!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.7.0/styles/atom-one-dark.min.css">
        <script src="https://cdnjs.cloudflare.com/ajax/libs/markdown-it/13.0.1/markdown-it.min.js"></script>
        <script src="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.7.0/highlight.min.js"></script>
        <style>
            :root { --primary: #3b82f6; --success: #10b981; --danger: #ef4444; --bg: var(--vscode-editor-background); --text: var(--vscode-editor-foreground); --panel: rgba(255,255,255,0.05); --border: rgba(255, 255, 255, 0.1); }
            body { font-family: 'Segoe UI', sans-serif; margin: 0; padding: 0; background: var(--bg); color: var(--text); height: 100vh; display: flex; flex-direction: column; overflow: hidden; }
            
            /* HEADER */
            .header { padding: 15px; background: rgba(20, 20, 30, 0.95); border-bottom: 1px solid var(--border); display: flex; flex-direction: column; gap: 10px; flex-shrink: 0; }
            .top-row { display: flex; justify-content: space-between; align-items: center; }
            .brand { font-weight: 700; font-size: 14px; display: flex; gap: 8px; align-items: center; }
            .status { display: flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 600; color: #ef4444; }
            .status.connected { color: #10b981; }
            .dot { width: 8px; height: 8px; background: currentColor; border-radius: 50%; box-shadow: 0 0 5px currentColor; }
            
            .controls { display: flex; gap: 8px; width: 100%; }
            select { flex: 1; background: var(--panel); color: white; border: 1px solid var(--border); padding: 6px; border-radius: 4px; outline: none; font-size: 12px; }
            .env-btn { flex: 1; background: #2563eb; color: white; border: none; padding: 6px; border-radius: 4px; cursor: pointer; font-size: 11px; font-weight: 600; }
            
            /* CHAT AREA */
            .chat-area { flex: 1; overflow-y: auto; padding: 15px; display: flex; flex-direction: column; gap: 12px; padding-bottom: 20px; }
            .message { padding: 10px 14px; border-radius: 10px; max-width: 92%; font-size: 13px; line-height: 1.5; word-wrap: break-word; animation: slideIn 0.3s ease; }
            .user-msg { align-self: flex-end; background: linear-gradient(135deg, #3b82f6, #2563eb); color: white; border-bottom-right-radius: 2px; }
            .ai-msg { align-self: flex-start; background: var(--panel); border: 1px solid var(--border); border-bottom-left-radius: 2px; }
            
            /* FILE CARD STYLE */
            .file-card { background: #18181b; border: 1px solid #27272a; border-radius: 6px; margin-top: 8px; overflow: hidden; font-family: 'Segoe UI', sans-serif; width: 100%; }
            .file-header { display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; background: rgba(255, 255, 255, 0.03); }
            .file-info { display: flex; align-items: center; gap: 8px; }
            .file-icon { font-weight: bold; font-size: 10px; padding: 2px 5px; border-radius: 3px; background: #3f3f46; color: #e4e4e7; }
            .file-name { font-family: 'Consolas', monospace; font-size: 12px; color: #e4e4e7; }
            .status-badge { font-size: 9px; font-weight: 700; padding: 2px 6px; border-radius: 3px; text-transform: uppercase; }
            .badge-modified { background: rgba(245, 158, 11, 0.15); color: #fbbf24; } 
            .badge-created { background: rgba(16, 185, 129, 0.15); color: #34d399; }
            .card-actions { display: flex; border-top: 1px solid #27272a; }
            .action-btn { flex: 1; background: transparent; border: none; padding: 8px; font-size: 11px; cursor: pointer; font-weight: 600; color: #a1a1aa; transition: 0.2s; }
            .action-btn:hover { background: rgba(255,255,255,0.05); color: white; }
            .btn-accept:hover { color: var(--success); } .btn-reject:hover { color: var(--danger); }

            /* REVIEW PANEL */
            .review-panel { display: none; position: fixed; bottom: 80px; left: 15px; right: 15px; background: #1e1e1e; border: 1px solid #eab308; border-radius: 8px; padding: 12px; box-shadow: 0 -4px 20px rgba(0,0,0,0.5); z-index: 100; }
            .review-panel.active { display: block; animation: slideUp 0.3s ease; }
            .review-text { font-size: 12px; color: #fbbf24; font-weight: bold; margin-bottom: 10px; }
            .review-actions { display: flex; gap: 10px; }
            .btn-panel-accept { flex: 1; background: var(--success); color: white; border: none; padding: 8px; border-radius: 4px; cursor: pointer; font-weight: bold; }
            .btn-panel-reject { flex: 1; background: var(--danger); color: white; border: none; padding: 8px; border-radius: 4px; cursor: pointer; font-weight: bold; }

            /* LOADING */
            .typing-indicator { align-self: flex-start; background: var(--panel); padding: 12px; border-radius: 12px; display: none; gap: 5px; border: 1px solid var(--border); margin-bottom: 10px; }
            .typing-indicator.active { display: flex; animation: slideIn 0.3s ease; }
            .dot { width: 6px; height: 6px; background: #9ca3af; border-radius: 50%; animation: bounce 1.4s infinite ease-in-out both; }
            .dot:nth-child(1) { animation-delay: -0.32s; } .dot:nth-child(2) { animation-delay: -0.16s; }

            /* INPUT AREA */
            .input-container { padding: 15px; background: var(--bg); border-top: 1px solid var(--border); display: flex; flex-direction: column; gap: 8px; flex-shrink: 0; }
            .toolbar { display: flex; gap: 8px; }
            .tool-btn { background: var(--panel); border: 1px solid var(--border); color: #9ca3af; padding: 4px 10px; border-radius: 20px; font-size: 11px; cursor: pointer; transition: 0.2s; }
            .input-wrapper { position: relative; background: var(--panel); border: 1px solid var(--border); border-radius: 12px; padding: 2px; display: flex; align-items: flex-end; }
            textarea { flex: 1; background: transparent; border: none; color: white; padding: 10px; min-height: 40px; max-height: 120px; outline: none; font-family: inherit; resize: none; font-size: 13px; }
            .send-btn { background: #3b82f6; border: none; width: 32px; height: 32px; border-radius: 8px; color: white; cursor: pointer; margin: 0 5px 5px 0; display: flex; align-items: center; justify-content: center; font-size: 16px; }

            @keyframes slideIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
            @keyframes slideUp { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }
            @keyframes bounce { 0%, 80%, 100% { transform: scale(0); } 40% { transform: scale(1); } }
            
            pre { background: #1e1e1e; padding: 10px; border-radius: 6px; overflow-x: auto; border: 1px solid #333; }
        </style>
    </head>
    <body>
        <div class="header">
            <div class="top-row">
                <div class="brand">AI AGENT PRO</div>
                <div class="status" id="connStatus"><div class="dot"></div> <span id="statusText">OFFLINE</span></div>
            </div>
            <div class="controls">
                <select id="modelSelect">
                    <option value="gemini">Google Gemini</option>
                    <option value="chatgpt">ChatGPT</option>
                    <option value="deepseek">DeepSeek</option>
                </select>
                <button class="env-btn" onclick="setEnv()">⚙️ Set Environment</button>
            </div>
        </div>

        <div class="chat-area" id="chatBox">
            <div class="message ai-msg">👋 <strong>System Ready.</strong><br>Select model and start.</div>
            <div class="typing-indicator" id="loadingBubble">
                <div class="dot"></div><div class="dot"></div><div class="dot"></div>
            </div>
        </div>

        <div class="review-panel" id="reviewPanel">
            <div class="review-text">⚠️ REVIEW CHANGES: <span id="reviewFile">file.js</span></div>
            <div class="review-actions">
                <button class="btn-panel-accept" onclick="handleReview('accept')">✅ Accept</button>
                <button class="btn-panel-reject" onclick="handleReview('reject')">❌ Reject</button>
            </div>
        </div>

        <div class="input-container">
            <div class="toolbar">
                <button class="tool-btn" onclick="addFile()">📄 Add Active File</button>
                <button class="tool-btn" onclick="clearChat()">🗑️ Clear</button>
            </div>
            <div class="input-wrapper">
                <textarea id="inputBox" placeholder="Type instructions..." oninput="autoResize(this)" onkeydown="checkEnter(event)"></textarea>
                <button class="send-btn" onclick="send()">➤</button>
            </div>
        </div>

        <script>
            const vscode = acquireVsCodeApi();
            const md = window.markdownit({ html: true });
            
            const chatBox = document.getElementById('chatBox');
            const inputBox = document.getElementById('inputBox');
            const loader = document.getElementById('loadingBubble');
            const reviewPanel = document.getElementById('reviewPanel');

            function autoResize(el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; }
            function checkEnter(e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }
            
            function showLoading() { chatBox.appendChild(loader); loader.classList.add('active'); scrollToBottom(); }
            function hideLoading() { loader.classList.remove('active'); }

            function send() {
                const text = inputBox.value.trim();
                const model = document.getElementById('modelSelect').value;
                if (!text) return;
                addMsg('user', text);
                showLoading();
                vscode.postMessage({ type: 'sendPrompt', value: text, model: model });
                inputBox.value = ''; inputBox.style.height = 'auto';
            }
            
            function setEnv() { vscode.postMessage({ type: 'setEnvironment', value: '' }); }
            function addFile() { vscode.postMessage({ type: 'getCcurentFile' }); }
            function clearChat() { chatBox.innerHTML = '<div class="message ai-msg">👋 Chat Cleared.</div>'; }

            function addMsg(who, text) {
                const div = document.createElement('div');
                div.className = 'message ' + (who === 'user' ? 'user-msg' : 'ai-msg');
                div.innerHTML = who === 'user' ? text : md.render(text);
                chatBox.insertBefore(div, loader);
                scrollToBottom();
            }

            // FILE CARD RENDERER
            function addFileCard(fileName, type, statusText) {
                const ext = fileName.split('.').pop().toUpperCase();
                const badgeClass = type === 'create' ? 'badge-created' : 'badge-modified';
                const badgeLabel = type === 'create' ? 'U' : 'M';
                
                const html = \`
                <div class="file-card">
                    <div class="file-header">
                        <div class="file-info">
                            <div class="file-icon">\${ext}</div>
                            <div class="file-name">\${fileName}</div>
                        </div>
                        <div class="file-meta">
                            <div class="status-badge \${badgeClass}">\${badgeLabel}</div>
                        </div>
                    </div>
                    <div class="card-actions">
                        <button class="action-btn btn-accept" onclick="handleReview('accept')">✓ Accept</button>
                        <button class="action-btn btn-reject" onclick="handleReview('reject')">✕ Reject</button>
                    </div>
                </div>\`;
                
                const div = document.createElement('div');
                div.innerHTML = html;
                chatBox.insertBefore(div, loader);
                scrollToBottom();
            }

            // REVIEW HANDLERS
            function showReview(fileName) {
                document.getElementById('reviewFile').innerText = fileName;
                reviewPanel.classList.add('active');
            }
            
            function handleReview(action) {
                reviewPanel.classList.remove('active');
                vscode.postMessage({ type: 'reviewDecision', value: action });
            }

            function scrollToBottom() { chatBox.scrollTop = chatBox.scrollHeight; }

            window.addEventListener('message', e => {
                const m = e.data;
                if (m.type === 'addResponse') { hideLoading(); addMsg('ai', m.value); }
                else if (m.type === 'renderFileCard') { hideLoading(); addFileCard(m.fileName, m.actionType, m.statusText); }
                else if (m.type === 'reviewRequest') { hideLoading(); showReview(m.fileName); }
                else if (m.type === 'pasteToFile') { inputBox.value = "File: " + m.fileName + "\\n\`\`\`\\n" + m.content + "\\n\`\`\`\\nTask: "; inputBox.focus(); autoResize(inputBox); }
                else if (m.type === 'connectionStatus') {
                    const s = document.getElementById('connStatus');
                    const t = document.getElementById('statusText');
                    if (m.value) { s.className = 'status connected'; t.innerText = 'ONLINE'; }
                    else { s.className = 'status'; t.innerText = 'OFFLINE'; }
                }
            });
        </script>
    </body>
    </html>`;
}

module.exports = { getHtmlContent };