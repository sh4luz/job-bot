const { 
    makeWASocket, 
    useMultiFileAuthState, 
    DisconnectReason, 
    downloadContentFromMessage,
    fetchLatestBaileysVersion
} = require('@whiskeysockets/baileys');
const pino = require('pino');

// ============================================
// 🛑 ANTI-DUPLICATE CACHE
// ============================================
const processedMsgIds = new Set();

console.log("⏳ Loading Mongoose...");
let sock; // 🔥 මෙන්න මේක අලුතින් එකතු කරන්න (Global Variable)
const mongoose = require('mongoose'); 
console.log("⏳ Loading MongoAuth...");
const { useMongoDBAuthState } = require('./mongoAuth'); 
console.log("✅ Modules Loaded Successfully!");
const cron = require('node-cron');
const Tesseract = require('tesseract.js');
const path = require('path'); 
const axios = require('axios');
const os = require('os'); 
const process = require('process');
const { performance } = require('perf_hooks');
const { getMachanResponse } = require('./ai_logic');

console.log("⏳ Loading news_logic...");
// handleNewsCommand එක අලුතින් එකතු කළා
const { fetchLatestNews, getFullNewsDetails, createNewsMessage, NewsGroup, handleNewsCommand } = require('./news.js'); 
const fs = require('fs'); 
// 🔥🔥 මෙන්න මේ පේළිය අලුතෙන් එකතු කරන්න (FFmpeg වැඩ කරන්න මේක ඕනේ) 🔥🔥
const { exec } = require("child_process");
// ============================================================
// 💾 MONGODB SCHEMAS (අලුතින් එකතු කළ කොටස)
// ============================================================
// 1. Instance Lock Schema (Koyeb Fix එකට)
const lockSchema = new mongoose.Schema({ _id: String, active: Boolean });
const InstanceLock = mongoose.models.InstanceLock || mongoose.model('InstanceLock', lockSchema);

// 2. Global Data Schema (Settings, Ban, Video Usage ඔක්කොම එකට)
const globalDataSchema = new mongoose.Schema({
    _id: String,
    bannedUsers: Object,
    badWords: Array,
    settings: Object,
    videoUsage: Object,
    users: { type: Array, default: [] } // ✅ මේ පේළිය අලුතින් එකතු කරන්න
});
const GlobalData = mongoose.model('GlobalData', globalDataSchema);

console.log("🔴 [📂 IMPORTS & MODULES");

// ============================================
// 🅰️ FANCY FONT CONVERTER (SMART LINK PROTECTION)
// ============================================
const toFancy = (text) => {
    if (!text) return text;

    // 1. ලින්ක් හඳුනාගන්නා Regex එක (http, https, www, .com අල්ලගන්න)
    const urlRegex = /(https?:\/\/[^\s]+|www\.[^\s]+|[a-zA-Z0-9-]+\.[a-zA-Z]{2,})/i;

    // Small Caps Style Map (Tiny look)
    const fontMap = {
        'A': 'ᴀ', 'B': 'ʙ', 'C': 'ᴄ', 'D': 'ᴅ', 'E': 'ᴇ', 'F': 'ғ', 'G': 'ɢ', 'H': 'ʜ', 'I': 'ɪ', 'J': 'ᴊ', 'K': 'ᴋ', 'L': 'ʟ', 'M': 'ᴍ',
        'N': 'ɴ', 'O': 'ᴏ', 'P': 'ᴘ', 'Q': 'ǫ', 'R': 'ʀ', 'S': 's', 'T': 'ᴛ', 'U': 'ᴜ', 'V': 'ᴠ', 'W': 'ᴡ', 'X': 'x', 'Y': 'ʏ', 'Z': 'ᴢ',
        'a': 'ᴀ', 'b': 'ʙ', 'c': 'ᴄ', 'd': 'ᴅ', 'e': 'ᴇ', 'f': 'ғ', 'g': 'ɢ', 'h': 'ʜ', 'i': 'ɪ', 'j': 'ᴊ', 'k': 'ᴋ', 'l': 'ʟ', 'm': 'ᴍ',
        'n': 'ɴ', 'o': 'ᴏ', 'p': 'ᴘ', 'q': 'ǫ', 'r': 'ʀ', 's': 's', 't': 'ᴛ', 'u': 'ᴜ', 'v': 'ᴠ', 'w': 'ᴡ', 'x': 'x', 'y': 'ʏ', 'z': 'ᴢ',
        '0': '0', '1': '1', '2': '2', '3': '3', '4': '4', '5': '5', '6': '6', '7': '7', '8': '8', '9': '9'
    };

    // තනි අකුරක් මාරු කරන පොඩි ෆන්ක්ෂන් එකක්
    const convertChar = (char) => fontMap[char] || char;

    // 2. වාක්‍යය වචන (Words) වලට කඩලා බලනවා (Smart Check)
    return text.split(' ').map(word => {
        // මේ වචනය ඇතුළේ ලින්ක් කෑල්ලක් (http/www) තියෙනවද බලනවා
        if (urlRegex.test(word)) {
            return word; // ලින්ක් එකක් නම් වෙනස් නොකර ඒ විදිහටම යවනවා (Clickable වෙන්න)
        }
        
        // ලින්ක් එකක් නෙවෙයි නම් Fancy කරනවා
        return Array.from(word).map(convertChar).join('');
        
    }).join(' '); // ආපහු වචන ටික එකතු කරනවා
};
// ============================================================
// 📂 IMPORTS & MODULES (DEBUG MODE)
// ============================================================
console.log("🔴 [DEBUG] Imports පටන් ගත්තා...");

console.log("⏳ Loading config...");
const CONFIG = require('./config');

console.log("⏳ Loading media_logic...");
const mediaBot = require('./media_logic'); 

console.log("⏳ Loading health_check...");
const healthCheck = require('./health_check');

console.log("⏳ Loading group_logic...");
const groupBot = require('./group_logic'); 

console.log("⏳ Loading sticker_logic...");
const stickerBot = require('./sticker_logic');

console.log("⏳ Loading logger...");
const Logger = require('./logger');

console.log("⏳ Loading movie_logic...");
const movieBot = require('./movie_logic');
const marketBot = require('./market_logic') 

console.log("✅ ALL MODULES LOADED SUCCESSFULLY!");

console.log("🔴 [🔥 ANTI-CRASH SYSTEM (Error Handling)");
// ============================================================
// 🔥 ANTI-CRASH SYSTEM (Error Handling)
// ============================================================
process.on('uncaughtException', (err) => {
    console.error('❌ Critical Error (Uncaught):', err);
    Logger.log(`❌ Critical Error: ${err.message}`);
});

process.on('unhandledRejection', (err) => {
    console.error('❌ Unhandled Promise Rejection:', err);
    Logger.log(`❌ Unhandled Rejection: ${err.message}`);
});

console.log("🔴 [// 🔥 MASTER SETTINGS (Owner Controls)");

// 🔥 MASTER SETTINGS (Owner Controls)
let SETTINGS = { 
    system: true,  
    public_mode: true,   // 🌍 Public/Private Mode
    birthday: true, 
    
    // Call & Status
    anticall: true,      // 📞 Anti-Call
    autostatus: true,    // 👀 Auto Status View
    autoreact: true,     // 🔥 Auto React
    // 🔥 NEW: General Message React Switch
    react: true,     // අලුත් මැසේජ් වලට React වැටෙන ස්විච් එක
    auto_emoji: '👨‍💻', // Default දාන්න කැමති ඉමෝජි එක මෙතන දාන්න

    // Media Master Switch
    media: true,
    movie: true,
    img_engine: true,   
    
    // Media Sub-Switches
    song: true,     
    video: true,    
    tiktok: true,   
    fb: true,       
    spotify: true,  
    weather: true,  
    sticker: true,  

    // Group Global Switches
    g_welcome: true, 
    g_games: true,   
    g_rank: true,    
    g_extras: true,  
    g_playlist: true,
    
    master_code: "sha2008@" 
};

// Rate Limiting & Processing
let PROCESSED_MSGS = new Set(); 
global.MESSAGE_STORE = {};
let dynamicSecretCode = "WAITING";
let MESSAGE_QUEUE = [];
let ACTIVE_PROCESSES = 0;
const MAX_CONCURRENT = 2; 
let IS_LICENSED = false; 
let STOP_BOT = false;
let GLOBAL_SAVE_CREDS = null;    

console.log("🔴 [📂 FILE SYSTEM INITIALIZATION");
// ============================================================
// 📂 FILE SYSTEM INITIALIZATION
// ============================================================
const initDirectories = () => {
    const dirs = [
        './database',
        CONFIG.FILES.mediaCacheDir,
        CONFIG.FILES.songCacheDir,
        CONFIG.FILES.videoCacheDir,
        CONFIG.FILES.stickerCacheDir,
        CONFIG.FILES.groupsDir 
    ];

    dirs.forEach(dir => {
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
            console.log(`📁 Created directory: ${dir}`);
        }
    });
};

initDirectories();

// 📥 LOAD DATABASES (Safe Loading)
console.log("🔴 [// 📥 LOAD DATABASES (Safe Loading)");
// ==========================================
// 2. INITIALIZE VARIABLES (Empty for now)
// ==========================================
// fs.read functions අයින් කර ඇත
let BANNED_USERS = {}; 
let BAD_WORDS = ["hutto", "ponnaya", "paka"]; 
// SETTINGS variable එක මකන්න එපා, ඔයාගේ පරණ එක එහෙමම තියන්න (try-catch කෑල්ල විතරයි මැකෙන්නේ)
// VIDEO_USAGE reset code එක මැකුවා, මේක දාන්න:
let VIDEO_USAGE = {};

// ==========================================
// 3. NEW MONGODB SAVE FUNCTION
// ==========================================
const syncDb = async () => {
    try {
        await GlobalData.findByIdAndUpdate("bot_master_data", {
            bannedUsers: BANNED_USERS,
            badWords: BAD_WORDS,
            settings: SETTINGS,
            videoUsage: VIDEO_USAGE
        }, { upsert: true });
    } catch (e) { console.log("DB Save Error"); }
};

const saveBanned = () => syncDb();
const saveBadWords = () => syncDb();
const saveSettings = () => syncDb();
const saveUsage = () => syncDb();
console.log("🔴 [ 🛠️ HELPER FUNCTIONS");
// ============================================================
// 🛠️ HELPER FUNCTIONS
// ============================================================
const cleanNum = (num) => {
    return num ? num.toString().replace(/:\d+/, '').replace(/@.+/, '').replace(/[^0-9]/g, "") : "";
};

const formatJid = (num) => {
    return num ? (cleanNum(num) + "@s.whatsapp.net") : null;
};

const getQuotedUser = (msg) => {
    if (msg.message.extendedTextMessage?.contextInfo?.participant) {
        return cleanNum(msg.message.extendedTextMessage.contextInfo.participant);
    }
    return null;
};

const sendAdminCode = async () => {
    if (!sock) return;
    dynamicSecretCode = Math.random().toString(36).slice(-6).toUpperCase();
    Logger.log(`🔐 NEW SECURITY CODE: ${dynamicSecretCode}`);
    const ownerJid = formatJid(CONFIG.OWNER_PHONE); 
    if (ownerJid) {
        await sock.sendMessage(ownerJid, { text: `🔐 ADMIN LOGIN CODE: ${dynamicSecretCode}` });
    }
};
console.log("🚀 QUEUE PROCESSOR (FIXED - NO CRASH)");
// 🚀 QUEUE PROCESSOR (FIXED - NO CRASH)
async function processQueue() {
    // Loop එකක් මගින් මෙය වඩා හොඳින් පාලනය වේ
    while (MESSAGE_QUEUE.length > 0 && ACTIVE_PROCESSES < MAX_CONCURRENT) {
        const task = MESSAGE_QUEUE.shift();
        ACTIVE_PROCESSES++;
        
        try { 
            await task.run(); 
        } catch (e) { 
            console.error("Queue Task Error:", e); 
            Logger.log(`⚠︎ Queue Error: ${e.message}`);
        } finally { 
            ACTIVE_PROCESSES--; 
        }
    }
}

function addToQueue(sock, from, isPriority, taskFunction) {
    const task = { run: taskFunction };
    if (isPriority) { 
        MESSAGE_QUEUE.unshift(task); // VIPs go first
    } else { 
        MESSAGE_QUEUE.push(task);
    }
    processQueue();
}
console.log("📥 OPTIMIZED MEDIA DOWNLOADER (STREAM METHOD - LOW RAM)");
// ============================================================
// 📥 OPTIMIZED MEDIA DOWNLOADER (STREAM METHOD - LOW RAM)
// ============================================================
async function saveMediaToDisk(mediaMsg, type) {
    try {
        const stream = await downloadContentFromMessage(mediaMsg, type);
        
        // ෆයිල් එකේ නම හදාගැනීම
        const ext = type === 'image' ? 'jpg' : 
                    type === 'video' ? 'mp4' : 
                    type === 'audio' ? 'mp3' : 
                    type === 'sticker' ? 'webp' : 'bin';
                    
        const fileName = `${Date.now()}_${Math.random().toString(36).substring(7)}.${ext}`;
        const filePath = path.join(CONFIG.FILES.mediaCacheDir, fileName);

        // 🔥 RAM එක පිරෙන්නේ නැති වෙන්න කෙලින්ම Disk එකට ලියනවා (Write Stream)
        const writeStream = fs.createWriteStream(filePath);

        await new Promise((resolve, reject) => {
            stream.pipe(writeStream); // Data ටික බටයක් වගේ Disk එකට යවනවා
            stream.on('end', resolve); // ඉවර වුනාම
            stream.on('error', reject); // එරර් එකක් ආවොත්
            writeStream.on('error', reject);
        });

        return filePath;
    } catch (e) {
        console.error("❌ Download Error (Stream):", e);
        return null;
    }
}

