const vscode = require('vscode');
const { startServer, stopServer } = require('./utils/serverManager');
const SidebarProvider = require('./SidebarProvider'); // সঠিক পাথ

function activate(context) {
    console.log('AI Agent: System Activated');

    // সাইডবার প্রোভাইডার রেজিস্টার করা
    const provider = new SidebarProvider(context.extensionUri);
    context.subscriptions.push(
        vscode.window.registerWebviewViewProvider("aiAgentView", provider, {
            webviewOptions: { retainContextWhenHidden: true }
        })
    );

    // কমান্ড রেজিস্টার করা
    context.subscriptions.push(vscode.commands.registerCommand('aiAgent.startConnection', function () {
        try {
            // সার্ভার স্টার্ট করা (সঠিক পাথ ব্যবহার করে)
            startServer(context.extensionPath);
            
            // UI তে কানেকশন স্ট্যাটাস পাঠানো
            setTimeout(() => {
                provider.notifyConnectionStatus(true);
                vscode.window.showInformationMessage('✨ AI Agent System Online');
            }, 1000);

        } catch (e) {
            console.error('Error starting server:', e);
            vscode.window.showErrorMessage('Failed to start AI Agent: ' + e.message);
        }
    }));
}

function deactivate() {
    // সার্ভার ম্যানেজার দিয়ে প্রসেস কিল করা
    stopServer();
}

module.exports = { activate, deactivate };