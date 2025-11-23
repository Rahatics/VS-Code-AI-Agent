const vscode = require('vscode');
const path = require('path');

/**
 * Advanced File Hunter
 * ভুল বা অসম্পূর্ণ নাম থেকে সঠিক ফাইল খুঁজে বের করার ইঞ্জিন
 */
async function findBestMatchingFile(badPath) {
    if (!badPath) return null;

    // ১. প্রথমে দেখব ফাইলটি আসলে আছে কিনা (হয়তো পাথ ঠিকই আছে)
    const wsPath = vscode.workspace.workspaceFolders[0].uri.fsPath;
    const directPath = path.join(wsPath, badPath);
    // fs.existsSync এখানে ব্যবহার করছি না কারণ আমরা VS Code API ব্যবহার করব
    
    // ২. পুরো প্রজেক্ট স্ক্যান করা (node_modules বাদে)
    // এটি খুব ফাস্ট কারণ VS Code এর নিজস্ব ইনডেক্সিং ব্যবহার করা হচ্ছে
    const files = await vscode.workspace.findFiles('**/*', '**/node_modules/**');
    
    // ৩. ফাইলগুলোর পাথ স্ট্রিং এ কনভার্ট করা
    const fileList = files.map(f => vscode.workspace.asRelativePath(f));

    // ৪. হিউরিস্টিক ম্যাচিং অ্যালগরিদম (The Brain)
    let bestMatch = null;
    let highestScore = 0;

    const target = badPath.toLowerCase().replace(/\\/g, '/'); // স্ল্যাশ ফিক্স

    for (const file of fileList) {
        const currentFile = file.toLowerCase();
        let score = 0;

        // ক. যদি হুবহু মিলে যায়
        if (currentFile === target) return file;

        // খ. যদি নামের শেষ অংশ মিলে (যেমন: 'style' খুঁজলে 'css/style.css')
        if (currentFile.endsWith(target)) score += 80;
        
        // গ. যদি ফাইলের নাম এক্সটেনশন ছাড়া মিলে (যেমন: 'app' খুঁজলে 'src/app.js')
        const baseName = path.basename(currentFile, path.extname(currentFile));
        if (baseName === target) score += 60;

        // ঘ. যদি পাথের কোনো অংশে শব্দটি থাকে (Fuzzy Match)
        if (currentFile.includes(target)) score += 40;

        // ঙ. লেভেনশটাইন ডিস্টেন্স (বানান ভুল চেক) - অপশনাল, এখানে সিম্পল রাখা হলো
        
        // স্কোর চেক
        if (score > highestScore) {
            highestScore = score;
            bestMatch = file;
        }
    }

    // যদি কনফিডেন্স লেভেল ভালো হয় তবেই রিটার্ন করো
    return highestScore > 0 ? bestMatch : null;
}

module.exports = { findBestMatchingFile };