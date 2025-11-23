/**
 * 🤖 AI AGENT - FINAL STABLE VERSION (Anti-Timeout & DeepSeek Support)
 * Version: 13.0
 * Features: HUD, 5-Minute Timeout Window, Patient Stability Check.
 */

const SERVER_URL = "http://localhost:54321";
const POLL_INTERVAL = 1000;

// স্টেট ভেরিয়েবল
const State = {
    isProcessing: false,
    hudElement: null,
    checkInterval: null
};

// --- [1] INITIALIZATION ---
initializeHUD();

// হার্টবিট: প্রতি ১ সেকেন্ডে চেক
setInterval(() => {
    if (!State.isProcessing) {
        checkForPrompt();
    }
}, POLL_INTERVAL);

// --- [2] HUD SYSTEM (Visual Status) ---
function initializeHUD() {
    if (document.getElementById('ai-agent-hud')) return;
    const hud = document.createElement('div');
    hud.id = 'ai-agent-hud';
    Object.assign(hud.style, {
        position: 'fixed',
        bottom: '20px',
        right: '20px',
        padding: '8px 12px',
        background: 'rgba(0, 0, 0, 0.85)',
        color: '#00ff00',
        fontFamily: 'monospace',
        fontSize: '12px',
        borderRadius: '6px',
        zIndex: '2147483647',
        pointerEvents: 'none',
        boxShadow: '0 4px 6px rgba(0,0,0,0.1)',
        border: '1px solid #333'
    });
    hud.innerHTML = `🤖 Status: <span id="ai-hud-status" style="color:white">Idle</span>`;
    document.body.appendChild(hud);
    State.hudElement = document.getElementById('ai-hud-status');
}

function updateHUD(text, color = "white") {
    if (State.hudElement) {
        State.hudElement.innerText = text;
        State.hudElement.style.color = color;
    }
}

// --- [3] LOGIC LAYER ---

async function checkForPrompt() {
    try {
        const response = await fetch(`${SERVER_URL}/get-latest-prompt`);
        const data = await response.json();

        if (data.prompt) {
            console.log("🚀 New Task:", data.prompt);
            State.isProcessing = true;
            updateHUD("Task Received", "#00ccff");
            executePrompt(data.prompt);
        }
    } catch (err) {
        // Silent fail
    }
}

function executePrompt(promptText) {
    const site = window.location.hostname;
    let inputBox, sendButton;

    // ১. ইনপুট বক্স খোঁজা (DeepSeek সহ)
    if (site.includes("gemini")) {
        inputBox = document.querySelector("div[contenteditable='true']") || document.querySelector("textarea");
        sendButton = document.querySelector("button[aria-label*='Send']") || document.querySelector(".send-button");
    } 
    else if (site.includes("chatgpt")) {
        inputBox = document.querySelector("#prompt-textarea");
        sendButton = document.querySelector("button[data-testid='send-button']");
    }
    else if (site.includes("deepseek")) {
        inputBox = document.querySelector("textarea");
        const buttons = Array.from(document.querySelectorAll('div[role="button"], button'));
        sendButton = buttons.find(b => b.innerText === 'Send' || b.innerHTML.includes('svg'));
    }

    // ২. টাইপ করা
    if (inputBox) {
        updateHUD("Typing...", "yellow");
        inputBox.focus();
        document.execCommand('insertText', false, promptText);
        
        setTimeout(() => {
            if (site.includes("deepseek")) {
                const enterEvent = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, keyCode: 13, key: 'Enter' });
                inputBox.dispatchEvent(enterEvent);
            } 
            else if (sendButton) {
                sendButton.click();
            } 
            else {
                inputBox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
            }
            
            updateHUD("Waiting for AI...", "orange");
            startSafePolling(site); // হ্যাং এড়াতে সেফ পোলিং শুরু
        }, 800);
    } else {
        console.error("Input missing");
        updateHUD("Error: Input Missing", "red");
        State.isProcessing = false;
    }
}

