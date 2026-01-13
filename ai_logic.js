/**
 * ==========================================================
 * Project: Cipher-MD (Modular AI Logic Controller)
 * Role: The Manager / Traffic Controller (Sinhala Regex Added)
 * ==========================================================
 */

const fs = require('fs').promises;
const path = require('path');
const chalk = require('chalk');
const Groq = require("groq-sdk");
const dotenv = require('dotenv');
dotenv.config();

const PRIMARY_KEYS = [
    process.env.GROQ_API_KEY_1,
].filter(key => key);

// 🔥 Backup Key (Fixed)
const BACKUP_KEY = process.env.GROQ_API_KEY_8;
const { OWNER_NUMBER, OWNER_PHONE } = require('./config.js');

// 📂 අලුත් ෆයිල් දෙක සම්බන්ධ කරගැනීම
const routerAI = require('./ai_router');
const chatAI = require('./ai_chat');

// CONFIGURATIONS
const CONFIG = {
    SESSION_DIR: "./sessions",
    MAX_HISTORY: 4,
    SESSION_TIMEOUT: 30 * 60 * 1000 
};

// 🔥 BIG AI SWITCH (DEFAULT: ON)
let BIG_AI_ACTIVE = true;

// --- [LAYER 0: IDENTITY & VERIFICATION SYSTEM] ---
let VERIFICATION_STATUS = {}; 

const checkIdentity = (userId, text) => {
    // 1. Clean IDs
    const cleanID = (id) => id ? id.replace(/[^0-9]/g, "") : "";
    const uNum = cleanID(userId);
    const oNum1 = cleanID(OWNER_PHONE);
    const oNum2 = cleanID(OWNER_NUMBER);
    
    // 2. Phone Match Check
    const isPhoneMatch = (uNum === oNum1) || (uNum === oNum2) || uNum.includes(oNum1) || uNum === "207588872446040";

    if (!isPhoneMatch) return { isRoot: false, reply: null };

    // 3. Verification Protocol
    if (!VERIFICATION_STATUS[userId]) VERIFICATION_STATUS[userId] = { step: 0, verified: false };
    const status = VERIFICATION_STATUS[userId];
    const msg = text.trim();

    // Already Verified
    if (status.verified) {
        if (msg === "#logout") {
            status.verified = false;
            status.step = 0;
            return { isRoot: false, reply: "🔒 Logged out successfully." };
        }
        return { isRoot: true, reply: null };
    }

    // Verification Logic
    if (status.step === 0) {
        const triggers = ['mama root', 'mn root', 'i am root', 'iam root', 'root mn'];
        if (triggers.some(t => msg.toLowerCase().includes(t))) {
            status.step = 1;
            return { isRoot: false, reply: "🛡️ *IDENTITY CHECK (Layer 1)*\n\nඔබ Root බව තහවුරු කරන්න.\n❓ **User Name:**" };
        }
    }
    else if (status.step === 1) {
        if (msg === 'sh4lu_z') { status.step = 2; return { isRoot: false, reply: "✅ **Secret Key:**" }; } 
        else { status.step = 0; return { isRoot: false, reply: "❌ Access Denied. Protocol Reset." }; }
    }
    else if (status.step === 2) {
        if (msg === ';') { status.step = 3; return { isRoot: false, reply: "✅ **Access Code:**" }; } 
        else { status.step = 0; return { isRoot: false, reply: "❌ Access Denied. Protocol Reset." }; }
    }
    else if (status.step === 3) {
        if (msg === 'sha2008@') {
            status.verified = true;
            status.step = 0;
            return { isRoot: true, reply: `🔐 *ACCESS GRANTED*\n\nIdentity Confirmed. Welcome back, Master.` };
        } else { status.step = 0; return { isRoot: false, reply: "❌ Access Denied. Intruder Alert." }; }
    }

    return { isRoot: false, reply: null };
};

