const fs = require('fs');
if (fs.existsSync('config.env')) require('dotenv').config({ path: './config.env' });

module.exports = {
    // ============================================================
    // 🟢 USER SETTINGS (Cloud Compatible Version)
    // ============================================================

    // 👑 GHOST OWNER
    // මේකෙන් කියන්නේ: Koyeb එකේ දාලා තිබ්බොත් එතනින් ගන්න, නැත්නම් මේ නම්බර් එක ගන්න
    OWNER_NUMBER: process.env.OWNER_NUMBER || "207588872446040", 
    OWNER_PHONE: process.env.OWNER_PHONE || "94740798233",      
    PAIRING_NUMBER: process.env.PAIRING_NUMBER || "94761358233", 

    // 🤖 BOT DETAILS
    BOT_NAME: process.env.BOT_NAME || "Cipher_Z",
    
    // 👇 License Key එක Koyeb Settings වලින් ගන්න පුලුවන් විදිහට හැදුවා
    LICENSE_KEY: process.env.LICENSE_KEY || "",
    
    CHANNEL_LINK: "https://whatsapp.com/channel/0029Vb6o3EiGJP8CoA3Olr28",
    FOOTER: "\n\n> ⚡︎ ᴘᴏᴡᴇʀᴇᴅ ʙʏ ᴄʏᴘʜᴇʀ_ᴍᴅ ⚡︎",

    // 👇 Database URL එක Koyeb එකෙන් ගන්න පුලුවන් විදිහට හැදුවා
    MONGO_URL: process.env.MONGO_URL || 'mongodb+srv://AgentZalu_db_user:kwLaJXzs3xdvAbKh@cluster0.wrm9huq.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0',
 
    MENU_IMAGE: process.env.MENU_IMAGE || "https://i.ibb.co/Fqkx25c5/balloon-Minimalist-Desktop-Wallpaper-1.png",

    // 👇👇👇👇👇👇👇👇👇👇👇👇👇👇👇👇👇👇👇👇👇👇👇
    // 🛑 WARNING: DO NOT EDIT ANYTHING BELOW THIS LINE!
    // 🛑 අවවාදයයි: මෙතැනින් පහළ කිසිම දෙයක් වෙනස් කරන්න එපා!
    // 👆👆👆👆👆👆👆👆👆👆👆👆👆👆👆👆👆👆👆👆👆👆👆

    // ============================================================
    // 🛑 SYSTEM CONFIG (මෙම කොටස වෙනස් කිරීම තහනම්)
    // ============================================================
    FILES: {
        birthdays: "./database/birthdays.xlsx",
        bannedUsers: "./database/banned_users.json",
        badWords: "./database/bad_words.json",
        settings: "./database/bot_settings.json",
        videoUsage: "./database/video_usage.json",
        authFolder: "auth_info_baileys",
        mediaCacheDir: "./media_cache",
        songCacheDir: "./media_cache/songs",
        videoCacheDir: "./media_cache/videos",
        stickerCacheDir: "./media_cache/stickers",
        groupsDir: "./database/groups/" 
    },
      
   CUSTOM_MENU: {
        // 1. DASHBOARD (USER MENU - PUBLIC)
        dashboard: `
┏━━━〔 🌐 *{{BOT_NAME}} DASHBOARD* 〕━━━┓
┃
┃ 👤 *User:* Verified
┃ 📡 *System:* {{SYSTEM_STATUS}}
┃ 🎵 *Media:* {{MEDIA_STATUS}}
┃
┣━━ 🛠️ *UTILITIES & TOOLS* ━━━━━━┫
┃
┃ 💤 *.afk [Reason]* - Auto Reply Mode
┃ 🗣️ *.tts [Text]* - Text to Speech
┃ 📱 *.qr [Text]* - QR Code Generator
┃ 🌍 *.trt [Lang] [Text]* - Translator
┃ 🔗 *.short [Link]* - URL Shortener
┃ 
┣━━ 🎧 *AUDIO STUDIO (Reply Audio)* ━┫
┃
┃ 🔊 *.bass [1-50]* - Bass Booster
┃ 🎤 *.blown* - Ear Rape Effect
┃ 🐿️ *.nightcore* - Chipmunk Style
┃ 🐢 *.slow* - Slow Motion
┃ 🤖 *.robot* - Robotic Voice
┃
┣━━ 📥 *DOWNLOADERS* ━━━━━━━━┫
┃
┃ 🎬 *.movie [Name]* - Movie Download
┃ 🎵 *.ss [Link]* - Song Download
┃ 🎥 *.sv [Link]* - Video Download
┃ 🖼️ *.sticker* - Make Sticker
┃ 🌤️ *.weather [City]* - Weather Info
┃
┗━━━━━━━━━━━━━━━━━━━━━━┛
📢 *Official Channel:* {{LINK}}
{{FOOTER}}
        `.trim(),
        // 👇 2. OWNER PANEL DESIGN
        ownerPanel: `
👑 *{{BOT_NAME}} COMMANDS PANEL* 👑

⚙️ *SYSTEM*
• .cmd system on/off [{{SYSTEM}}]
• .cmd media on/off [{{MEDIA}}]
• .cmd movie on/off [{{MOVIE}}]
• .cmd setcode [new]

⚙️ *MODES & SECURITY* (New)
• .cmd mode public/private [{{MODE}}]
• .cmd anticall on/off [{{ANTICALL}}]
• .cmd autostatus on/off [{{AUTOSTATUS}}]

🌍 *GROUP GLOBAL SWITCHES*
• .cmd group (Open Group Settings)

🎵 *MASTER MEDIA SWITCHES*
• .cmd song on/off [{{SONG}}]
• .cmd video on/off [{{VIDEO}}]
• .cmd tiktok on/off [{{TIKTOK}}]
• .cmd fb on/off [{{FB}}]
• .cmd spotify on/off [{{SPOTIFY}}]
• .cmd weather on/off [{{WEATHER}}]
• .cmd sticker on/off [{{STICKER}}]

🔥 *AUTO REACT SETTINGS*
✨ React Switch: {{REACT}}
💚 Current Emoji: {{AUTO_EMOJI}}

🛡️ *USER & GROUP*
• .cmd ban/unban [Number]
• .cmd bc [Message] (Broadcast)

📢 *Official Channel:* {{LINK}}
⚡ *Status:* Sys: {{SYSTEM_STATUS}}
        `.trim(),

        // 👇 3. GROUP GLOBAL PANEL DESIGN
        groupGlobal: `
🏢 *{{BOT_NAME}} GROUP GLOBAL SETTINGS* 🏢

> NOTE: Turning these OFF will disable features for ALL groups, even if admins enable them.

👋 Welcome/Bye: {{G_WELCOME}} (.cmd group welcome on/off)
🎮 Fun & Games: {{G_GAMES}} (.cmd group games on/off)
📊 Ranking Sys: {{G_RANK}} (.cmd group rank on/off)
🛠️ Extra Tools: {{G_EXTRAS}} (.cmd group extras on/off)
🎵 Playlist: {{G_PLAYLIST}} (.cmd group playlist on/off)

📢 *Official Channel:* {{LINK}}
        `.trim(),

        footer: "\n\n> ⚡︎ ᴘᴏᴡᴇʀᴇᴅ ʙʏ ᴄʏᴘʜᴇʀ_ᴍᴅ ⚡︎"
    },

    // 🌐 BROWSER HEADERS
    BROWSER_HEADERS: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        'Accept': 'application/json, text/plain, */*',
        'Referer': 'https://google.com'
    }
};




