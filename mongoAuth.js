const { 
    makeWASocket, 
    useMultiFileAuthState, 
    DisconnectReason, 
    downloadContentFromMessage,
    fetchLatestBaileysVersion
} = require('@whiskeysockets/baileys');
const pino = require('pino');
const fs = require('fs');
const mongoose = require('mongoose'); 
const { useMongoDBAuthState } = require('./mongoAuth'); 
const cron = require('node-cron');
const path = require('path'); 

// ============================================================
// 💾 MONGODB SCHEMAS
// ============================================================
// Lock Schema (සරලව)
const InstanceLock = mongoose.models.InstanceLock || mongoose.model('InstanceLock', new mongoose.Schema({ _id: String, active: Boolean }));

// Global Data Schema
const globalDataSchema = new mongoose.Schema({
    _id: String,
    bannedUsers: Object,
    badWords: Array,
    settings: Object,
    videoUsage: Object
});
const GlobalData = mongoose.models.GlobalData || mongoose.model('GlobalData', globalDataSchema);

// ============================================================
// 📂 IMPORTS
// ============================================================
const CONFIG = require('./config');
const mediaBot = require('./media_logic');
const healthCheck = require('./health_check');
const groupBot = require('./group_logic');
const stickerBot = require('./sticker_logic');
const Logger = require('./logger');
const movieBot = require('./movie_logic');

// ============================================================
// 🔥 ANTI-CRASH
// ============================================================
process.on('uncaughtException', (err) => {
    console.error('❌ Critical Error:', err.message);
});
process.on('unhandledRejection', (err) => {
    console.error('❌ Promise Rejection:', err.message);
});

// ============================================================
// 💾 VARIABLES
// ============================================================
let sock;  
let BANNED_USERS = {}; 
let BAD_WORDS = [];    
let VIDEO_USAGE = {}; 
let SETTINGS = { 
    system: true,  
    public_mode: true,
    birthday: true, 
    anticall: true,
    autostatus: true,
    autoreact: true,
    react: true,
    auto_emoji: '💚',
    media: true, movie: true, song: true, video: true, tiktok: true,
    fb: true, spotify: true, weather: true, sticker: true,
    g_welcome: true, g_games: true, g_rank: true, g_extras: true, g_playlist: true,
    master_code: "sha2008@" 
};

let PROCESSED_MSGS = new Set(); 
global.MESSAGE_STORE = {};
let dynamicSecretCode = "WAITING";
let MESSAGE_QUEUE = [];
let ACTIVE_PROCESSES = 0;
const MAX_CONCURRENT = 2; 

// ============================================================
// 📂 INIT
// ============================================================
const initDirectories = () => {
    const dirs = [ './database', CONFIG.FILES.mediaCacheDir, CONFIG.FILES.songCacheDir, CONFIG.FILES.videoCacheDir, CONFIG.FILES.stickerCacheDir, CONFIG.FILES.groupsDir ];
    dirs.forEach(dir => { if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true }); });
};
initDirectories();

// DB SYNC FUNCTION
const syncDb = async () => {
    try {
        await GlobalData.findByIdAndUpdate("bot_master_data", {
            bannedUsers: BANNED_USERS, badWords: BAD_WORDS, settings: SETTINGS, videoUsage: VIDEO_USAGE
        }, { upsert: true });
    } catch (e) { }
};
const saveBanned = () => syncDb();
const saveSettings = () => syncDb();
const saveUsage = () => syncDb();

// HELPERS
const cleanNum = (num) => num ? num.toString().replace(/\D/g, "") : "";
const formatJid = (num) => num ? (cleanNum(num) + "@s.whatsapp.net") : null;

const sendAdminCode = async () => {
    if (!sock) return;
    dynamicSecretCode = Math.random().toString(36).slice(-6).toUpperCase();
    console.log(`🔐 ADMIN CODE: ${dynamicSecretCode}`);
    const ownerJid = formatJid(CONFIG.OWNER_PHONE); 
    if (ownerJid) await sock.sendMessage(ownerJid, { text: `🔐 LOGIN CODE: ${dynamicSecretCode}` });
};

// QUEUE
async function processQueue() {
    while (MESSAGE_QUEUE.length > 0 && ACTIVE_PROCESSES < MAX_CONCURRENT) {
        const task = MESSAGE_QUEUE.shift();
        ACTIVE_PROCESSES++;
        try { await task.run(); } catch (e) { console.error("Queue Error:", e.message); } finally { ACTIVE_PROCESSES--; }
    }
}
function addToQueue(sock, from, isPriority, taskFunction) {
    const task = { run: taskFunction };
    isPriority ? MESSAGE_QUEUE.unshift(task) : MESSAGE_QUEUE.push(task);
    processQueue();
}

