const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');

const app = express();
const PORT = 54321;

app.use(cors());
app.use(bodyParser.json());

let currentPrompt = null;
let currentResponse = null;
let systemInstruction = "";

// এই সেই কড়া নির্দেশ যা প্রতিবার পাঠানো হবে
const FORCE_JSON = `
[SYSTEM INSTRUCTION: CRITICAL]
You are a VS Code Agent. Reply with a valid JSON object ONLY.

RULES FOR QUOTES:
If your code contains double quotes ("), you MUST escape them with a backslash (\\").
Example of WRONG JSON: { "content": "print("hello")" }
Example of CORRECT JSON: { "content": "print(\\"hello\\")" }

Action Schema:
{ "action": "create_file", "file_path": "filename.ext", "content": "code_here" }
{ "action": "run_command", "command": "your_command" }
{ "action": "respond", "text": "your_response" }
`;

app.post('/set-environment', (req, res) => {
    const { instruction } = req.body;
    systemInstruction = instruction;
    console.log('Environment Updated');
    res.json({ status: 'success' });
});

app.post('/send-prompt', (req, res) => {
    const { prompt } = req.body;
    
    // ইউজারের প্রম্পটের সাথে সবসময় সিস্টেম ইনস্ট্রাকশন এবং JSON ফোর্স করা হবে
    let finalPrompt = `${systemInstruction ? systemInstruction : ""} ${FORCE_JSON} \n\nUSER REQUEST: ${prompt}`;

    currentPrompt = finalPrompt;
    currentResponse = null;
    console.log('New Prompt Queued (with System Instructions)');
    res.json({ status: 'received' });
});

app.get('/get-latest-prompt', (req, res) => {
    res.json({ prompt: currentPrompt });
    currentPrompt = null; 
});

app.post('/submit-response', (req, res) => {
    const { response } = req.body;
    currentResponse = response;
    console.log('Response Received from Browser');
    res.json({ status: 'success' });
});

app.get('/get-ai-response', (req, res) => {
    res.json({ response: currentResponse });
    currentResponse = null; 
});

app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});