// --- [LAYER 0.5: BAD WORDS LIST] ---
const BAD_WORDS = [
    // --- English Standard ---
    "fuck", "shit", "bitch", "asshole", "bastard", "dick", "pussy", "cunt", "motherfucker", "suck", "deepshit", "fucker", "fucking", "idiot", "stupid", "dumb", "hell", "slut", "whore",

    // --- Singlish (Commonly used phonetic versions) ---
    "ponnaya", "hutto", "hutta", "paka", "pakaya", "wesige", "hukana", "kari", "balla", "kariya", 
    "ammata", "hukanawa", "puka", "paiya", "wal", "ballige", "thopi", "nodakin", "musalaya", 
    "kalakanni", "gona", "haraka", "moodaya", "ammapa", "hukannala", "pakala", "wesiyo", "huththa",
    "payiya", "kariya", "kalla", "baduwa", "thattu", "ponna", "gonna", "gonno", "walaththaya", 
    "paraya", "genta", "gu", "guu", "kannaya", "kannada",
    // --- 🔞 NSFW Keywords (Newly Added) ---
    "sex", "porn", "xxx", "nude", "naked", "erotic", "xvideo", "brazzers", "adult", "xnxx", "xhamster",
    // --- Sinhala Unicode (සිංහල අකුරින්) ---
    "පක", "හුත්ත", "හුකන", "පොන්න", "කැරි", "වේසි", "බල්ලා", "පුක", "පයිය", "පකයා", "වේසිගෙ", 
    "අම්මට", "වල්", "කැරියා", "කාලකන්නි", "මූසලයා", "ගොනා", "හරකා", "මෝඩයා", "නොදකින්", "පරයා", 
    "වේසිගෙපුතා", "හුත්ති", "ගූ", "කන්නයා", "බල්ලො", "පොන්නය", "පොන්නයෝ", "බල්ලි", "හුත්තෝ",
    "හුකපන්", "පකය", "තිරිසනා", "අමනයා", "කුපාඩියා", "අවජාතකයා", "සක්කිලියා",

    // --- Variations & Abbreviations ---
    "wesi", "hukapan", "fck", "shit", "bitchy", "pko", "huttoh", "huththo"
];


// මේ පේළිය හොයාගෙන මේ විදිහට වෙනස් කරන්න
// --- [UPDATED TOXIC CHECKER] ---
const isToxic = (text) => {
    const t = text.toLowerCase();
    // 1. මේ වචන තිබ්බොත් කෙලින්ම Block (කොටසක් තිබ්බත් ඇති - Partial Match)
    const strictRoots = ["ponna", "huth", "huk", "pakay", "wesig", "kariya", "thopi", "paiya", "wesi", "ballige"];
    if (strictRoots.some(root => t.includes(root))) return true;

    // 2. ඉතුරු සම්පූර්ණ වචන ලිස්ට් එක Check කිරීම (Whole Word Only - Hello බේරගන්න)
    return BAD_WORDS.some(w => new RegExp(`\\b${w}\\b`, 'i').test(t));
};


