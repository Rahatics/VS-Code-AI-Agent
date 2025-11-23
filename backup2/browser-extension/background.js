// ইনস্টল হওয়ার পর একটি মেসেজ লগ করা
chrome.runtime.onInstalled.addListener(() => {
    console.log("AI Agent Extension Installed");
});