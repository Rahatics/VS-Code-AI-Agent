/**
 * Self-Healing Debugger Module
 * এরর অ্যানালাইসিস করে ফিক্সিং প্রম্পট তৈরি করে
 */

function generateFixPrompt(failedCommand, errorMessage) {
    let diagnosis = "Unknown Error";
    let hint = "";

    // ১. সাধারণ এরর প্যাটার্ন ডিটেকশন
    if (errorMessage.includes("is not recognized") || errorMessage.includes("command not found")) {
        diagnosis = "Missing Dependency or Typo";
        hint = "Suggest installing the package or fixing the command spelling.";
    } 
    else if (errorMessage.includes("SyntaxError")) {
        diagnosis = "Code Syntax Error";
        hint = "Identify the syntax error in the code and provide a `create_file` action to fix it.";
    }
    else if (errorMessage.includes("Module not found")) {
        diagnosis = "Missing Module";
        hint = "Run `npm install` for the missing module.";
    }
    else if (errorMessage.includes("Permission denied")) {
        diagnosis = "Permission Issue";
        hint = "Suggest running with sudo or fixing permissions (if applicable, otherwise warn user).";
    }

    // ২. কড়া প্রম্পট তৈরি করা
    return `
[SYSTEM: SELF-HEALING PROTOCOL ACTIVE]
🚨 OPERATION FAILED
---------------------
Command: \`${failedCommand}\`
Diagnosis: ${diagnosis}
Error Log:
\`\`\`
${errorMessage.trim().substring(0, 2000)}
\`\`\`

### YOUR MISSION:
1. Analyze the error log above.
2. ${hint}
3. Return a JSON action to FIX this immediately. 
   - If it's a missing package, run "npm install ...".
   - If it's a code error, rewrite the file.
   - DO NOT just say "There is an error". FIX IT.
`;
}

module.exports = { generateFixPrompt };