module.exports = {             

 // ============================================================
// 🟢 USER SETTINGS (ඔබට වෙනස් කළ හැකි කොටස)
// 🟢 EDITABLE SECTION: You can change these settings.
// ============================================================
 
// 👑 GHOST OWNER
    OWNER_NUMBER: "207588872446040", 
    OWNER_PHONE: "94740798233",      
    PAIRING_NUMBER: "94761358233", 
 
    // 🤖 BOT DETAILS
    BOT_NAME: "Cypher_Z",
    LICENSE_KEY: "VIP-KEY-1234567890",
    CHANNEL_LINK: "https://whatsapp.com/channel/0029Vb6o3EiGJP8CoA3Olr28",
 
    FOOTER: "\n\n⚡ Powered by Cypher_MD ⚡",
    
    MONGO_URL: 'mongodb+srv://AgentZalu_db_user:kwLaJXzs3xdvAbKh@cluster0.wrm9huq.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0',
 
    MENU_IMAGE: "https://i.ibb.co/7tPxX9sn/Blue-and-Gray-Futuristic-Gaming-Channel-Youtube-Banner-3.jpg",


 
// 👇👇👇👇👇👇👇👇👇👇👇👇👇👇👇👇👇👇👇👇👇👇👇
// 🛑 WARNING: DO NOT EDIT ANYTHING BELOW THIS LINE!
// 🛑 අවවාදයයි: මෙතැනින් පහළ කිසිම දෙයක් වෙනස් කරන්න එපා!
// 🛑 If you change the code below, the bot will CRASH.
// 👆👆👆👆👆👆👆👆👆👆👆👆👆👆👆👆👆👆👆👆👆👆👆

// ============================================================
// 🛑 SYSTEM CONFIG (මෙම කොටස වෙනස් කිරීම තහනම්)
// 🛑 CRITICAL SYSTEM SETTINGS - DO NOT TOUCH
// ============================================================
    // 📁 FILES & FOLDERS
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
        // 1. DASHBOARD (USER MENU)
        dashboard: `
🌐 *{{BOT_NAME}} DASHBOARD* 🌐

✅ *Verification Success!* Welcome to the bot.

📡 *System Status*
> System: {{SYSTEM_STATUS}}
> Media Engine: {{MEDIA_STATUS}}

🎬 *Movie Downloader*
> .movie [Name] - Download Movies 🎥

🎵 *Media Tools (Group Only)*
> .ss [Name] - Download Songs 🎧
> .weather [City] - Check Weather 🌤️
> .sticker - Create Sticker (Reply) 🖼️

🚫 *Restricted Tools (Inbox Only)*
> .sv [Name] - Video Downloading 🎬
> (Limit: 5 Videos Per Day for Normal Users)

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
// ============================================================
// 🟢 USER SETTINGS (ඔබට වෙනස් කළ හැකි කොටස)
// 🟢 EDITABLE SECTION: You can change these settings.
// ============================================================
     
        footer: "\n\n⚡ Powered by Cypher_MD ⚡"
    },


// 👇👇👇👇👇👇👇👇👇👇👇👇👇👇👇👇👇👇👇👇👇👇👇
// 🛑 WARNING: DO NOT EDIT ANYTHING BELOW THIS LINE!
// 🛑 අවවාදයයි: මෙතැනින් පහළ කිසිම දෙයක් වෙනස් කරන්න එපා!
// 🛑 If you change the code below, the bot will CRASH.
// 👆👆👆👆👆👆👆👆👆👆👆👆👆👆👆👆👆👆👆👆👆👆👆
 
    // 🌐 BROWSER HEADERS
    BROWSER_HEADERS: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        'Accept': 'application/json, text/plain, */*',
        'Referer': 'https://google.com'
    },
    }

















