/**
 * 🤖 AI AGENT - OPTIMIZED TITAN (Lightweight)
 * Version: 11.0
 * Fix: Removed heavy TreeWalker and MutationObserver to prevent hanging.
 */

const SERVER_URL = "http://localhost:54321";
const POLL_INTERVAL = 1000;

// স্টেট ভেরিয়েবল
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
        zIndex: '2147483647', // Max Z-Index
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

    // ১. ইনপুট বক্স খোঁজা
    if (site.includes("gemini")) {
        inputBox = document.querySelector("div[contenteditable='true']") || document.querySelector("textarea");
        sendButton = document.querySelector("button[aria-label*='Send']") || document.querySelector(".send-button");
    } else if (site.includes("chatgpt")) {
        inputBox = document.querySelector("#prompt-textarea");
        sendButton = document.querySelector("button[data-testid='send-button']");
    }

    // ২. টাইপ করা
    if (inputBox) {
        updateHUD("Typing...", "yellow");
        inputBox.focus();
        document.execCommand('insertText', false, promptText);
        
        setTimeout(() => {
            if (sendButton) sendButton.click();
            else inputBox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
            
            updateHUD("Waiting for AI...", "orange");
            startSafePolling(site); // হ্যাং এড়াতে সেফ পোলিং শুরু
        }, 800);
    } else {
        console.error("Input missing");
        updateHUD("Error: Input Missing", "red");
        State.isProcessing = false;
    }
}

// --- [4] SAFE WAITING LOGIC (No Hanging) ---
function startSafePolling(site) {
    let stableCount = 0;
    let lastLen = 0;
    let checkCount = 0;

    // আগের কোনো ইন্টারভ্যাল থাকলে ক্লিয়ার করো
    if (State.checkInterval) clearInterval(State.checkInterval);

    State.checkInterval = setInterval(async () => {
        checkCount++;

        // ক. AI বিজি আছে কিনা চেক
        let isBusy = false;
        if (site.includes("chatgpt")) {
            isBusy = !!document.querySelector("button[aria-label='Stop generating']") || !!document.querySelector('button[data-testid="stop-button"]');
        } else if (site.includes("gemini")) {
            isBusy = !document.querySelector("button[aria-label*='Send']");
        }

        // খ. টেক্সট সাইজ চেক (হালকা উপায়ে)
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

        // গ. ক্যাপচার (অন্তত ২ সেকেন্ড স্ট্যাবল থাকলে)
        if (!isBusy && stableCount >= 2 && checkCount > 2) {
            clearInterval(State.checkInterval);
            updateHUD("Capturing...", "magenta");
            await captureAndSend();
        }

        // টাইমআউট (৯০ সেকেন্ড)
        if (checkCount > 90) {
            clearInterval(State.checkInterval);
            updateHUD("Timeout", "red");
            State.isProcessing = false;
        }
    }, 1000); // প্রতি ১ সেকেন্ডে চেক (লাইটওয়েট)
}

// --- [5] HUNTER LOGIC (Lightweight) ---
async function captureAndSend() {
    let finalResponse = "";

    // ভারী স্ক্যানিং বাদ দিয়ে নির্দিষ্ট ক্লাস টার্গেট করা হচ্ছে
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
                // খুব বড় টেক্সট এড়ানো (হ্যাং এড়াতে)
                if (text.length < 5000) {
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
    updateHUD("Uploading...", "cyan");
    try {
        await fetch(`${SERVER_URL}/submit-response`, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ response: finalResponse })
        });
        updateHUD("Done!", "#00ff00");
        setTimeout(() => updateHUD("Idle", "white"), 2000);
    } catch (e) {
        updateHUD("Upload Failed", "red");
    }

    State.isProcessing = false;
}