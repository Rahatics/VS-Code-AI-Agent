const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = 54321;

app.use(cors());
app.use(bodyParser.json({ limit: '50mb' }));

// --- LOGGING SYSTEM ---
let systemLogs = [];
let latestLog = null;

function log(type, msg) {
    const logEntry = { type, msg, time: new Date() };
    systemLogs.push(logEntry);
    latestLog = logEntry;
    // কনসোলেও দেখাবে
    console.log(`[${type.toUpperCase()}] ${msg}`);
}

// --- STATE ---
let promptQueue = [];
let responseQueue = [];
let systemContext = "";

const MASTER_INSTRUCTION = `... (Same as before, keeping it short for you) ...`;

// --- ROUTES ---

// 1. Dashboard UI Serve
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'dashboard.html'));
});

// 2. Log Stream API
app.get('/logs', (req, res) => {
    res.json({ latestLog });
});

app.post('/set-environment', (req, res) => {
    systemContext = req.body.instruction || "";
    log('info', 'Environment Context Updated');
    res.json({ status: 'success' });
});

app.post('/send-prompt', (req, res) => {
    const { prompt } = req.body;
    if (!prompt) return res.status(400).json({ error: 'Empty' });

    const finalPayload = `${systemContext ? `[CTX]: ${systemContext}` : ""} \n [REQ]: ${prompt} \n ${MASTER_INSTRUCTION}`;
    promptQueue.push(finalPayload);
    
    log('info', 'Received Prompt from VS Code'); // Log Event
    res.json({ status: 'queued' });
});

app.get('/get-latest-prompt', (req, res) => {
    if (promptQueue.length > 0) {
        const nextPrompt = promptQueue.shift();
        log('success', 'Prompt Dispatched to Browser'); // Log Event
        res.json({ prompt: nextPrompt });
    } else {
        res.json({ prompt: null });
    }
});

app.post('/submit-response', (req, res) => {
    const { response } = req.body;
    if (response) {
        responseQueue.push(response);
        log('info', 'Response Received from AI (Browser)'); // Log Event
    }
    res.json({ status: 'success' });
});

app.get('/get-ai-response', (req, res) => {
    if (responseQueue.length > 0) {
        const nextResponse = responseQueue.shift();
        log('success', 'Response Delivered to VS Code'); // Log Event
        res.json({ response: nextResponse });
    } else {
        res.json({ response: null });
    }
});

app.listen(PORT, () => {
    console.log(`🚀 SERVER STARTED: http://localhost:${PORT}`);
});