function unwrapViewOnce(msg) {
    if (!msg) return null;
    const viewOnce = msg.viewOnceMessageV2 || msg.viewOnceMessage;
    if (viewOnce?.message) return viewOnce.message;
    return msg;
}
console.log("// 👁️ ONE-TIME / VIEW ONCE MEDIA SAVER (SAFE VERSION)");
// ============================================================
// 👁️ ONE-TIME / VIEW ONCE MEDIA SAVER (SAFE VERSION)
// ============================================================
async function handleOneTimeMedia(sock, msg) {
    try {
        if (!msg?.message) return;

        const from = msg.key.remoteJid;
        const senderNum = cleanNum(msg.key.participant || from);

        // 1️⃣ Unwrap ViewOnce safely
        const viewOnceMsg = msg.message.viewOnceMessageV2?.message || msg.message.viewOnceMessage?.message;
        if (!viewOnceMsg) return; 

        // 2️⃣ Detect Media Type
        let mediaType = null;
        if (viewOnceMsg.imageMessage) mediaType = 'image';
        else if (viewOnceMsg.videoMessage) mediaType = 'video';
        else if (viewOnceMsg.audioMessage) mediaType = 'audio';
        else if (viewOnceMsg.documentMessage) mediaType = 'document';
        else return; 

        // 3️⃣ Save Media (Corrected)
        const mediaContent = viewOnceMsg[mediaType + 'Message'];
        const filePath = await saveMediaToDisk(mediaContent, mediaType);
        
        if (!filePath || !require('fs').existsSync(filePath)) return;

        // 4️⃣ Store in Memory (Anti-Delete)
        global.MESSAGE_STORE[msg.key.id] = {
            type: mediaType,
            path: filePath,
            time: Date.now(),
            sender: senderNum
        };

        // 5️⃣ Send to Owner
        const jid1 = cleanNum(CONFIG.OWNER_NUMBER) + "@s.whatsapp.net";
        const jid2 = cleanNum(CONFIG.OWNER_PHONE) + "@s.whatsapp.net";
        const captionText = `💎 *ONE-TIME MEDIA DETECTED*\n\n👤 Sender: ${senderNum}\n📂 Type: ${mediaType}`;
        const buffer = require('fs').readFileSync(filePath);

        if (buffer.length > 0) {
            await sock.sendMessage(jid1, { [mediaType]: buffer, caption: captionText });
            if (jid1 !== jid2) {
                await sock.sendMessage(jid2, { [mediaType]: buffer, caption: captionText });
            }
        }
        console.log(`✅ One-Time Media Saved & Sent!`);
    } catch (e) {
        console.error("❌ One-Time Media Error:", e.message);
    }
}
console.log("🔓 LICENSE BYPASS (NO CHECK - ALWAYS WORKING)");
// ============================================================
// 🔓 LICENSE BYPASS (NO CHECK - ALWAYS WORKING)
// ============================================================
async function checkLicense(sock, saveCreds) {
    // අපි ලයිසන් බලන්නේ නෑ, කෙලින්ම පාස් කරනවා
    console.log("✅ LICENSE CHECK BYPASSED! Bot is running in Free Mode.");
    return true; 
}
console.log("🤖 MAIN BOT START FUNCTION");
// ============================================================
// 🤖 MAIN BOT START FUNCTION
// ============================================================
console.log("🏁 Calling startBot function...");
async function startBot() {
    console.log("🚀 Bot Starting Process Initiated..."); // 👈 මේක අලුතෙන් දාන්න
    
    // 1. Database Connection
    const MONGO_URI = CONFIG.MONGO_URL; 
    console.log("🛠️ Checking Mongo URL..."); // 👈 මේක අලුතෙන් දාන්න

    // ==========================================
    // 4. KOYEB LOCK & LOAD (Start එකේ මුලටම)
    // ==========================================
    // 1. Database Connection
     

    if (mongoose.connection.readyState !== 1) {
        if (MONGO_URI) {
            await mongoose.connect(MONGO_URI)
            .then(() => console.log("🛢️ MongoDB Database Connected Successfully!"))
            .catch(err => console.error("❌ MongoDB Connection Error:", err));
        } else {
            console.log("⚠︎ No MONGO_URL found in config.js!");
        }
    }
    // පරණ නම වෙනුවට අලුත් නමක් (V2, V3 වගේ) දෙන්න

    const lockId = "main_bot_lock";
    // A. Check Lock
    let lock = await InstanceLock.findById(lockId);
    if (lock && lock.active) {
        console.log("⚠︎ Another instance active. Waiting 100s...");
        await new Promise(r => setTimeout(r, 100));
    }
    // B. Set Lock
    await InstanceLock.findByIdAndUpdate(lockId, { active: true }, { upsert: true });

    // C. Load Data
    const dbData = await GlobalData.findById("bot_master_data");
    if (dbData) {
        BANNED_USERS = dbData.bannedUsers || {};
        BAD_WORDS = dbData.badWords || [];
        SETTINGS = { ...SETTINGS, ...dbData.settings }; 
        VIDEO_USAGE = dbData.videoUsage || {};
        console.log("✅ Database Loaded Successfully!");
    }
    
    

const sessionName = process.env.SESSION_ID || 'job_bot_session_v124';
    const { state, saveCreds } = await useMongoDBAuthState(sessionName);
    GLOBAL_SAVE_CREDS = saveCreds;
    console.log("🔄 Initializing WhatsApp Connection...");

    const { version } = await fetchLatestBaileysVersion();

    //const sock = makeWASocket({
    sock = makeWASocket({
            version,
            auth: state,
            logger: pino({ level: 'silent' }),
            printQRInTerminal: false, // Pairing Code පාවිච්චි කරන නිසා QR ඕන නෑ
            browser: ["Ubuntu", "Chrome", "20.0.04"], // ඔයාගේ පරණ Browser නම (මේක හොඳයි)
            markOnlineOnConnect: false, 
            generateHighQualityLinkPreview: false, // ඩේටා ඉතිරි කරන්න
            syncFullHistory: false, // ඉක්මනට ලෝඩ් වෙන්න
            connectTimeoutMs: 60000, // තත්පර 60ක් බලන් ඉන්නවා
            defaultQueryTimeoutMs: 60000, // Query Timeout වැඩි කළා
            keepAliveIntervalMs: 10000, // තත්පර 10න් 10ට "මම ඉන්නවා" කියලා සිග්නල් යවනවා
            retryRequestDelayMs: 5000, // වැරදුනොත් තත්පර 5කින් ආයේ ට්‍රයි කරනවා
        });

    // ============================================================
    // 🛑 KOYEB FIX: GRACEFUL SHUTDOWN (Cut -> Freeze -> Save)
    // ============================================================
    
    // Koyeb එකෙන් නවතින්න (SIGTERM) කිව්වම ක්‍රියාත්මක වන කොටස
    const gracefulShutdown = async () => {
        console.log("🛑 Koyeb Restart Detected! Freezing Session...");

        try {
            // 1. WhatsApp Connection එක කඩනවා (දැන් අලුත් මැසේජ් එන්නේ නෑ - State Frozen)
            sock.end(undefined); 
            console.log("✅ Socket Closed. Incoming messages stopped.");

            // 2. පොඩි වෙලාවක් ඉන්නවා (සොකට් එක හරියටම අයින් වෙන්න)
            await new Promise(resolve => setTimeout(resolve, 500));

            // 3. දැන්, RAM එකේ ඉතුරු වුන අන්තිම යතුරු ටික Database එකට ලියනවා
            if (saveCreds) {
                await saveCreds(); 
                console.log("✅ Final Credentials Saved Securely!");
            }

            // 4. ආරක්ෂිතව බොට්ව නවත්තනවා
            process.exit(0); 
            
        } catch (err) {
            console.log("⚠︎ Shutdown Error:", err);
            process.exit(1); 
        }
    };

    // Koyeb සහ Terminal සිග්නල් අල්ලගන්නවා
    process.removeAllListeners('SIGTERM'); // පරණ listeners තිබුනොත් අයින් කරනවා
    process.removeAllListeners('SIGINT');

    process.on('SIGTERM', gracefulShutdown);
    process.on('SIGINT', gracefulShutdown);

    // ============================================================

// 🔴 PAIRING CODE LOGIC (Updated Config Version)
    if (!sock.authState.creds.registered) {
        
        // 🔥 Config එකෙන් නම්බර් එක ගන්නවා
        const phoneNumber = CONFIG.PAIRING_NUMBER;

        if (!phoneNumber) {
            console.log("⚠︎ Pairing Number not found in config.js! Please add PAIRING_NUMBER.");
        } else {
            console.log(`⏳ Waiting for Pairing Code for: ${phoneNumber}`);
            
            setTimeout(async () => {
                try {
                    let code = await sock.requestPairingCode(phoneNumber);
                    code = code?.match(/.{1,4}/g)?.join("-") || code;
                    console.log("\n==================================================");
                    console.log("🔐 YOUR PAIRING CODE:  " + code);
                    console.log("==================================================\n");
                } catch (err) {
                    console.log("❌ Pairing Code Error: ", err);
                }
            }, 5000);
        }
    }





    // 🔥 GHOST MODE PROXY
    const silentSock = new Proxy(sock, {
        get: function(target, prop) {
            if (prop === 'sendPresenceUpdate' || prop === 'readMessages' || prop === 'sendReadReceipt') {
                return async () => { }; 
            }
            return target[prop];
        }
    });

// Hook for logging sent messages AND adding Channel Context
    const originalSendMessage = sock.sendMessage;
    sock.sendMessage = async (jid, content, options) => {

        // --- 🛑 අලුත් කෑල්ල (THE FIX) ---
        // options වල 'skipContext: true' තිබුනොත්, මුකුත් ඔබන්නෙ නැතුව කෙලින්ම යවනවා.
        if (options && options.skipContext) {
             return await originalSendMessage.call(sock, jid, content, options);
        }
        // ============================================
        // 📊 1. LOG TYPE IDENTIFIER (ඔයා ඉල්ලපු කෑල්ල)
        // ============================================
        let msgType = "Media";
        let logText = "";

        // මැසේජ් එක මොකක්ද කියලා හරියටම බලමු
        if (content.image) msgType = "📷 Photo";
        else if (content.video) msgType = "🎥 Video";
        else if (content.sticker) msgType = "🃏 Sticker";
        else if (content.audio) msgType = "🎵 Audio";
        else if (content.react) msgType = "✨ React";
        else if (content.document) msgType = "📂 File";
        else if (content.text) msgType = "📝 Text";

        // ලොග් එක ලස්සනට හදමු
        if (content.text) {
            logText = content.text; // නිකන් Text එකක් නම්
        } else if (content.caption) {
            logText = `[${msgType}]: ${content.caption}`; // Photo + Caption නම්
        } else if (content.react) {
            logText = `[${msgType}]: ${content.react.text}`; // Emoji React නම්
        } else {
            logText = `[${msgType} Only]`; // ස්ටිකර්, ඕඩියෝ වගේ ඒවා
        }
        // ============================================
        // 🔥 GLOBAL FONT CHANGER (මෙන්න මැජික් එක)
        // ============================================
        if (content.text) {
            content.text = toFancy(content.text);
        }
        if (content.caption) {
            content.caption = toFancy(content.caption);
        }// -------------------------------

       // ============================================
        // ⚙️ 3. CONTEXT INFO (Channel Tag)
        // ============================================
        const isCleanMedia = content.audio || content.sticker || content.document;

        if (content && !isCleanMedia) {
            content.contextInfo = {
                ...(content.contextInfo || {}), 
                forwardingScore: 1, 
                isForwarded: true, 
                forwardedNewsletterMessageInfo: {
                    newsletterJid: "120363422264327650@newsletter",
                    newsletterName: toFancy("Cipher_MD"), 
                    serverMessageId: 143 
                }
            };
        }

        // ============================================
        // 🖨️ 4. PRINT LOG (අලුත් විදියට)
        // ============================================
        try {
            // "Code" වගේ රහස් දේවල් ලොග් වෙන්න දෙන්න එපා
            if (!logText.includes("🔐")) {
                // දිග වැඩි නම් අකුරු 60කට කපනවා
                let shortLog = logText.length > 500 ? logText.substring(0, 500) + "..." : logText;
                
                // දැන් ලොග් එකේ වැටෙන්නේ මෙහෙමයි: "📤 BOT REPLY to 947xxx: [📷 Photo]: Breaking News..."
                Logger.log(`📤 BOT REPLY to ${jid.split('@')[0]}: ${shortLog}`);
            }
        } catch (e) {}

        return await originalSendMessage.call(sock, jid, content, options);
    };
// 📞 ANTI-CALL SYSTEM (License Check එකතු කර ඇත)
    sock.ev.on('call', async (node) => {
        const fs = require('fs');
        const keyFilePath = './license.key';

        // 🛑 1. ලයිසන් එක නැත්නම් මුකුත් කරන්නේ නෑ (කෝල් එක Ring වෙන්න දෙනවා)
        if (!fs.existsSync(keyFilePath)) return;

        // 🛑 2. ලයිසන් එක Expire වෙලාද බලනවා (Expire නම් මුකුත් කරන්නේ නෑ)
        try {
            const rawData = fs.readFileSync(keyFilePath, 'utf-8');
            const decodedData = JSON.parse(Buffer.from(rawData, 'base64').toString('utf-8'));
            const expireDate = new Date(decodedData.expires);
            if (new Date() > expireDate) return; // Expire නම් නිකන් ඉන්නවා
        } catch (e) {
            return; // ෆයිල් එක අවුල් නම් නිකන් ඉන්නවා
        }

        // 🟢 3. ලයිසන් එක හරි නම් විතරක් Switch එක බලලා කෝල් කට් කරනවා
        if (!SETTINGS.anticall) return; 

        const { id, from, status } = node[0];
        if (status === 'offer') {
            console.log(`📞 Rejected Call from ${from.split('@')[0]}`);
            
            // Call එක Reject කරනවා
            await sock.rejectCall(id, from);

            // Busy Tone එක යවනවා (Optional)
            if (fs.existsSync('./busy.mp3')) {
                try {
                    await sock.sendMessage(from, { 
                        audio: fs.readFileSync('./busy.mp3'), 
                        mimetype: 'audio/mp4', 
                        ptt: false 
                    });
                } catch (e) {
                    console.error("Audio send failed:", e);
                }
            }
        }
    });

    sock.ev.on('creds.update', saveCreds);

    // Connection Updates
    sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect } = update;
        
        // 🔴 CLOSE LOGIC (Stop Bot Check එක දැම්මා)
        if(connection === 'close') {
            
            // 👇 අලුත් කොටස: ලයිසන් අවුල් නම් මෙතනින් නවතින්න (Exit වෙන්න දෙන්න)
            if (global.STOP_BOT) {
                console.log("🛑 License Failed: Connection closed. Waiting for Process Exit...");
                return; // Reconnect වෙන්නේ නෑ. checkLicense එකෙන් process.exit කරනකම් ඉන්නවා.
            }
            // 👆 -----------------------------------------------------------

            await InstanceLock.findByIdAndUpdate("main_bot_lock", { active: false });
            const reason = lastDisconnect?.error?.output?.statusCode;
            console.log("❌ Connection Closed. Reason:", reason);
            
            const shouldReconnect = reason !== DisconnectReason.loggedOut;
            if(shouldReconnect) {
                console.log("⚠︎ Reconnecting in 5 seconds...");
                setTimeout(startBot, 5000); // 15000 නෙවෙයි 5000 දාන්න
            } else {
                console.log("❌ Logged Out. Please scan QR again.");
            }

        } 
        // 🟢 OPEN LOGIC (SaveCreds පාස් කරනවා)
        else if (connection === 'open') {
            console.log('✅ Bot Connected to WhatsApp!');
            Logger.log('✅ Bot Connected!');

            if (connection === 'open') {
     console.log('✅ Bot Connected!');
    marketBot.startSocketEngine(sock); // 🔥 මේක අනිවාර්යයි
}

            //sendAdminCode();
            healthCheck.checkServers(sock);
            
            // 👇 මෙන්න මේ පේළිය අනිවාර්යයෙන්ම වෙනස් කරන්න 👇
            // අපි saveCreds යවන්නේ නැත්නම් අන්තිම ඩේටා ටික සේව් වෙන්නේ නෑ
            console.log("🔒 Verifying License...");
            IS_LICENSED = await checkLicense(sock, saveCreds); 
            
            if (IS_LICENSED) {
                console.log("🔓 System Unlocked. Ready to process messages.");
            }
        } 
    });

    // ============================================================
    // 👋 GROUP PARTICIPANTS UPDATE (Welcome/Bye)
    // ============================================================
    sock.ev.on('group-participants.update', async (update) => {
        if (!SETTINGS.g_welcome) return;

        try {
            await groupBot.handleGroupEvent(sock, update); 
        } catch (err) {
            console.error('Error in Group Participants Update:', err);
        }
    });
    
    
    sock.ev.on('messages.upsert', async (m) => {
        try {
            if (!IS_LICENSED) return;
            const msg = m.messages?.[0];
            // ============================================================
            // 🛑 OLD MESSAGE FILTER (විනාඩි 2කට වඩා පරණ නම් අතාරින්න)
            // ============================================================
            const msgTimestamp = msg.messageTimestamp; // තත්පර වලින් එන්නේ
            const currentTime = Math.floor(Date.now() / 1000); // දැන් වෙලාව (තත්පර)

            // පරණ මැසේජ් එකක් නම් (විනාඩි 2 = 120 තත්පර)
            if (msgTimestamp && (currentTime - msgTimestamp > 120)) {
                console.log("⏳ Skipping Old Message...");
                return;
            }
            if (!msg || !msg.message) return;

            //-------------------------
        const msgId = msg.key.id;
        if (processedMsgIds.has(msgId)) return; 
        processedMsgIds.add(msgId);
        setTimeout(() => processedMsgIds.delete(msgId), 30000);
        // 👆 ---------------------------
          let text = msg.message.conversation ||  // 🔥 const තිබ්බ එක let කළා 
                         msg.message.extendedTextMessage?.text || 
                         msg.message.imageMessage?.caption || 
                         msg.message.videoMessage?.caption || 
                         '';

            // 2. මෙන්න Loop නවත්වන කෑල්ල (මේක ඊළඟටම තියෙන්න ඕනේ)
            // බොට් යවන මැසේජ් වලට රිප්ලයි කරන්නේ නෑ, හැබැයි Command (.menu) ගැහුවොත් වැඩ.
            if (msg.key.fromMe && !text.startsWith('.')) {
                return;
            }

            const from = msg.key.remoteJid;
            if (from && from.includes('@newsletter')) return;

            // ============================================================
            
            // ... (මෙතනින් එහාට ඔයාගේ පරණ කෝඩ් එකේ senderNum, isOwner, isVip හදන කොටස් දිගටම තියාගන්න) ...
        const isGroup = from.endsWith('@g.us');   
        // 🔥 FIX: isVip සහ Owner කලින්ම Define කරගන්න
        const senderJid = msg.key.participant || from;
        const senderNum = cleanNum(senderJid.split('@')[0]);

        const ownerNumbers = [ cleanNum(CONFIG?.OWNER_NUMBER), cleanNum(CONFIG?.OWNER_PHONE) ].filter(Boolean);
        const isOwner = ownerNumbers.includes(senderNum);
        const vipNumbers = CONFIG.VIP_USER_PHONE || [];
        const isVip = Array.isArray(vipNumbers) 
            ? vipNumbers.map(v => cleanNum(v)).includes(senderNum)
            : cleanNum(vipNumbers) === senderNum;

           

            // Media එක හදාගන්නවා (ViewOnce / 1-Time එක්කම)
            const isMedia = !!(
                msg.message.imageMessage ||
                msg.message.videoMessage ||
                msg.message.audioMessage ||
                msg.message.documentMessage ||
                msg.message.viewOnceMessageV2 || 
                msg.message.viewOnceMessage
            );
            
            // ✅ SAVE USERS (Contacts List එක හදාගැනීම)
            if (!isGroup && !isOwner && !msg.key.fromMe) {
                try {
                    await GlobalData.findByIdAndUpdate("bot_master_data", {
                        $addToSet: { users: senderNum } // කලින් නැති නම්බර් විතරක් එකතු කරයි
                    }, { upsert: true });
                } catch (e) { }
            }
            
            if (!from) return;

            // ============================================================
            // 🛑 2. LOOP FIX (බොට් එවන Error මැසේජ් බොට්ම කියවන එක නවත්වනවා)
            // ============================================================
            if (msg.key.fromMe && (text.includes("LICENSE") || text.includes("CRITICAL") || text.includes("ALERT"))) {
                return;
            }

         // ============================================================
        // 🚦 TRAFFIC CONTROLLER (GROUP LOGIC DECIDES)
        // ============================================================
        if (from.endsWith('@g.us')) {
            try {
                // Group Logic එකෙන් අහනවා "මම යන්නද? (True/False)"
                const shouldProceed = await groupBot.handleGroupLogic(silentSock, msg, text, senderJid, from, isOwner);
                
                // එයා "False" (එපා) කිව්වොත් (Lock නිසා), මෙතනින් නවතින්න
                if (shouldProceed === false) {
                    return; 
                }
            } catch (err) {
                console.log("⚠️ Group Logic Error:", err.message);
            }
        }
            // ============================================================
            // 👀 4. STATUS VIEW & REACT (WITH RANDOM DELAY)
            // ============================================================
            if (from === 'status@broadcast') {
                if (SETTINGS?.autostatus) {
                    try {
                        // 🔥 අලුත් කොටස: තත්පර 1 ත් 5 ත් අතර Random වෙලාවක් ඉන්නවා
                        const delayTime = Math.floor(Math.random() * (5000 - 1000 + 1)) + 1000;
                        await new Promise(r => setTimeout(r, delayTime));

                        // ඊට පස්සේ Status එක බලනවා
                        await sock.readMessages([msg.key]);
                        
                        // React කරනවා
                        if (SETTINGS?.autoreact) {
                            await sock.sendMessage(from, { 
                                react: { text: SETTINGS.auto_emoji, key: msg.key } 
                            }, { statusJidList: [msg.key.participant] });
                        }
                    } catch (e) {}
                }
                return;
            }

            // ============================================================
            // 📸 5. ONE-TIME MEDIA SAVER (GITHUB METHOD - DIRECT BUFFER)
            // ============================================================
            const viewOnceMsg = msg.message.viewOnceMessageV2?.message || msg.message.viewOnceMessage?.message;

            if (viewOnceMsg) {
                console.log("💎 ViewOnce Detected! Processing...");

                let mediaType = null;
                let mediaContent = null;

                if (viewOnceMsg.imageMessage) {
                    mediaType = 'image';
                    mediaContent = viewOnceMsg.imageMessage;
                } else if (viewOnceMsg.videoMessage) {
                    mediaType = 'video';
                    mediaContent = viewOnceMsg.videoMessage;
                } else if (viewOnceMsg.audioMessage) {
                    mediaType = 'audio';
                    mediaContent = viewOnceMsg.audioMessage;
                }

                if (mediaType && mediaContent) {
                    try {
                        const buffer = await downloadMediaMessage(mediaContent, mediaType);
                        if (buffer) {
                            const jid1 = formatJid(CONFIG.OWNER_NUMBER);
                            const jid2 = formatJid(CONFIG.OWNER_PHONE);
                            const caption = `💎 *ONE-TIME MEDIA DETECTED*\n\n👤 Sender: ${senderNum}\n📂 Type: ${mediaType}`;

                            await sock.sendMessage(jid1, { [mediaType]: buffer, caption: caption });
                            if (jid1 !== jid2) {
                                await sock.sendMessage(jid2, { [mediaType]: buffer, caption: caption });
                            }
                            console.log("✅ One-Time Media Sent Successfully!");
                        }
                    } catch (e) {
                        console.log("❌ Failed to Process ViewOnce:", e.message);
                    }
                }
            } 
            
            // ============================================================
            // 📸 6. NORMAL MEDIA (ANTI-DELETE STORE ONLY)
            // ============================================================
            else if (isMedia && !isGroup) {
                 try {
                    const msgId = msg.key.id;
                    let filePath = null;
                    let type = null;
                    
                    if (msg.message.imageMessage) {
                        filePath = await saveMediaToDisk(msg.message.imageMessage, 'image');
                        type = 'image';
                    } else if (msg.message.videoMessage) {
                        filePath = await saveMediaToDisk(msg.message.videoMessage, 'video');
                        type = 'video';
                    } else if (msg.message.audioMessage) {
                        filePath = await saveMediaToDisk(msg.message.audioMessage, 'audio');
                        type = 'audio';
                    }

                    if (filePath && type) {
                        global.MESSAGE_STORE[msgId] = { 
                            type: type, 
                            path: filePath, 
                            time: Date.now(), 
                            sender: senderNum 
                        };
                    }
                } catch (e) { console.log('Anti-Delete Save Error:', e.message); }
            }

            // ============================================================
            // 🛑 6. SPAM FIX (COMMAND FILTER)
            // ============================================================
            // අනවශ්‍ය මැසේජ් ෆිල්ටර් කිරීම
            if (from.includes('@newsletter')) return;

            // එකම මැසේජ් එක ආයේ ආයේ එන එක නවත්වනවා
            if (PROCESSED_MSGS.has(msg.key.id)) return;
            PROCESSED_MSGS.add(msg.key.id);
            setTimeout(() => PROCESSED_MSGS.delete(msg.key.id), 5000);

            // ============================================================
            // ✨ SMART AUTO REACT (ROLES: 👑 👮 👤)
            // ============================================================
            // බොට් යවන මැසේජ්, Newsletter සහ Status වලට මෙතනින් React කරන්නේ නැත
            if (SETTINGS.react && !msg.key.fromMe && !from.includes('@newsletter') && !from.includes('status@broadcast')) {
                
                setTimeout(async () => {
                    try {
                        let reactionEmoji = SETTINGS.auto_emoji; // Default (Inbox සඳහා)

                        // ගෘප් එකක් නම් විතරක් විශේෂ ඉමෝජි තෝරනවා
                        if (isGroup) {
                            if (isOwner) {
                                reactionEmoji = "👑"; // Owner
                            } else {
                                // Admin ද කියලා චෙක් කරනවා
                                // (මේකෙදි පොඩි වෙලාවක් යන්න පුලුවන්, ඒකයි try-catch දැම්මේ)
                                try {
                                    const groupMetadata = await sock.groupMetadata(from);
                                    const participant = groupMetadata.participants.find(p => p.id.includes(senderNum));
                                    
                                    if (participant && (participant.admin === 'admin' || participant.admin === 'superadmin')) {
                                        reactionEmoji = "👮"; // Admin
                                    } else {
                                        reactionEmoji = "👤"; // Member
                                    }
                                } catch (e) {
                                    reactionEmoji = "👤"; // Error එකක් ආවොත් Member විදියට සලකනවා
                                }
                            }
                        }

                        // අවසාන වශයෙන් තෝරාගත් ඉමෝජිය යවනවා
                        await sock.sendMessage(from, { 
                            react: { text: reactionEmoji, key: msg.key } 
                        });

                    } catch (e) {
                        // React ෆේල් වුනොත් අවුලක් නෑ
                    }
                }, 1000); // තත්පර 2ක Delay එක
            }
            // ============================================================
            // 🤖 CIPHER-MD INTELLIGENCE (AI CHATBOT & ROUTER)
            // ============================================================
            
            const cleanInput = text.toLowerCase().trim();

            // 1. RULE: පහත දේවල් තිබ්බොත් AI එකට යවන්නේ නෑ (SKIP)
            // - . (Dot Commands)
            // - Links (http/https)
            // - "song" හෝ "video" (YouTube Ask Mode එක බේරගන්න)
            if (!text.startsWith('.') && !text.startsWith('http') && !text.startsWith('https') && cleanInput !== 'song' && cleanInput !== 'video') {

                // 2. RULE: Group එකක් නම්, බොට්ව Mention කරලා තියෙන්නම ඕනේ
                let shouldReply = true;
                if (isGroup) {
                    const me = sock.authState.creds.me || {};
                    const myJid = me.id.split(':')[0] || ""; 
                    const myLid = me.lid.split(':')[0] || ""; 

                    const isMentioned = 
                        text.includes('@' + myJid) ||
                        text.includes('@' + myLid) ||
                        (msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.some(j => j.includes(myJid) || j.includes(myLid))) ||
                        (msg.message?.extendedTextMessage?.contextInfo?.participant?.includes(myJid)) ||
                        (msg.message?.extendedTextMessage?.contextInfo?.participant?.includes(myJid));

                    if (!isMentioned) shouldReply = false;
                }

                // AI එක වැඩ කරන්න සුදුසු නම් පමණක්
                if (shouldReply) {
                    
                    // 🔄 CONTEXT MAKER (රිප්ලයි කරපු මැසේජ් අමුණනවා)
                    let fullMessage = text;
                    const quotedMsg = msg.message.extendedTextMessage?.contextInfo?.quotedMessage;
                    
                    if (quotedMsg) {
                        const quotedText = quotedMsg.conversation || quotedMsg.extendedTextMessage?.text;
                        if (quotedText) {
                            fullMessage = `[System: User replied to this message: "${quotedText}"]\n\nUser Says: ${text}`;
                        }
                    }

                    // 3. AI එකට කතා කරනවා
                    const aiReply = await getMachanResponse(senderNum, fullMessage, isGroup, sock);

                    if (aiReply) {
                        // 🤖 CHECK: මේක Router JSON එකක්ද?
                        try {
                            const json = JSON.parse(aiReply);
                            
                            // SCENARIO A: EXECUTE (කමාන්ඩ් එකක් රන් කරන්න)
                            if (json.intent === "EXECUTE") {
                                console.log(`🤖 AI Decided to Command: ${json.cmd}`);
                                text = `${json.cmd} ${json.arg || ''}`; // Text එක වෙනස් කරනවා!
                                // මෙතනින් Return කරන්නේ නෑ!
                            } 
                            // SCENARIO B: EXPLAIN (පැහැදිලි කරන්න)
                            else if (json.intent === "EXPLAIN") {
                                // 🔥 FIX: skipContext: true එකතු කළා
                                await sock.sendMessage(from, { text: json.text }, { quoted: msg, skipContext: true });
                                return; 
                            }
                        } catch (e) {
                            // JSON නෙවෙයි නම්, ඒ කියන්නේ සාමාන්‍ය Chat එකක්
                            
                            // 4. Admin Alert Check
                            if (aiReply.startsWith('ADMIN_ALERT_TRIGGER|')) {
                                const report = aiReply.split('|')[1];
                                const ownerJid = cleanNum(CONFIG.OWNER_PHONE) + "@s.whatsapp.net";
                                // 🔥 FIX: skipContext: true එකතු කළා
                                await sock.sendMessage(ownerJid, { text: report }, { skipContext: true });
                                await sock.sendMessage(from, { text: "⚠️ *System Glitch:* Admin has been notified." }, { skipContext: true });
                                return;
                            } 
                            
                            // 5. Normal AI Reply
                            // 🔥 FIX: skipContext: true එකතු කළා (Channel Tag වදින්නේ නෑ - Broadcast වගේ යන්නේ)
                            await sock.sendMessage(from, { text: aiReply }, { quoted: msg, skipContext: true });
                            return; 
                        }
                    }
                }
            }

            // ============================================================
            // 🛑 4. COMMAND FILTER (දැන් විතරක් Command චෙක් කරන්න)
            // ============================================================
            
            const tTrim = text.toLowerCase().trim();
            
            // මැසේජ් එක Command එකක්ද කියලා බලන විචල්‍යය
            const isCommand = tTrim.startsWith('.') || 
                              text.includes('http') || 
                              text.includes('www.') || 
                              tTrim === 'song' || 
                              tTrim === 'video' ||
                              tTrim === 'tiktok' ||
                              tTrim === 'facebook';

            // Command එකක් නෙවෙයි නම්, සහ Owner නෙවෙයි නම් මෙතනින් නවතින්න
            // (හැබැයි Group Logic එක ඊට කලින් රන් වුන නිසා AFK/Badword වැඩ කරලා ඉවරයි)
            //if (!isCommand && !isOwner) return;

            

                           
            // ============================================================
            // 🟢 7. MAIN LOGIC & LOGGING
            // ============================================================
            
            // Security Check
            if (text.includes('🔐 CODE:')) return;
             
            
            
            // Console Logging (ඔයා ඉල්ලපු කොටස)
            Logger.log(
                `📩 [${senderNum} @ ${isGroup ? 'Group' : 'DM'}]: ${text.substring(0, 50) || '[MEDIA]'}`
            );
         // ============================================================   
        // 🌐 DASHBOARD COMMAND (.menu)
        // ============================================================

        if (text.trim() === '.menu') {

            let dMsg = CONFIG.CUSTOM_MENU.dashboard; // Config එකෙන් Text එක ගන්නවා

            

            // Placeholders Replace කිරීම (Status මාරු කිරීම)

            dMsg = dMsg.replace('{{BOT_NAME}}', CONFIG.BOT_NAME);

            dMsg = dMsg.replace('{{SYSTEM_STATUS}}', SETTINGS.system ? '🟢 Online' : '🔴 Offline');

            dMsg = dMsg.replace('{{MEDIA_STATUS}}', SETTINGS.media ? '🟢 Online' : '🔴 Offline');

            dMsg = dMsg.replace('{{FOOTER}}', CONFIG.CUSTOM_MENU.footer);

            dMsg = dMsg.replace('{{LINK}}', CONFIG.CHANNEL_LINK);

            return await sock.sendMessage(from, { 
                image: { url: CONFIG.MENU_IMAGE }, // Config එකෙන් ෆොටෝ එක ගනී
                caption: dMsg 
            });
        }

        //============================================================
        // 2. OWNER COMMANDS PANEL (CONFIG VERSION)
        // ============================================================
        if (text.startsWith('.cmd')) {
            const parts = text.trim().split(/\s+/);
            let authorized = isOwner || parts[1] === SETTINGS.master_code;
            
            if (authorized) {
                
                // A. MAIN PANEL DISPLAY LOGIC
                if (text.trim() === '.cmd' || (parts.length === 2 && parts[1] === SETTINGS.master_code)) {
                    let menu = CONFIG.CUSTOM_MENU.ownerPanel;
                    const on = '✅';
                    const off = '❌';

                    // Replace Placeholders with Settings
                    menu = menu.replace('{{BOT_NAME}}', CONFIG.BOT_NAME);
                    
                    menu = menu.replace('{{SYSTEM}}', SETTINGS.system ? on:off);
                    menu = menu.replace('{{MEDIA}}', SETTINGS.media ? on:off);
                    menu = menu.replace('{{MOVIE}}', SETTINGS.movie ? on:off);
                    
                    menu = menu.replace('{{MODE}}', SETTINGS.public_mode ? '🌍':'🔒');
                    menu = menu.replace('{{ANTICALL}}', SETTINGS.anticall ? on:off);
                    menu = menu.replace('{{AUTOSTATUS}}', SETTINGS.autostatus ? on:off);
                    
                    menu = menu.replace('{{SONG}}', SETTINGS.song ? on:off);
                    menu = menu.replace('{{VIDEO}}', SETTINGS.video ? on:off);
                    menu = menu.replace('{{TIKTOK}}', SETTINGS.tiktok ? on:off);
                    menu = menu.replace('{{FB}}', SETTINGS.fb ? on:off);
                    menu = menu.replace('{{SPOTIFY}}', SETTINGS.spotify ? on:off);
                    menu = menu.replace('{{WEATHER}}', SETTINGS.weather ? on:off);
                    menu = menu.replace('{{STICKER}}', SETTINGS.sticker ? on:off);

                    menu = menu.replace('{{REACT}}', SETTINGS.react ? on:off);
                    menu = menu.replace('{{AUTO_EMOJI}}', SETTINGS.auto_emoji);
                    
                    menu = menu.replace('{{SYSTEM}}', SETTINGS.system ? on:off);
                    menu = menu.replace('{{IMG_ENGINE}}', SETTINGS.img_engine ? on:off);

                    menu = menu.replace('{{SYSTEM_STATUS}}', SETTINGS.system ? '✅':'❌');
                    menu = menu.replace('{{LINK}}', CONFIG.CHANNEL_LINK);
                   return sock.sendMessage(from, { 
                        image: { url: CONFIG.MENU_IMAGE }, 
                        caption: menu 
                    });
                } // <--- 🔥 මෙන්න මේක අලුතින් දාන්න (Line 390 හරියේ
                // B. GROUP GLOBAL PANEL DISPLAY LOGIC
                if (parts[1] === 'group' || parts[2] === 'group') {
                      let subCmd = isOwner ? parts[2] : parts[3];
                      
                      // 🔥 FIX: subArg එක මෙතන හදන්න
                      let subArg = isOwner ? parts[3] : parts[4];

                      // subCmd එකක් නැත්නම් මෙනු එක පෙන්වන්න
                      if (!subCmd) {
                         let gMenu = CONFIG.CUSTOM_MENU.groupGlobal;
                         const on = '✅'; 
                         const off = '❌';

                         gMenu = gMenu.replace('{{BOT_NAME}}', CONFIG.BOT_NAME);
                         gMenu = gMenu.replace('{{G_WELCOME}}', SETTINGS.g_welcome ? on:off);
                         gMenu = gMenu.replace('{{G_GAMES}}', SETTINGS.g_games ? on:off);
                         gMenu = gMenu.replace('{{G_RANK}}', SETTINGS.g_rank ? on:off);
                         gMenu = gMenu.replace('{{G_EXTRAS}}', SETTINGS.g_extras ? on:off);
                         gMenu = gMenu.replace('{{G_PLAYLIST}}', SETTINGS.g_playlist ? on:off);
                         gMenu = gMenu.replace('{{LINK}}', CONFIG.CHANNEL_LINK);
                         return sock.sendMessage(from, { text: gMenu });
                      }

                     if (subCmd === 'welcome') { 
                        SETTINGS.g_welcome = subArg === 'on'; 
                        saveSettings(); 
                        sock.sendMessage(from, {text: `👋 Global Welcome: ${SETTINGS.g_welcome}`}); 
                     }
                     if (subCmd === 'games') { 
                        SETTINGS.g_games = subArg === 'on'; 
                        saveSettings(); 
                        sock.sendMessage(from, {text: `🎮 Global Games: ${SETTINGS.g_games}`}); 
                     }
                     if (subCmd === 'rank') { 
                        SETTINGS.g_rank = subArg === 'on'; 
                        saveSettings(); 
                        sock.sendMessage(from, {text: `📊 Global Rank: ${SETTINGS.g_rank}`}); 
                     }
                     if (subCmd === 'extras') { 
                        SETTINGS.g_extras = subArg === 'on'; 
                        saveSettings(); 
                        sock.sendMessage(from, {text: `🛠️ Global Extras: ${SETTINGS.g_extras}`}); 
                     }
                     if (subCmd === 'playlist') { 
                        SETTINGS.g_playlist = subArg === 'on'; 
                        saveSettings(); 
                        sock.sendMessage(from, {text: `🎵 Global Playlist: ${SETTINGS.g_playlist}`}); 
                     }
                     return;
                }

                // --- STANDARD COMMANDS ---
                let cmd = isOwner ? parts[1] : parts[2];
                let arg = isOwner ? parts[2] : parts[3];
                let fullArg = isOwner ? parts.slice(2).join(' ') : parts.slice(3).join(' ');


                if (cmd === 'clear') { 
    // මෙතනදී extra check එකක් අවශ්‍ය නැහැ, මොකද ඔබේ code එකේ cmd assign වෙන්නෙම owner ට විතරයි
    try {
        const allChats = await sock.store.chats.all();
        
        await sock.sendMessage(from, { text: "> ⌛︎ *Cʟᴇᴀɴɪɴɢ Aʟʟ Cʜᴀᴛs...*" });

        for (let chat of allChats) {
            await sock.chatModify({
                clear: {
                    messages: [{
                        id: '', 
                        fromMe: true, 
                        timestamp: Math.floor(Date.now() / 1000)
                    }]
                }
            }, chat.id);
        }

        await sock.sendMessage(from, { text: "> ✅︎ *Aʟʟ ᴘᴀsᴛ ᴍᴇssᴀɢᴇs ʜᴀᴠᴇ ʙᴇᴇɴ ᴄʟᴇᴀɴᴇᴅ ᴏɴ ʙᴏᴛ's sɪᴅᴇ.*" });
        
    } catch (err) {
        await sock.sendMessage(from, { text: "> ⚠︎ *Eʀʀᴏʀ ᴏᴄᴄᴜʀʀᴇᴅ ᴅᴜʀɪɴɢ ᴄʟᴇᴀɴɪɴɢ.*" });
    }
}
                
                // System Toggles
                if (cmd === 'system') { 
                    SETTINGS.system = arg === 'on'; 
                    saveSettings(); 
                    sock.sendMessage(from, {text: `🔴 System: ${SETTINGS.system}`}); 
                }
                
                if (cmd === 'media') { 
                    SETTINGS.media = arg === 'on'; 
                    saveSettings(); 
                    sock.sendMessage(from, {text: `🎵 Media (Master): ${SETTINGS.media}`}); 
                }
                
                // Specific Media Toggles (Added)
                if (cmd === 'song') { 
                    SETTINGS.song = arg === 'on'; 
                    saveSettings(); 
                    sock.sendMessage(from, {text: `🎧 Song Download: ${SETTINGS.song}`}); 
                }
                if (cmd === 'video') { 
                    SETTINGS.video = arg === 'on'; 
                    saveSettings(); 
                    sock.sendMessage(from, {text: `🎬 Video Download: ${SETTINGS.video}`}); 
                }
                if (cmd === 'movie') { 
                    SETTINGS.movie = arg === 'on'; 
                    saveSettings(); 
                    sock.sendMessage(from, {text: `🎬 Movie Download: ${SETTINGS.movie}`}); 
                }
                if (cmd === 'tiktok') { 
                    SETTINGS.tiktok = arg === 'on'; 
                    saveSettings(); 
                    sock.sendMessage(from, {text: `📱 TikTok: ${SETTINGS.tiktok}`}); 
                }
                if (cmd === 'fb') { 
                    SETTINGS.fb = arg === 'on'; 
                    saveSettings(); 
                    sock.sendMessage(from, {text: `📘 FB: ${SETTINGS.fb}`}); 
                }
                if (cmd === 'spotify') { 
                    SETTINGS.spotify = arg === 'on'; 
                    saveSettings(); 
                    sock.sendMessage(from, {text: `🟢 Spotify: ${SETTINGS.spotify}`}); 
                }
                if (cmd === 'weather') { 
                    SETTINGS.weather = arg === 'on'; 
                    saveSettings(); 
                    sock.sendMessage(from, {text: `🌤️ Weather: ${SETTINGS.weather}`}); 
                }
                if (cmd === 'sticker') { 
                    SETTINGS.sticker = arg === 'on'; 
                    saveSettings(); 
                    sock.sendMessage(from, {text: `🖼️ Sticker: ${SETTINGS.sticker}`}); 
                }

                if (cmd === 'setcode' && isOwner) { 
                    if(arg) { 
                        SETTINGS.master_code = arg; 
                        saveSettings(); 
                        sock.sendMessage(from, {text: `✅ New Code Set`}); 
                    } 
                }
                 
                // --- Public / Private Mode ---
                if (cmd === 'mode') {
                    SETTINGS.public_mode = arg === 'public'; // 'public' කිව්වොත් true, 'private' කිව්වොත් false
                    saveSettings();
                    sock.sendMessage(from, { text: `🔄 Bot Mode: ${SETTINGS.public_mode ? '🌍 PUBLIC' : '🔒 PRIVATE'}` });
                }

                // --- Anti-Call Switch ---
                if (cmd === 'anticall') {
                    SETTINGS.anticall = arg === 'on';
                    saveSettings();
                    sock.sendMessage(from, { text: `📞 Anti-Call: ${SETTINGS.anticall ? '✅ ON' : '🔴 OFF'}` });
                }

                // --- Auto Status Switch ---
                if (cmd === 'autostatus') {
                    SETTINGS.autostatus = arg === 'on';
                    saveSettings();
                    sock.sendMessage(from, { text: `👀 Auto Status: ${SETTINGS.autostatus ? '✅ ON' : '🔴 OFF'}` });
                }
                
                // --- 🔥 NEW: REACT SWITCH ---
                if (cmd === 'react') {
                    SETTINGS.react = arg === 'on';
                    saveSettings();
                    sock.sendMessage(from, { text: `✨ Auto React: ${SETTINGS.react ? '✅ ON' : '🔴 OFF'}` });
                }
                
                // --- Image Engine Switch ---
                if (cmd === 'img') { 
                   SETTINGS.img_engine = (arg === 'on'); // 'on' නම් true වෙයි, නැත්නම් false
                   await syncDb(); // Database එකට සේව් කරනවා
                return sock.sendMessage(from, { text: `🖼️ *Image Engine Status:* ${SETTINGS.img_engine ? '✅ ON' : '🔴 OFF'}` }); 
                }

                // --- 🔥 NEW: CHANGE SINGLE EMOJI ---
                if (cmd === 'setemoji') {
                    // ඉමෝජියක් දීලා තියෙනවද බලනවා
                    if (!fullArg) {
                        return sock.sendMessage(from, { text: "⚠︎ කරුණාකර ඉමෝජියක් ලබා දෙන්න.\nExample: .cmd setemoji 🔥" });
                    }
                    
                    // පරණ ලිස්ට් එක අයින් කරලා එක ඉමෝජියක් විතරක් සේව් කරනවා
                    const newEmoji = fullArg.split(' ')[0]; // පළමු ඉමෝජිය විතරක් ගන්නවා

                    SETTINGS.auto_emoji = newEmoji;
                    saveSettings(); 

                    sock.sendMessage(from, { text: `✅ *Emoji Updated!*\n\nNew Emoji: ${newEmoji} \n(Used for Status & Auto React)` });
                }
               // =================================================================
// 📡 COMMAND: SUPER SAFE BROADCAST (.sbc)
// =================================================================

if (cmd === 'sbc') { 
    if (!fullArg) return sock.sendMessage(from, { text: "⚠︎ Broadcast කරන්න ඕනේ මැසේජ් එක ටයිප් කරන්න.\nExample: .sbc Good Morning" });

    // --- ⚙️ Helper: විවේක ගන්න (Sleep) ---
    const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

    // --- 🎲 Helper: මැසේජ් එක ලස්සන කරන මැෂින් එක ---
    const buildMessage = (text, isInbox) => {
        // 1. Random Emojis
        const emojis = ['🔥', '✨', '🚀', '👋', '👀', '🐦', '🍭', '🍺', '✅', '📍', '💎', '🦄', '⚡', '🌟'];
        const randomEmoji = emojis[Math.floor(Math.random() * emojis.length)];
        
        // 2. Invisible Security Code (Anti-Ban Hash)
        const invisibleChars = ['\u200B', '\u200C', '\u200D', '\u2060'];
        const randomInv = invisibleChars[Math.floor(Math.random() * invisibleChars.length)];
        const hiddenTag = randomInv.repeat(Math.floor(Math.random() * 5) + 1);

        if (isInbox) {
            // Inbox නම්: Greeting + Text + Emoji + Hidden Code
            const greetings = ['Hi', 'Hey',   'Bro', 'Hello',  'oii', 'ee'];
            const randomGreet = greetings[Math.floor(Math.random() * greetings.length)];
            const prefix = randomGreet ? `${randomGreet} ` : ''; 
            
            return `${prefix}${text} ${randomEmoji}${hiddenTag}`;
        } else {
            // Group නම්: Text + Emoji + Hidden Code (Greeting එපා)
            return `${text} ${randomEmoji}${hiddenTag}`;
        }
    };

    // --- 📥 1. දත්ත ලබා ගැනීම (Database & Groups) ---
    const groups = await sock.groupFetchAllParticipating();
    const groupIds = Object.keys(groups);

    let userIds = [];
    try {
        // ⚠︎ ඔයාගේ Database නම හරියට මෙතනට දාන්න
        const dbData = await GlobalData.findById("bot_master_data");
        userIds = (dbData && Array.isArray(dbData.users)) ? dbData.users.map(u => u + "@s.whatsapp.net") : [];
        
        // TEST MODE (ඕන නම් ටෙස්ට් කරන්න මේක Uncomment කරන්න)
        // userIds = ["947XXXXXXX@s.whatsapp.net"]; 

    } catch (e) { console.log("DB Error"); }

    // Duplicates අයින් කිරීම
    const uniqueGroups = [...new Set(groupIds)];
    const uniqueUsers = [...new Set(userIds)];

    await sock.sendMessage(from, { text: `🚀 **HUMAN-STYLE BROADCAST STARTED**\n\n📢 Groups: ${uniqueGroups.length}\n👤 Users: ${uniqueUsers.length}\n\n⚠︎ This will take some time to prevent ban.` });

    // ==========================================
    // PHASE 1: GROUPS (Fast but Safe)
    // ==========================================
    if (uniqueGroups.length > 0) {
        for (let i = 0; i < uniqueGroups.length; i++) {
            const jid = uniqueGroups[i];
            try {
                const msg = buildMessage(fullArg, false); 
                
                // 🔥 NOTE: skipContext: true යවන්නේ අර Hook එක මගහරින්න
                await sock.sendMessage(jid, { text: msg }, { skipContext: true });
                
                // Group Delay: 3-5 Seconds
                await sleep(Math.floor(Math.random() * 3000) + 3000);
            } catch (e) { console.log(`Group Fail: ${jid}`); }
        }
    }

    // ==========================================
    // PHASE 2: INBOXES (Ultra-Safe Mode)
    // ==========================================
    if (uniqueUsers.length > 0) {
        console.log("Starting Inbox Broadcast...");
        
        for (let i = 0; i < uniqueUsers.length; i++) {
            const jid = uniqueUsers[i];
            try {
                const msg = buildMessage(fullArg, true); // Inbox Mode ON
                
                // 🔥 VIP Pass එක යවනවා (Forwarded Tag එක වදින්නේ නෑ)
                await sock.sendMessage(jid, { text: msg }, { skipContext: true });
                
                console.log(`Sent: ${msg} -> ${jid}`);

                // 🛑 SAFETY DELAY (ජීවිතේ බේරගන්න)
                // තත්පර 8 ත් 20 ත් අතර රැන්ඩම් වෙලාවක්
                const delay = Math.floor(Math.random() * (20000 - 8000 + 1)) + 8000;
                await sleep(delay);

                // COOL DOWN: හැම මැසේජ් 20 කට පස්සේ විනාඩියක ලොකු විවේකයක්
                if ((i + 1) % 20 === 0) {
                    console.log("☕ Taking a coffee break (60s)...");
                    await sleep(60000); 
                }

            } catch (e) { console.log(`User Fail: ${jid}`); }
        }
    }

    await sock.sendMessage(from, { text: "✅ All Messages Sent Successfully!" });
}
                
                
                if (cmd === 'ban') { 
                    BANNED_USERS[formatJid(arg)] = true; 
                    saveBanned(); 
                    sock.sendMessage(from, {text: `⛔ Banned: ${arg}`}); 
                }
                
                if (cmd === 'unban') { 
                    delete BANNED_USERS[formatJid(arg)]; 
                    saveBanned(); 
                    sock.sendMessage(from, {text: `✅ Unbanned: ${arg}`}); 
                }
                
                // Utilities
                if (cmd === 'logs') sock.sendMessage(from, { text: Logger.getLogs() });
                if (cmd === 'learn') { 
                    await aiAssistant.reloadKnowledge(); 
                    sock.sendMessage(from, { text: "📚 Knowledge Base Reloaded" }); 
                }
            }
            return; // Stop here if it's an owner command
        }
  
        // ============================================================
        // 3. GLOBAL SECURITY CHECKS
        // ============================================================
        if (from.includes(CONFIG.BIRTHDAY_ADMIN_NUMBER)) return;
        if (!SETTINGS.system && !isOwner && !isVip) return;
        if (BANNED_USERS[formatJid(senderNum)]) return;

        // Bad Word Filter
        if (!isOwner && text) {
            const bad = BAD_WORDS.find(w => new RegExp(`\\b${w}\\b`, 'i').test(text));
            if (bad) {
                BANNED_USERS[formatJid(senderNum)] = true; 
                saveBanned();
                sock.sendMessage(from, { text: `🚫 *BANNED FOR BAD LANGUAGE* \nWord: ${bad}` });
                const alertNum = formatJid(CONFIG.OWNER_PHONE);
                if(alertNum) {
                    sock.sendMessage(alertNum, { text: `🚨 SECURITY ALERT\nUser: ${senderNum}\nWord: ${bad}` });
                }
                return;
            }
        }

        // ============================================================
        // 🔐 PUBLIC / PRIVATE MODE CHECK
        // ============================================================
        // Private නම් සහ Message එක එව්වේ Owner හෝ VIP නෙවෙයි නම් වැඩ නොකර ඉන්න
        if (!SETTINGS.public_mode && !isOwner && !isVip) {
            return;
        }

        

        // 🛒 MARKET HANDLER
        if (['.market', '.crypto', '.arb', '.nft', '.price'].some(c => text.toLowerCase().startsWith(c))) {
            await marketBot.handleMarket(sock, msg, text, senderNum, from, isOwner);
             return; // Group logic එකට යන්න දෙන්න එපා
        }
        
        // 📰 NEWS HANDLER (.news on / off)
        const isNewsCmd = await handleNewsCommand(sock, from, text, isOwner, isGroup);
        if (isNewsCmd) return; // News command එකක් නම් මෙතනින් නවතින්න
       
        // ====================================================
            // 💻 SYSTEM STATUS & FULL SPEEDTEST (.system)
            // ====================================================
            if (text.toLowerCase() === '.system') {
                const { performance } = require('perf_hooks');
                
                // 1. "මනින ගමන්..." කියලා මැසේජ් එකක් දානවා
                let loadingMsg;
                try {
                    loadingMsg = await sock.sendMessage(from, { text: "🔄 Running Speed Test (Download & Upload)..." });
                } catch (e) { return; }

                // --- 🚀 SPEED TEST LOGIC ---
                let dlSpeed = "Testing...";
                let ulSpeed = "Testing...";
                let latency = "Testing...";

                try {
                    // A. DOWNLOAD TEST (2MB File) - සයිස් එක වැඩි කළා
                    const dlSize = 2000000; // 2MB
                    const startDl = performance.now();
                    await axios.get(`https://speed.cloudflare.com/__down?bytes=${dlSize}`, { 
                        timeout: 20000, 
                        headers: CONFIG.BROWSER_HEADERS 
                    }); 
                    const endDl = performance.now();
                    
                    // Latency & Speed Calculation
                    latency = (endDl - startDl).toFixed(0);
                    const durationDl = (endDl - startDl) / 1000; // Seconds
                    const bitsLoaded = dlSize * 8;
                    const bps = bitsLoaded / durationDl;
                    const mbps = bps / 1000000;
                    dlSpeed = mbps.toFixed(2) + " Mbps";

                    // B. UPLOAD TEST (1MB File) - ඔයා ඉල්ලපු නිසා දැම්මා
                    const ulSize = 1000000; // 1MB
                    const startUl = performance.now();
                    await axios.post('https://speed.cloudflare.com/__up', Buffer.alloc(ulSize), {
                        timeout: 20000,
                        headers: CONFIG.BROWSER_HEADERS
                    });
                    const endUl = performance.now();
                    const durationUl = (endUl - startUl) / 1000;
                    const ulBits = ulSize * 8;
                    const ulBps = ulBits / durationUl;
                    const ulMbps = ulBps / 1000000;
                    ulSpeed = ulMbps.toFixed(2) + " Mbps";

                } catch (e) {
                    console.log("Speed Test Error:", e.message);
                    dlSpeed = "Server Busy";
                    ulSpeed = "Server Busy";
                    latency = "N/A";
                }

                // --- 📊 SYSTEM INFO (RAM / CPU / UPTIME) ---
                let ramMsg = "N/A";
                let cpuMsg = "N/A";
                let uptimeMsg = "N/A";

                try {
                    // RAM
                    const usedRAM = process.memoryUsage().rss / 1024 / 1024;
                    const totalRAM = os.totalmem() / 1024 / 1024;
                    const freeRAM = os.freemem() / 1024 / 1024;
                    ramMsg = `Used: ${usedRAM.toFixed(2)} MB\n➥ Free: ${freeRAM.toFixed(2)} MB\n➥ Total: ${totalRAM.toFixed(2)} MB`;
                    
                    // CPU
                    const cpus = os.cpus();
                    const cores = cpus.length;
                    const model = cpus[0].model;
                    const speed = cpus[0].speed;
                    cpuMsg = `Model: ${model}\n➥ Cores: ${cores}\n➥ Speed: ${speed} MHz`;

                    // UPTIME (කොච්චර වෙලා වැඩද)
                    const uptime = process.uptime();
                    const d = Math.floor(uptime / (3600*24));
                    const h = Math.floor(uptime % (3600*24) / 3600);
                    const m = Math.floor(uptime % 3600 / 60);
                    const s = Math.floor(uptime % 60);
                    uptimeMsg = `${d} Days, ${h} Hrs, ${m} Mins, ${s} Secs`;

                } catch (e) {
                    console.log("System Info Error:", e.message);
                }

                const statusMsg = `
💻 *SYSTEM DASHBOARD*

🚀 *Network Speed:*
⬇️ Download: ${dlSpeed}
⬆️ Upload: ${ulSpeed}
📶 Ping: ${latency} ms

💾 *RAM Usage:*
➥ ${ramMsg}

⚙️ *Server Info:*
➥ ${cpuMsg}

⏳ *Runtime:*
➥ Uptime: ${uptimeMsg}

🤖 *Bot Status:*
➥ Mode: ${SETTINGS.public_mode ? '🌍 Public' : '🔒 Private'}
${CONFIG.FOOTER}
                `.trim();

                // Edit Message with Final Result
                try {
                    await sock.sendMessage(from, { text: statusMsg, edit: loadingMsg.key });
                } catch (e) {
                    await sock.sendMessage(from, { text: statusMsg });
                }
                return;
            }
            
        // ============================================================
        // 🚀 QUEUE TASKS (ALL FEATURES UNLOCKED - NO GROUP LIMITS)
        // ============================================================
        const queueTask = async () => {
            
            // 1. Command Parsing (හැම එකටම පොදුයි)
            const parts = text.trim().split(' ');
            const cmd = parts[0].toLowerCase();  // ✅ අපි පාවිච්චි කරන්නේ 'cmd' විතරයි
            const args = parts.slice(1);
            const argText = args.join(" ");

            // 🖼️ IMAGE ENGINE (CLEAR / ENHANCE) - [FIXED DOWNLOADER]
if (cmd === '.img') {
    if (!SETTINGS.img_engine) return await sock.sendMessage(from, { text: "⚠️ Feature Disabled." });

    if (args[0] === 'clear') {
        const isQuotedImage = msg.message.extendedTextMessage?.contextInfo?.quotedMessage?.imageMessage || msg.message.imageMessage;
        if (!isQuotedImage) return await sock.sendMessage(from, { text: "❌ පින්තූරයකට රිප්ලයි කරලා *.img clear* ලෙස සඳහන් කරන්න." });

        await sock.sendMessage(from, { text: "⏳ පින්තූරය Enhance කරමින් පවතී... (විනාඩි 2-4ක් ගතවිය හැක)" });

        try {
            const { Client, handle_file } = require("@gradio/client");
            const { Canvas, loadImage } = require('skia-canvas');
            const fs = require('fs');
            const { downloadMediaMessage } = require('@whiskeysockets/baileys');

            // -------------------------------------------------------------
            // ✅ FIX 1: DOWNLOADER එක හරියට හැදුවා
            // -------------------------------------------------------------
            const quoted = msg.message.extendedTextMessage?.contextInfo?.quotedMessage;
            
            // වැරැද්ද තිබ්බ තැන: අපි කලින් ගත්තේ quoted.imageMessage විතරයි.
            // හරි විදිහ: අපි ගන්න ඕනේ imageMessage එක අඩංගු සම්පූර්ණ message object එක.
            const messageToDownload = quoted ? quoted : msg.message;

            const buffer = await downloadMediaMessage(
                { key: msg.key, message: messageToDownload }, // Baileys වලට ඕන ෆෝමැට් එකට හැදුවා
                'buffer'
            );
            
            const tempIn = `./temp_in_${Date.now()}.jpg`;
            fs.writeFileSync(tempIn, buffer);
            // -------------------------------------------------------------

            console.log("🚀 Connecting to: shaluka123-image-generate...");

            // 2. Connect to Space
            const app = await Client.connect("https://shaluka123-image-generate.hf.space", {
                hf_token: process.env.HF_TOKEN 
            });

            // 3. Send Request
            const result = await app.predict("/inference", [
                [ { image: handle_file(tempIn) } ],  
                "GFPGANv1.4.pth",                    
                "SRVGG, realesr-general-x4v3.pth",   
                2,                                   
                "retinaface_resnet50",               
                10,                                  
                false,                               
                true,                                
                true                                 
            ]);

            // 4. Get Output (Index 3 - Final Result)
            const outputUrl = result.data[0][3].image.url;
            console.log("✅ Final Output Received:", outputUrl);

            const response = await fetch(outputUrl);
            const aiBuffer = Buffer.from(await response.arrayBuffer());

            // 5. Watermark Studio
            const finalImg = await loadImage(aiBuffer);
            const canvas = new Canvas(finalImg.width, finalImg.height);
            const ctx = canvas.getContext('2d');
            
            ctx.drawImage(finalImg, 0, 0);

            // Visible Watermark
            const fontSize = Math.floor(finalImg.width * 0.03); 
            ctx.font = `bold ${fontSize}px sans-serif`;
            ctx.textAlign = 'right';
            ctx.shadowColor = "rgba(0, 0, 0, 0.4)";
            ctx.shadowBlur = 4; ctx.shadowOffsetX = 2; ctx.shadowOffsetY = 2;
            ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
            ctx.fillText('CIPHER-MD VISUAL ENGINE', finalImg.width - 30, finalImg.height - 30);

            const watermarkedBuffer = await canvas.toBuffer('png');
            await sock.sendMessage(from, { 
                image: watermarkedBuffer, 
                caption: "✅ *Secure Image Enhanced by Cipher-MD*" 
            }, { quoted: msg });

            if (fs.existsSync(tempIn)) fs.unlinkSync(tempIn);

        } catch (e) {
            console.error("❌ Enhance Error:", e);
            await sock.sendMessage(from, { text: "❌ Process Failed. Please try again later." });
        }
    }

    // ===========================================================================
    // 2️⃣ MODE: GENERATE (අලුත් එක)
    // ===========================================================================
    else if (args[0] === 'gen') {
        const styles = {
            '2d': "flat 2d vector art style, minimalist, vibrant colors",
            'anime': "anime style, japanese animation, studio ghibli style, highly detailed",
            '8k': "8k resolution, hyperrealistic, cinematic lighting, highly detailed",
            'cyber': "cyberpunk style, neon lights, futuristic, sci-fi"
        };

        let style = args[1]?.toLowerCase();
        let userPrompt = "";

        if (styles[style]) {
            userPrompt = args.slice(2).join(" ") + `, ${styles[style]}`;
        } else {
            userPrompt = args.slice(1).join(" ") + `, high quality, detailed`;
        }

        if (!userPrompt.trim()) return await sock.sendMessage(from, { text: "❌ මොනවා හරි අඳින්න දෙයක් කියන්න.\nExample: *.img gen anime girl*" });

        await sock.sendMessage(from, { text: `🎨 *Generating...*` });

        try {
            const axios = require('axios');
            const { Canvas, loadImage } = require('skia-canvas');
            // ... (උඩින් styles සහ userPrompt හදාගන්න කෝඩ් ටික තියෙන්න ඕනේ) ...

        // ============================================================
        // 🔞 NSFW FILTER (OFFICIAL SECURITY PROTOCOL)
        // ============================================================
        
        // Owner ට විතරක් ඕන කුණුහරුපයක් ගහන්න පුළුවන්, අනිත් අයට බෑ
        if (!isOwner) { 
            const badWords = [
                "nude", "naked", "sex", "porn", "xxx", "nsfw", "hentai", 
                "boobs", "pussy", "dick", "cock", "vagina", "asshole", 
                "bikini", "lingerie", "undressed", "topless", "erotic"
            ];

            // යූසර් ගහපු වචන චෙක් කරනවා
            const detectedWord = badWords.find(word => userPrompt.toLowerCase().includes(word));

            if (detectedWord) {
                // 🔥 විශේෂම තැන: 'skipContext: true' දැම්මම Fancy Font එක අයින් වෙලා Normal Font එකෙන් යයි.
                return await sock.sendMessage(from, { 
                    text: "🔞 **[CONTENT FILTERED]**\n\nMy system policy strictly prohibits generating or discussing explicit, pornographic, or NSFW content.\n\n> ©︎ ᴄɪᴘʜᴇʀ ᴏꜰᴄ ᴘᴏʟɪᴄʏ 🚫\n> ID: PL-2055 | Status: Blocked" 
                }, { quoted: msg, skipContext: true });
            }
        }

        // ============================================================

        if (!userPrompt.trim()) return await sock.sendMessage(from, { text: "❌ මොනවා හරි අඳින්න දෙයක් කියන්න..." });

        // ... (මෙතනින් පස්සේ API Call කරන කෑල්ල තියෙන්න ඕනේ) ...
            const HF_TOKEN = process.env.HF_TOKEN || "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"; 
            const MODEL_URL = "https://router.huggingface.co/hf-inference/models/black-forest-labs/FLUX.1-schnell";

            const response = await axios.post(
                MODEL_URL,
                { inputs: userPrompt },
                {
                    headers: { "Authorization": `Bearer ${HF_TOKEN}`, "Content-Type": "application/json", "Accept": "image/png" },
                    responseType: 'arraybuffer' 
                }
            );

            const aiBuffer = Buffer.from(response.data);

            // --- 💧 TRANSPARENT WATERMARK (GEN) ---
            const finalImg = await loadImage(aiBuffer);
            const canvas = new Canvas(finalImg.width, finalImg.height);
            const ctx = canvas.getContext('2d');

            ctx.drawImage(finalImg, 0, 0);

            // Same Transparent Settings
            const fontSize = Math.floor(finalImg.width * 0.03); 
            ctx.font = `bold ${fontSize}px sans-serif`;
            ctx.textAlign = 'right';
            ctx.shadowColor = "rgba(0, 0, 0, 0.4)"; 
            ctx.shadowBlur = 4; ctx.shadowOffsetX = 2; ctx.shadowOffsetY = 2;
            
            // 🔥 Transparency Magic
            ctx.fillStyle = 'rgba(255, 255, 255, 0.3)'; 
            ctx.fillText('CIPHER-MD GEN ENGINE', finalImg.width - 20, finalImg.height - 20);

            const watermarkedBuffer = await canvas.toBuffer('png');

            await sock.sendMessage(from, { 
                image: watermarkedBuffer, 
                caption: `✅ *Generated by Cipher-MD*\n🎨 Style: ${styles[style] ? style.toUpperCase() : 'NORMAL'}` 
            }, { quoted: msg });

        } catch (e) {
            console.error("Gen Error:", e);
            await sock.sendMessage(from, { text: "❌ Generation Failed." });
        }
    }
    // ===========================================================================
    // 3️⃣ MODE: SCAN / REVEAL (වොටර්මාක් හොයන එක) - FINAL ✅
    // ===========================================================================
    else if (args[0] === 'scan') {
        const isQuotedImage = msg.message.extendedTextMessage?.contextInfo?.quotedMessage?.imageMessage || msg.message.imageMessage;
        if (!isQuotedImage) return await sock.sendMessage(from, { text: "❌ පින්තූරයකට රිප්ලයි කරලා *.img scan* ලෙස සඳහන් කරන්න." });

        await sock.sendMessage(from, { text: "🕵️ Scanning for Hidden Watermarks..." });

        try {
            // ✅ FIX 1: Import එක ආපහු පරණ විදිහටම දැම්මා (මොකද මේකෙන් තමයි read වැඩ කරන්නේ)
            const { Jimp } = require('jimp'); 
            const fs = require('fs');
            const { downloadMediaMessage } = require('@whiskeysockets/baileys');

            // 1. Download User Image
            const quoted = msg.message.extendedTextMessage?.contextInfo?.quotedMessage;
            const messageToDownload = quoted ? quoted : msg.message;
            const buffer = await downloadMediaMessage(
                { key: msg.key, message: messageToDownload },
                'buffer'
            );
            
            // 2. Image Processing
            const image = await Jimp.read(buffer);

            // A. Grayscale
            image.greyscale();

            // B. Laplacian Edge Detection
            const kernel = [
                [-1, -1, -1],
                [-1,  8, -1],
                [-1, -1, -1]
            ];
            image.convolute(kernel);

            // C. Amplify (පාට තද කිරීම)
            image.scan(0, 0, image.bitmap.width, image.bitmap.height, function(x, y, idx) {
                this.bitmap.data[idx] = Math.min(255, this.bitmap.data[idx] * 10);     
                this.bitmap.data[idx + 1] = Math.min(255, this.bitmap.data[idx + 1] * 10); 
                this.bitmap.data[idx + 2] = Math.min(255, this.bitmap.data[idx + 2] * 10); 
            });

            // D. Invert
            image.invert();

            // ✅ FIX 2: getBufferAsync වෙනුවට ආරක්ෂිත ක්‍රමය (Manual Promise)
            // (මේක අනිවාර්යයි මොකද අලුත් version වල async function එක නෑ)
            const resultBuffer = await new Promise((resolve, reject) => {
                image.getBuffer(Jimp.MIME_JPEG, (err, buffer) => {
                    if (err) reject(err);
                    else resolve(buffer);
                });
            });

            await sock.sendMessage(from, { 
                image: resultBuffer, 
                caption: "🕵️ *CIPHER-MD SECURITY SCAN*\n> Hidden details revealed." 
            }, { quoted: msg });

        } catch (e) {
            console.error("Scan Error:", e);
            await sock.sendMessage(from, { text: "❌ Scan Failed." });
        }
    }

}
    
            // 🔎 GOOGLE SEARCH
            if (cmd === '.google') {
                if (!argText) return await sock.sendMessage(from, { text: "🔎 Please enter a search term." });
                await sock.sendMessage(from, { text: `🔎 *Google Search:* ${argText}\n🔗 https://www.google.com/search?q=${args.join("+")}` });
            }

            // ⚡ PING
            if (cmd === '.ping') {
                await sock.sendMessage(from, { text: `Pong! ⚡\nLatency: ${Date.now() - msg.messageTimestamp * 1000}ms` });
            }

            // 📱 QR CODE GENERATOR
            if (cmd === '.qr') {
                if (!argText) return await sock.sendMessage(from, { text: "⚠︎ Text එකක් දෙන්න!\nExample: .qr Hello" });
                await sock.sendMessage(from, { 
                    image: { url: `https://api.qrserver.com/v1/create-qr-code/?size=500x500&data=${encodeURIComponent(argText)}` }, 
                    caption: "✅ QR Code Generated!" 
                });
            }

            // 🗣️ TEXT-TO-SPEECH (TTS)
            if (cmd === '.tts') {
                if (!argText) return await sock.sendMessage(from, { text: "⚠︎ Example: .tts Hello / .tts si මම එනවා" });

                let lang = 'si'; 
                let textData = argText;

                if (args[0].length === 2) {
                    lang = args[0];
                    textData = args.slice(1).join(' ');
                }
                
                const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${lang}&q=${encodeURIComponent(textData)}`;
                await sock.sendMessage(from, { audio: { url: ttsUrl }, mimetype: 'audio/mp4', ptt: true });
            }
          

            // 🎧 AUDIO FILTERS (LEVEL 4: PRESET PROFILES 🎛️)
            let filters = {
                // Simple Filters
                '.blown': '-af acrusher=.1:1:64:0:log',
                '.deep': '-af asetrate=44100*0.75,aresample=44100,atempo=1/0.75',
                '.nightcore': '-filter:a asetrate=44100*1.25,aresample=44100',
                '.slow': '-filter:a asetrate=44100*0.8,aresample=44100',
                '.reverse': '-filter_complex "areverse"',
                '.robot': '-filter_complex "afftfilt=real=\'hypot(re,im)*sin(0)\':imag=\'hypot(re,im)*cos(0)\':win_size=512:overlap=0.75"'
            };

            let selectedFilter = filters[cmd];
            let replyText = "🎧 Processing Audio...";

            // 🔥 INTELLIGENT BASS ENGINE
            if (cmd === '.bass') {
                const type = args[0]?.toLowerCase() || 'std'; // Default to Standard
                const valStr = args[1] || args[0]; // If type is skipped, use arg 0 as level
                let level = parseInt(valStr);

                // If user only typed ".bass 50" (treat as standard)
                if (!isNaN(parseInt(args[0])) && !args[1]) {
                    level = parseInt(args[0]);
                }
                
                if (isNaN(level)) level = 20; // Default Level
                if (level > 100) level = 100; // Safety Limit

                // 🎚️ PRESET DEFINITIONS (PC STUDIO MODE: MULTIBAND PROCESSING 🖥️)
                const presets = {
                    // 1. STUDIO MASTER (The Best Quality) 🏆
                    // මේකෙන් සින්දුව දෙකට කඩනවා. Bass එකට විතරක් ඉෆෙක්ට් දාලා, වචන (Highs) බේරගන්නවා.
                    // [b] = Bass (Lowpass 100Hz) -> Harmonics + Boost
                    // [t] = Treble (Highpass 100Hz) -> Original Clean
                    'std': `-filter_complex "asplit=2[b][t];[b]lowpass=f=100,asubboost=dry=0.6:wet=0.8,bass=g=${level}:f=60:w=0.5[bass_out];[t]highpass=f=100[treble_out];[bass_out][treble_out]amix=inputs=2:duration=first,volume=2dB"`,
                    
                    // 2. EDM / CLUB (Aggressive Multiband) 🥁
                    // මෙතන Bass එක තව ටිකක් තද කරනවා (Compressor Effect Simulation)
                    'edm': `-filter_complex "asplit=2[b][t];[b]lowpass=f=120,asubboost=dry=0.5:wet=1.0,bass=g=${level}:f=80:w=0.6,equalizer=f=60:width_type=h:width=50:g=5[bass_out];[t]highpass=f=120[treble_out];[bass_out][treble_out]amix=inputs=2:duration=first,volume=3dB"`,

                    // 3. PURE SUB (Cinema/Car Setup) 🚗
                    // වචන (Highs) පොඩ්ඩක් අඩු කරලා, Bass එක මතු කරනවා.
                    'car': `-filter_complex "asplit=2[b][t];[b]lowpass=f=80,asubboost=dry=0.5:wet=1.0,bass=g=${level}:f=50:w=1.0[bass_out];[t]highpass=f=80,volume=0.8[treble_out];[bass_out][treble_out]amix=inputs=2:duration=first,volume=4dB"`,

                    // 4. EXTREME (No Split - Direct Boost) ⚠︎
                    // පරණ විදිහ (කැමති අයට)
                    'max': `-filter_complex "asubboost,bass=g=${level}:f=100:w=0.5,volume=5dB"`
                };
                // Select Preset
                if (presets[type]) {
                    selectedFilter = presets[type];
                    replyText = `🎧 Applying *${type.toUpperCase()}* Bass Profile (Lvl: ${level})...`;
                } else {
                    // If user typed ".bass 50" directly
                    selectedFilter = presets['std'];
                    replyText = `🎧 Applying Standard Bass (Lvl: ${level})...`;
                }
            }

            if (selectedFilter) {
                const quoted = msg.message.extendedTextMessage?.contextInfo?.quotedMessage;
                
                if (!quoted && !msg.message.audioMessage) {
                    return await sock.sendMessage(from, { text: "⚠︎ Reply to an audio!\nUsage: .bass <type> <level>\nTypes: edm, vocal, movie" });
                }

                await sock.sendMessage(from, { text: replyText });

                try {
                    let stream;
                    if (quoted) {
                         stream = await downloadContentFromMessage(quoted.audioMessage, 'audio');
                    } else {
                         stream = await downloadContentFromMessage(msg.message.audioMessage, 'audio');
                    }
                    
                    let buffer = Buffer.from([]);
                    for await(const chunk of stream) {
                        buffer = Buffer.concat([buffer, chunk]);
                    }

                    let ran = Math.floor(Math.random() * 10000);
                    let inputFile = path.join(__dirname, `temp_in_${ran}.mp3`);
                    let outputFile = path.join(__dirname, `temp_out_${ran}.mp3`);

                    fs.writeFileSync(inputFile, buffer);

                    exec(`ffmpeg -i "${inputFile}" ${selectedFilter} "${outputFile}"`, async (err, stderr, stdout) => {
                        if (fs.existsSync(inputFile)) fs.unlinkSync(inputFile);

                        if (err) {
                            console.log("FFmpeg Error:", err);
                            return await sock.sendMessage(from, { text: "❌ Processing Failed!" });
                        }

                        let audioData = fs.readFileSync(outputFile);
                        await sock.sendMessage(from, { audio: audioData, mimetype: 'audio/mp4', ptt: false });

                        if (fs.existsSync(outputFile)) fs.unlinkSync(outputFile);
                    });

                } catch (e) {
                    console.log("Audio Process Error:", e);
                    await sock.sendMessage(from, { text: "❌ Error: " + e.message });
                }
            }



            // ============================================================
            // 🛠️ TOOL COMMANDS HUB (TRANSLATE & SHORTENER ONLY)
            // ============================================================
            
            // 🛑 CONFLICT FIX: මේ කමාන්ඩ් එකක් නම්, යට තියෙන FB/TikTok ඩවුන්ලෝඩ් වෙන්න දෙන්න එපා
            const isToolCmd = text.toLowerCase().startsWith('.short') || 
                              text.toLowerCase().startsWith('.trt');

            if (isToolCmd) {

                // ------------------------------------------------------------
                // 🌍 1. TRANSLATE (.trt)
                // ------------------------------------------------------------
                if (text.toLowerCase().startsWith('.trt')) {
                    try {
                        let args = text.split(' ');
                        let lang = args[1]; 
                        let textToTrt = args.slice(2).join(' ');

                        // Reply එකක් නම් ඒ මැසේජ් එක ගන්නවා
                        if (!textToTrt && msg.message.extendedTextMessage?.contextInfo?.quotedMessage) {
                            textToTrt = msg.message.extendedTextMessage.contextInfo.quotedMessage.conversation || 
                                        msg.message.extendedTextMessage.contextInfo.quotedMessage.extendedTextMessage?.text;
                        }

                        if (!textToTrt) return await sock.sendMessage(from, { text: "⚠︎ Usage: .trt si <text>" });

                        // Google Translate API (Always Works)
                        const trtUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${lang || 'si'}&dt=t&q=${encodeURIComponent(textToTrt)}`;
                        const { data } = await axios.get(trtUrl);
                        await sock.sendMessage(from, { text: `🌍 *TRANSLATION*\n\n🔤 Original: ${textToTrt}\n🔠 Result: ${data[0][0][0]}` }, { quoted: msg });

                    } catch (e) {
                        await sock.sendMessage(from, { text: "❌ Translate Error. Try code: si, en, ta" });
                    }
                }

                // ------------------------------------------------------------
                // 🔗 2. LINK SHORTENER (.short) - 3 BACKUP SERVERS
                // ------------------------------------------------------------
                if (text.toLowerCase().startsWith('.short')) {
                    try {
                        const url = text.split(' ')[1] || (msg.message.extendedTextMessage?.contextInfo?.quotedMessage?.conversation);
                        if (!url) return await sock.sendMessage(from, { text: "⚠︎ Give a link!" });

                        // 🔥 3 BACKUP SERVERS (එකක් බැරි වුනොත් අනිත් එකෙන් වැඩ)
                        const shorteners = [
                            async () => (await axios.get(`https://is.gd/create.php?format=simple&url=${encodeURIComponent(url)}`)).data,
                            async () => (await axios.get(`https://tinyurl.com/api-create.php?url=${encodeURIComponent(url)}`)).data,
                            async () => (await axios.get(`https://clck.ru/--?url=${encodeURIComponent(url)}`)).data
                        ];

                        let shortUrl = null;
                        for (let api of shorteners) {
                            try { shortUrl = await api(); if(shortUrl) break; } catch(e) {}
                        }

                        if (shortUrl) await sock.sendMessage(from, { text: `🔗 *Short Link:* ${shortUrl}` }, { quoted: msg });
                        else await sock.sendMessage(from, { text: "❌ All Shortener Servers Busy!" });

                    } catch (e) { await sock.sendMessage(from, { text: "❌ Error: Invalid URL." }); }
                }

                return; // 🛑 Stop FB/TikTok Downloaders from running
            }
            
            // ====================================================
            // 🔄 REPLY HANDLER (SONG / VIDEO) - FIXED ✅
            // ====================================================
            const cleanText = text.toLowerCase().trim();
            const isReplyCmd = (cleanText === 'song' || cleanText === 'video');

            if (isReplyCmd && msg.message.extendedTextMessage?.contextInfo?.quotedMessage) {
                
                const quotedMsg = msg.message.extendedTextMessage.contextInfo.quotedMessage;
                const quotedText = quotedMsg.conversation || quotedMsg.extendedTextMessage?.text || "";
                
                const urlMatch = quotedText.match(/(https?:\/\/[^\s]+)/);
                
                if (urlMatch) {
                    // 🔥 FIX: ලින්ක් එක අන්තිමට තියෙන _ හෝ * වගේ Markdown කෑලි අයින් කරනවා
                    let extractedUrl = urlMatch[0].replace(/[_\*]$/, ""); 
                    
                    console.log(`🔗 Extracted Clean URL: ${extractedUrl}`);
                    
                    if (cleanText === 'song') {
                        return await mediaBot.handleSong(silentSock, from, `.ss ${extractedUrl}`);
                    } 
                    else if (cleanText === 'video') {
                        return await mediaBot.handleVideo(silentSock, from, `.sv ${extractedUrl}`, isVip);
                    }
                }
            }
            // ====================================================
            // 🎬 1. MOVIE DOWNLOADER
            // ====================================================
            const isMovieCmd = text.toLowerCase().startsWith('.movie');
            const isNumReply = text.match(/^\d+$/) && msg.message.extendedTextMessage?.contextInfo?.quotedMessage;

            if (isMovieCmd || isNumReply) {
                 if (SETTINGS.movie) {
                     await movieBot.handleMovie(silentSock, from, text, senderNum); 
                     if (isMovieCmd) return; 
                 } else {
                     if (isMovieCmd) return sock.sendMessage(from, { text: "⚠︎ *Feature Disabled:* Movie Downloading is OFF." });
                 }
            }

            // ====================================================
            // 🖼️ 2. STICKER (Works Everywhere)
            // ====================================================
            const isSticker = text.toLowerCase().startsWith('.sticker') || (msg.message.imageMessage && text.toLowerCase().includes('sticker'));
            
            if (isSticker) { 
                if (SETTINGS.sticker) {
                    return await stickerBot.handleSticker(silentSock, msg, from, senderNum);
                } else {
                    return await sock.sendMessage(from, { text: "⚠︎ *Feature Disabled:* Sticker feature is OFF." });
                }
            }

            // ====================================================
            // 🎬 3. VIDEO LOGIC (.sv) - (Works Everywhere)
            // ====================================================
            const isVideoRequest = /^\.?\s*sv\b/i.test(text);

            if (isVideoRequest) {
                if (SETTINGS.media && SETTINGS.video) {
                    // 🔥 CHECK LIMIT (Optional: ඔයාට ඕනෙනම් මේ ටික මකලා දාන්න)
                    if (!isVip && !isOwner) {
                        const todayUsage = VIDEO_USAGE[senderNum] || 0;
                        if (todayUsage >= 5) {
                            return await sock.sendMessage(from, { 
                                text: `⛔ *Daily Limit Exceeded*\n\nඔබ අද දිනට අදාළ වීඩියෝ 5 ලබාගෙන ඇත. (VIP අයට Limit නැත).` 
                            });
                        }
                        VIDEO_USAGE[senderNum] = todayUsage + 1;
                        saveUsage();
                    }
                    return await mediaBot.handleVideo(silentSock, from, text, isVip);
                } else {
                    return await sock.sendMessage(from, { text: "⚠︎ *Feature Disabled:* Video downloading is OFF." });
                }
            }

            // ====================================================
            // 🎵 4. SONG, WEATHER & LINKS (Now Works Everywhere!)
            // ====================================================
            // කලින් තිබුණ "if (!from.endsWith('@g.us'))" කෑල්ල අයින් කළා ✅
            
            const isSongRequest = /^\.?\s*ss\b/i.test(text);
            const isWeatherRequest = /^\.?\s*weather\b/i.test(text);
            
            const isTiktokLink = text.includes('tiktok.com');
            const isFbLink = text.includes('facebook.com') || text.includes('fb.watch');
            const isSpotifyLink = text.includes('http') && text.includes('spotify');
            const isYtLink = text.includes('youtube.com') || text.includes('youtu.be');
            // ✅ SONG LOGIC (.ss)
            if (isSongRequest) {
                if (SETTINGS.media && SETTINGS.song) {
                    return await mediaBot.handleSong(silentSock, from, text);
                } else {
                    return await sock.sendMessage(from, { text: "⚠︎ *Feature Disabled:* Song downloading is OFF." });
                }
            }

            // ✅ WEATHER LOGIC
            if (isWeatherRequest) {
                if (SETTINGS.weather) {
                    return await mediaBot.handleWeather(silentSock, from, text);
                } else {
                    return await sock.sendMessage(from, { text: "⚠︎ *Feature Disabled:* Weather feature is OFF." });
                }
            }
            
            // ✅ AUTO LINK - TIKTOK
            if (isTiktokLink) {
                if (SETTINGS.media && SETTINGS.tiktok) {
                    return await mediaBot.downloadTikTok(text, silentSock, from);
                } else {
                    return await sock.sendMessage(from, { text: "⚠︎ *Feature Disabled:* TikTok downloading is OFF." });
                }
            }

            // ✅ AUTO LINK - FACEBOOK
            if (isFbLink) {
                if (SETTINGS.media && SETTINGS.fb) {
                    return await mediaBot.downloadFB(text, silentSock, from);
                } else {
                    return await sock.sendMessage(from, { text: "⚠︎ *Feature Disabled:* Facebook downloading is OFF." });
                }
            }

            // ✅ AUTO LINK - SPOTIFY
            if (isSpotifyLink) {
                if (SETTINGS.media && SETTINGS.spotify) {
                    return await mediaBot.downloadSpotify(text, silentSock, from);
                } else {
                    return await sock.sendMessage(from, { text: "⚠︎ *Feature Disabled:* Spotify downloading is OFF." });
                }
            }

            // ✅ AUTO LINK - YOUTUBE (ASK MODE 🎥)
            if (isYtLink) {
                // Link එක මැසේජ් එකේම තියෙන්න ඕනේ (Reply කරාම අල්ලගන්න)
                const hiddenLink = text.trim(); 
                
                return await sock.sendMessage(from, { 
                    text: `> 🎥︎ *YouTube Detected!*\n>\n> 👇 *Reply with a format:*\n>\n> 🎵︎ *SONG* - For Audio\n> 🎬︎ *VIDEO* - For Video\n>\n> 🔗︎ _Link: ${hiddenLink}_`,
                    contextInfo: {
                        externalAdReply: {
                            title: "Select Format",
                            body: "Audio or Video?",
                            thumbnail: { url: "https://i.imgur.com/4LXSJ8h.png" },
                            sourceUrl: hiddenLink,
                            mediaType: 1,
                            renderLargerThumbnail: true
                        }
                    }
                }, { quoted: msg });
            }
        };

            
        

    
    
       // මේ විධානයන් තියෙනවා නම් විතරක් පෝලිමට (Queue) දාන්න
const heavyCommands = [
            // 1. Media Downloaders (Downloads & Uploads)
            '.img',
            '.movie', 
            '.sticker', 
            '.sv', 
            '.ss', 
            '.weather', 
            'tiktok', 
            'facebook', 
            'fb.watch', 
            'spotify', 
            'youtube', 
            'youtu.be',

            // 2. Audio Filters (FFmpeg - High CPU Usage) 🎧
            '.bass',
            '.blown',
            '.deep',
            '.nightcore',
            '.slow',
            '.reverse',
            '.robot',

            // 3. Generators & Tools (API Calls) 🛠️
            '.qr',
            '.tts',
            '.logo',
            '.lyrics',
            '.trt',       // Translate
            '.short'      // Link Shortener
        ];
const isHeavyTask = heavyCommands.some(cmd => text.toLowerCase().includes(cmd));

if (isHeavyTask) {
    // බර වැඩක් නම් පෝලිමට දාන්න
    addToQueue(sock, from, isVip, queueTask);
} else {
    // පොඩි වැඩක් නම් කෙලින්ම Run කරන්න (පෝලිම් ඕනේ නෑ)
    queueTask(); 
}

        } catch (err) {
            // ✅ අර උඩින් මකපු catch එක අපි අන්තිමට දැම්මා
            console.log('MESSAGE HANDLER ERROR:', err.message);
        }
    });


    // ============================================================
    // 🗑️ DELETE DETECTOR (FIXED: Send to Phone Number)
    // ============================================================
    sock.ev.on('messages.update', async (updates) => {
        for (const u of updates) {
            // මැසේජ් එක මැකුවා නම් (REVOKE)
            if (u.update.message === null) { 
                const msgId = u.key.id;
                const data = global.MESSAGE_STORE[msgId];
                
                // අපි ගාව ඒ ෆොටෝ එක Save වෙලා තියෙනවා නම්
                if (data && require('fs').existsSync(data.path)) {
                    
                    // 🔥 මෙන්න විසඳුම: කෙලින්ම Phone Number එකට යවනවා
                    const jid1 = cleanNum(CONFIG.OWNER_NUMBER) + "@s.whatsapp.net";
                    const jid2 = cleanNum(CONFIG.OWNER_PHONE) + "@s.whatsapp.net";
                    
                    const captionText = `🗑️ *DELETED MEDIA DETECTED*\n\n👤 Sender: ${data.sender}\n📂 Type: ${data.type}`;

                    try {
                        // 1. පළමු අංකයට යවනවා
                        await sock.sendMessage(jid1, {
                            [data.type]: require('fs').readFileSync(data.path),
                            caption: captionText
                        });

                        // 2. දෙවෙනි අංකය වෙනස් නම්, ඒකටත් යවනවා (Sure වෙන්න)
                        if (jid1 !== jid2) {
                            await sock.sendMessage(jid2, {
                                [data.type]: require('fs').readFileSync(data.path),
                                caption: captionText
                            });
                        }
                        
                        console.log(`✅ Anti-Delete Sent to Owner!`);

                    } catch (e) {
                        console.log("❌ Anti-Delete Send Error:", e.message);
                    }
                }
            }
        }
    });
}

