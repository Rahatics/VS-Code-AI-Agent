const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const { exec, spawn } = require('child_process');
const fetch = require('node-fetch');

// --- [MODULE IMPORTS] ---
// নিরাপদ ইম্পোর্ট লজিক (যাতে ক্র্যাশ না করে)
let AgentMemory, parseAction, uiContent; // ভেরিয়েবলের নাম 'uiContent' দিলাম কনফ্লিক্ট এড়াতে
let Heuristic, WebHunter, TestRunner, GitManager, SecurityScanner, SelfHealer;

try { AgentMemory = require('./AgentMemoryDrift'); } catch (e) { console.log('Memory module missing'); }
try { parseAction = require('./utils/actionParser').parseAction; } catch (e) { console.log('Parser module missing'); }
try { uiContent = require('./utils/webviewUI').getHtmlContent; } catch (e) { console.log('UI module missing'); }

// Advanced Features
try { Heuristic = require('./utils/heuristicEngine'); } catch (e) {}
try { WebHunter = require('./utils/webHunter'); } catch (e) {}
try { TestRunner = require('./utils/testRunner'); } catch (e) {}
try { GitManager = require('./utils/gitManager'); } catch (e) {}
try { SecurityScanner = require('./utils/securityScanner'); } catch (e) {}
try { SelfHealer = require('./utils/selfHealingDebugger'); } catch (e) {}

class SidebarProvider {
    constructor(extensionUri) {
        this.extensionUri = extensionUri;
        this._view = undefined;
        this.taskQueue = [];
        this.currentTaskIndex = 0;
        this.isAutoRunning = false;
        this.promptCount = 0;
        this.intervalId = null;
        this.pendingAction = null; 
    }

    resolveWebviewView(webviewView) {
        this._view = webviewView;
        webviewView.webview.options = { enableScripts: true, localResourceRoots: [this.extensionUri] };
        
        // HTML লোড (uiContent ভেরিয়েবল ব্যবহার করা হচ্ছে)
        webviewView.webview.html = uiContent ? uiContent(webviewView.webview.asWebviewUri(this.extensionUri)) : "<h1>UI Module Missing</h1>";

        clearInterval(this.intervalId);
        this.intervalId = setInterval(async () => {
            try {
                const res = await fetch('http://localhost:54321/get-ai-response');
                const data = await res.json();
                if (data.response) this.handleAIAction(data.response);
            } catch (e) {}
        }, 1000);

        webviewView.webview.onDidReceiveMessage(async (data) => {
            if (data.type === 'sendPrompt') {
                this.taskQueue = []; 
                this.currentTaskIndex = 0; 
                this.isAutoRunning = false;
                
                let finalPrompt = data.value;
                if (data.persona) {
                    const personaPrompt = this.getPersonaInstruction(data.persona);
                    finalPrompt = `${personaPrompt}\n\n[USER REQUEST]: ${data.value}`;
                }
                await this.sendToServer(`${finalPrompt} [Model: ${data.model}]`);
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
                if (this.isAutoRunning) {
                    this._view.webview.postMessage({ type: 'updateTaskStatus', index: this.currentTaskIndex, status: 'error' });
                    this.currentTaskIndex++;
                    this.processNextTask();
                }
            }
        });
    }

    getPersonaInstruction(persona) {
        switch(persona) {
            case 'architect': return "[ROLE: ARCHITECT] Plan structure first.";
            case 'debugger': return "[ROLE: DEBUGGER] Find and fix errors.";
            case 'senior': return "[ROLE: SENIOR DEV] Use best practices.";
            default: return "[ROLE: CODER] Write clean code.";
        }
    }

