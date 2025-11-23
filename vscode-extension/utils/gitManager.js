const { exec } = require('child_process');

/**
 * Git Automation Engine
 * স্মার্টলি কোড স্টেজ, কমিট এবং পুশ করে
 */
function performGitCommit(wsPath, message) {
    return new Promise((resolve, reject) => {
        // ১. কমান্ড চেইন: Add -> Commit -> Push
        // নোট: পুশ করার জন্য ইউজারকে আগে থেকে লগইন থাকতে হবে
        const command = `git add . && git commit -m "${message}" && git push`;

        exec(command, { cwd: wsPath }, (error, stdout, stderr) => {
            if (error) {
                // যদি কিছু কমিট করার না থাকে
                if (stdout.includes("nothing to commit")) {
                    resolve("⚠️ Nothing to commit (Clean working tree).");
                } else {
                    reject(stderr || error.message);
                }
            } else {
                resolve(`✅ Committed & Pushed: "${message}"\n\nLog:\n${stdout}`);
            }
        });
    });
}

module.exports = { performGitCommit };