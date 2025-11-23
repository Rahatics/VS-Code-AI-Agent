const fetch = require('node-fetch');

/**
 * Web Hunter Module
 * ইন্টারনেট থেকে লাইভ ডেটা পড়ার ইঞ্জিন
 */
async function fetchPageContent(url) {
    try {
        const response = await fetch(url, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
            }
        });

        if (!response.ok) return `Error: Failed to load page (Status: ${response.status})`;

        const html = await response.text();

        // --- HTML Cleaning Engine (No extra library needed) ---
        
        // ১. স্ক্রিপ্ট এবং স্টাইল ট্যাগ রিমুভ করা
        let text = html.replace(/<script\b[^>]*>([\s\S]*?)<\/script>/gim, "")
                       .replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gim, "");

        // ২. এইচটিএমএল ট্যাগ রিমুভ করা (Regex)
        text = text.replace(/<[^>]+>/g, '\n');

        // ৩. অতিরিক্ত স্পেস এবং লাইন ব্রেক পরিষ্কার করা
        text = text.replace(/\n\s*\n/g, '\n').trim();

        // ৪. টোকেন লিমিট চেক (সর্বোচ্চ ৮০০০ ক্যারেক্টার)
        if (text.length > 8000) {
            return text.substring(0, 8000) + "\n...[Content Truncated due to size]...";
        }

        return text;

    } catch (error) {
        return `Error fetching URL: ${error.message}`;
    }
}

module.exports = { fetchPageContent };