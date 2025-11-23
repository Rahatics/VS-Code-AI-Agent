const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const fetch = require('node-fetch');

let serverProcess;
let intervalId;

function activate(context) {
    console.log('AI Agent Extension is active! (Pro UI)');
    const provider = new SidebarProvider(context.extensionUri);
    context.subscriptions.push(vscode.window.registerWebviewViewProvider("aiAgentView", provider));

    let startConnection = vscode.commands.registerCommand('aiAgent.startConnection', function () {
        startServer(context);
        vscode.window.showInformationMessage('AI Agent: System Online');
    });
    context.subscriptions.push(startConnection);
}

function startServer(context) {
    if (serverProcess) return;
    const serverPath = path.join(context.extensionPath, 'server.js');
    serverProcess = spawn('node', [serverPath], { cwd: context.extensionPath });
    
    serverProcess.stdout.on('data', (data) => console.log(`Server: ${data}`));
    serverProcess.stderr.on('data', (data) => console.error(`Server Error: ${data}`));
}

class SidebarProvider {
    constructor(_extensionUri) {
        this._extensionUri = _extensionUri;
    }

    resolveWebviewView(webviewView) {
        webviewView.webview.options = { enableScripts: true, localResourceRoots: [this._extensionUri] };
        webviewView.webview.html = this._getHtmlForWebview(webviewView.webview);

        clearInterval(intervalId);
        
        // TURBO POLLING: 1 Second
        intervalId = setInterval(async () => {
            try {
                const response = await fetch('http://localhost:54321/get-ai-response');
                const data = await response.json();
                if (data.response) {
                    this.handleAIAction(data.response, webviewView);
                }
            } catch (err) {}
        }, 1000);

        webviewView.webview.onDidReceiveMessage(async (data) => {
            // ১. প্রম্পট পাঠানো
            if (data.type === 'sendPrompt') {
                await fetch('http://localhost:54321/send-prompt', {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({ prompt: data.value })
                });
            } 
            // ২. এনভায়রনমেন্ট সেট
            else if (data.type === 'setEnvironment') {
                await fetch('http://localhost:54321/set-environment', {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({ instruction: data.value })
                });
                vscode.window.showInformationMessage('Environment Set!');
            }
            // ৩. [NEW] কারেন্ট ফাইল রিড করা (VS Code থেকে ডাটা নেওয়া)
            else if (data.type === 'getCcurentFile') {
                const editor = vscode.window.activeTextEditor;
                if (editor) {
                    const text = editor.document.getText();
                    const fileName = path.basename(editor.document.fileName);
                    // চ্যাটবক্সে পাঠানোর জন্য ওয়েবভিউতে ফেরত পাঠানো
                    webviewView.webview.postMessage({ 
                        type: 'pasteToFile', 
                        fileName: fileName, 
                        content: text 
                    });
                } else {
                    vscode.window.showErrorMessage('No active file found!');
                }
            }
        });
    }

    // --- JSON REPAIR & ACTION HANDLER ---
    repairJSON(jsonStr) {
        let inString = false;
        let escaped = false;
        let result = '';
        for (let i = 0; i < jsonStr.length; i++) {
            const char = jsonStr[i];
            if (char === '"' && !escaped) inString = !inString;
            if (inString && char === '\n') result += '\\n';
            else if (inString && char === '\r') {} 
            else result += char;
            if (char === '\\' && !escaped) escaped = true;
            else escaped = false;
        }
        return result;
    }