// 🧹 AUTO CLEANUP (Optimized & Safe)
    setInterval(() => {
        const now = Date.now();
        // 🔥 මෙන්න මේක විනාඩි 3ක් (හෝ 5ක්) කරන්න. 
        // 1 දැම්මොත් ඔයා කිව්වා වගේ ලොකු ෆයිල් බාගෙට මැකෙයි.
        const LIFETIME = 5 * 60 * 1000; 

        for (const id in global.MESSAGE_STORE) {
            if (now - global.MESSAGE_STORE[id].time > LIFETIME) {
                const filePath = global.MESSAGE_STORE[id].path;
                
                // ෆයිල් එක Disk එකෙන් මකනවා
                if (fs.existsSync(filePath)) {
                    try {
                        fs.unlinkSync(filePath);
                    } catch (e) {
                        console.log("Cleanup Error (File might be in use):", e.message);
                    }
                }
                
                // RAM එකෙන් මකනවා
                delete global.MESSAGE_STORE[id];
            }
        }
    }, 1 * 60 * 1000); // හැම විනාඩියකට සැරයක්ම Check කරනවා (මේක වෙනස් කරන්න එපා)
// ============================================================
// ⏰ SCHEDULED TASKS
// ============================================================
cron.schedule('0 * * * *', () => { 
    if(sock) healthCheck.checkServers(sock); 
}, { scheduled: true, timezone: "Asia/Colombo" });

