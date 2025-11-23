const vscode = require('vscode');
const fs = require('fs');
const path = require('path');

/**
 * Project Tree Generator
 * এটি প্রজেক্টের একটি ভিজ্যুয়াল ম্যাপ তৈরি করে
 */
function getProjectStructure(dirPath, prefix = '') {
    let structure = '';
    
    try {
        const files = fs.readdirSync(dirPath);
        // ইগনোর লিস্ট (যাতে প্রম্পট ভারী না হয়)
        const ignoreList = ['.git', 'node_modules', 'dist', 'build', 'coverage', '.vscode', 'package-lock.json'];

        // ফোল্ডারগুলো আগে, তারপর ফাইলগুলো সাজানো
        const sortedFiles = files.sort((a, b) => {
            const aPath = path.join(dirPath, a);
            const bPath = path.join(dirPath, b);
            const aStat = fs.statSync(aPath);
            const bStat = fs.statSync(bPath);
            if (aStat.isDirectory() && !bStat.isDirectory()) return -1;
            if (!aStat.isDirectory() && bStat.isDirectory()) return 1;
            return a.localeCompare(b);
        });

        for (let i = 0; i < sortedFiles.length; i++) {
            const file = sortedFiles[i];
            if (ignoreList.includes(file)) continue;

            const filePath = path.join(dirPath, file);
            const stats = fs.statSync(filePath);
            const isLast = i === sortedFiles.length - 1;
            
            // ট্রি সিম্বল
            const connector = isLast ? '└── ' : '├── ';
            
            structure += `${prefix}${connector}${file}\n`;

            // যদি ফোল্ডার হয়, রিকার্সিভলি ভেতরে যাও (গভীরতা নিয়ন্ত্রণ সহ)
            if (stats.isDirectory()) {
                const newPrefix = prefix + (isLast ? '    ' : '│   ');
                // সর্বোচ্চ ৩ লেভেল পর্যন্ত গভীরে যাবে (সেফটির জন্য)
                if (newPrefix.length < 12) { 
                    structure += getProjectStructure(filePath, newPrefix);
                }
            }
        }
    } catch (error) {
        return `Error reading directory: ${error.message}`;
    }
    return structure;
}

module.exports = { getProjectStructure };