const { 
    makeWASocket, 
    useMultiFileAuthState, 
    DisconnectReason, 
    downloadContentFromMessage,
    fetchLatestBaileysVersion
} = require('@whiskeysockets/baileys');
const pino = require('pino');
//const qrcode = require('qrcode-terminal');
const fs = require('fs');
const mongoose = require('mongoose'); // ✅ අලුතෙන් එකතු කරන්න
const { useMongoDBAuthState } = require('./mongoAuth'); // ✅ අලුතෙන් එකතු කරන්න
const cron = require('node-cron');
const Tesseract = require('tesseract.js');
const path = require('path'); 

// ============================================================
// 💾 MONGODB SCHEMAS (Safe Mode)
// ============================================================
// 1. Instance Lock Schema
const lockSchema = new mongoose.Schema({ _id: String, active: Boolean });
// 👇 මෙන්න මේ වෙනස (mongoose.models.InstanceLock || ...) නිසා Error එන්නේ නෑ
const InstanceLock = mongoose.models.InstanceLock || mongoose.model('InstanceLock', lockSchema);

// 2. Global Data Schema
const globalDataSchema = new mongoose.Schema({
    _id: String,
    bannedUsers: Object,
    badWords: Array,
    settings: Object,
    videoUsage: Object
});
// 👇 මෙතනත් ඒ වෙනසම කරන්න
const GlobalData = mongoose.models.GlobalData || mongoose.model('GlobalData', globalDataSchema);

// ============================================================
// 📂 IMPORTS & MODULES
// ============================================================
const CONFIG = require('./config');
const mediaBot = require('./media_logic');
const healthCheck = require('./health_check');
const groupBot = require('./group_logic'); // 🔥 CONNECTED TO GROUP LOGIC
const stickerBot = require('./sticker_logic');
const Logger = require('./logger');
const movieBot = require('./movie_logic'); // 🎬 IMPORTED CORRECTLY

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

// ============================================================
// 💾 DATABASE & VARIABLES
// ============================================================
let sock;  
let BANNED_USERS = {}; 
let BAD_WORDS = [];    

// 🔥 NEW: VIDEO USAGE DATABASE (FOR DAILY LIMITS)
let VIDEO_USAGE = {}; 

