/**
 * TITAN PARSER ENGINE
 * Handles broken JSON, multiline strings, and escaped characters with surgical precision.
 */

function parseAction(text) {
    // ১. বেসিক ক্লিনিং (Markdown এবং whitespace রিমুভ)
    let clean = text.replace(/```json/g, "").replace(/```/g, "").trim();
    
    // ২. চেষ্টা: সাধারণ JSON পার্সিং (Fast Path)
    try {
        // নিউলাইন ফিক্স: সত্যিকারের এন্টার কে \n এ বদলানো (Windows/Linux support)
        let jsonStr = clean.replace(/(?<!\\)\n/g, "\\n").replace(/\r/g, "");
        // কিছু কমন জেসন এরর ফিক্স করার চেষ্টা
        if (!jsonStr.startsWith('{')) jsonStr = jsonStr.substring(jsonStr.indexOf('{'));
        if (!jsonStr.endsWith('}')) jsonStr = jsonStr.substring(0, jsonStr.lastIndexOf('}') + 1);
        
        return JSON.parse(jsonStr);
    } catch (e) {
        // console.log("Standard JSON Parse Failed. Engaging Titan Extraction...");
        
        const res = {};

        // ৩. ম্যানুয়াল এক্সট্রাকশন (Robust Fallback)

        // --> Action (সাধারণ Regex যথেষ্ট)
        const actMatch = clean.match(/"action":\s*"([^"]+)"/);
        if (actMatch) res.action = actMatch[1];

        // --> File Path
        const fileMatch = clean.match(/"file_path":\s*"([^"]+)"/);
        if (fileMatch) res.file_path = fileMatch[1];

        // --> Command (Escaped characters সহ)
        const cmdMatch = clean.match(/"command":\s*"((?:[^"\\]|\\.)*)"/);
        if (cmdMatch) res.command = cmdMatch[1];

        // --> Plan Tasks (Array Parsing)
        if (res.action === 'plan') {
            try {
                const tasksMatch = clean.match(/"tasks":\s*\[([\s\S]*?)\]/);
                if (tasksMatch) res.tasks = JSON.parse(`[${tasksMatch[1]}]`);
            } catch(err) {}
        }

        // --- [UNIVERSAL BLOCK EXTRACTOR] ---
        // এই ফাংশনটি যেকোনো বড় টেক্সট ফিল্ড বের করে আনতে পারে
        // এটি Content, Search, Replace, Explanation, Diagram সব হ্যান্ডেল করবে
        
        res.content = extractValue(clean, "content");
        res.search = extractValue(clean, "search");
        res.replace = extractValue(clean, "replace");
        res.explanation = extractValue(clean, "explanation");
        res.diagram = extractValue(clean, "diagram");
        res.text = extractValue(clean, "text"); // For respond action

        return res;
    }
}

/**
 * হেল্পার ফাংশন: অক্ষর বাই অক্ষর রিড করে ভ্যালু বের করে
 * @param {string} source - পুরো টেক্সট
 * @param {string} key - যে কি-ওয়ার্ড খুঁজতে হবে (যেমন: "content")
 */
function extractValue(source, key) {
    const label = `"${key}": "`;
    const startIdx = source.indexOf(label);
    
    if (startIdx === -1) return undefined;

    let actualStart = startIdx + label.length;
    let buffer = "";
    let isEscaped = false;

    for (let i = actualStart; i < source.length; i++) {
        const char = source[i];

        if (char === '\\') {
            isEscaped = !isEscaped; // টগল
            buffer += char;
        } else if (char === '"' && !isEscaped) {
            // কোটেশন পেলাম। চেক করি এটা শেষ কিনা।
            // লজিক: এর পরে যদি } বা , থাকে অথবা অনেকগুলো স্পেসের পর } বা , থাকে
            let nextChunk = source.substring(i + 1).trim();
            if (nextChunk.startsWith('}') || nextChunk.startsWith(',') || nextChunk.startsWith('"')) {
                break; // ভ্যালু শেষ
            } else {
                // এটা টেক্সটের ভেতরের কোটেশন, কিন্তু এস্কেপ করা হয়নি (AI এরর)। আমরা এটাকে হজম করে নেব।
                buffer += char;
            }
        } else {
            isEscaped = false;
            buffer += char;
        }
    }

    // ম্যানুয়ালি ক্লিন করা
    return buffer
        .replace(/\\n/g, '\n')
        .replace(/\\t/g, '\t')
        .replace(/\\"/g, '"')
        .replace(/\\\\/g, '\\');
}

module.exports = { parseAction };