const SERVER_URL = "http://localhost:54321";
let isProcessing = false;

// ১. সার্ভার পোলিং
setInterval(() => {
    if (!isProcessing) {
        checkForPrompt();
    }
}, 3000);

async function checkForPrompt() {
    try {
        const response = await fetch(`${SERVER_URL}/get-latest-prompt`);
        const data = await response.json();

        if (data.prompt) {
            console.log("New Prompt:", data.prompt);
            isProcessing = true;
            handlePromptExecution(data.prompt);
        }
    } catch (err) {
        // Server offline
    }
}

// ২. প্রম্পট হ্যান্ডলিং
function handlePromptExecution(promptText) {
    const site = window.location.hostname;
    let inputBox, sendButton;

    if (site.includes("gemini")) {
        // Gemini এর ইনপুট বক্স এবং বাটন সিলেক্টর
        inputBox = document.querySelector("div[contenteditable='true']") || document.querySelector("textarea");
        sendButton = document.querySelector("button[aria-label*='Send']") || document.querySelector(".send-button"); 
    } else if (site.includes("chatgpt")) {
        // ChatGPT এর ইনপুট বক্স এবং বাটন
        inputBox = document.querySelector("#prompt-textarea");
        sendButton = document.querySelector("button[data-testid='send-button']");
    }

    if (inputBox) {
        inputBox.focus();
        // টেক্সট পেস্ট করার জন্য execCommand নির্ভরযোগ্য
        document.execCommand('insertText', false, promptText);
        
        setTimeout(() => {
            if (sendButton) {
                sendButton.click();
            } else {
                // বাটন না পেলে এন্টার প্রেস
                inputBox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
            }
            console.log("Prompt Sent. Waiting for AI...");
            waitForResponse(site);
        }, 1000);
    } else {
        console.error("Input box not found!");
        isProcessing = false;
    }
}

// ৩. স্মার্ট রেসপন্স ওয়েটিং (এই ফাংশনটিই আপডেট করা হয়েছে)
function waitForResponse(site) {
    let checkCount = 0;
    let stableTextCount = 0;
    let lastTextLength = 0;
    const maxWaitTime = 120; // ২ মিনিট পর্যন্ত অপেক্ষা করবে (প্রয়োজনে বাড়াতে পারেন)

    const responseInterval = setInterval(async () => {
        checkCount++;

        // ক. প্রথমে দেখব AI কি এখনো লিখছে? (UI Indicator Check)
        let isBusy = false;

        if (site.includes("chatgpt")) {
            // ChatGPT তে "Stop generating" বাটন থাকলে বুঝব বিজি আছে
            const stopBtn = document.querySelector("button[aria-label='Stop generating']") || document.querySelector('button[data-testid="stop-button"]');
            if (stopBtn) isBusy = true;
        } else if (site.includes("gemini")) {
            // Gemini তে সেন্ড বাটনটি যদি না থাকে অথবা স্টপ আইকন থাকে
            const sendBtnAvailable = document.querySelector("button[aria-label*='Send']");
            // যদি সেন্ড বাটন গায়েব থাকে, তার মানে সে লিখছে
            if (!sendBtnAvailable) isBusy = true; 
        }

        // খ. টেক্সট স্ট্যাবিলিটি চেক (Text Stability Check)
        // পেজের বা চ্যাট কন্টেইনারের টেক্সট সাইজ মাপব
        let currentTextLength = document.body.innerText.length;
        
        // যদি বিজি থাকে, তাহলে আমরা অপেক্ষা করবই
        if (isBusy) {
            stableTextCount = 0; // কাউন্টার রিসেট
            console.log("AI is typing... (UI indicator active)");
        } else {
            // যদি UI তে বিজি না দেখায়, তবুও চেক করব টেক্সট বাড়ছে কিনা
            if (currentTextLength > lastTextLength) {
                lastTextLength = currentTextLength;
                stableTextCount = 0; // এখনো বাড়ছে
                console.log("AI is typing... (Text growing)");
            } else {
                stableTextCount++; // টেক্সট বাড়া বন্ধ হয়েছে
            }
        }

        // গ. সিদ্ধান্ত নেওয়া: কাজ কি শেষ?
        // শর্ত: UI তে বিজি নেই + গত ৪ বার (৮ সেকেন্ড) টেক্সট বাড়েনি + অন্তত ১০ সেকেন্ড পার হয়েছে
        if (!isBusy && stableTextCount > 4 && checkCount > 5) {
            clearInterval(responseInterval);
            console.log("Generation Complete. Capturing response...");

            let finalResponse = "";

            // রেসপন্স ক্যাপচার লজিক
            if (site.includes("chatgpt")) {
                // ChatGPT এর লাস্ট মেসেজ
                const nodes = document.querySelectorAll(".markdown"); // বা .text-message
                if (nodes.length > 0) {
                    finalResponse = nodes[nodes.length - 1].innerText;
                }
            } else {
                // Gemini / Universal
                // Gemini তে লেটেস্ট উত্তর ধরার চেষ্টা
                const elements = document.querySelectorAll('.model-response-text, .message-content, p'); 
                if(elements.length > 0) {
                    // আমরা শেষের দিকের বড় টেক্সট ব্লকটি নেব
                    // কারণ অনেক সময় ছোট ছোট ফুটার টেক্সট থাকে শেষে
                    for (let i = elements.length - 1; i >= 0; i--) {
                        if (elements[i].innerText.length > 50) { // অন্তত ৫০ ক্যারেক্টার হতে হবে
                            finalResponse = elements[i].innerText;
                            break; 
                        }
                    }
                    // যদি লুপে কিছু না পাওয়া যায়, একদম শেষেরটাই নাও
                    if(!finalResponse && elements.length > 0) finalResponse = elements[elements.length - 1].innerText;
                }
            }

            // যদি রেসপন্স একদমই না পাওয়া যায়
            if (!finalResponse || finalResponse.length < 5) {
                finalResponse = "Error: Could not capture response text properly from browser.";
            }

            // সার্ভারে পাঠানো
            await fetch(`${SERVER_URL}/submit-response`, {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({ response: finalResponse })
            });

            isProcessing = false; // প্রসেস শেষ, লুপ মুক্ত
        }

        // টাইমআউট সেফটি (যদি হ্যাং করে)
        if (checkCount > maxWaitTime) {
            clearInterval(responseInterval);
            isProcessing = false;
            console.log("Timeout waiting for response.");
        }

    }, 2000); // প্রতি ২ সেকেন্ডে চেক
}