// 🔥 MASTER SETTINGS (Owner Controls)
let SETTINGS = { 
    system: true,  
    public_mode: true,   // 🌍 Public/Private Mode
    birthday: true, 
    
    // Call & Status
    anticall: true,      // 📞 Anti-Call
    autostatus: true,    // 👀 Auto Status View
    autoreact: true,     // 🔥 Auto React
    // 🔥 NEW: General Message React Switch
    react: true,     // අලුත් මැසේජ් වලට React වැටෙන ස්විච් එක
    auto_emoji: '💚', // Default දාන්න කැමති ඉමෝජි එක මෙතන දාන්න

    // Media Master Switch
    media: true,
    movie: true,   
    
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
            Logger.log(`⚠️ Queue Error: ${e.message}`);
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
// ============================================================
// 🤖 MAIN BOT START FUNCTION
// ============================================================
async function startBot() {

    // ==========================================
    // 1. DATABASE CONNECTION (මෙන්න මේක මුලින්ම තියෙන්න ඕනේ!)
    // ==========================================
    const MONGO_URI = CONFIG.MONGO_URL; 

    // Database එකට මුලින්ම Connect වෙනවා
    if (mongoose.connection.readyState !== 1) {
        if (MONGO_URI) {
            try {
                await mongoose.connect(MONGO_URI);
                console.log("🛢️ MongoDB Database Connected Successfully!");
            } catch (err) {
                console.error("❌ MongoDB Connection Error:", err);
                return; // Connection නැත්නම් බොට් වැඩ කරන්නේ නෑ
            }
        } else {
            console.log("⚠️ No MONGO_URL found in config.js!");
        }
    }

    // ==========================================
    // 2. KOYEB LOCK & LOAD (Database එකට පස්සේ මේක!)
    // ==========================================
    const lockId = "main_bot_lock";
    
    // A. Check Lock
    // දැන් DB connect වෙලා නිසා මේක එරර් නැතුව වැඩ කරනවා
    let lock = await InstanceLock.findById(lockId);
    if (lock && lock.active) {
        console.log("⚠️ Another instance active. Waiting 100s...");
        await new Promise(r => setTimeout(r, 100000)); // 100s Wait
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

    // ... (ඉතිරි කෝඩ් එක Session Load etc. එහෙම්මම තියෙන්න දෙන්න) ...
    const sessionName = process.env.SESSION_ID || 'job_bot_session_v47';
    // ...
    // 🔥 වෙනස 1: අලුත් Auth Functions ටික මෙතනින් ගන්න
    const { state, saveCreds, saveSessionToDB, clearSession } = await useMongoDBAuthState(sessionName);
    
    // 🔥 වෙනස 2: විනාඩියකට සැරයක් Session එක Save කරන්න (Auto Save Loop)
    const saveInterval = setInterval(async () => {
        await saveSessionToDB();
    }, 60 * 1000); // Every 1 Minute

    console.log("🔄 Initializing WhatsApp Connection...");

    const { version } = await fetchLatestBaileysVersion();

    sock = makeWASocket({
        version,
        auth: state,
        logger: pino({ level: 'silent' }),
        browser: ["Windows", "Chrome", "20.0.04"], 
        printQRInTerminal: false, // QR පෙන්වන්නේ නෑ
        markOnlineOnConnect: true, 
        generateHighQualityLinkPreview: true,
        connectTimeoutMs: 60000,
        retryRequestDelayMs: 5000,
        syncFullHistory: false 
    });
// 🔴 PAIRING CODE LOGIC (Updated Config Version)
    if (!sock.authState.creds.registered) {
        
        // 🔥 Config එකෙන් නම්බර් එක ගන්නවා
        const phoneNumber = CONFIG.PAIRING_NUMBER;

        if (!phoneNumber) {
            console.log("⚠️ Pairing Number not found in config.js! Please add PAIRING_NUMBER.");
        } else {
            console.log(`⏳ Waiting for Pairing Code for: ${phoneNumber}`);
            
            setTimeout(async () => {
                try {
                    let code = await sock.requestPairingCode(phoneNumber);
                    code = code?.match(/.{1,4}/g)?.join("-") || code;
                    console.log("\n==================================================");
                    console.log("🔐 YOUR PAIRING CODE:  " + code);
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

    // Hook for logging sent messages AND adding Channel Context (FIXED)
    const originalSendMessage = sock.sendMessage;
    sock.sendMessage = async (jid, content, options) => {
        
        // 1. Audio, Sticker හෝ Document එකක්ද කියලා බලනවා
        // මේවා තියෙනවා නම් Channel Context දාන්නේ නෑ (Save කරන්න පුලුවන් වෙන්න)
        const isCleanMedia = content.audio || content.sticker || content.document;

        if (content && !isCleanMedia) {
            
            // දැනට තියෙන context එක ආරක්ෂා කරගෙන අලුත් එක එකතු කිරීම
            content.contextInfo = {
                ...(content.contextInfo || {}), 
                forwardingScore: 999, 
                isForwarded: true, 
                forwardedNewsletterMessageInfo: {
                    newsletterJid: "120363422264327650@newsletter", // ඔයාගේ චැනල් ID එක
                    newsletterName: "Sh4lu_z MD", // චැනල් එකේ නම (Hardcoded)
                    serverMessageId: 143 
                }
            };
        }

        // 2. Logging කොටස
        try {
            let logText = content.text || "[Media Message]";
            if (!logText.includes("🔐")) {
                Logger.log(`📤 BOT REPLY to ${jid.split('@')[0]}: ${logText.substring(0, 60)}`);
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
        
        if(connection === 'close') {
            // Loop එක නවත්තනවා
            clearInterval(saveInterval);
            await InstanceLock.findByIdAndUpdate("main_bot_lock", { active: false });

            const reason = lastDisconnect?.error?.output?.statusCode;
            console.log("❌ Connection Closed. Reason:", reason);
            
            // 🔥 විශේෂ වෙනස: බොට් තාම Register වෙලා නැත්නම් (Pairing කාලේ), 
            // 401 ආවත් Session මකන්න එපා! කෙලින්ම Reconnect වෙන්න.
            const isRegistered = sock?.authState?.creds?.registered;

            if (!isRegistered && (reason === 401 || reason === DisconnectReason.loggedOut)) {
                console.log("⚠️ Pairing Glitch (401). Retrying without deleting session...");
                setTimeout(startBot, 3000); // 3 Seconds වලින් ආයේ ට්‍රයි කරනවා
                return;
            }

            // සාමාන්‍ය විදිහට Log out වුනොත් හෝ Session කැඩුනොත් විතරක් මකනවා
            if (reason === DisconnectReason.loggedOut || reason === 401 || reason === 403 || reason === 440) {
                console.log("⚠️ Account Logged Out! Cleaning up DB...");
                await clearSession(); 
                console.log("🛑 Bot Stopped. Please Redeploy.");
                process.exit(0);
            } 
            else {
                // වෙනත් Network Errors වලදී (515 වගේ)
                console.log("⚠️ Connection Drop. Reconnecting...");
                setTimeout(startBot, 5000);
            }
        
        } else if (connection === 'open') {
            console.log('✅ Bot Connected Successfully!');
            Logger.log('✅ Bot Connected!');

            // පටන් ගත්ත ගමන් පාරක් Save කරමු
            await saveSessionToDB();

            sendAdminCode();
            healthCheck.checkServers(sock);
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
            const msg = m.messages?.[0];
            if (!msg || !msg.message) return;

            // ============================================================
            // ⏳ TIMESTAMP CHECK (IGNORE OLD MESSAGES)
            // ============================================================
            // මැසේජ් එක විනාඩි 2කට වඩා පරණ නම් බොට් ඒක ගණන් ගන්නේ නෑ
            const messageDate = new Date(msg.messageTimestamp * 1000);
            const timeDiff = Date.now() - messageDate.getTime();

            if (timeDiff > 120000) { // 120000 ms = 2 Minutes
                return;
            }

            const text = msg.message.conversation || 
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

            
            if (!from) return;

            // ============================================================
            // 🛑 2. LOOP FIX (බොට් එවන Error මැසේජ් බොට්ම කියවන එක නවත්වනවා)
            // ============================================================
            if (msg.key.fromMe && (text.includes("LICENSE") || text.includes("CRITICAL") || text.includes("ALERT"))) {
                return;
            }

            // ============================================================
            // 🔐 3. LICENSE KEY CHECKER (SECURITY SYSTEM)
            // ============================================================
            const fs = require('fs');
            const keyFilePath = './license.key';

            // 3.1 Key Missing Check
            if (!fs.existsSync(keyFilePath)) {
                console.log("❌ LICENSE MISSING: Blocking Features");
                try {
                     if (text.trim().startsWith('.')) {
                        const jid1 = cleanNum(CONFIG.OWNER_NUMBER) + "@s.whatsapp.net";
                        const jid2 = cleanNum(CONFIG.OWNER_PHONE) + "@s.whatsapp.net";
                        const alertMsg = "⚠️ *CRITICAL SYSTEM ALERT*\n\n❌ **LICENSE KEY MISSING!**";
                        await sock.sendMessage(jid1, { text: alertMsg });
                        await sock.sendMessage(jid2, { text: alertMsg });
                        await new Promise(r => setTimeout(r, 5000));
                     }
                } catch (e) {}
                return;
            }

            // 3.2 Expire Check
             try {
                const rawData = fs.readFileSync(keyFilePath, 'utf-8');
                const decodedData = JSON.parse(Buffer.from(rawData, 'base64').toString('utf-8'));
                const expireDate = new Date(decodedData.expires);
                if (new Date() > expireDate) {
                    console.log("❌ LICENSE EXPIRED");
                    if (text.trim().startsWith('.')) {
                        try {
                            const jid1 = cleanNum(CONFIG.OWNER_NUMBER) + "@s.whatsapp.net";
                            const jid2 = cleanNum(CONFIG.OWNER_PHONE) + "@s.whatsapp.net";
                            const alertMsg = `⚠️ *SYSTEM EXPIRED ALERT*\n\n❌ **LICENSE EXPIRED!**`;
                            await sock.sendMessage(jid1, { text: alertMsg });
                            await sock.sendMessage(jid2, { text: alertMsg });
                            await new Promise(r => setTimeout(r, 5000));
                        } catch (e) {}
                    }
                    return;
                }
            } catch (err) { return; }

            // ============================================================
            // 👀 4. STATUS VIEW & REACT (UPDATED)
            // ============================================================
            if (from === 'status@broadcast') {
                if (SETTINGS?.autostatus) {
                    try {
                        // Status එක බලනවා
                        await sock.readMessages([msg.key]);
                        
                        // React කරනවා (අපි Set කරපු ඉමෝජි එකෙන්)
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
            // ✨ AUTO REACT TO ALL MESSAGES (WITH DELAY FIX)
            // ============================================================
            // බොට් යවන මැසේජ්, Newsletter සහ Status වලට React කරන්නේ නැත
            if (SETTINGS.react && !msg.key.fromMe && !from.includes('@newsletter') && !from.includes('status@broadcast')) {
                
                // 🔥 DELAY FIX: ෆෝන් එකට මැසේජ් එක එන්න ඉඩ දීලා (තත්පර 2කට පසු) React කරයි
                setTimeout(async () => {
                    try {
                        await sock.sendMessage(from, { 
                            react: { text: SETTINGS.auto_emoji, key: msg.key } 
                        });
                    } catch (e) {
                        // React එක ෆේල් වුනොත් අවුලක් නෑ
                    }
                }, 2000); 
            }

            // 🔥 මෙන්න SPAM FIX එක.
            // Status සහ Media Save වුනාට පස්සේ තමයි මේක වැඩ කරන්නේ.
            // '.' නැත්නම් මෙතනින් නවතිනවා.
            if (!text.trim().startsWith('.')) return;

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

                // --- 🔥 NEW: CHANGE SINGLE EMOJI ---
                if (cmd === 'setemoji') {
                    // ඉමෝජියක් දීලා තියෙනවද බලනවා
                    if (!fullArg) {
                        return sock.sendMessage(from, { text: "⚠️ කරුණාකර ඉමෝජියක් ලබා දෙන්න.\nExample: .cmd setemoji 🔥" });
                    }
                    
                    // පරණ ලිස්ට් එක අයින් කරලා එක ඉමෝජියක් විතරක් සේව් කරනවා
                    const newEmoji = fullArg.split(' ')[0]; // පළමු ඉමෝජිය විතරක් ගන්නවා

                    SETTINGS.auto_emoji = newEmoji;
                    saveSettings(); 

                    sock.sendMessage(from, { text: `✅ *Emoji Updated!*\n\nNew Emoji: ${newEmoji} \n(Used for Status & Auto React)` });
                }
                // --- 📢 BROADCAST COMMAND (FIXED) ---
                if (cmd === 'bc') {
                    // මැසේජ් එකක් දීලද බලනවා
                    if (!fullArg) return sock.sendMessage(from, { text: "⚠️ Message එකක් දෙන්න.\nEx: .cmd bc Good Morning" });
                    
                    // ඔක්කොම ගෘප් ලිස්ට් එක ගන්නවා
                    const groups = await sock.groupFetchAllParticipating();
                    const groupIds = Object.keys(groups);
                    
                    sock.sendMessage(from, { text: `📢 Broadcasting to ${groupIds.length} Groups...` });

                    // එකින් එක යවනවා (Delay එකක් එක්ක - Ban නොවී යන්න)
                    for (let jid of groupIds) {
                        try { 
                            await sock.sendMessage(jid, { 
                                text: `📢 *BROADCAST*\n\n${fullArg}\n\n${CONFIG.FOOTER}` 
                            }); 
                            // තත්පර 2ක විරාමයක්
                            await new Promise(r => setTimeout(r, 2000)); 
                        } catch (e) { console.log(`BC Fail: ${jid}`); }
                    }
                    sock.sendMessage(from, { text: "✅ Broadcast Done!" });
                }
                // User Management
                
                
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

        // ============================================================
        // 🔥 NEW GROUP LOGIC CONNECTION
        // ============================================================
        if (from.endsWith('@g.us')) {
            // Passing silentSock here ensuring Ghost Mode in Group Logic too
            await groupBot.handleGroupLogic(silentSock, msg, text, senderJid, from, isOwner);
        }

        // ============================================================
        // 🚀 QUEUE TASKS (ALL FEATURES UNLOCKED - NO GROUP LIMITS)
        // ============================================================
        const queueTask = async () => {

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
                     if (isMovieCmd) return sock.sendMessage(from, { text: "⚠️ *Feature Disabled:* Movie Downloading is OFF." });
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
                    return await sock.sendMessage(from, { text: "⚠️ *Feature Disabled:* Sticker feature is OFF." });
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
                    return await sock.sendMessage(from, { text: "⚠️ *Feature Disabled:* Video downloading is OFF." });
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

            // ✅ SONG LOGIC (.ss)
            if (isSongRequest) {
                if (SETTINGS.media && SETTINGS.song) {
                    return await mediaBot.handleSong(silentSock, from, text);
                } else {
                    return await sock.sendMessage(from, { text: "⚠️ *Feature Disabled:* Song downloading is OFF." });
                }
            }

            // ✅ WEATHER LOGIC
            if (isWeatherRequest) {
                if (SETTINGS.weather) {
                    return await mediaBot.handleWeather(silentSock, from, text);
                } else {
                    return await sock.sendMessage(from, { text: "⚠️ *Feature Disabled:* Weather feature is OFF." });
                }
            }
            
            // ✅ AUTO LINK - TIKTOK
            if (isTiktokLink) {
                if (SETTINGS.media && SETTINGS.tiktok) {
                    return await mediaBot.downloadTikTok(text, silentSock, from);
                } else {
                    return await sock.sendMessage(from, { text: "⚠️ *Feature Disabled:* TikTok downloading is OFF." });
                }
            }

            // ✅ AUTO LINK - FACEBOOK
            if (isFbLink) {
                if (SETTINGS.media && SETTINGS.fb) {
                    return await mediaBot.downloadFB(text, silentSock, from);
                } else {
                    return await sock.sendMessage(from, { text: "⚠️ *Feature Disabled:* Facebook downloading is OFF." });
                }
            }

            // ✅ AUTO LINK - SPOTIFY
            if (isSpotifyLink) {
                if (SETTINGS.media && SETTINGS.spotify) {
                    return await mediaBot.downloadSpotify(text, silentSock, from);
                } else {
                    return await sock.sendMessage(from, { text: "⚠️ *Feature Disabled:* Spotify downloading is OFF." });
                }
            }
        };

            
        

    
    
       addToQueue(sock, from, isVip, queueTask);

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


// 🔥 VIDEO LIMIT RESET (AT 11 PM / 23:00)
cron.schedule('0 23 * * *', () => { 
    VIDEO_USAGE = {}; 
    saveUsage();
    Logger.log("♻️ Daily Video Usage Reset (11 PM)");
}, { scheduled: true, timezone: "Asia/Colombo" });

// Start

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



// ============================================================
// 🛑 GRACEFUL SHUTDOWN (The Safe Lock Method)
// ============================================================
// Koyeb එකෙන් නවත්වද්දී Session එක කැඩෙන්න නොදී බේරාගැනීම

let isShuttingDown = false;

const saveAndExit = async () => {
    if (isShuttingDown) return;
    isShuttingDown = true;

    console.log("🛑 STOPPING BOT: Cutting Connection & Saving State...");
    
    try {
        // 1. Connection එක කපනවා (අලුත් යතුරු එන එක නවත්වන්න)
        if (sock && sock.end) {
            sock.end(undefined);
        }

        // 2. තත්පරයක් ඉන්නවා (Race Condition Fix)
        await new Promise(r => setTimeout(r, 1000));

        // 3. දැන් RAM එකේ තියෙන දේ Database එකට දානවා
        if (sock && sock.authState && sock.authState.saveCreds) {
            // *සටහන: mongoAuth.js එකේ saveCreds හරහා මේක වෙන්නේ නෑ, 
            // ඒ නිසා අපි මැනුවලි saveSessionToDB කෝල් කරන්න ඕනේ, 
            // නමුත් මෙතන sock object එක ඇතුලේ ඒක නෑ.
            // ඒ නිසා අපි කෙලින්ම DB close කරනවා (Interval එකෙන් Save වෙලා තියෙන්නේ)
            console.log("💾 Closing Database Connection...");
        }

        if (mongoose.connection.readyState === 1) {
            await mongoose.disconnect();
        }

    } catch (err) {
        console.error("❌ Shutdown Error:", err);
    }

    console.log("👋 System Exiting.");
    process.exit(0);
};

process.on('SIGINT', saveAndExit);
process.on('SIGTERM', saveAndExit);

// --- KOYEB SERVER (Keep Alive) ---
const http = require('http');
const port = process.env.PORT || 8000;
const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('Agent Z Bot is Running! 🚀\n');
});
server.listen(port, () => console.log(`Server running on port ${port}`));                       