// MEDIA DOWNLOADER
async function saveMediaToDisk(mediaMsg, type) {
    try {
        const stream = await downloadContentFromMessage(mediaMsg, type);
        const ext = type === 'image' ? 'jpg' : type === 'video' ? 'mp4' : type === 'audio' ? 'mp3' : 'webp';
        const filePath = path.join(CONFIG.FILES.mediaCacheDir, `${Date.now()}_${Math.random().toString(36).substring(7)}.${ext}`);
        const writeStream = fs.createWriteStream(filePath);
        await new Promise((resolve, reject) => {
            stream.pipe(writeStream);
            stream.on('end', resolve);
            stream.on('error', reject);
        });
        return filePath;
    } catch (e) { return null; }
}

async function downloadMediaMessage(mediaMsg, type) {
    try {
        const stream = await downloadContentFromMessage(mediaMsg, type);
        let buffer = Buffer.from([]);
        for await (const chunk of stream) buffer = Buffer.concat([buffer, chunk]);
        return buffer;
    } catch (err) { return null; }
}

// ============================================================
// 🤖 MAIN BOT
// ============================================================
async function startBot() {
    // 1. DB CONNECT
    if (mongoose.connection.readyState !== 1 && CONFIG.MONGO_URL) {
        try { await mongoose.connect(CONFIG.MONGO_URL); console.log("🛢️ DB Connected!"); } 
        catch (err) { console.error("❌ DB Fail:", err); return; }
    }

    // 🔥 FIX: Waiting 100s REMOVED!
    // කෙලින්ම Lock එක අලුත් කරලා පටන් ගන්නවා.
    await InstanceLock.findByIdAndUpdate("main_bot_lock", { active: true }, { upsert: true });

    // LOAD DATA
    const dbData = await GlobalData.findById("bot_master_data");
    if (dbData) {
        BANNED_USERS = dbData.bannedUsers || {};
        BAD_WORDS = dbData.badWords || [];
        SETTINGS = { ...SETTINGS, ...dbData.settings }; 
        VIDEO_USAGE = dbData.videoUsage || {};
    }

    // AUTH
    const sessionName = process.env.SESSION_ID || 'job_bot_session_v47';
    const { state, saveCreds, saveSessionToDB, clearSession } = await useMongoDBAuthState(sessionName);
    
    // Auto Save (Every 1 min)
    const saveInterval = setInterval(saveSessionToDB, 60 * 1000);

    console.log("🔄 Connecting to WhatsApp...");
    const { version } = await fetchLatestBaileysVersion();

    sock = makeWASocket({
        version,
        auth: state,
        logger: pino({ level: 'silent' }),
        // 🔥 FIX: Ubuntu දැම්මාම Error 401 එන එක අඩුයි (Koyeb Linux නිසා)
        browser: ["Ubuntu", "Chrome", "20.0.04"], 
        printQRInTerminal: false,
        markOnlineOnConnect: true, 
        generateHighQualityLinkPreview: true,
        connectTimeoutMs: 60000,
        retryRequestDelayMs: 5000
    });

    // 🔴 PAIRING CODE
    if (!sock.authState.creds.registered) {
        const phoneNumber = CONFIG.PAIRING_NUMBER;
        if (phoneNumber) {
            console.log(`⏳ Waiting for Code: ${phoneNumber}`);
            setTimeout(async () => {
                try {
                    let code = await sock.requestPairingCode(phoneNumber);
                    code = code?.match(/.{1,4}/g)?.join("-") || code;
                    console.log(`\n🔐 PAIRING CODE:  ${code}\n`);
                } catch (err) { console.log("❌ Pairing Failed:", err.message); }
            }, 5000);
        }
    }

    // PROXY
    const silentSock = new Proxy(sock, {
        get: (t, p) => (p === 'sendPresenceUpdate' || p === 'readMessages') ? async () => {} : t[p]
    });

    // Message Hook
    const originalSendMessage = sock.sendMessage;
    sock.sendMessage = async (jid, content, options) => {
        const isClean = content.audio || content.sticker || content.document;
        if (content && !isClean) {
            content.contextInfo = { ...(content.contextInfo || {}), forwardingScore: 999, isForwarded: true, forwardedNewsletterMessageInfo: { newsletterJid: "120363422264327650@newsletter", newsletterName: "Sh4lu_z MD", serverMessageId: 143 }};
        }
        return await originalSendMessage.call(sock, jid, content, options);
    };

    sock.ev.on('creds.update', saveCreds);

    // 🔥 CONNECTION LOGIC (FIXED)
    sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect } = update;
        
        if(connection === 'close') {
            clearInterval(saveInterval);
            await InstanceLock.findByIdAndUpdate("main_bot_lock", { active: false });

            const reason = lastDisconnect?.error?.output?.statusCode;
            console.log("❌ Closed. Reason:", reason);
            
            // 🔥 Pairing වෙද්දී එන 401/515 Errors වලට Session මකන්නේ නෑ.
            // කෙලින්ම Reconnect වෙනවා. (Loop Fix)
            const isRegistered = sock?.authState?.creds?.registered;

            if (!isRegistered) {
                console.log("⚠️ Pairing Mode: Reconnecting instantly...");
                setTimeout(startBot, 2000);
            } 
            // Register වුනාට පස්සේ 401 ආවොත් විතරක් පරිස්සම් වෙනවා
            else if (reason === DisconnectReason.loggedOut || reason === 401) {
                console.log("⚠️ Logged Out! Clearing Session...");
                await clearSession(); 
                process.exit(0);
            } 
            else {
                console.log("⚠️ Reconnecting...");
                setTimeout(startBot, 3000);
            }
        
        } else if (connection === 'open') {
            console.log('✅ Connected!');
            await saveSessionToDB(); // වැදගත්ම දේ: Connect වුන ගමන් Save කරනවා
            sendAdminCode();
            healthCheck.checkServers(sock);
        }
    });

    // ... (Message Handlers & Other Events) ...
    sock.ev.on('messages.upsert', async (m) => {
        try {
            const msg = m.messages?.[0];
            if (!msg || !msg.message) return;
            // Time check
            if ((Date.now() - new Date(msg.messageTimestamp * 1000).getTime()) > 120000) return;

            const text = msg.message.conversation || msg.message.extendedTextMessage?.text || msg.message.imageMessage?.caption || '';
            if (msg.key.fromMe && !text.startsWith('.')) return;
            
            const from = msg.key.remoteJid;
            if (from.includes('@newsletter')) return;

            const senderNum = cleanNum(msg.key.participant || from);
            const isOwner = [cleanNum(CONFIG.OWNER_NUMBER), cleanNum(CONFIG.OWNER_PHONE)].includes(senderNum);
            
            // Log
            if (!text.includes("🔐")) Logger.log(`📩 ${senderNum}: ${text.substring(0,20)}`);

            // Commands... (ඔයාගේ පරණ කෝඩ් එකේ තිබ්බ commands ටික මෙතනට එයි)
            // ... (Simple Command Handler) ...
            if (text.startsWith('.menu')) {
               return await sock.sendMessage(from, { image: { url: CONFIG.MENU_IMAGE }, caption: CONFIG.CUSTOM_MENU.dashboard.replace('{{BOT_NAME}}', CONFIG.BOT_NAME) });
            }
            
            // Media & Group Logic Calls
            const isMedia = !!(msg.message.imageMessage || msg.message.videoMessage);
            if (from.endsWith('@g.us')) await groupBot.handleGroupLogic(silentSock, msg, text, msg.key.participant, from, isOwner);
            
            // Queue
            if(text.startsWith('.') || isMedia) {
                // Queue logic here (Simplified for safety)
                if (SETTINGS.media && text.includes('tiktok')) await mediaBot.downloadTikTok(text, silentSock, from);
                // ... Add other handlers
            }

        } catch (e) { console.log('Msg Error:', e.message); }
    });
}

// 🛑 SAFE SHUTDOWN
const saveAndExit = async () => {
    console.log("🛑 STOPPING...");
    try {
        if (sock) sock.end(undefined);
        await new Promise(r => setTimeout(r, 1000));
        if (sock && sock.authState) await sock.authState.saveCreds();
        if (mongoose.connection.readyState === 1) await mongoose.disconnect();
    } catch (e) {}
    process.exit(0);
};
process.on('SIGINT', saveAndExit);
process.on('SIGTERM', saveAndExit);

startBot();

// SERVER
const http = require('http');
const server = http.createServer((req, res) => { res.writeHead(200); res.end('Bot Running 🚀'); });
server.listen(process.env.PORT || 8000);