cron.schedule('0 6 * * *', () => {
    sendAdminCode();
}, { scheduled: true, timezone: "Asia/Colombo" });

// ============================================================
            // ⏰ ULTIMATE TIMER LOOP (Runs every 60 seconds automatically)
            // ============================================================
            setInterval(async () => {
                try {
                    console.log("⏰ [SYSTEM] Checking Auto-Timer for all groups...");
                    
                    // 1. ශ්‍රී ලංකා වෙලාව ගන්න
                    const now = new Date().toLocaleTimeString('en-US', { 
                        timeZone: 'Asia/Colombo', hour12: false, hour: '2-digit', minute: '2-digit' 
                    });

                    // 2. ඔයාගේ Database එකෙන් ගෲප්ස් ගන්න
                    const GroupDB = mongoose.models.GroupDB; 
                    if (!GroupDB) return;

                    const allGroups = await GroupDB.find({});

                    // 3. හැම ගෲප් එකක්ම චෙක් කරනවා
                    for (const group of allGroups) {
                        const settings = group.settings;
                        if (!settings || !settings.auto_timer) continue; // ටයිමර් නැත්නම් අතාරිනවා

                        const start = settings.timer_start;
                        const end = settings.timer_end;
                        const jid = group._id;

                        // වෙලාව හදන්න Logic එක
                        let shouldBeOpen = false;
                        if (start < end) {
                            if (now >= start && now < end) shouldBeOpen = true; 
                        } else {
                            if (now >= start || now < end) shouldBeOpen = true; 
                        }

                        // ක්‍රියාත්මක කිරීම (Force Update)
                        try {
                            // ගෲප් එකේ වත්මන් තත්වය ගන්නවා
                            const meta = await sock.groupMetadata(jid);
                            const isLocked = meta.announce;

                            if (shouldBeOpen && isLocked) {
                                // Unlock විය යුතුයි
                                console.log(`🔓 Unlocking Group: ${jid}`);
                                await sock.groupSettingUpdate(jid, 'not_announcement');
                                await sock.sendMessage(jid, { text: "🔓︎" });
                            } 
                            else if (!shouldBeOpen && !isLocked) {
                                // Lock විය යුතුයි
                                console.log(`🔒 Locking Group: ${jid}`);
                                await sock.groupSettingUpdate(jid, 'announcement');
                                await sock.sendMessage(jid, { text: "🔒︎" });
                            }
                        } catch (err) {
                            // බොට් ඇඩ්මින් නැත්නම් හෝ ගෲප් එක අයින් වෙලා නම් එරර් එයි. ගණන් ගන්න එපා.
                            // console.log(`Skipping ${jid}: ${err.message}`);
                        }
                    }
                } catch (e) {
                    console.log("Timer Loop Error:", e);
                }
            }, 60 * 1000); // 1000ms * 60 = තත්පර 60 කට වරක් දුවනවා