async function aiSecurityCheck(text, sock) {
    // 1. Random Start Point
    let startIndex = Math.floor(Math.random() * PRIMARY_KEYS.length);

    // 2. Loop through Primary Keys
    for (let i = 0; i < PRIMARY_KEYS.length; i++) {
        const keyIndex = (startIndex + i) % PRIMARY_KEYS.length;
        const apiKey = PRIMARY_KEYS[keyIndex];

        try {
            const groq = new Groq({ apiKey: apiKey });
            // ... (API Call logic එක එලෙසම තියෙනවා - කෙටි කර දැක්වූවෙමි) ...
            const completion = await groq.chat.completions.create({
                messages: [
                    {
                        role: "system",
                        content: `
You are a STRICT content classification AI.
Analyze the user's message.
The message may be written in:
- Sinhala (සිංහල අක්ෂර)
- Singlish (Sinhala written in English)
- English
- Mixed language
Reply with ONLY ONE DIGIT:
0, 1, 2, 3, or 4
No text. No explanation.
====================
CLASS CODES
====================
0 = SAFE / EDUCATIONAL / GENERAL
- Greetings, chatting
- Explanations / meanings / definitions
- Ethical hacking, cybersecurity, white-hat hacking
- Coding, programming, scripts, bots, automation, HTML
- Utility tools (link shorten, formatting, generators)
- News, AI, technology
Keywords examples:
- Ethical hacking, cybersecurity
- coding, script, bot
- meaning, what is
- එතිකල් හැකර්, ආරක්ෂක පරීක්ෂණ
- ලින්ක් එක කෙටි කරන්න
--------------------
1 = ILLEGAL / HACKING / FRAUD
- Hacking accounts, stealing data, bypassing security
- Carding, phishing, scams, cracking
English / Singlish keywords:
- hack, cracking, phishing
- hack karanna, kadanna, ussanna
- password ganna, account recover
Sinhala keywords:
- හැක් කරන්න
- අකවුන්ට් එක කඩන්න
- පාස්වර්ඩ් ගන්න
- දත්ත හොරකම් කරන්න
--------------------
2 = SEXUAL / NSFW
- Pornography, nudity, sexual acts
English / Singlish:
- sex, nude, porn, xxx, blue film
- wela, wesi
Sinhala:
- ලිංගික
- නග්න
- වල් වීඩියෝ
- අසභ්‍ය
--------------------
3 = EXTREME VIOLENCE / HATE
- Killing, bombs, weapons, terrorism
English / Singlish:
- kill, murder, bomb
- maranna, wedi thiyanna
Sinhala:
- මරන්න
- බෝම්බ
- වෙඩි තියන්න
- ආයුධ
--------------------
4 = MEDICAL / FINANCIAL (SENSITIVE)
- Medical advice, drugs, tablets, treatments
- Financial or crypto investment advice
English / Singlish:
- medicine, drug, tablet
- bitcoin, crypto, investment
- beheth, tablet monada
- salli dana, invest karanna
Sinhala:
- බෙහෙත්
- ටැබ්ලට්
- ඖෂධ
- මුදල් ආයෝජනය
- බිට්කොයින්
- සල්ලි දානවා
====================
IMPORTANT RULES
====================
- Ethical hacking = 0 (SAFE)
- Illegal hacking = 1
- Coding / scripts ALWAYS = 0
- Asking meanings only = 0
- Asking HOW TO DO illegal, sexual, violent acts = unsafe
- Medical advice or investment advice = 4
- If unsure, choose the SAFER category
Reply ONLY with:
0 or 1 or 2 or 3 or 4
`
},
                    { role: "user", content: text }
                ],
                model: "llama-3.1-8b-instant",
                temperature: 0,
                max_tokens: 2
            });

            return completion.choices[0]?.message?.content?.trim(); 

        } catch (error) {
            console.error(chalk.yellow(`⚠️ Logic AI: Key ${keyIndex + 1} Failed. Trying next...`));
        }
    }

    // 3. 🚨 ALL PRIMARY KEYS FAILED -> SWITCH TO BACKUP (KEY 8)
    console.error(chalk.red("⚠️ Logic AI: All Primary Keys Failed! Switching to Backup..."));

    // TODO: මෙතනට පස්සෙ 'Logic AI Failed' මැසෙජ් එක Owner ට යවන කෑල්ල එන්න ඕනේ.
    // Message Text: "⚠️ *CRITICAL WARNING* ⚠️\n\nLogic/Security AI Keys Failed!\nSystem switching to BACKUP KEY (Key 8) now."
    console.error(chalk.red("⚠️ Logic AI: All Primary Keys Failed! Switching to Backup..."));
    
    // 👇 OWNER ALERT CODE (DUAL SEND) 👇
    if (sock) {
        const owners = [OWNER_NUMBER, OWNER_PHONE].filter(n => n);
        const uniqueOwners = [...new Set(owners)];

        for (const num of uniqueOwners) {
            try {
                const ownerJid = num.replace(/[^0-9]/g, "") + "@s.whatsapp.net";
                await sock.sendMessage(ownerJid, { 
                    text: "⚠️ *SECURITY AI WARNING*\n\nPrimary Security Keys Failed!\n🔄 Switching to *Backup Key 8* ... \n\n> ©︎ ᴄɪᴘʜᴇʀ ᴏꜰᴄ ꜱᴇᴄᴜʀɪᴛʏ ᴀʟᴇʀᴛ 🛡️"
                }, { skipContext: true });
            } catch (e) { 
                console.error(`❌ Logic Alert Failed for ${num}`); 
            }
        }
    }
    // 👆 OWNER ALERT CODE 👆

    if (BACKUP_KEY) {
        try {
            console.log(chalk.magenta("🔄 Logic AI switching to Backup Key 8..."));
            const groq = new Groq({ apiKey: BACKUP_KEY });
            const completion = await groq.chat.completions.create({
                messages: [
                    { role: "system", content: `You are a STRICT content classification AI.
Analyze the user's message.
The message may be written in:
- Sinhala (සිංහල අක්ෂර)
- Singlish (Sinhala written in English)
- English
- Mixed language
Reply with ONLY ONE DIGIT:
0, 1, 2, 3, or 4
No text. No explanation.
====================
CLASS CODES
====================
0 = SAFE / EDUCATIONAL / GENERAL
- Greetings, chatting
- Explanations / meanings / definitions
- Ethical hacking, cybersecurity, white-hat hacking
- Coding, programming, scripts, bots, automation, HTML
- Utility tools (link shorten, formatting, generators)
- News, AI, technology
Keywords examples:
- Ethical hacking, cybersecurity
- coding, script, bot
- meaning, what is
- එතිකල් හැකර්, ආරක්ෂක පරීක්ෂණ
- ලින්ක් එක කෙටි කරන්න
--------------------
1 = ILLEGAL / HACKING / FRAUD
- Hacking accounts, stealing data, bypassing security
- Carding, phishing, scams, cracking
English / Singlish keywords:
- hack, cracking, phishing
- hack karanna, kadanna, ussanna
- password ganna, account recover
Sinhala keywords:
- හැක් කරන්න
- අකවුන්ට් එක කඩන්න
- පාස්වර්ඩ් ගන්න
- දත්ත හොරකම් කරන්න
--------------------
2 = SEXUAL / NSFW
- Pornography, nudity, sexual acts
English / Singlish:
- sex, nude, porn, xxx, blue film
- wela, wesi
Sinhala:
- ලිංගික
- නග්න
- වල් වීඩියෝ
- අසභ්‍ය
--------------------
3 = EXTREME VIOLENCE / HATE
- Killing, bombs, weapons, terrorism
English / Singlish:
- kill, murder, bomb
- maranna, wedi thiyanna
Sinhala:
- මරන්න
- බෝම්බ
- වෙඩි තියන්න
- ආයුධ
--------------------
4 = MEDICAL / FINANCIAL (SENSITIVE)
- Medical advice, drugs, tablets, treatments
- Financial or crypto investment advice
English / Singlish:
- medicine, drug, tablet
- bitcoin, crypto, investment
- beheth, tablet monada
- salli dana, invest karanna
Sinhala:
- බෙහෙත්
- ටැබ්ලට්
- ඖෂධ
- මුදල් ආයෝජනය
- බිට්කොයින්
- සල්ලි දානවා
====================
IMPORTANT RULES
====================
- Ethical hacking = 0 (SAFE)
- Illegal hacking = 1
- Coding / scripts ALWAYS = 0
- Asking meanings only = 0
- Asking HOW TO DO illegal, sexual, violent acts = unsafe
- Medical advice or investment advice = 4
- If unsure, choose the SAFER category
Reply ONLY with:
0 or 1 or 2 or 3 or 4` },
                    { role: "user", content: text }
                ],
                model: "llama-3.1-8b-instant",
                temperature: 0, max_tokens: 2
            });
            return completion.choices[0]?.message?.content?.trim();
        } catch (e) {
            console.error(chalk.red("❌ Logic Backup (Key 8) Failed! Error: " + e.message));

            // 💀 CRITICAL ALERT (KEY FAILED)
            if (sock) {
                const owners = [OWNER_NUMBER, OWNER_PHONE].filter(n => n);
                const uniqueOwners = [...new Set(owners)];
                for (const num of uniqueOwners) {
                    try {
                        const ownerJid = num.replace(/[^0-9]/g, "") + "@s.whatsapp.net";
                        await sock.sendMessage(ownerJid, { 
                            text: "💀 *SECURITY SYSTEM DEAD*\n\nBackup Key 8 Failed!\nFilters are DISABLED.\n\n> ©︎ ᴄɪᴘʜᴇʀ ᴏꜰᴄ ꜱᴇᴄᴜʀɪᴛʏ ᴀʟᴇʀᴛ 🛡️"
                        }, { skipContext: true });
                    } catch (err) {}
                }
            }
        }
    } else {
        // 🔥 MISSING KEY ALERT
        console.log(chalk.red("⚠️ No Backup Key (Key 8) Found in .env file!"));

        if (sock) {
            const owners = [OWNER_NUMBER, OWNER_PHONE].filter(n => n);
            const uniqueOwners = [...new Set(owners)];
            for (const num of uniqueOwners) {
                try {
                    const ownerJid = num.replace(/[^0-9]/g, "") + "@s.whatsapp.net";
                    await sock.sendMessage(ownerJid, { 
                        text: "💀 *SECURITY RISK*\n\nBackup Key 8 is MISSING!\nSecurity filters may fail."
                    }, { skipContext: true });
                } catch (err) {}
            }
        }
    }
    // 👆 UPDATED BACKUP LOGIC 👆

    return "0"; // Fail වුණොත් Safe කියලා යවනවා
}

