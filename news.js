const axios = require('axios');
const mongoose = require('mongoose');
const cheerio = require('cheerio'); 
const CONFIG = require('./config');

// 1. Database Schema
const NewsSchema = new mongoose.Schema({
    groupId: { type: String, required: true, unique: true },
    enabled: { type: Boolean, default: true }
});

const NewsGroup = mongoose.models.NewsGroup || mongoose.model('NewsGroup', NewsSchema);

// 2. මූලික නිවුස් එක ගන්න Function එක (API)
async function fetchLatestNews() {
    try {
        const url = 'https://esena-news-api-v3.vercel.app/'; 
        const response = await axios.get(url);
        if (response.data && response.data.news_data && response.data.news_data.data.length > 0) {
            return response.data.news_data.data[0]; 
        }
    } catch (e) {
        console.error("News Fetch Error:", e.message);
    }
    return null;
}

// 3. 🔥 ADVANCED LOGIC (WITH TIMEOUT PROTECTION)
async function getFullNewsDetails(link) {
    try {
        // තත්පර 5ක Timeout එකක් දානවා
        const response = await axios.get(link, { timeout: 5000 });
        const $ = cheerio.load(response.data);

        let desc = $('meta[name="description"]').attr('content');
        
        if (!desc || desc.length < 10) {
            desc = $('.news-content p').first().text(); 
        }

        return desc || ".";
    } catch (e) {
        console.log("Scraping Skipped/Error:", e.message);
        return "(Network Slow).";
    }
}

// 4. ✨ Beautiful Boxed UI (Fixed with Link Support)
function createNewsMessage(news, fullDesc) {
    const coverImage = news.cover || news.image || news.thumb || CONFIG.MENU_IMAGE || "https://i.ibb.co/7t5Qd3P/breaking-news.jpg"; 
    const title = news.titleSi || news.title || "ᴺᴼ ᵀᴵᵀᴸᴱ";
    
    const sysTime = new Date().toLocaleString('en-US', { timeZone: 'Asia/Colombo', hour: '2-digit', minute: '2-digit', hour12: true });
    const time = news.published || news.time || news.date || sysTime; 
    
    const link = news.share_url || "https://esana.lk";
    
    // ඩේටා ටික එකතු කරගන්නවා
    let rawText = fullDesc || ""; 
    if (news.contentSi && Array.isArray(news.contentSi)) {
        rawText = news.contentSi
            .filter(item => item.type === 'text') 
            .map(item => item.data) 
            .join('\n\n'); 
    } else if (!rawText) {
        rawText = news.description || "";
    }

    // 🔥 පිරිසිදු කිරීම (ලින්ක් ඉතිරි වේ)
    let finalDesc = cleanDescription(rawText);

    if (!finalDesc || finalDesc === "(Network Slow).") {
        finalDesc = "වැඩිදුර කියවන්න පහත ලින්ක් එක භාවිතා කරන්න.";
    }

    const caption = `
\`📰${title}\`

🕒 ${time}
──────────────────────
${finalDesc}
──────────────────────
🔗 වැඩිදුර විස්තර සදහා:\n ${link}\n
> ©︎ ᴄɪᴘʜᴇʀ ɴᴇᴡꜱ`.trim();

    return { 
        image: { url: coverImage }, 
        caption: caption 
    };
}

// 5. Command Handler
async function handleNewsCommand(sock, from, text, isOwner, isGroup) {
    if (!text.toLowerCase().startsWith('.news')) return false;

    if (!isGroup) {
        await sock.sendMessage(from, { text: "⚠️ This command is only for Groups!" });
        return true;
    }

    const args = text.trim().split(/\s+/);
    const action = args[1] ? args[1].toLowerCase() : "";

    console.log(`🔍 NEWS DEBUG: Type=[${text}] | Action Detected=[${action}]`);

    // TEST ACTION
    if (action === 'test') {
        const testNews = await fetchLatestNews();
        if (testNews) {
            const msg = createNewsMessage(testNews);
            await sock.sendMessage(from, msg, { skipContext: true });
        } else {
            await sock.sendMessage(from, { text: "❌ API Error: News not found." }, { skipContext: true });
        }
        return true; 
    }

    // ON ACTION
    if (action === 'on') {
        await NewsGroup.findOneAndUpdate({ groupId: from }, { enabled: true }, { upsert: true, new: true });
        await sock.sendMessage(from, { text: "✅ *Auto News Activated!*" }, { skipContext: true });
        return true; 
    } 

    // OFF ACTION
    if (action === 'off') {
        await NewsGroup.findOneAndUpdate({ groupId: from }, { enabled: false }, { upsert: true, new: true });
        await sock.sendMessage(from, { text: "❌ *Auto News Deactivated!*" }, { skipContext: true });
        return true; 
    } 

    // HELP MENU
    await sock.sendMessage(from, { 
        text: "⚙️ *Agent Z News System*\n\n🔹 `.news on` - සක්‍රිය කිරීමට\n🔹 `.news off` - අක්‍රිය කිරීමට\n🔹 `.news test` - ටෙස්ට් කිරීමට" 
    }, { skipContext: true });
    
    return true;
}

function cleanDescription(text) {
    if (!text) return "";
    return text
      .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "") // Scripts අයින් කරයි
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")   // Styles අයින් කරයි
      .replace(/<br\s*\/?>/gi, "\n")                    // <br> ටැග් තිබ්බොත් ඒවා Enter විදිහට ගන්නවා
      .replace(/<[^>]*>/g, "")                          // අනිත් HTML ටැග් මකනවා
      .replace(/[ \t]{2,}/g, " ")                       // 🔥 FIX: Enter මකන්නේ නැතුව, අනවශ්‍ය හිස්තැන් (Space) විතරක් මකනවා
      .trim();
}
// Export All Needed Functions
module.exports = { 
    fetchLatestNews, 
    getFullNewsDetails, 
    createNewsMessage, 
    handleNewsCommand, 
    NewsGroup // Database Model එක Index එකට යවනවා
};
