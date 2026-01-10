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

// 4. ✨ Beautiful Boxed UI (Fixed Description & Time)
function createNewsMessage(news, fullDesc) {
    const coverImage = news.cover || news.image || news.thumb || CONFIG.MENU_IMAGE || "https://i.ibb.co/7t5Qd3P/breaking-news.jpg"; 
    const title = news.titleSi || news.title || "ᴺᴼ ᵀᴵᵀᴸᴱ";
    
    // ✅ FIX 1: JSON එකේ එන 'published' වෙලාව හරියටම ගන්නවා
    const sysTime = new Date().toLocaleString('en-US', { timeZone: 'Asia/Colombo', hour: '2-digit', minute: '2-digit', hour12: true });
    const time = news.published || news.time || news.date || sysTime; 
    
    const link = news.share_url || "https://esana.lk";
    
    // ✅ FIX 2: ලින්ක් එකට යන්නේ නැතුව JSON එකෙන්ම Description එක ගන්නවා
    let finalDesc = fullDesc; // කලින් Scrape කරපු එක තිබ්බොත් ඒක ගන්නවා (Backup)
    
    // JSON එකේ contentSi තියෙනවා නම්, ඒකේ තියෙන වාක්‍ය ටික එකතු කරලා ලස්සනට හදාගන්නවා
    if (news.contentSi && Array.isArray(news.contentSi)) {
        finalDesc = news.contentSi
            .filter(item => item.type === 'text') // Text තියෙන ඒවා විතරක් ගන්නවා
            .map(item => item.data) // ඒකේ data කෑල්ල ගන්නවා
            .join('\n\n'); // පේළි කඩලා එකතු කරනවා
    }

    // විස්තරයක් හොයාගන්න බැරි වුනොත් පොඩි කෑල්ලක් දානවා
    if (!finalDesc || finalDesc === "(Network Slow).") {
        finalDesc = news.description || "Click the link to read more.";
    }

 const caption = `
\`📰${title}\`

🕒 ${time}
──────────────────────
${finalDesc}
──────────────────────
🔗 වැඩිදුර විස්තර: ${link}
> ©︎ ᴄɪᴘʜᴇʀ ᴏꜰᴄ`.trim();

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

// Export All Needed Functions
module.exports = { 
    fetchLatestNews, 
    getFullNewsDetails, 
    createNewsMessage, 
    handleNewsCommand, 
    NewsGroup // Database Model එක Index එකට යවනවා
};
