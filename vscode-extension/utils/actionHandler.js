/**
 * ACTION HANDLER MODULE
 * Processes AI actions and executes corresponding operations
 */

const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const fetch = require('node-fetch');

// Import required modules
let Heuristic, WebHunter, GitManager, SelfHealingDebugger, ProjectIndexer, TestRunner;
try { Heuristic = require('./heuristicEngine'); } catch (e) { console.log('Heuristic module missing'); }
try { WebHunter = require('./webHunter'); } catch (e) { console.log('WebHunter module missing'); }
try { GitManager = require('./gitManager'); } catch (e) { console.log('GitManager module missing'); }
try { SelfHealingDebugger = require('./selfHealingDebugger'); } catch (e) { console.log('SelfHealingDebugger module missing'); }
try { ProjectIndexer = require('./projectIndexer'); } catch (e) { console.log('ProjectIndexer module missing'); }
try { TestRunner = require('./testRunner'); } catch (e) { console.log('TestRunner module missing'); }

async function handleAIAction(responseText, webviewView, taskQueue, currentTaskIndex, isAutoRunning, sendToServer, AgentMemory, processNextTask) {
    console.log('Handling AI action with response:', responseText);
    try {
        // Parse action data using the shared parser
        const { parseAction } = require('./actionParser');
        const actionData = parseAction(responseText);
        console.log('Parsed action data:', actionData);
        
        if (!webviewView || !webviewView.webview) {
            console.error("Webview not available");
            return;
        }
        
        if (!vscode.workspace.workspaceFolders) {
            webviewView.webview.postMessage({ type: 'addResponse', value: "❌ Error: Open a folder first." });
            return;
        }
        const wsPath = vscode.workspace.workspaceFolders[0].uri.fsPath;

        // --- ACTIONS HANDLING ---

        // 1. PLAN
        if (actionData.action === 'plan' && actionData.tasks) {
            taskQueue = actionData.tasks;
            currentTaskIndex = 0;
            webviewView.webview.postMessage({ type: 'initPlan', tasks: taskQueue });
            processNextTask(webviewView);
        }
        // 2. CREATE/EDIT
        else if (['create_file', 'edit_file'].includes(actionData.action) && actionData.file_path) {
            try {
                const fp = path.join(wsPath, actionData.file_path);
                const dir = path.dirname(fp);
                if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
                fs.writeFileSync(fp, actionData.content || "");
                webviewView.webview.postMessage({ type: 'addResponse', value: `✨ **Created:** \`${actionData.file_path}\`` });
                
                if (isAutoRunning) {
                    webviewView.webview.postMessage({ type: 'updateTaskStatus', index: currentTaskIndex, status: 'done' });
                    currentTaskIndex++;
                    processNextTask(webviewView);
                }
            } catch (e) {
                webviewView.webview.postMessage({ type: 'addResponse', value: `❌ Error creating/editing file: ${e.message}` });
            }
        } 
        // 3. UPDATE FILE (Search & Replace)
        else if (actionData.action === 'update_file' && actionData.file_path) {
            try {
                const fp = path.join(wsPath, actionData.file_path);
                
                if (fs.existsSync(fp)) {
                    let content = fs.readFileSync(fp, 'utf8');
                    
                    // Check if search text exists
                    if (actionData.search && content.includes(actionData.search)) {
                        // Replace the text
                        const newContent = content.replace(actionData.search, actionData.replace || "");
                        fs.writeFileSync(fp, newContent);
                        
                        webviewView.webview.postMessage({ type: 'addResponse', value: `✨ **Updated:** \`${actionData.file_path}\`` });
                        
                        // Continue auto run
                        if (isAutoRunning) {
                            webviewView.webview.postMessage({ type: 'updateTaskStatus', index: currentTaskIndex, status: 'done' });
                            currentTaskIndex++;
                            processNextTask(webviewView);
                        }
                    } else {
                        // Error if text not found
                        webviewView.webview.postMessage({ type: 'addResponse', value: `❌ **Update Failed:** Could not find the exact search text in \`${actionData.file_path}\`.` });
                        // Notify AI that text was not found
                        sendToServer(`[System Error] In '${actionData.file_path}', I could not find this code block:
\`\`\`
${actionData.search}
\`\`\`
Please read the file again and provide the EXACT text to replace.`);
                        
                        if (isAutoRunning) {
                            webviewView.webview.postMessage({ type: 'updateTaskStatus', index: currentTaskIndex, status: 'error' });
                            // Loop can be stopped or skipped
                        }
                    }
                } else {
                    webviewView.webview.postMessage({ type: 'addResponse', value: `❌ File not found: ${actionData.file_path}` });
                }
            } catch (e) {
                webviewView.webview.postMessage({ type: 'addResponse', value: `❌ Error updating file: ${e.message}` });
            }
        }
        // 4. RUN COMMAND (Self-Healing Feature #3)
        else if (actionData.action === 'run_command' && actionData.command) {
            webviewView.webview.postMessage({ type: 'addResponse', value: `⚡ **Exec:** \`${actionData.command}\`` });
            exec(actionData.command, { cwd: wsPath }, async (error, stdout, stderr) => {
                if (error) {
                    webviewView.webview.postMessage({ type: 'addResponse', value: `❌ **Failed:**\n\`\`\`\n${stderr || error.message}\n\`\`\`` });
                    await fetch('http://localhost:54321/send-prompt', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ prompt: `[Error Fix] Command failed: ${stderr}. Fix it.` }) });
                    if (isAutoRunning) {
                        webviewView.webview.postMessage({ type: 'updateTaskStatus', index: currentTaskIndex, status: 'error' });
                        currentTaskIndex++; 
                        processNextTask(webviewView);
                    }
                } else {
                    webviewView.webview.postMessage({ type: 'addResponse', value: `✅ **Out:**\n\`\`\`\n${stdout.substring(0,300)}\n\`\`\`` });
                    if (isAutoRunning) {
                        webviewView.webview.postMessage({ type: 'updateTaskStatus', index: currentTaskIndex, status: 'done' });
                        currentTaskIndex++;
                        processNextTask(webviewView);
                    }
                }
            });
        } 
        // 5. READ FILE (Heuristic Feature #1)
        else if (actionData.action === 'read_file') {
            try {
                let targetFile = actionData.file_path;
                let absolutePath = path.join(wsPath, targetFile);

                // Heuristic fallback
                if (!fs.existsSync(absolutePath) && Heuristic && Heuristic.findBestMatchingFile) {
                    webviewView.webview.postMessage({ type: 'addResponse', value: `🔍 **Searching for:** \`${targetFile}\`...` });
                    const bestMatch = await Heuristic.findBestMatchingFile(targetFile);
                    if (bestMatch) {
                        targetFile = bestMatch; 
                        absolutePath = path.join(wsPath, bestMatch);
                        webviewView.webview.postMessage({ type: 'addResponse', value: `✅ **Found:** \`${bestMatch}\` (Auto-corrected)` });
                    }
                }

                if (fs.existsSync(absolutePath)) {
                    const c = fs.readFileSync(absolutePath, 'utf8');
                    let displayMsg = `📖 **Reading:** \`${targetFile}\``;
                    let contentToSend = c;
                    if (c.length > 5000) {
                        displayMsg += ` (Truncated)`;
                        contentToSend = c.substring(0, 10000);
                    }
                    webviewView.webview.postMessage({ type: 'addResponse', value: displayMsg });
                    sendToServer(`[System Info] Content of ${targetFile}:\n${contentToSend}`);
                } else {
                    webviewView.webview.postMessage({ type: 'addResponse', value: `❌ **Lost:** Could not find \`${actionData.file_path}\`.` });
                    sendToServer(`[System Error] File '${actionData.file_path}' not found anywhere. Do you want to create it?`);
                }
            } catch (e) {
                webviewView.webview.postMessage({ type: 'addResponse', value: `❌ Error reading file: ${e.message}` });
            }
        }
        // 6. WEB URL (Feature #5)
        else if (actionData.action === 'read_url' && WebHunter && WebHunter.fetchPageContent) {
            webviewView.webview.postMessage({ type: 'addResponse', value: `🌐 **Browsing:** \`${actionData.url}\`...` });
            try {
                const webContent = await WebHunter.fetchPageContent(actionData.url);
                sendToServer(`[System Web-Data]: Content of URL (${actionData.url}):
\`\`\`
${webContent}
\`\`\`
Based on this, answer the user's request.`);
            } catch (e) {
                webviewView.webview.postMessage({ type: 'addResponse', value: `❌ Error fetching web content: ${e.message}` });
            }
        }
        // 7. GIT PUSH (Feature #12)
        else if (actionData.action === 'git_push' && GitManager && GitManager.performGitCommit) {
            webviewView.webview.postMessage({ type: 'addResponse', value: `🐙 **Git:** Committing changes...` });
            try {
                const result = await GitManager.performGitCommit(wsPath, actionData.message);
                webviewView.webview.postMessage({ type: 'addResponse', value: `\`\`\`\n${result}\n\`\`\`` });
                sendToServer(`[System Info] Git Operation Result:\n${result}`);
            } catch (error) {
                webviewView.webview.postMessage({ type: 'addResponse', value: `❌ **Git Failed:**\n${error}` });
                sendToServer(`[System Error] Git command failed: ${error}. If it's a config issue, tell the user what to do.`);
            }
        }
        // 8. GENERATE TEST (Feature #8)
        else if (actionData.action === 'generate_test' && actionData.file_path) {
            try {
                const fp = path.join(wsPath, actionData.file_path);
                if (fs.existsSync(fp)) {
                    const content = fs.readFileSync(fp, 'utf8');
                    const testFileName = `test_${path.basename(actionData.file_path)}`;
                    webviewView.webview.postMessage({ type: 'addResponse', value: `🧪 **QA Mode:** Generating tests for \`${actionData.file_path}\`...` });
                    sendToServer(`
[System QA Request] 
I need a robust Unit Test file for the following code.
File: ${actionData.file_path}
Target Test File: ${testFileName}

Code Content:
\`\`\`
${content}
\`\`\`

Requirement:
1. Create the file \`${testFileName}\` with complete test cases.
2. After creating, use \`run_command\` to execute the tests immediately.
`);
                } else {
                    webviewView.webview.postMessage({ type: 'addResponse', value: `❌ Target file not found.` });
                }
            } catch (e) {
                webviewView.webview.postMessage({ type: 'addResponse', value: `❌ Error generating test: ${e.message}` });
            }
        }
        // 9. EXPLAIN & DRAW (Feature #13)
        else if (actionData.action === 'explain_code') {
            try {
                if (actionData.explanation) {
                    webviewView.webview.postMessage({ type: 'addResponse', value: `💡 **Explanation:**\n${actionData.explanation}` });
                }
                if (actionData.diagram) {
                    webviewView.webview.postMessage({ 
                        type: 'renderDiagram', 
                        diagram: actionData.diagram 
                    });
                }
            } catch (e) {
                webviewView.webview.postMessage({ type: 'addResponse', value: `❌ Error showing explanation: ${e.message}` });
            }
        }
        // 10. LIST FILES
        else if (actionData.action === 'list_files') {
            try {
                const files = fs.readdirSync(wsPath).join(", ");
                webviewView.webview.postMessage({ type: 'addResponse', value: `📂 Files: ${files}` });
                sendToServer(`Files: ${files}`);
            } catch (e) {
                webviewView.webview.postMessage({ type: 'addResponse', value: `❌ Error listing files: ${e.message}` });
            }
        }
        // 11. RESPOND
        else {
            webviewView.webview.postMessage({ type: 'addResponse', value: actionData.text || responseText });
            if (isAutoRunning) {
                webviewView.webview.postMessage({ type: 'updateTaskStatus', index: currentTaskIndex, status: 'done' });
                currentTaskIndex++;
                processNextTask(webviewView);
            }
        }

    } catch (e) {
        console.error('Error in handleAIAction:', e);
        if (webviewView && webviewView.webview) {
            webviewView.webview.postMessage({ type: 'addResponse', value: responseText });
        }
    }
}

module.exports = { handleAIAction };