// --- [4] SAFE WAITING LOGIC (Anti-Timeout) ---
function startSafePolling(site) {
    let stableCount = 0;
    let lastLen = 0;
    let checkCount = 0;

    // [FIX] MAX CYCLES বাড়ানো হলো: 300 সেকেন্ড বা ৫ মিনিট
    const MAX_CYCLES = 300; 

    if (State.checkInterval) clearInterval(State.checkInterval);

    State.checkInterval = setInterval(async () => {
        checkCount++;

        // ক. AI বিজি আছে কিনা চেক
        let isBusy = false;
        if (site.includes("chatgpt")) {
            isBusy = !!document.querySelector("button[aria-label='Stop generating']");
        } else if (site.includes("gemini")) {
            isBusy = !document.querySelector("button[aria-label*='Send']");
        } else if (site.includes("deepseek")) {
            const stopBtn = document.querySelector("div[role='button']");
            if (stopBtn && stopBtn.innerText === "Stop") isBusy = true;
        }

        // খ. টেক্সট সাইজ চেক
        const currentLen = document.body.innerText.length;

        if (isBusy) {
            stableCount = 0;
            updateHUD("AI Writing...", "orange");
        } else {
            if (currentLen === lastLen) {
                stableCount++;
                updateHUD("Finalizing...", "#00ff99");
            } else {
                stableCount = 0;
                lastLen = currentLen;
            }
        }

        // গ. ক্যাপচার ট্রিগার (অন্তত ৫ সেকেন্ড স্ট্যাবল থাকলে)
        // [FIX] স্ট্যাবিলিটি ৩ থেকে ৫ এ বাড়ানো হলো যাতে লম্বা বিরতি মিস না হয়
        if (!isBusy && stableCount >= 5 && checkCount > 5) { 
            clearInterval(State.checkInterval);
            updateHUD("Capturing...", "magenta");
            await captureAndSend();
        }

        // ঘ. হার্ড টাইমআউট চেক
        if (checkCount > MAX_CYCLES) { 
            clearInterval(State.checkInterval);
            console.error("❌ Hard Timeout Reached. Exceeded 5 minutes.");
            updateHUD("Timeout (5m)", "red");
            // সার্ভারে টাইমআউট এরর মেসেজ পাঠানো
            await sendResponseToServer("Error: Generation timed out after 5 minutes.");
        }
    }, 1000); // প্রতি ১ সেকেন্ডে চেক
}

// --- [5] HUNTER LOGIC (Data Capture) ---
async function captureAndSend() {
    let finalResponse = "";

    const codeBlocks = Array.from(document.querySelectorAll('pre, code, .code-block'));
    const textBlocks = Array.from(document.querySelectorAll('.model-response-text, .message-content, p'));

    // ১. কোড ব্লকের ভেতর "action" খোঁজা
    for (let i = codeBlocks.length - 1; i >= 0; i--) {
        const text = codeBlocks[i].innerText;
        if (text.includes('"action"')) {
            finalResponse = text;
            break;
        }
    }

    // ২. টেক্সট ব্লকের ভেতর "action" এবং "{" খোঁজা
    if (!finalResponse) {
        for (let i = textBlocks.length - 1; i >= 0; i--) {
            const text = textBlocks[i].innerText;
            if (text.includes('"action"') && text.includes('{')) {
                if (text.length < 5000) { // হ্যাং এড়াতে বড় টেক্সট এড়ানো
                    finalResponse = text;
                    break;
                }
            }
        }
    }

    // ৩. ফলব্যাক: শেষের কোড ব্লক
    if (!finalResponse && codeBlocks.length > 0) {
        finalResponse = codeBlocks[codeBlocks.length - 1].innerText;
    }

    // ৪. ফলব্যাক: শেষের টেক্সট
    if ((!finalResponse || finalResponse.length < 5) && textBlocks.length > 0) {
        finalResponse = textBlocks[textBlocks.length - 1].innerText;
    }

    if (!finalResponse) finalResponse = "Error: No response captured.";

    // সার্ভারে পাঠানো
    await sendResponseToServer(finalResponse);
}

// নতুন হেল্পার ফাংশন: সার্ভারে পাঠানো এবং স্ট্যাটাস আপডেট
async function sendResponseToServer(responseText) {
    updateHUD("Uploading...", "cyan");
    try {
        await fetch(`${SERVER_URL}/submit-response`, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ response: responseText })
        });
        updateHUD("Done!", "#00ff00");
        setTimeout(() => updateHUD("Idle", "white"), 2000);
    } catch (e) {
        updateHUD("Upload Failed", "red");
    }
    State.isProcessing = false;
}