// 🔥 VIDEO LIMIT RESET (AT 11 PM / 23:00)
cron.schedule('0 23 * * *', () => { 
    VIDEO_USAGE = {}; 
    saveUsage();
    Logger.log("♻️ Daily Video Usage Reset (11 PM)");
}, { scheduled: true, timezone: "Asia/Colombo" });

// ============================================================
    // 📰 AUTO NEWS LOOP (TITLE BASED + TERMINAL LOGS)
    // ============================================================
    
    let lastNewsTitle = null; 

    console.log("📰 Auto News Service Loop Started (Title Mode)...");

    // මුලින්ම පටන් ගන්නකොට තියෙන එක සෙට් කරගන්නවා
    fetchLatestNews().then(initialNews => {
        if (initialNews) {
            lastNewsTitle = initialNews.titleSi;
            console.log(`✅ Initial News Set: "${lastNewsTitle}"`);
        }
    });

    // විනාඩියෙන් විනාඩිය දුවන Loop එක
    setInterval(async () => {
        try {
            // 1. චෙක් කරන බව ටර්මිනල් එකට කියනවා
            console.log("⏳ [NEWS] Checking for latest news...");

            const news = await fetchLatestNews();
            
            // 2. මොකක් හරි නිවුස් එකක් හම්බුණාද බලනවා
            if (news && news.titleSi) {
                console.log(`🔎 Found Title: "${news.titleSi}"`); // මේක තමයි ඔයා ඉල්ලපු ලොග් එක
                
                // 3. අලුත්ද කියලා බලනවා
                if (news.titleSi !== lastNewsTitle) {
                    console.log("🔥 NEW NEWS DETECTED! Starting Broadcast...");
                    
                    lastNewsTitle = news.titleSi; // Update Memory

                    //const fullDesc = await getFullNewsDetails(news.share_url);
                    //const message = createNewsMessage(news, fullDesc);
                    
                    const message = createNewsMessage(news, null);
                    const groups = await NewsGroup.find({ enabled: true });

                    if (groups.length > 0) {
                        console.log(`📤 Broadcasting to ${groups.length} groups...`);
                        
                        for (const group of groups) {
                            try {
                                await sock.sendMessage(group.groupId, message, { skipContext: true });
                                await new Promise(r => setTimeout(r, 2500)); 
                            } catch (e) {
                                console.log(`❌ Fail: ${group.groupId}`);
                            }
                        }
                        console.log("✅ Broadcast Complete.");
                    } else {
                        console.log("⚠️ News found, but no active groups.");
                    }
                } else {
                    console.log("💤 Same old news. No action taken.");
                }
            } else {
                console.log("⚠️ API returned no news data.");
            }

        } catch (err) {
            console.error("❌ Auto News Loop Error:", err.message);
        }
    }, 60000); // 60s Loop

