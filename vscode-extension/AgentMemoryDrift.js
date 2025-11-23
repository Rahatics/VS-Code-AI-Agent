const vscode = require('vscode');
const fs = require('fs');
const path = require('path');

// টোকেন বাঁচানোর জন্য সর্বোচ্চ কত ক্যারেক্টার পড়ব
const MAX_CONTEXT_LENGTH = 8000; 

/**
 * টাস্ক থেকে ফাইলের নাম খুঁজে বের করার স্মার্ট ফাংশন
 */
function getTargetFile(taskDescription) {
    // প্যাটার্ন ১: create/edit index.html
    let match = taskDescription.match(/(?:create|add|modify|edit|update|in)\s+(?:file)?\s*([a-zA-Z0-9_\-\/]+\.[a-zA-Z0-9]+)/i);
    
    // প্যাটার্ন ২: index.html file
    if (!match) {
        match = taskDescription.match(/([a-zA-Z0-9_\-\/]+\.[a-zA-Z0-9]+)/i);
    }
    
    return match ? match[1].replace(/['"`]/g, '') : null;
}

/**
 * কনটেক্সট সহ প্রম্পট তৈরি করা (The Drift Killer)
 */
function buildContextPrompt(taskDescription, wsPath) {
    const targetFile = getTargetFile(taskDescription);
    let finalPrompt = `[System Auto-Command]: Execute this task: "${taskDescription}"`;

    if (targetFile && wsPath) {
        const filePath = path.join(wsPath, targetFile);

        if (fs.existsSync(filePath)) {
            // ১. ফাইল থাকলে তার কন্টেন্ট পড়ো
            let currentContent = fs.readFileSync(filePath, 'utf8');
            
            // ২. যদি ফাইল খুব বড় হয়, ট্রাঙ্কেট করো (খরচ কমাতে)
            let isTruncated = false;
            if (currentContent.length > MAX_CONTEXT_LENGTH) {
                currentContent = currentContent.substring(0, MAX_CONTEXT_LENGTH);
                isTruncated = true;
            }

            // ৩. AI-কে কড়া নির্দেশ দাও (Context Injection)
            finalPrompt = `
[SYSTEM CONTEXT INJECTION]
Target File: \`${targetFile}\` ALREADY EXISTS.
Current Content (Top ${MAX_CONTEXT_LENGTH} chars):
\`\`\`
${currentContent}
\`\`\`
${isTruncated ? '...(Content Truncated)...' : ''}

[YOUR TASK]
Based on the current content above, execute: "${taskDescription}".
CRITICAL RULE: Do NOT delete existing code unless explicitly asked. Return the FULL updated file content.
`;
        } else {
            // ৪. ফাইল না থাকলে তৈরির নির্দেশ
            finalPrompt = `[SYSTEM INFO] File \`${targetFile}\` does not exist. Please create it based on: "${taskDescription}".`;
        }
    }

    return finalPrompt;
}

module.exports = {
    buildContextPrompt
};