const axios = require('axios');
const mongoose = require('mongoose');
const cheerio = require('cheerio'); // ✅ The Advanced Part
const CONFIG = require('./config');

// 1. Database Schema
const NewsSchema = new mongoose.Schema({
    groupId: { type: String, required: true, unique: true },
    enabled: { type: Boolean, default: true }
});

const NewsGroup = mongoose.models.NewsGroup || mongoose.model('NewsGroup', NewsSchema);

let lastNewsTime = null; 
let isServiceRunning = false;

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

// 3. 🔥 ADVANCED LOGIC: ලින්ක් එක ඇතුලට ගිහින් විස්තරය ගන්න එක
async function getFullNewsDetails(link) {
    try {
        const response = await axios.get(link);
        const $ = cheerio.load(response.data);

        // හෙළකුරු සයිට් එකෙන් ඩිස්ක්‍රිප්ෂන් එක කපාගන්නවා
        let desc = $('meta[name="description"]').attr('content');
        
        if (!desc || desc.length < 10) {
            desc = $('.news-content p').first().text(); // Body එකෙන් ගන්නවා
        }

        return desc || "ɴᴏ ᴅᴇꜱᴄʀɪᴘᴛɪᴏɴ ꜰᴏᴜɴᴅ.";
    } catch (e) {
        console.log("Scraping Error:", e.message);
        return "ᴇʀʀᴏʀ ʀᴇᴛʀɪᴇᴠɪɴɢ ᴅᴇꜱᴄʀɪᴘᴛɪᴏɴ..";
    }
}

// 4. ✨ Beautiful Boxed UI (with Description)
function createNewsMessage(news, fullDesc) {
    const coverImage = news.cover || news.image || CONFIG.MENU_IMAGE || "https://i.ibb.co/7t5Qd3P/breaking-news.jpg"; 
    const title = news.titleSi || "ᴺᴼ ᵀᴵᵀᴸᴱ";
    const sysTime = new Date().toLocaleString('en-US', { timeZone: 'Asia/Colombo', hour: '2-digit', minute: '2-digit', hour12: true });
    const time = news.time || news.date || sysTime; // "Just now" අයින් කළා
    const link = news.share_url || "https://esana.lk";
    
    const caption = `
┏━━━━━━━━━━━━━━━━━━━━━━━━┓
  📰 *${title}*
  
┗━━━━━━━━━━━━━━━━━━━━━━━━┛
🕒 *ₜᵢₘₑ:* ${time}
─────────────────────────
🔗 *Link:* ${link}

   ᴺᴱᵂˢ ᴮʸ ᵣₒₒₜ 
`.trim();

    return { 
        image: { url: coverImage }, 
        caption: caption 
    };
}

// 5. Auto News Service (The Loop)
async function startNewsService(sock) {
    if (isServiceRunning) return;
    isServiceRunning = true;
    console.log("📰 Auto News Service Started (with Scraping)...");

    const initialNews = await fetchLatestNews();
    if (initialNews) lastNewsTime = initialNews.time;

    setInterval(async () => {
        const news = await fetchLatestNews();
        
        // අලුත් නිවුස් එකක් ආවොත් විතරක් Scrape කරලා යවනවා
        if (news && news.time !== lastNewsTime) {
            console.log("🔥 New News Found! Scraping details...");
            lastNewsTime = news.time; 

            // 🔥 මෙන්න Advanced කෑල්ල: විස්තරය හොයාගන්නවා
            const fullDesc = await getFullNewsDetails(news.share_url);
            
            const message = createNewsMessage(news, fullDesc);
            const groups = await NewsGroup.find({ enabled: true });

            for (const group of groups) {
                try {
                    await sock.sendMessage(group.groupId, message, { skipContext: true });
                    await new Promise(r => setTimeout(r, 2500)); 
                } catch (e) {
                    console.log(`❌ Fail: ${group.groupId}`);
                }
            }
        }
    }, 60000); 
}

// 6. Command Handler
// 5. Command Handler (Debug Version)
async function handleNewsCommand(sock, from, text, isOwner, isGroup) {
    // 1. මූලික පරීක්ෂාව
    if (!text.toLowerCase().startsWith('.news')) return false;

    if (!isGroup) {
        await sock.sendMessage(from, { text: "⚠️ This command is only for Groups!" });
        return true;
    }

    // 2. වචන කඩන විදිය (Space අයින් කරලා)
    const args = text.trim().split(/\s+/);
    const action = args[1] ? args[1].toLowerCase() : "";

    // 🔥 DEBUG LINE (මේක ලොග් එකේ වැටෙයි)
    console.log(`🔍 NEWS DEBUG: Type=[${text}] | Action Detected=[${action}]`);

    // =================================================
    // 🧪 ACTION: TEST
    // =================================================
    if (action === 'test') {
        const testNews = await fetchLatestNews();
        if (testNews) {
            const msg = createNewsMessage(testNews);
            await sock.sendMessage(from, msg, { skipContext: true });
        } else {
            await sock.sendMessage(from, { text: "❌ API Error: News not found." }, { skipContext: true });
        }
        return true; // ✅ මෙතනින් නවතිනවා (Help එකට යන්නේ නෑ)
    }

    // =================================================
    // ✅ ACTION: ON
    // =================================================
    if (action === 'on') {
        await NewsGroup.findOneAndUpdate({ groupId: from }, { enabled: true }, { upsert: true, new: true });
        await sock.sendMessage(from, { text: "✅ *Auto News Activated!*" }, { skipContext: true });
        return true; // ✅ මෙතනින් නවතිනවා
    } 

    // =================================================
    // ❌ ACTION: OFF
    // =================================================
    if (action === 'off') {
        await NewsGroup.findOneAndUpdate({ groupId: from }, { enabled: false }, { upsert: true, new: true });
        await sock.sendMessage(from, { text: "❌ *Auto News Deactivated!*" }, { skipContext: true });
        return true; // ✅ මෙතනින් නවතිනවා
    } 

    // =================================================
    // ⚙️ ELSE: HELP MENU (වෙන මොනවා හරි ගැහුවොත් විතරයි මේක එන්නේ)
    // =================================================
    await sock.sendMessage(from, { 
        text: "⚙️ *Agent Z News System*\n\n🔹 `.news on` - සක්‍රිය කිරීමට\n🔹 `.news off` - අක්‍රිය කිරීමට\n🔹 `.news test` - ටෙස්ට් කිරීමට" 
    }, { skipContext: true });
    
    return true;

    
}

module.exports = { startNewsService, handleNewsCommand };