    async handleAIAction(responseText, webviewView) {
        try {
            // UI তে দেখানোর জন্য Raw Text পাঠানো (Render হবে ব্রাউজারে)
            // আমরা অ্যাকশন এক্সিকিউট করব, কিন্তু ইউজারকে সুন্দর ফরম্যাট দেখাব
            
            let cleanText = responseText.replace(/```json/g, "").replace(/```/g, "").trim();
            let actionData = {};
            let parseSuccess = false;

            try {
                const firstBrace = cleanText.indexOf('{');
                const lastBrace = cleanText.lastIndexOf('}');
                if (firstBrace !== -1 && lastBrace !== -1) {
                    let jsonPart = cleanText.substring(firstBrace, lastBrace + 1);
                    jsonPart = this.repairJSON(jsonPart);
                    actionData = JSON.parse(jsonPart);
                    parseSuccess = true;
                }
            } catch (err) {
                // Fallback Regex...
                const actionMatch = cleanText.match(/"action":\s*"([^"]+)"/);
                if (actionMatch) actionData.action = actionMatch[1];
                const textMatch = cleanText.match(/"text":\s*"([\s\S]*?)"(?=\s*\}|$)/);
                if (textMatch) actionData.text = textMatch[1];
                const pathMatch = cleanText.match(/"file_path":\s*"([^"]+)"/);
                if (pathMatch) actionData.file_path = pathMatch[1];
                const contentStart = cleanText.indexOf('"content": "');
                if (contentStart !== -1) {
                    let contentArea = cleanText.substring(contentStart + 12);
                    const lastQuote = contentArea.lastIndexOf('"');
                    if (lastQuote !== -1) actionData.content = contentArea.substring(0, lastQuote).replace(/\\n/g, '\n').replace(/\\"/g, '"');
                }
                const cmdMatch = cleanText.match(/"command":\s*"([^"]+)"/);
                if (cmdMatch) actionData.command = cmdMatch[1];
            }

            // --- অ্যাকশন লজিক ---
            if (!vscode.workspace.workspaceFolders) {
                webviewView.webview.postMessage({ type: 'addResponse', value: "❌ Error: Open a folder first." });
                return;
            }
            const wsPath = vscode.workspace.workspaceFolders[0].uri.fsPath;

            // 1. RESPOND
            if (actionData.action === 'respond') {
                webviewView.webview.postMessage({ type: 'addResponse', value: actionData.text || cleanText });
            }
            // 2. CREATE / EDIT
            else if ((actionData.action === 'create_file' || actionData.action === 'edit_file') && actionData.file_path) {
                const filePath = path.join(wsPath, actionData.file_path);
                const dir = path.dirname(filePath);
                if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
                fs.writeFileSync(filePath, actionData.content || "");
                
                webviewView.webview.postMessage({ type: 'addResponse', value: `✅ **File Modified:** \`${actionData.file_path}\`` });
                try {
                    const doc = await vscode.workspace.openTextDocument(filePath);
                    await vscode.window.showTextDocument(doc);
                } catch(e) {}
            }
            // 3. READ FILE
            else if (actionData.action === 'read_file' && actionData.file_path) {
                const filePath = path.join(wsPath, actionData.file_path);
                if (fs.existsSync(filePath)) {
                    const fileContent = fs.readFileSync(filePath, 'utf8');
                    webviewView.webview.postMessage({ type: 'addResponse', value: `📖 **Reading** \`${actionData.file_path}\`...` });
                    await fetch('http://localhost:54321/send-prompt', {
                        method: 'POST',
                        headers: {'Content-Type': 'application/json'},
                        body: JSON.stringify({ prompt: `[System Info] Content of ${actionData.file_path}:\n${fileContent}` })
                    });
                } else {
                    webviewView.webview.postMessage({ type: 'addResponse', value: `❌ File not found: ${actionData.file_path}` });
                }
            }
            // 4. LIST FILES
            else if (actionData.action === 'list_files') {
                const files = fs.readdirSync(wsPath).join(", ");
                webviewView.webview.postMessage({ type: 'addResponse', value: `📂 **Files:** ${files}` });
                await fetch('http://localhost:54321/send-prompt', {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({ prompt: `[System Info] Files: ${files}` })
                });
            }
            // 5. COMMAND
            else if (actionData.action === 'run_command' && actionData.command) {
                const terminal = vscode.window.createTerminal('AI Agent');
                terminal.show();
                terminal.sendText(actionData.command);
                webviewView.webview.postMessage({ type: 'addResponse', value: `⚙️ **Command:** \`${actionData.command}\`` });
            }
            // FALLBACK
            else {
                webviewView.webview.postMessage({ type: 'addResponse', value: actionData.text || cleanText });
            }

        } catch (e) {
            console.error(e);
            webviewView.webview.postMessage({ type: 'addResponse', value: responseText });
        }
    }

    _getHtmlForWebview(webview) {
        return `<!DOCTYPE html>
        <html lang="en">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.7.0/styles/dracula.min.css">
            <script src="https://cdnjs.cloudflare.com/ajax/libs/markdown-it/13.0.1/markdown-it.min.js"></script>
            <script src="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.7.0/highlight.min.js"></script>
            
            <style>
                body { font-family: 'Segoe UI', sans-serif; padding: 15px; color: var(--vscode-editor-foreground); background-color: var(--vscode-editor-background); }
                
                /* Chat Container */
                .chat-box { margin-top: 20px; display: flex; flex-direction: column; gap: 10px; }
                
                /* Messages */
                .message { padding: 10px; border-radius: 6px; font-size: 14px; line-height: 1.5; max-width: 100%; word-wrap: break-word; }
                .user-msg { background: var(--vscode-button-background); color: var(--vscode-button-foreground); align-self: flex-end; border-bottom-right-radius: 0; }
                .ai-msg { background: var(--vscode-editor-inactiveSelectionBackground); align-self: flex-start; border-bottom-left-radius: 0; width: 100%; }
                
                /* Input Area */
                .input-area { position: sticky; bottom: 0; background: var(--vscode-editor-background); padding-top: 10px; }
                textarea { width: 100%; height: 60px; background: var(--vscode-input-background); color: var(--vscode-input-foreground); border: 1px solid var(--vscode-input-border); border-radius: 4px; padding: 8px; font-family: inherit; resize: vertical; }
                
                /* Buttons */
                .btn-group { display: flex; gap: 5px; margin-top: 5px; }
                button { flex: 1; padding: 8px; cursor: pointer; border: none; border-radius: 4px; font-weight: 600; transition: 0.2s; }
                .btn-primary { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
                .btn-primary:hover { opacity: 0.9; }
                .btn-secondary { background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
                
                /* Markdown Styles */
                pre { background: #282a36; padding: 10px; border-radius: 5px; overflow-x: auto; }
                code { font-family: 'Consolas', monospace; }
                p { margin: 0 0 10px 0; }
                strong { color: #50fa7b; }
            </style>
        </head>
        <body>
            <h3 style="text-align: center;">🤖 AI Agent Pro</h3>
            
            <div class="chat-box" id="chatBox"></div>
            
            <div class="input-area">
                <textarea id="promptInput" placeholder="Type instructions or paste code..."></textarea>
                <div class="btn-group">
                    <button class="btn-secondary" onclick="addCurrentFile()">📄 Add Active File</button>
                    <button class="btn-secondary" onclick="setEnv()">⚙️ Env</button>
                </div>
                <div class="btn-group">
                    <button class="btn-primary" onclick="sendPrompt()">🚀 Send Request</button>
                </div>
            </div>

            <script>
                const vscode = acquireVsCodeApi();
                // Markdown Parser Setup with Syntax Highlighting
                const md = window.markdownit({
                    html: true,
                    highlight: function (str, lang) {
                        if (lang && hljs.getLanguage(lang)) {
                            try {
                                return hljs.highlight(str, { language: lang }).value;
                            } catch (__) {}
                        }
                        return ''; // use external default escaping
                    }
                });

                function sendPrompt() {
                    const text = document.getElementById('promptInput').value;
                    if(!text) return;
                    addMessage('You', text, 'user-msg');
                    vscode.postMessage({ type: 'sendPrompt', value: text });
                    document.getElementById('promptInput').value = '';
                }

                function setEnv() {
                    vscode.postMessage({ type: 'setEnvironment', value: '' });
                }

                function addCurrentFile() {
                    // Ask extension to get file content
                    vscode.postMessage({ type: 'getCcurentFile' });
                }

                function addMessage(sender, text, className) {
                    const chatBox = document.getElementById('chatBox');
                    const div = document.createElement('div');
                    div.className = 'message ' + className;
                    
                    if (className === 'user-msg') {
                        // User message is plain text usually
                        div.textContent = text; 
                    } else {
                        // AI message needs Markdown rendering
                        div.innerHTML = md.render(text);
                    }
                    
                    chatBox.appendChild(div);
                    window.scrollTo(0, document.body.scrollHeight);
                }

                window.addEventListener('message', event => {
                    const msg = event.data;
                    
                    // AI Response
                    if (msg.type === 'addResponse') {
                        addMessage('AI', msg.value, 'ai-msg');
                    }
                    
                    // Paste File Content
                    else if (msg.type === 'pasteToFile') {
                        const input = document.getElementById('promptInput');
                        const prefix = "Here is the content of " + msg.fileName + ":\\n\\n";
                        input.value = prefix + msg.content + "\\n\\nRequest: ";
                        input.focus();
                    }
                });
            </script>
        </body>
        </html>`;
    }
}

function deactivate() {
    if (serverProcess) serverProcess.kill();
    clearInterval(intervalId);
}

module.exports = { activate, deactivate };