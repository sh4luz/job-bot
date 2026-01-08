const axios = require('axios');
const mongoose = require('mongoose');
const CONFIG = require('./config'); // ✅ Config එකෙන් ඩිෆෝල්ට් ෆොටෝ එක ගන්නවා

// 1. Database Schema
const NewsSchema = new mongoose.Schema({
    groupId: { type: String, required: true, unique: true },
    enabled: { type: Boolean, default: true }
});

const NewsGroup = mongoose.models.NewsGroup || mongoose.model('NewsGroup', NewsSchema);

let lastNewsTime = null; 
let isServiceRunning = false;

// 2. අලුත් නිවුස් ගන්න Function එක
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

// 3. ✨ Beautiful UI Generator (Clean & Bold)
function createNewsMessage(news) {
    // ෆොටෝ එකක් නැත්නම් Config එකේ තියෙන බොට්ගේ ෆොටෝ එක ගන්නවා
    const coverImage = news.cover || news.image || CONFIG.MENU_IMAGE || "https://i.ibb.co/7t5Qd3P/breaking-news.jpg"; 
    
    const title = news.titleSi || "ɴᴏ ᴛɪᴛʟᴇ";
    const time = news.time || news.date || new Date().toLocaleString('en-US', { timeZone: 'Asia/Colombo' });
    const link = news.share_url || "https://esana.lk";
    
    // Esana API එකේ ගොඩක් වෙලාවට දිග විස්තරයක් එන්නේ නෑ, ඒ නිසා මාතෘකාවම ගන්නවා
    // (ඔයාට ඕනෙනම් මෙතනට තව විස්තර එකතු කරන්න පුළුවන්)
    
    const caption = `
🚨 *${title}*

🕒 _${time}_
─────────────────────
📎 *Link:* ${link}
      ᴺᴱᵂˢ ᴮʸ ᵣₒₒₜ ₗₖ
`;

    return { 
        image: { url: coverImage }, 
        caption: caption 
    };
}

// 4. Auto News Service (Broadcast Loop)
async function startNewsService(sock) {
    if (isServiceRunning) return;
    isServiceRunning = true;
    console.log("📰 Auto News Service Started...");

    // මුලින්ම පටන් ගන්නකොට අන්තිම නිවුස් එක මෙමරි එකට දාගන්නවා (පරණ ඒවා යවන්නේ නැති වෙන්න)
    const initialNews = await fetchLatestNews();
    if (initialNews) lastNewsTime = initialNews.time;

    // හැම විනාඩියකටම සැරයක් චෙක් කරනවා
    setInterval(async () => {
        const news = await fetchLatestNews();
        
        if (news && news.time !== lastNewsTime) {
            console.log("🔥 New News Found! Broadcasting cleanly...");
            lastNewsTime = news.time; 

            const message = createNewsMessage(news);
            
            // On කරපු ගෲප් ටික ගන්නවා
            const groups = await NewsGroup.find({ enabled: true });

            for (const group of groups) {
                try {
                    // 🔥 විශේෂම තැන: { skipContext: true }
                    // මේක දැම්මම index.js එකේ තියෙන බොට්ගේ ෆූටර් කෑලි මුකුත් වදින්නේ නෑ.
                    // කෙලින්ම ඔයා හදපු මැසේජ් එක විතරක් යනවා.
                    
                    await sock.sendMessage(group.groupId, message, { skipContext: true });
                    
                    await new Promise(r => setTimeout(r, 2000)); // Spam නොවෙන්න පොඩි ඩිලේ එකක්
                } catch (e) {
                    console.log(`❌ Failed to send news to ${group.groupId}`);
                }
            }
        }
    }, 60000); 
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

    // Permission Check (Admin or Owner only)
    // සටහන: index.js එකේ isAdmins හරියට පාස් වෙන්න ඕනේ. නැත්නම් isOwner විතරක් දාන්න.
    // මෙතන ආරක්ෂාවට Owner ට විතරක් දෙමු දැනට (ඔයාට ඕනෙනම් Admin ලටත් දෙන්න පුළුවන්)
    
    // if (!isOwner) return true; // ඕනෙනම් මේක අයින් කරන්න

    if (action === 'on') {
        await NewsGroup.findOneAndUpdate({ groupId: from }, { enabled: true }, { upsert: true, new: true });
        await sock.sendMessage(from, { text: "✅ *Auto News Activated!*\n(Clean Mode)" }, { skipContext: true });
    } 
    else if (action === 'off') {
        await NewsGroup.findOneAndUpdate({ groupId: from }, { enabled: false }, { upsert: true, new: true });
        await sock.sendMessage(from, { text: "❌ *Auto News Deactivated!*" }, { skipContext: true });
    } 
    // news.js ඇතුලේ handleNewsCommand එකේ මැදට මේක දාන්න
    if (action === 'test') {
        const testNews = await fetchLatestNews();
        if (testNews) {
            const msg = createNewsMessage(testNews);
            // skipContext: true නිසා බොට්ගේ පරණ UI එක මගහරිනවා
            await sock.sendMessage(from, msg, { skipContext: true });
            await sock.sendMessage(from, { text: "✅ *News Service is 100% Functional!*" }, { skipContext: true });
        } else {
            await sock.sendMessage(from, { text: "❌ API Error: Could not fetch news." });
        }
        return true;
    }
        
    else {
        await sock.sendMessage(from, { 
            text: "⚙️ *News Commands:*\n\n🔹 `.news on` - සක්‍රිය කිරීමට\n🔹 `.news off` - අක්‍රිය කිරීමට" 
        });
    }
    return true;
}

module.exports = { startNewsService, handleNewsCommand };
