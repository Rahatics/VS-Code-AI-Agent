const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const fetch = require('node-fetch');

let serverProcess;
let intervalId;

function activate(context) {
    console.log('AI Agent Extension is active!');
    const provider = new SidebarProvider(context.extensionUri);
    context.subscriptions.push(vscode.window.registerWebviewViewProvider("aiAgentView", provider));

    let startConnection = vscode.commands.registerCommand('aiAgent.startConnection', function () {
        startServer(context);
        vscode.window.showInformationMessage('AI Agent: Local Server Started!');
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
        intervalId = setInterval(async () => {
            try {
                const response = await fetch('http://localhost:54321/get-ai-response');
                const data = await response.json();
                if (data.response) {
                    this.handleAIAction(data.response, webviewView);
                }
            } catch (err) {}
        }, 2000);

        webviewView.webview.onDidReceiveMessage(async (data) => {
            if (data.type === 'sendPrompt') {
                await fetch('http://localhost:54321/send-prompt', {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({ prompt: data.value })
                });
            } else if (data.type === 'setEnvironment') {
                await fetch('http://localhost:54321/set-environment', {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({ instruction: data.value })
                });
                vscode.window.showInformationMessage('Environment Set!');
            }
        });
    }

    // --- আল্টিমেট ফলব্যাক পার্সার ---
    async handleAIAction(responseText, webviewView) {
        try {
            console.log("Raw Response:", responseText);
            let cleanText = responseText.replace(/```json/g, "").replace(/```/g, "").trim();

            let actionData = {};
            let parseSuccess = false;

            // ১. প্রথমে স্বাভাবিকভাবে পার্স করার চেষ্টা
            try {
                // সাধারণ নিউলাইন ফিক্স
                let jsonString = cleanText.replace(/\n/g, "\\n").replace(/\r/g, "");
                actionData = JSON.parse(jsonString);
                parseSuccess = true;
            } catch (err) {
                console.log("Standard JSON parse failed. Attempting Regex Extraction...");
            }

            // ২. যদি পার্স ফেইল করে, আমরা Regex দিয়ে জোর করে ডাটা বের করব (Backup Plan)
            if (!parseSuccess) {
                try {
                    // Action বের করা
                    const actionMatch = cleanText.match(/"action":\s*"([^"]+)"/);
                    if (actionMatch) actionData.action = actionMatch[1];

                    // File Path বের করা
                    const pathMatch = cleanText.match(/"file_path":\s*"([^"]+)"/);
                    if (pathMatch) actionData.file_path = pathMatch[1];

                    // Content বের করা (সবচেয়ে ট্রিকি পার্ট)
                    // আমরা "content": " থেকে শুরু করে একদম শেষের আগ পর্যন্ত সব নেব
                    // এবং ভেতরের \" গুলোকে ঠিক করে নেব
                    const contentStart = cleanText.indexOf('"content": "');
                    if (contentStart !== -1) {
                        let contentArea = cleanText.substring(contentStart + 12); // "content": " এর পর থেকে
                        // শেষের "} অংশ বাদ দেওয়া
                        const lastQuote = contentArea.lastIndexOf('"');
                        if (lastQuote !== -1) {
                            let rawContent = contentArea.substring(0, lastQuote);
                            // ম্যানুয়ালি নিউলাইন এবং স্ল্যাশ ঠিক করা
                            actionData.content = rawContent
                                .replace(/\\n/g, '\n')  // লিটারাল \n কে রিয়েল এন্টারে কনভার্ট
                                .replace(/\\"/g, '"');  // এস্কেপ করা কোটেশন ঠিক করা
                        }
                    }
                    
                    // যদি কমান্ড হয়
                    const commandMatch = cleanText.match(/"command":\s*"([^"]+)"/);
                    if (commandMatch) actionData.command = commandMatch[1];

                    // যদি টেক্সট হয়
                    if (!actionData.action) {
                        const textMatch = cleanText.match(/"text":\s*"([\s\S]*?)"\s*\}/);
                        if (textMatch) {
                            actionData.action = "respond";
                            actionData.text = textMatch[1];
                        }
                    }
                } catch (regexErr) {
                    console.error("Regex failed too:", regexErr);
                }
            }

            // ৩. অ্যাকশন এক্সিকিউশন (যদি ডাটা পাওয়া যায়)
            if (actionData.action === 'create_file' && actionData.file_path) {
                if (!vscode.workspace.workspaceFolders) {
                    webviewView.webview.postMessage({ type: 'addResponse', value: "❌ Error: Open a folder first." });
                    return;
                }
                const wsPath = vscode.workspace.workspaceFolders[0].uri.fsPath;
                const filePath = path.join(wsPath, actionData.file_path);
                const dir = path.dirname(filePath);
                
                if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

                // কনটেন্ট না থাকলে ফাঁকা স্ট্রিং
                const finalContent = actionData.content || ""; 
                fs.writeFileSync(filePath, finalContent);
                
                webviewView.webview.postMessage({ type: 'addResponse', value: `✅ <b>File Created:</b> ${actionData.file_path}` });
                
                const doc = await vscode.workspace.openTextDocument(filePath);
                await vscode.window.showTextDocument(doc);

            } else if (actionData.action === 'run_command' && actionData.command) {
                const terminal = vscode.window.createTerminal('AI Agent');
                terminal.show();
                terminal.sendText(actionData.command);
                webviewView.webview.postMessage({ type: 'addResponse', value: `⚙️ Command: ${actionData.command}` });
            
            } else if (actionData.text || (!actionData.action && cleanText)) {
                // যদি অ্যাকশন না বোঝা যায়, পুরো টেক্সট প্রিন্ট করো
                webviewView.webview.postMessage({ type: 'addResponse', value: actionData.text || cleanText });
            }

        } catch (e) {
            console.error("Critical Error:", e);
            webviewView.webview.postMessage({ type: 'addResponse', value: responseText });
        }
    }

    _getHtmlForWebview(webview) {
        return `<!DOCTYPE html>
        <html lang="en">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <style>
                body { font-family: sans-serif; padding: 10px; color: var(--vscode-editor-foreground); }
                textarea { width: 100%; height: 80px; background: var(--vscode-input-background); color: var(--vscode-input-foreground); border: 1px solid var(--vscode-input-border); }
                button { width: 100%; padding: 8px; margin-top: 5px; cursor: pointer; background: #007acc; color: white; border: none; }
                .chat-box { margin-top: 20px; }
                .message { background: var(--vscode-editor-inactiveSelectionBackground); padding: 8px; margin-bottom: 5px; border-radius: 4px; white-space: pre-wrap; }
            </style>
        </head>
        <body>
            <h3>AI Agent</h3>
            <button onclick="setEnv()">⚙️ Set Environment (Reset)</button>
            <br><br>
            <textarea id="promptInput" placeholder="Ex: Create a python hello world..."></textarea>
            <button onclick="sendPrompt()">Send Request</button>
            <div class="chat-box" id="chatBox"></div>
            <script>
                const vscode = acquireVsCodeApi();
                function sendPrompt() {
                    const text = document.getElementById('promptInput').value;
                    if(!text) return;
                    document.getElementById('chatBox').innerHTML += '<div class="message"><b>You:</b> ' + text + '</div>';
                    vscode.postMessage({ type: 'sendPrompt', value: text });
                    document.getElementById('promptInput').value = '';
                }
                function setEnv() {
                    vscode.postMessage({ type: 'setEnvironment', value: '' });
                }
                window.addEventListener('message', event => {
                    const message = event.data;
                    if (message.type === 'addResponse') {
                        document.getElementById('chatBox').innerHTML += '<div class="message"><b>AI:</b> ' + message.value + '</div>';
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