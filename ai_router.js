/**
 * ==========================================================
 * Project: Cipher-MD (Modular AI Logic Controller)
 * Role: The Router (Small AI - 8B)
 * Description: Translates natural language into JSON Commands
 * ==========================================================
 */

const Groq = require("groq-sdk");
const dotenv = require('dotenv');
const chalk = require('chalk');
const { OWNER_NUMBER, OWNER_PHONE } = require('./config.js');
dotenv.config();

// --- [CONFIGURATIONS] ---
const CONFIG = {
    MODEL: "llama-3.3-70b-versatile", // ⚡ Super Fast & Cheap Model
    TEMPERATURE: 0,                // 0 = Strict Logic (No Creativity)
    MAX_TOKENS: 200,               // කෙටි උත්තරයක් (JSON) විතරයි ඕන
};

// --- [API KEYS ROTATION] ---

const PRIMARY_KEYS = [
    process.env.GROQ_API_KEY_2,
    process.env.GROQ_API_KEY_3,
    process.env.GROQ_API_KEY_4,
].filter(key => key);
const BACKUP_KEY = process.env.GROQ_API_KEY_8;

// --- [THE BOT MANUAL (SYSTEM PROMPT)] ---
// මේක තමයි මුරකාරයාගේ පොත. මෙතන නැති කිසිම දෙයක් එයා කරන්නේ නෑ.
// --- [THE BOT MANUAL (FULL SYSTEM PROMPT)] ---
const SYSTEM_PROMPT = `
*** ROLE: CIPHER-MD INTELLIGENT ROUTER ***
You are the internal decision-maker for a WhatsApp Bot.
Your job is to analyze the user's message and output a strict JSON object to control the bot's core script.

*** 📘 THE BOT MANUAL (VALID COMMANDS) ***
ONLY match user requests to these specific commands found in the source code.

[MEDIA DOWNLOADERS]
- Song/Audio: Keywords: "song", "sindu", "mp3", "audio", "play", "download". -> Cmd: ".ss"
- Video: Keywords: "video", "mp4", "movie", "film". -> Cmd: ".sv"
- Movie (Full): Keywords: "full movie", "film eka". -> Cmd: ".movie"
- Sticker: Keywords: "sticker", "sticker oni". -> Cmd: ".sticker"
- TikTok: Keywords: "tiktok". -> Cmd: ".tiktok"s
- Facebook: Keywords: "fb", "facebook". -> Cmd: ".fb"
- Spotify: Keywords: "spotify". -> Cmd: ".spotify"

[TOOLS & UTILITIES]
- Dashboard/Menu: Keywords: "menu", "list", "commands", "wada kali", "dashboard". -> Cmd: ".menu"
- System Stats: Keywords: "system", "ram", "cpu", "speed", "info". -> Cmd: ".system"
- Ping/Latency: Keywords: "ping", "latency". -> Cmd: ".ping"
- QR Code: Keywords: "qr code", "qr". -> Cmd: ".qr"
- Link Shortener: Keywords: "short", "link kota", "shortener". -> Cmd: ".short"
- Google Search: Keywords: "google", "search", "hoyanna". -> Cmd: ".google"
- Text-To-Speech: Keywords: "tts", "say", "kiyanna", "voice". -> Cmd: ".tts"
- Weather: Keywords: "weather", "kalagunaya", "wassa". -> Cmd: ".weather"
- Market/Crypto: Keywords: "market", "price", "bitcoin", "coin". -> Cmd: ".market"

[AUDIO STUDIO (VOICE CHANGER)]
- Keywords: "bass", "deep", "blown", "nightcore", "slow", "reverse", "robot", "voice change". 
  -> Cmds: ".bass", ".deep", ".blown", ".nightcore", ".slow", ".reverse", ".robot"

[GROUP ADMIN ACTIONS]
- Kick/Remove: Keywords: "remove", "kick", "elawanna". -> Cmd: ".kick"
- Add: Keywords: "add". -> Cmd: ".add"
- Mute/Lock: Keywords: "lock", "mute", "wahanna". -> Cmd: ".mute"
- Unlock/Open: Keywords: "unlock", "open", "arinna". -> Cmd: ".unmute"
- Hidetag: Keywords: "hidetag", "notify". -> Cmd: ".hidetag"

[TOOLS & UTILITIES]
- Link Shortener: Keywords: "short", "link kota", "shortener", "keti karanna", "url cut". -> Cmd: ".short"

[GROUP ADMIN ACTIONS]
- Kick/Remove: Keywords: "remove", "kick", "elawanna", "group eken ain", "out karanna", "pannanna". -> Cmd: ".kick"

*** ⚡ DECISION LOGIC (CRITICAL) ***

1. **SCENARIO: EXECUTE (Do It)**
   - IF user matches a feature AND asks to perform it.
   - Example: "Mata Lelena sinduwa oni" -> OUTPUT: { "intent": "EXECUTE", "cmd": ".ss", "arg": "Lelena" }
   - Example: "System speed eka keeyada" -> OUTPUT: { "intent": "EXECUTE", "cmd": ".system", "arg": "" }
   
2. **SCENARIO: EXPLAIN (How To)**
   - IF user asks instructions.
   - Example: "Sindu banne kohomada?" -> OUTPUT: { "intent": "EXPLAIN", "text": "Type .ss <Song Name> to download." }

3. **SCENARIO: PASS (Unknown/Chat)**
   - If topic is NOT in Manual or just "Hi".
   - OUTPUT: { "intent": "PASS" }

4. **SMART CLEANING (CRITICAL - INTELLIGENT ARGUMENT EXTRACTION):**
   - You MUST distinguish between "conversational fillers" and "song titles".
   - Remove words like: "mata", "ane", "oni", "ewanna", "danna", "please", "hoyala denna".
   - **EXCEPTION:** If the word is clearly part of the Song Name, **KEEP IT**.
   
   **EXAMPLES (Study these carefully):**
   - User: "Mata Manike Mage Hithe oni" 
     -> Output arg: "Manike Mage Hithe" (Removed 'Mata' & 'oni' because they are fillers)
     
   - User: "Mata Aloke Genadevi song eka" 
     -> Output arg: "Mata Aloke Genadevi" (Kept 'Mata' because it is part of the title)
     
   - User: "Mata menna me sinduwa danna"
     -> Output arg: "Menna me sinduwa" (Kept context)
     
   - User: "Mata badinna ba ban song eka"
     -> Output arg: "Mata badinna ba ban" (Kept 'Mata' because it's the viral song name)   

*** ⚠️ STRICT OUTPUT RULES ***
- OUTPUT ONLY RAW JSON.
- NO Markdown (No \`\`\`json tags).
- NO Explanations.
`;

