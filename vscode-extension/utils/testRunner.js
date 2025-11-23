const path = require('path');

/**
 * Test Runner Intelligence
 * ফাইলের ধরন দেখে সঠিক টেস্ট কমান্ড জেনারেট করে
 */
function getTestCommand(filePath) {
    const ext = path.extname(filePath);
    const fileName = path.basename(filePath);
    const dir = path.dirname(filePath);

    // ১. পাইথন (Python)
    if (ext === '.py') {
        // test_*.py বা *_test.py কনভেনশন
        return `python -m unittest discover -s ${dir} -p "test_*.py"`;
    }
    
    // ২. জাভাস্ক্রিপ্ট/নোড (JavaScript/Node)
    if (ext === '.js') {
        // সাধারণত 'npm test' বা সরাসরি 'node test.js'
        return `npm test`; 
    }

    // ৩. অন্যান্য
    return `echo "No test framework detected for ${ext}"`;
}

module.exports = { getTestCommand };