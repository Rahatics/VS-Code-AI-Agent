const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const fetch = require('node-fetch');

// Import required modules
const AgentMemory = require('./AgentMemoryDrift'); 
const { getHtmlContent } = require('./utils/webviewUI');
const { parseAction } = require('./utils/actionParser'); // অ্যাকশন হ্যান্ডলার ইম্পোর্ট (জুনিয়র মিস করেছিল)

let intervalId;
let taskQueue = [];
let currentTaskIndex = 0;
let isAutoRunning = false;
let promptCount = 0;
let pendingAction = null;

class SidebarProvider {
    constructor(_extensionUri) { 
        this._extensionUri = _extensionUri; 
        this._view = undefined; 
    }

    resolveWebviewView(webviewView) {
        this._view = webviewView;
        webviewView.webview.options = { enableScripts: true, localResourceRoots: [this._extensionUri] };
        webviewView.webview.html = getHtmlContent(webviewView.webview);
        
        console.log('Webview resolved and HTML set');

        clearInterval(intervalId);
        intervalId = setInterval(async () => {
            try {
                const res = await fetch('http://localhost:54321/get-ai-response');
                const data = await res.json();
                if (data.response) {
                    // এখানে handleAIAction কল করা হচ্ছে
                    this.handleAIAction(data.response);
                }
            } catch (e) {
                // console.error('Error fetching AI response:', e);
            }
        }, 1000);

        webviewView.webview.onDidReceiveMessage(async (data) => {
            if (data.type === 'sendPrompt') {
                taskQueue = []; currentTaskIndex = 0; isAutoRunning = false;
                const finalPrompt = `${data.value} [Model: ${data.model}]`;
                await this.sendToServer(finalPrompt);
            } 
            else if (data.type === 'setEnvironment') {
                await fetch('http://localhost:54321/set-environment', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ instruction: data.value }) });
                vscode.window.showInformationMessage('Environment Configured ⚡');
            } 
            else if (data.type === 'getCcurentFile') {
                const editor = vscode.window.activeTextEditor;
                if (editor) {
                    webviewView.webview.postMessage({ type: 'pasteToFile', fileName: path.basename(editor.document.fileName), content: editor.document.getText() });
                } else { vscode.window.showErrorMessage('No active file!'); }
            }
            else if (data.type === 'reviewDecision') {
                this.handleReviewDecision(data.value);
            }
            else if (data.type === 'skipTask') {
                if (isAutoRunning) {
                    this._view.webview.postMessage({ type: 'updateTaskStatus', index: currentTaskIndex, status: 'error' });
                    currentTaskIndex++;
                    this.processNextTask();
                }
            }
        });
    }

    notifyConnectionStatus(status) {
        if (this._view) { 
            this._view.webview.postMessage({ type: 'connectionStatus', value: status });
        }
    }

    async sendToServer(promptText) {
        let finalPrompt = promptText;
        if (promptCount > 0) { 
            finalPrompt = `[TOKEN SAVER] ${promptText}. REMINDER: RETURN FULL, VALID JSON.`;
        }
        try {
            await fetch('http://localhost:54321/send-prompt', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({ prompt: finalPrompt })
            });
            promptCount++;
        } catch(e) {}
    }

    async processNextTask() {
        if (currentTaskIndex < taskQueue.length) {
            isAutoRunning = true;
            const nextTask = taskQueue[currentTaskIndex];
            const wsPath = vscode.workspace.workspaceFolders[0].uri.fsPath;
            
            // Agent Memory Integration
            let contextPrompt = `[System Auto-Command]: Execute task #${currentTaskIndex+1}: ${nextTask}`;
            if (AgentMemory && AgentMemory.buildContextPrompt) {
                contextPrompt = AgentMemory.buildContextPrompt(nextTask, wsPath);
            }

            this._view.webview.postMessage({ type: 'updateTaskStatus', index: currentTaskIndex, status: 'running' });
            await this.sendToServer(contextPrompt);
        } else {
            isAutoRunning = false;
            this._view.webview.postMessage({ type: 'addResponse', value: `🎉 **All tasks completed!**` });
        }
    }

    handleReviewDecision(decision) {
        if (!pendingAction) return;
        vscode.commands.executeCommand('workbench.action.closeActiveEditor');

        if (decision === 'accept') {
            fs.writeFileSync(pendingAction.filePath, pendingAction.content);
            this._view.webview.postMessage({ type: 'addResponse', value: `✅ **Changes Applied:** \`${path.basename(pendingAction.filePath)}\`` });
            
            if (isAutoRunning) {
                this._view.webview.postMessage({ type: 'updateTaskStatus', index: currentTaskIndex, status: 'done' });
                currentTaskIndex++;
                this.processNextTask();
            }
        } else {
            this._view.webview.postMessage({ type: 'addResponse', value: `❌ **Changes Discarded.**` });
            isAutoRunning = false;
        }
        pendingAction = null;
    }

    // --- [THE MISSING LOGIC RESTORED] ---
    async handleAIAction(responseText) {
        try {
            // actionParser.js থেকে ইম্পোর্ট করা ফাংশন ব্যবহার করা হচ্ছে
            const actionData = parseAction(responseText);
            
            if (!vscode.workspace.workspaceFolders) {
                this._view.webview.postMessage({ type: 'addResponse', value: "❌ Error: Open a folder first." });
                return;
            }
            const wsPath = vscode.workspace.workspaceFolders[0].uri.fsPath;

            // 1. PLAN
            if (actionData.action === 'plan' && actionData.tasks) {
                taskQueue = actionData.tasks;
                currentTaskIndex = 0;
                this._view.webview.postMessage({ type: 'initPlan', tasks: taskQueue });
                this.processNextTask();
            }
            
            // 2. CREATE / EDIT / UPDATE
            else if (['create_file', 'edit_file', 'update_file'].includes(actionData.action) && actionData.file_path) {
                const fp = path.join(wsPath, actionData.file_path);
                const dir = path.dirname(fp);
                if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

                // ফাইল আপডেট হলে আগের কন্টেন্ট রিপ্লেস করার লজিক
                let newContent = actionData.content || "";
                if (actionData.action === 'update_file' && fs.existsSync(fp)) {
                    let oldContent = fs.readFileSync(fp, 'utf8');
                    if (actionData.search && oldContent.includes(actionData.search)) {
                        newContent = oldContent.replace(actionData.search, actionData.replace || "");
                    }
                }

                // ফাইল যদি নতুন হয়, সরাসরি সেভ
                if (!fs.existsSync(fp)) {
                    fs.writeFileSync(fp, newContent);
                    this._view.webview.postMessage({ type: 'addResponse', value: `✨ **Created:** \`${actionData.file_path}\`` });
                    // কার্ড রেন্ডার (Optional UI enhancement)
                    this._view.webview.postMessage({ type: 'renderFileCard', fileName: path.basename(fp), actionType: 'create', statusText: 'New File' });
                    
                    if (isAutoRunning) {
                        this._view.webview.postMessage({ type: 'updateTaskStatus', index: currentTaskIndex, status: 'done' });
                        currentTaskIndex++;
                        this.processNextTask();
                    }
                } 
                else {
                    // ফাইল থাকলে রিভিউ মোড (Diff View)
                    const tempDir = path.join(wsPath, '.vscode', 'temp');
                    if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
                    const tempFile = path.join(tempDir, path.basename(fp));
                    fs.writeFileSync(tempFile, newContent);

                    const originalUri = vscode.Uri.file(fp);
                    const newUri = vscode.Uri.file(tempFile);
                    await vscode.commands.executeCommand('vscode.diff', originalUri, newUri, `Review: ${path.basename(fp)}`);

                    pendingAction = { filePath: fp, content: newContent };
                    this._view.webview.postMessage({ type: 'reviewRequest', fileName: actionData.file_path });
                    
                    // কার্ড রেন্ডার
                    this._view.webview.postMessage({ type: 'renderFileCard', fileName: path.basename(fp), actionType: 'edit', statusText: 'Modified' });
                }
            } 
            // ... (Other actions: run_command, read_file, etc. - Add as needed)
            else if (actionData.action === 'respond') {
                this._view.webview.postMessage({ type: 'addResponse', value: actionData.text || responseText });
                if (isAutoRunning) {
                    this._view.webview.postMessage({ type: 'updateTaskStatus', index: currentTaskIndex, status: 'done' });
                    currentTaskIndex++;
                    this.processNextTask();
                }
            }
        } catch (e) {
            this._view.webview.postMessage({ type: 'addResponse', value: responseText });
        }
    }
}

module.exports = SidebarProvider;