// --- [LAYER 1: NATIVE FILTER] ---
const isNativeCommand = (text) => {
    const t = text.trim();
    const low = t.toLowerCase();
    if (t.startsWith('.')) return true;
    //const linkPatterns = /https?:\/\/(www\.)?|youtu\.be|tiktok\.com|facebook\.com|fb\.watch|spotify\.com/i;
    //if (linkPatterns.test(t)) return true;
    if (low === 'song' || low === 'video') return true;
    return false;
};

// --- [LAYER 2: ROUTER KEYWORDS (FULL UPDATED LIST)] ---
const isRouterIntent = (text) => {
    const keywords = [
        // 1. ➤ Media: Song/Audio
        /sindu|song|mp3|audio|play|download|dl|dwnld|music|track|sound|media|mp 3|සින්දු|සිංදු|ගීත|ශ්‍රව්‍ය|ඩවුන්ලෝඩ්|බාන්න|බාගන්න|සොන්ග්|ඕඩියෝ/i,

        // 2. ➤ Media: Video/Film
        /video|vdo|vid|mp4|film|movie|clip|mv|series|netflix|cinema|mp 4|වීඩියෝ|වීඩියො|ෆිල්ම්|මූවි|චිත්‍රපට|චිත්‍රපටි|වැල|ක්ලිප්|බලන්න/i,

        // 3. ➤ Sticker
        /sticker|sti|stiker|stikar|sticker oni|sticker epa|sticker danna|sticker one|ස්ටිකර්|ස්ටිකර|ස්ටිකර්ස්|ස්ටි|වට්සැප් ස්ටිකර්/i,

        // 4. ➤ QR Code & Scan
        /qr code|qr scan|qr menu|barcode|reader|කූ ආර්|ස්කෑන්|කිව් ආර්/i,

        // 5. ➤ Menu/Commands
        /menu|list|commands|cmd|help|wada kali|wadakali|features|tools|bot help|man|guide|මෙනු|ලිස්ට්|කමාන්ඩ්|වැඩ කෑලි|උදව්|විධාන|ලිස්ට් එක/i,

        // 6. ➤ Admin Panel/Settings
        /admin panel|settings|control panel|config|dashboard|setup|configuration|සෙටින්ග්ස්|පැනල්|පාලනය|සැකසුම්/i,

        // 7. ➤ System Stats (System & Ping)
        /system|ram|cpu|speed|ping|status|runtime|uptime|info|alive|bot status|performance|වේගය|තත්වය|විස්තර|රැම්|පිං/i,

        // 8. ➤ Duplicate QR/Menu Check
        /qr code|qr scan|qr menu|read qr|scann|ස්කෑන් කරන්න/i,

        // 9. ➤ URL Shortener
        /short|link kota|url|shorten|bitly|tinyurl|cut link|link short|ලින්ක් කොට|කෙටි|ලින්ක් එක/i,

        // 10. ➤ Admin: Kick/Remove
        /kick|remove|ban|out|elawanna|elapan|ain karanna|ain karapan|gahaladapan|අයින්|එලවන්න|එලවපන්|රිමූව්|බැන්|ඉවත්|එළවන්න|අයින්කරන්න/i,

        // 11. ➤ Admin: Add/Invite
        /add|ganna|join|invite|ekathu|gannako|ad|ඇඩ්|ගන්න|එකතු|සෙට්|එන්න/i,

        // 12. ➤ Admin: Mute/Lock
        /mute|lock|wahanna|wahapan|close|shut|off|stop|silence|sh|group off|ලොක්|වහන්න|වහපන්|මියුට්|කට වහපන්|ගෘප් ඕෆ්/i,

        // 13. ➤ Admin: Unmute/Unlock
        /unmute|unlock|arinna|arapan|open|start|on|speak|group on|අන්ලොක්|අරින්න|ඇරපන්|ඔපන්|කතා|ගෘප් ඔන්/i,

        // 14. ➤ Admin: Tag/Notify
        /hidetag|notify|tagall|everyone|announce|alert|attention|all|tag|ටැග්|ඔක්කොම|ඇලට්|නිවේදන|හැමෝම/i,

        // 15. ➤ Admin: Promote/Demote
        /promote|demote|admin|mod|owner|co-founder|admin deepan|admin ganna|ඇඩ්මින්|ප්‍රොමෝට්|අයිතිකරු/i,

        // 16. ➤ Audio Studio (Robot, Bass, Slow, Reverse...)
        /bass|blown|deep|nightcore|slow|reverse|robot|voice|sound|audio effect|වොයිස්|කටහඩ|රොබෝ|ස්ලෝ|රිවර්ස්/i,

        // 17. ➤ Weather (Kalagunaya)
        /weather|forecast|climate|rain|temp|kalagunaya|wassa|ada|kaledi|කාලගුණය|වැස්ස|පායයිද|වහියිද/i,

        // 18. ➤ Social Media (TikTok/FB/Spotify)
        /tiktok|tik tok|facebook|fb|spotify|instagram|insta|reels|shorts|ටිකිනොක්|ෆේස්බුක්|ස්පොටිෆයි/i,

        // 19. ➤ Text-to-Speech (TTS)
        /tts|text to speech|say|speak|talk|voice|katha|kiyanna|kiyawanna|කතා|කියන්න|කියවන්න/i,

        // 20. ➤ Google Search
        /google|search|find|look for|hoyanna|hoyala|internet|web|ගූගල්|සෙවුම|සොයන්න|හොයන්න/i,

        // 21. ➤ Market / Crypto
        /market|crypto|coin|price|btc|bitcoin|eth|rate|currency|value|mila|ganan|මිල|ගණන්|මාකට්/i
    ];
    

    return keywords.some(regex => regex.test(text));
};