    async sendToServer(promptText) {
        let finalPrompt = promptText;
        if (this.promptCount > 0 && !promptText.includes("[ROLE:")) {
            finalPrompt = `[TOKEN SAVER] ${promptText}. REMINDER: RETURN FULL, VALID JSON.`;
        }
        try {
            await fetch('http://localhost:54321/send-prompt', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({ prompt: finalPrompt })
            });
            this.promptCount++;
        } catch(e) {}
    }

    async processNextTask() {
        if (this.currentTaskIndex < this.taskQueue.length) {
            this.isAutoRunning = true;
            const nextTask = this.taskQueue[this.currentTaskIndex];
            const wsPath = vscode.workspace.workspaceFolders ? vscode.workspace.workspaceFolders[0].uri.fsPath : null;
            
            let contextPrompt = `[System Auto-Command]: Execute task #${this.currentTaskIndex+1}: ${nextTask}`;
            if (AgentMemory && AgentMemory.buildContextPrompt && wsPath) {
                contextPrompt = AgentMemory.buildContextPrompt(nextTask, wsPath);
            }

            this._view.webview.postMessage({ type: 'updateTaskStatus', index: this.currentTaskIndex, status: 'running' });
            await this.sendToServer(contextPrompt);
        } else {
            this.isAutoRunning = false;
            this._view.webview.postMessage({ type: 'addResponse', value: `🎉 **All tasks completed!**` });
        }
    }

    handleReviewDecision(decision) {
        if (!this.pendingAction) return;
        vscode.commands.executeCommand('workbench.action.closeActiveEditor');

        if (decision === 'accept') {
            fs.writeFileSync(this.pendingAction.filePath, this.pendingAction.content);
            this._view.webview.postMessage({ type: 'addResponse', value: `✅ **Changes Applied:** \`${path.basename(this.pendingAction.filePath)}\`` });
            
            if (this.isAutoRunning) {
                this._view.webview.postMessage({ type: 'updateTaskStatus', index: this.currentTaskIndex, status: 'done' });
                this.currentTaskIndex++;
                this.processNextTask();
            }
        } else {
            this._view.webview.postMessage({ type: 'addResponse', value: `❌ **Changes Discarded.**` });
            this.isAutoRunning = false;
        }
        this.pendingAction = null;
    }

    async handleAIAction(responseText) {
        try {
            // Fallback Parser
            const actionData = parseAction ? parseAction(responseText) : { action: 'respond', text: responseText };
            
            if (!vscode.workspace.workspaceFolders) {
                this._view.webview.postMessage({ type: 'addResponse', value: "❌ Error: Open a folder first." });
                return;
            }
            const wsPath = vscode.workspace.workspaceFolders[0].uri.fsPath;

            // 1. PLAN
            if (actionData.action === 'plan' && actionData.tasks) {
                this.taskQueue = actionData.tasks;
                this.currentTaskIndex = 0;
                this._view.webview.postMessage({ type: 'initPlan', tasks: this.taskQueue });
                this.processNextTask();
            }
            
            // 2. CREATE / EDIT / UPDATE
            else if (['create_file', 'edit_file', 'update_file'].includes(actionData.action) && actionData.file_path) {
                const fp = path.join(wsPath, actionData.file_path);
                const dir = path.dirname(fp);
                if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

                let newContent = actionData.content || "";
                
                // Update Logic
                if (actionData.action === 'update_file' && fs.existsSync(fp)) {
                    let oldContent = fs.readFileSync(fp, 'utf8');
                    if (actionData.search && oldContent.includes(actionData.search)) {
                        newContent = oldContent.replace(actionData.search, actionData.replace || "");
                    }
                }

                if (!fs.existsSync(fp)) {
                    fs.writeFileSync(fp, newContent);
                    this._view.webview.postMessage({ type: 'addResponse', value: `✨ **Created:** \`${actionData.file_path}\`` });
                    this._view.webview.postMessage({ type: 'renderFileCard', fileName: path.basename(fp), actionType: 'create', statusText: 'New File' });
                    
                    if (this.isAutoRunning) {
                        this._view.webview.postMessage({ type: 'updateTaskStatus', index: this.currentTaskIndex, status: 'done' });
                        this.currentTaskIndex++;
                        this.processNextTask();
                    }
                } else {
                    const tempDir = path.join(wsPath, '.vscode', 'temp');
                    if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
                    const tempFile = path.join(tempDir, path.basename(fp));
                    fs.writeFileSync(tempFile, newContent);

                    const originalUri = vscode.Uri.file(fp);
                    const newUri = vscode.Uri.file(tempFile);
                    await vscode.commands.executeCommand('vscode.diff', originalUri, newUri, `Review: ${path.basename(fp)}`);

                    this.pendingAction = { filePath: fp, content: newContent };
                    this._view.webview.postMessage({ type: 'reviewRequest', fileName: actionData.file_path });
                    this._view.webview.postMessage({ type: 'renderFileCard', fileName: path.basename(fp), actionType: 'edit', statusText: 'Modified' });
                }
            } 
            
            // 3. RUN COMMAND
            else if (actionData.action === 'run_command' && actionData.command) {
                this._view.webview.postMessage({ type: 'addResponse', value: `⚡ **Exec:** \`${actionData.command}\`` });
                exec(actionData.command, { cwd: wsPath }, async (error, stdout, stderr) => {
                    if (error) {
                        const errorMsg = stderr || error.message;
                        this._view.webview.postMessage({ type: 'addResponse', value: `❌ **Failed:**\n\`\`\`\n${errorMsg}\n\`\`\`` });
                        
                        if (SelfHealer) {
                            const fixPrompt = SelfHealer.generateFixPrompt(actionData.command, errorMsg);
                            await fetch('http://localhost:54321/send-prompt', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ prompt: fixPrompt }) });
                        } else {
                            await fetch('http://localhost:54321/send-prompt', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ prompt: `[Error Fix] Command failed: ${errorMsg}. Fix it.` }) });
                        }

                        if (this.isAutoRunning) {
                            this._view.webview.postMessage({ type: 'updateTaskStatus', index: this.currentTaskIndex, status: 'error' });
                        }
                    } else {
                        this._view.webview.postMessage({ type: 'addResponse', value: `✅ **Out:**\n\`\`\`\n${stdout.substring(0,300)}\n\`\`\`` });
                        if (this.isAutoRunning) {
                            this._view.webview.postMessage({ type: 'updateTaskStatus', index: this.currentTaskIndex, status: 'done' });
                            this.currentTaskIndex++;
                            this.processNextTask();
                        }
                    }
                });
            }
            
            // 4. READ FILE
            else if (actionData.action === 'read_file') {
                let target = actionData.file_path;
                const absolutePath = path.join(wsPath, target);
                
                if (!fs.existsSync(absolutePath) && Heuristic) {
                    this._view.webview.postMessage({ type: 'addResponse', value: `🔍 **Searching:** \`${target}\`...` });
                    const match = await Heuristic.findBestMatchingFile(target);
                    if (match) target = match;
                }

                const fp = path.join(wsPath, target);
                if (fs.existsSync(fp)) {
                    const c = fs.readFileSync(fp, 'utf8');
                    this._view.webview.postMessage({ type: 'addResponse', value: `📖 Reading \`${target}\`` });
                    this.sendToServer(`[System Info] Content of ${target}:\n${c.substring(0, 10000)}`);
                } else {
                    this._view.webview.postMessage({ type: 'addResponse', value: `❌ Not Found: ${target}` });
                    this.sendToServer(`[System Error] File '${target}' not found. Stop reading. Create it if needed.`);
                }
            }

            // 5. WEB HUNTER
            else if (actionData.action === 'read_url' && actionData.url && WebHunter) {
                this._view.webview.postMessage({ type: 'addResponse', value: `🌐 **Browsing:** ${actionData.url}` });
                const webContent = await WebHunter.fetchPageContent(actionData.url);
                this.sendToServer(`[System Web-Data]:\n${webContent}`);
            }

            // 6. GIT AUTOMATION
            else if (actionData.action === 'git_push' && GitManager) {
                this._view.webview.postMessage({ type: 'addResponse', value: `🐙 **Git:** Committing...` });
                try {
                    const res = await GitManager.performGitCommit(wsPath, actionData.message);
                    this._view.webview.postMessage({ type: 'addResponse', value: `✅ ${res}` });
                } catch (e) { this._view.webview.postMessage({ type: 'addResponse', value: `❌ Git Error: ${e}` }); }
            }

            // 7. SECURITY SCAN
            else if (actionData.action === 'scan_security' && SecurityScanner) {
                const fp = path.join(wsPath, actionData.file_path);
                if(fs.existsSync(fp)) {
                    const content = fs.readFileSync(fp, 'utf8');
                    const vulns = SecurityScanner.scanCodeForSecurity(content);
                    this._view.webview.postMessage({ type: 'addResponse', value: vulns.length ? `🚨 **Vulnerabilities:**\n${JSON.stringify(vulns)}` : `✅ Code looks safe.` });
                }
            }

            // 8. EXPLAIN & DRAW
            else if (actionData.action === 'explain_code') {
                if (actionData.explanation) this._view.webview.postMessage({ type: 'addResponse', value: `💡 **Explain:**\n${actionData.explanation}` });
                if (actionData.diagram) this._view.webview.postMessage({ type: 'renderDiagram', diagram: actionData.diagram });
            }

            // 9. LIST FILES
            else if (actionData.action === 'list_files') {
                const files = fs.readdirSync(wsPath).join(", ");
                this._view.webview.postMessage({ type: 'addResponse', value: `📂 Files: ${files}` });
                this.sendToServer(`Files: ${files}`);
            }

            // 10. RESPOND
            else {
                const msg = actionData.text || responseText;
                this._view.webview.postMessage({ type: 'addResponse', value: msg });
                
                if (this.isAutoRunning && actionData.action === 'respond') {
                    this._view.webview.postMessage({ type: 'updateTaskStatus', index: this.currentTaskIndex, status: 'done' });
                    this.currentTaskIndex++;
                    this.processNextTask();
                }
            }

        } catch (e) {
            this._view.webview.postMessage({ type: 'addResponse', value: `🔥 **System Error:** ${e.message}` });
        }
    }
}

module.exports = SidebarProvider;