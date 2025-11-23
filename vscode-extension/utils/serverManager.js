const path = require('path');
const { spawn } = require('child_process');

let serverProcess = null;

function startServer(extensionPath) {
    if (serverProcess) return;
    
    const serverPath = path.join(extensionPath, 'server.js');
    serverProcess = spawn('node', [serverPath], { cwd: extensionPath });
    
    serverProcess.stdout.on('data', (data) => console.log(`Server Out: ${data}`));
    serverProcess.stderr.on('data', (data) => console.error(`Server Err: ${data}`));
}

function stopServer() {
    if (serverProcess) {
        serverProcess.kill();
        serverProcess = null;
    }
}

module.exports = { startServer, stopServer };