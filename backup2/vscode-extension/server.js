const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');

// কনফিগারেশন
const app = express();
const PORT = 54321;

// মিডলওয়্যার (নিরাপত্তা ও ডেটা পার্সিং)
app.use(cors());
app.use(bodyParser.json({ limit: '50mb' })); // বড় ফাইল রিড করার জন্য লিমিট বাড়ানো হলো

// --- মেমোরি স্টেট (State Management) ---
let promptQueue = [];       // প্রম্পট জমা রাখার কিউ (Line)
let responseQueue = [];     // উত্তর জমা রাখার কিউ
let systemContext = "";     // এনভায়রনমেন্ট বা প্রজেক্টের কনটেক্সট

// --- দ্য ব্রেইন (The Universal System Prompt) ---
// এটিই এজেন্টের মগজ। এখানে সব রুলস হার্ডকোড করা আছে।
const MASTER_INSTRUCTION = `
[SYSTEM: CRITICAL INSTRUCTION]
You are "VS Code AI Agent" - an advanced automated coding assistant.
You have direct access to the user's VS Code editor via a local bridge.

### YOUR GOAL:
Complete the user's request efficiently using the available tools (JSON Actions).

### STRICT RESPONSE FORMAT:
You must ONLY reply with a valid JSON object. Do not write any conversational text outside the JSON.
Do NOT use Markdown code blocks (like \`\`\`json). Just raw JSON.

### AVAILABLE ACTIONS (JSON Schema):

1. READ FILE (Use this before editing code to understand context):
{ "action": "read_file", "file_path": "src/app.js" }

2. LIST FILES (Use this to explore the project structure):
{ "action": "list_files" }

3. CREATE or OVERWRITE FILE (Use this to write code):
{ "action": "create_file", "file_path": "src/app.js", "content": "const a = 1;\\nconsole.log(a);" }
*NOTE: You must escape double quotes (") with backslash (\\") inside the content string.*

4. RUN TERMINAL COMMAND (For installing packages, running scripts):
{ "action": "run_command", "command": "npm install express" }

5. RESPOND (For talking to the user or explaining logic):
{ "action": "respond", "text": "I have created the file successfully." }

### CRITICAL RULES:
- If the user asks to create a file, give the FULL code in "content". Do not leave placeholders.
- If you get a "File not found" error, try listing files to see correct paths.
- Always ensure JSON syntax is valid.
`;

// --- রাউটস (API Endpoints) ---

// ১. হেলথ চেক (Server Alive Check)
app.get('/', (req, res) => {
    res.send(`AI Agent Server is Running smoothly on Port ${PORT}. Status: Healthy.`);
});

// ২. এনভায়রনমেন্ট সেটআপ (User -> Server)
app.post('/set-environment', (req, res) => {
    const { instruction } = req.body;
    systemContext = instruction || "";
    
    // এনভায়রনমেন্ট সেট করলে আগের সব কিউ ক্লিয়ার করে দেওয়া ভালো
    promptQueue = [];
    responseQueue = [];
    
    console.log('✅ Environment/Context Updated');
    res.json({ status: 'success', message: 'Environment set successfully' });
});

// ৩. প্রম্পট রিসিভ করা (VS Code -> Server)
app.post('/send-prompt', (req, res) => {
    const { prompt } = req.body;
    
    if (!prompt) {
        return res.status(400).json({ error: 'Prompt is empty' });
    }

    // মাস্টারের নির্দেশ + ইউজারের কনটেক্সট + আসল প্রম্পট = ফাইনাল রিকোয়েস্ট
    // আমরা সিস্টেম ইনস্ট্রাকশন সবার শেষে দিচ্ছি যাতে AI-এর মনে থাকে (Recency Bias)
    const finalPayload = `
    ${systemContext ? `[PROJECT CONTEXT]: ${systemContext}` : ""}
    
    [USER REQUEST]: ${prompt}
    
    ${MASTER_INSTRUCTION}
    `;

    // কিউতে যোগ করা
    promptQueue.push(finalPayload);
    console.log(`📩 New Prompt Received. Queue Length: ${promptQueue.length}`);
    
    res.json({ status: 'queued', position: promptQueue.length });
});

// ৪. প্রম্পট ব্রাউজারে পাঠানো (Server -> Browser)
app.get('/get-latest-prompt', (req, res) => {
    if (promptQueue.length > 0) {
        // প্রথম প্রম্পটটি বের করে আনো (FIFO - First In First Out)
        const nextPrompt = promptQueue.shift();
        res.json({ prompt: nextPrompt });
        console.log('📤 Prompt dispatched to Browser');
    } else {
        res.json({ prompt: null });
    }
});

// ৫. উত্তর রিসিভ করা (Browser -> Server)
app.post('/submit-response', (req, res) => {
    const { response } = req.body;
    
    if (response) {
        responseQueue.push(response);
        console.log('📥 Response Received from AI');
    }
    
    res.json({ status: 'success' });
});

// ৬. উত্তর ভিএস কোডে পাঠানো (Server -> VS Code)
app.get('/get-ai-response', (req, res) => {
    if (responseQueue.length > 0) {
        // উত্তরের কিউ থেকে প্রথমটি নাও
        const nextResponse = responseQueue.shift();
        res.json({ response: nextResponse });
        console.log('✅ Response delivered to VS Code');
    } else {
        res.json({ response: null });
    }
});

// --- সার্ভার স্টার্ট ---
app.listen(PORT, () => {
    console.log(`
    🚀 AI AGENT LOCAL SERVER STARTED
    --------------------------------
    🔗 URL: http://localhost:${PORT}
    Waiting for VS Code and Browser to connect...
    `);
});