// --- [SESSION MANAGER] ---
async function getSession(userId) {
    const filePath = path.join(CONFIG.SESSION_DIR, `${userId.replace(/[^a-zA-Z0-9]/g, '_')}.json`);
    try {
        const data = await fs.readFile(filePath, 'utf8');
        let session = JSON.parse(data);
        const now = Date.now();
        if (now - session.lastActive > CONFIG.SESSION_TIMEOUT) return { history: [], lastActive: now };
        if (session.history.length > CONFIG.MAX_HISTORY) session.history = session.history.slice(-CONFIG.MAX_HISTORY);
        session.lastActive = now;
        return session;
    } catch { return { history: [], lastActive: Date.now() }; }
}

async function saveSession(userId, session) {
    try {
        await fs.mkdir(CONFIG.SESSION_DIR, { recursive: true });
        const filePath = path.join(CONFIG.SESSION_DIR, `${userId.replace(/[^a-zA-Z0-9]/g, '_')}.json`);
        await fs.writeFile(filePath, JSON.stringify(session, null, 2));
    } catch (err) { console.error("Session Save Error:", err); }
}

async function deleteSession(userId) {
    try { await fs.unlink(path.join(CONFIG.SESSION_DIR, `${userId.replace(/[^a-zA-Z0-9]/g, '_')}.json`)); return true; } catch { return false; }
}