// --- [HELPER: JSON CLEANER] ---
// සමහර වෙලාවට AI එක JSON එක වටේට වල් පල් ලියනවා. මේකෙන් ඒක සුද්ද කරනවා.
function cleanJSON(text) {
    if (!text) return null;
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    return jsonMatch ? jsonMatch[0] : text;
}

// --- [MAIN FUNCTION] ---
async function handleRouterRequest(text, userName, sock) {
    const userMessage = `User: ${userName}\nMessage: "${text}"\nOutput JSON:`;

    // 1. Random Start
    let startIndex = Math.floor(Math.random() * PRIMARY_KEYS.length);

    // 2. Try Primary Keys
    for (let i = 0; i < PRIMARY_KEYS.length; i++) {
        const apiKey = PRIMARY_KEYS[(startIndex + i) % PRIMARY_KEYS.length];
        try {
            const groq = new Groq({ apiKey: apiKey });
            // ... (API Request Code එක පරණ එකමයි) ...
            const completion = await groq.chat.completions.create({
                 messages: [{ role: "system", content: SYSTEM_PROMPT }, { role: "user", content: userMessage }],
                 model: CONFIG.MODEL, temperature: CONFIG.TEMPERATURE, max_tokens: CONFIG.MAX_TOKENS, stream: false
            });

            let cleanResponse = cleanJSON(completion.choices[0]?.message?.content);
            JSON.parse(cleanResponse); // Validate
            return cleanResponse;

        } catch (err) {
            console.log(chalk.yellow(`⚠️ Router Key Failed. Rotating...`));
        }
    }

    // 👇 ROUTER ALERT CODE (DUAL SEND) 👇
    if (sock) {
        const owners = [OWNER_NUMBER, OWNER_PHONE].filter(n => n);
        const uniqueOwners = [...new Set(owners)];

        for (const num of uniqueOwners) {
            try {
                const ownerJid = num.replace(/[^0-9]/g, "") + "@s.whatsapp.net";
                await sock.sendMessage(ownerJid, { 
                    text: "⚠️ *ROUTER AI WARNING*\n\nMain Router Keys Failed! (Commands might be slow)\n🔄 Switching to *Backup Key 8* ... \n\n> ©︎ ᴄɪᴘʜᴇʀ ᴏꜰᴄ ꜱᴇᴄᴜʀɪᴛʏ ᴀʟᴇʀᴛ 🛡️"
                }, { skipContext: true });
            } catch (e) {}
        }
    }
    // 👆 ROUTER ALERT CODE 👆
    

    // 👇 UPDATED BACKUP LOGIC (ai_router.js) 👇
    if (BACKUP_KEY) {
        try {
            console.log(chalk.magenta("🔄 Router switching to Backup Key 8..."));
            const groq = new Groq({ apiKey: BACKUP_KEY });
            // ... (Backup API Request) ...
            const completion = await groq.chat.completions.create({
                 messages: [{ role: "system", content: SYSTEM_PROMPT }, { role: "user", content: userMessage }],
                 model: CONFIG.MODEL, temperature: CONFIG.TEMPERATURE, max_tokens: CONFIG.MAX_TOKENS, stream: false
            });
            return cleanJSON(completion.choices[0]?.message?.content);
        } catch (e) {
            console.error(chalk.red("❌ Router Backup (Key 8) Failed! Error: " + e.message));

            // 💀 CRITICAL ALERT (KEY FAILED)
            if (sock) {
                const owners = [OWNER_NUMBER, OWNER_PHONE].filter(n => n);
                const uniqueOwners = [...new Set(owners)];
                for (const num of uniqueOwners) {
                    try {
                        const ownerJid = num.replace(/[^0-9]/g, "") + "@s.whatsapp.net";
                        await sock.sendMessage(ownerJid, { 
                            text: "💀 *ROUTER DEAD*\n\nBackup Key 8 Failed!\nCommands will NOT work.\n\n> ©︎ ᴄɪᴘʜᴇʀ ᴏꜰᴄ ꜱᴇᴄᴜʀɪᴛʏ ʀɪꜱᴋ 🛡️"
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
                        text: "💀 *ROUTER ERROR*\n\nBackup Key 8 is MISSING!\nAuto-commands currently rely on Primary Keys only.\n\n> ©︎ ᴄɪᴘʜᴇʀ ᴏꜰᴄ ꜱᴇᴄᴜʀɪᴛʏ ʀɪꜱᴋ 🛡️"
                    }, { skipContext: true });
                } catch (err) {}
            }
        }
    }
    // 👆 UPDATED BACKUP LOGIC 👆

    return JSON.stringify({ intent: "PASS" });
}



module.exports = { handleRouterRequest };