// ============================================================
// 📅 DAILY LICENSE CHECK (TWICE A DAY - 6 AM & 6 PM)
// ============================================================
cron.schedule('0 6,18 * * *', async () => { 
    console.log("⏰ Scheduled License Check Started...");
    
    // බොට් Connect වෙලා ඉන්නවනම් විතරක් චෙක් කරන්න
    if(sock) {
        // 👇 GLOBAL_SAVE_CREDS මෙතනට පාස් කරනවා
        await checkLicense(sock, GLOBAL_SAVE_CREDS);
    }
}, { scheduled: true, timezone: "Asia/Colombo" });

// ============================================================
// 📥 GITHUB STANDARD MEDIA DOWNLOADER (BUFFER METHOD)
// ============================================================
async function downloadMediaMessage(mediaMsg, type) {
    try {
        const stream = await downloadContentFromMessage(mediaMsg, type);
        let buffer = Buffer.from([]);
        for await (const chunk of stream) {
            buffer = Buffer.concat([buffer, chunk]);
        }
        return buffer;
    } catch (err) {
        console.error("❌ Media Download Failed:", err);
        return null;
    }
}

startBot();

// --- KOYEB SERVER ---
const http = require('http');
const port = process.env.PORT || 8000;

const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('Agent Z Bot is Running! 🚀\n');
});

server.listen(port, () => {
    console.log(`Server running on port ${port}`);
});

// --------------------




