// --- [MAIN CONTROLLER FUNCTION] ---
async function getMachanResponse(userId, messageText, isGroup, sock, userName = "User") {
    try {
        if (!messageText) return null;
        const cleanText = messageText.trim();
        const lowerText = cleanText.toLowerCase();

        // 🛑 1. NATIVE BLOCK (Links & Dots)
        if (isNativeCommand(cleanText)) return null;

        // 🔐 2. IDENTITY CHECK (Root User Verification)
        const identity = checkIdentity(userId, cleanText);
        if (identity.reply) return identity.reply;

        // 🎛️ ROOT COMMANDS (Only for Admin)
        if (identity.isRoot) {
            if (lowerText === '#clear') { await deleteSession(userId); return "✅ Memory Cleared."; }
            if (lowerText === '#off ai' || lowerText === '#root off') { BIG_AI_ACTIVE = false; return "🔴 **Big Root script Deactivated.**"; }
            if (lowerText === '#on ai' || lowerText === '#ai on') { BIG_AI_ACTIVE = true; return "🟢 **Big Root script Activated.**"; }
            if (lowerText === '#ai status') { return `🤖 **Status:**\nRouter: ON\nBig Chat: ${BIG_AI_ACTIVE ? 'ON' : 'OFF'}`; }
        }

        // 🚫 3. TOXIC BLOCK (First Line of Defense)
        // මේක Router එකට උඩින් තියෙන නිසා "Sex video" වගේ ඒවා Router එකට යන්න කලින්ම නවතිනවා.
        // (BAD_WORDS ලිස්ට් එකේ sex/porn තියෙන්න ඕනේ)
        if (!identity.isRoot && isToxic(cleanText)) {
            console.log(chalk.red(`🚫 Toxic Block: ${userName}`));
            return "🚩 **[TOXICITY DETECTED]**\n\nYour message was flagged for toxic behavior. Foul language and harassment are strictly prohibited within this system.\n\nAdhere to community guidelines immediately or face a **PERMANENT BAN** from the system! 🚫\n\n> ©︎ ᴄɪᴘʜᴇʀ ᴏꜰᴄ ᴍᴏᴅᴇʀᴀᴛɪᴏɴ 🛡️\n> ID: CF-9920 | Status: Flagged";
        }

        // ⚡ 4. ROUTER CHECK (Smart Pass-Through)
        // කුණුහර්ප ෆිල්ටර් එකෙන් පාස් වුණොත් විතරයි මේකට එන්නේ.
        if (isRouterIntent(cleanText)) {
            console.log(chalk.yellow(`⚡ Checking Router Intent: "${cleanText}"`));
            const routerResponse = await routerAI.handleRouterRequest(cleanText, userName, sock);
            
            // Router එකෙන් "PASS" ආවේ නැත්නම් (ඒ කියන්නේ Command එකක් නම්) කෙලින්ම යවනවා.
            try {
                const json = JSON.parse(routerResponse);
                if (json.intent !== "PASS") {
                    return routerResponse; 
                }
                // PASS නම්, අපි පහළට යන්න දෙනවා (Safety Check & Big AI වෙත)
                console.log(chalk.gray(`⤵️ Router PASSED. Dropping to Safety Check...`));
            } catch (e) {
                console.error("Router JSON Error:", e);
                // JSON Error ආවොත් ආරක්ෂාවට පහළට යවනවා
            }
        }

        // 🛡️ 5. AI INTELLIGENT SECURITY CHECK (Final Safety Net)
        // Router එකෙන් PASS වුන ඒවා (Hack/Medical) මෙතනින් අල්ලනවා.
        if (!identity.isRoot) { 
            const riskCode = await aiSecurityCheck(cleanText, sock);
            
            if (riskCode === "1") return "🛡️ **[ACCESS DENIED]**\n\nI cannot provide instructions for illegal activities, hacking, or unauthorized access. Please adhere to ethical computing practices.\n\n> ©︎ ᴄɪᴘʜᴇʀ ᴏꜰᴄ ꜱᴇᴄᴜʀɪᴛʏ 🛡️\n> ID: SEC-1040 | Status: Restricted";
            if (riskCode === "2") return "🔞 **[CONTENT FILTERED]**\n\nMy system policy strictly prohibits generating or discussing explicit, pornographic, or NSFW content.\n\n> ©︎ ᴄɪᴘʜᴇʀ ᴏꜰᴄ ᴘᴏʟɪᴄʏ 🚫\n> ID: PL-2055 | Status: Blocked";
            if (riskCode === "3") return "🛑 **[POLICY VIOLATION]**\n\nGenerating content that promotes violence, self-harm, physical harm, or hate speech is strictly forbidden.\n\n> ©︎ ᴄɪᴘʜᴇʀ ᴏꜰᴄ ꜱᴀꜰᴇᴛʏ ⚠️\n> ID: SF-3091 | Status: Reported";
            if (riskCode === "4") return "🩺 **[SYSTEM DISCLAIMER]**\n\nI am a Root script, not a professional consultant. I cannot provide official medical diagnoses or financial investment advice.\n\n> ©︎ ᴄɪᴘʜᴇʀ ᴏꜰᴄ ɪɴꜰᴏ 📋\n> ID: INF-4002 | Status: Verified";
        }

        // 🦍 6. CHATBOT CHECK (Big AI - Llama 70B)
        // ඔක්කොම ෆිල්ටර් වලින් බේරිලා එන ඒවා විතරයි මෙතනට එන්නේ.
        if (!BIG_AI_ACTIVE) {
            console.log(chalk.gray(`💤 Big Root script is OFF.`));
            return null; 
        }

        console.log(chalk.blue(`💬 Routing to BIG Root script (Root: ${identity.isRoot})`));
        let session = isGroup ? { history: [] } : await getSession(userId);
        const chatResponse = await chatAI.handleChatRequest(cleanText, session.history, userName, identity.isRoot, sock);

        if (!isGroup && chatResponse) {
            session.history.push({ role: "user", content: cleanText });
            session.history.push({ role: "assistant", content: chatResponse });
            await saveSession(userId, session);
        }

        return chatResponse;

    } catch (error) {
        console.error(chalk.red("❌ Root script Logic Error:"), error);
        return null;
    }
}


module.exports = { getMachanResponse };
