const fs = require('fs');
const { Canvas, loadImage } = require('skia-canvas');
const path = require('path');
const CONFIG = require('./config');
const Media = require('./media_logic'); 
const yts = require('yt-search'); 
const axios = require('axios');
const mongoose = require('mongoose');
const { exec } = require("child_process"); // FFmpeg run කරන්න ඕන කෑල්ල
const { downloadMediaMessage } = require('@whiskeysockets/baileys');

// ============================================================
// 📂 LOCAL FILE STORAGE (SIMPLE AFK SYSTEM)
// ============================================================
const AFK_FILE_PATH = path.join(__dirname, 'afk_db.json');

// ෆයිල් එක කියවලා ඩේටා ගන්නවා (Load Data)
let LOCAL_AFK_DB = {};
if (fs.existsSync(AFK_FILE_PATH)) {
    try {
        LOCAL_AFK_DB = JSON.parse(fs.readFileSync(AFK_FILE_PATH));
    } catch (e) {
        LOCAL_AFK_DB = {};
    }
}

// ඩේටා සේව් කරන ෆන්ෂන් එක (Save Data)
const saveLocalAfk = () => {
    fs.writeFileSync(AFK_FILE_PATH, JSON.stringify(LOCAL_AFK_DB, null, 2));
};

// ============================================================
// 📂 SYSTEM CONFIGURATION & ASSETS
// ============================================================
const GROUPS_DIR = CONFIG.FILES.groupsDir;
const GLOBAL_SETTINGS_FILE = CONFIG.FILES.settings;
const BAD_WORDS_FILE = CONFIG.FILES.badWords;


// 🖼️ DEFAULT IMAGE (Ensure 'assets/default.jpg' exists in your bot root)
const DEFAULT_IMG_PATH = path.join(__dirname, 'assets', 'default.jpg'); 

// 🧠 RUNTIME MEMORY (Volatile)
let ACTIVE_MATH_GAMES = {}; 
// බොට්ගේ මතකය (Timer එක Spam නොවී තියාගන්න)
let TIMER_CACHE = {};

// Ensure Database Directory Exists
if (!fs.existsSync(GROUPS_DIR)) fs.mkdirSync(GROUPS_DIR, { recursive: true });

// ============================================================
// 📡 LOAD GLOBAL DATA MODEL
// ============================================================
// index.js එකේ හැදූ GlobalData මොඩල් එක මෙතනට ගන්නවා
const GlobalData = mongoose.models.GlobalData || mongoose.model('GlobalData', new mongoose.Schema({
    _id: String, bannedUsers: Object, badWords: Array, settings: Object, videoUsage: Object
}));
// Random Facts Database
const FACTS = [
    "Honey never spoils.", "Octopuses have three hearts.", 
    "Bananas are berries.", "Water makes up about 60% of the human body.",
    "The Eiffel Tower can be 15 cm taller during the summer.",
    "A day on Venus is longer than a year on Venus."
];

// ============================================================
// 💾 MONGODB CONNECTION & SCHEMA
// ============================================================


const groupSchema = new mongoose.Schema({
    _id: String,       // Group ID
    isBotLocked: { type: Boolean, default: true }, // 🔥 Lock Status
    settings: Object,  // Welcome, Antilink etc.
    members: Object,
    afk_users: Object,
    smart_stats: Object
});

// Model එක කලින් හැදිලා නැත්නම් විතරක් හදනවා
const GroupDB = mongoose.models.GroupDB || mongoose.model('GroupDB', groupSchema);


// ============================================================
// 🛠️ NEW MONGODB FUNCTIONS (ASYNC)
// ============================================================
async function getGroupData(jid) {

    let data = await GroupDB.findById(jid).lean(); 
    
    if (!data) {
        const defaultData = {
            _id: jid,
            isBotLocked: true, 
            settings: {
                antilink: false, antibadword: false, antifake: false, 
                antiviewonce: false, antighost: true,
                autotiktok: true, autofb: true, autospotify: true, autoplaylist: false,
                welcome_sys: false, games_sys: false, rank_sys: false, extras_sys: false,
                welcome_msg: "Welcome to the community!", 
                bye_msg: "Goodbye!",
                auto_timer: false,   
                timer_start: "06:00", 
                timer_end: "22:00"    
            },
            members: {}, afk_users: {}, 
            smart_stats: { mood_score: { anger: 0, happy: 50, spam: 0 } }
        };
        await GroupDB.create(defaultData);
        return defaultData;
    }
    return data;
}

async function updateGroupData(jid, data) {
    // 🔥 FIX: findOneReplace වෙනුවට replaceOne පාවිච්චි කරමු.
    // මේකෙන් පරණ ඩේටා ඔක්කොම අයින් වෙලා, අලුත් එක විතරක් ඉතුරු වෙනවා (Loop එක නවතී).
    await GroupDB.replaceOne({ _id: jid }, data, { upsert: true });
}
// 🎨 [HELPER] CANVAS GENERATOR (Styles 1 & 3 Only)
async function getWelcomeCanvas(ppUrl, gName, count) {
    const size = 1024;
    const canvas = new Canvas(size, size);
    const ctx = canvas.getContext('2d');
    
    // Style 1 හෝ 3 විතරයි පාවිච්චි කරන්නේ
    const styleId = Math.random() > 0.5 ? 1 : 3; 
    const watermark = "CIPHER-MD VISUAL ENGINE v2.0";

    let img;
    try { 
        img = await loadImage(ppUrl || DEFAULT_IMG_PATH); 
    } catch (e) { 
        img = await loadImage(DEFAULT_IMG_PATH); 
    }

    // 1. Background Blur
    ctx.filter = 'blur(50px) brightness(0.5)';
    ctx.drawImage(img, -50, -50, size + 100, size + 100);
    ctx.filter = 'none';

    // 2. Styles Logic (1 & 3)
    if (styleId === 1) {
        ctx.strokeStyle = 'rgba(0, 242, 255, 0.1)';
        for (let i = 0; i < size; i += 60) {
            ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, size); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(size, i); ctx.stroke();
        }
    } else {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
        ctx.lineWidth = 1;
        for (let i = 0; i < 20; i++) {
            ctx.beginPath(); ctx.moveTo(Math.random() * size, Math.random() * size);
            ctx.lineTo(Math.random() * size, Math.random() * size); ctx.stroke();
        }
    }

    // 3. Highlight Beam
    ctx.save();
    const beamGrad = ctx.createLinearGradient(0, 0, size, size);
    beamGrad.addColorStop(0, 'rgba(0, 242, 255, 0)');
    beamGrad.addColorStop(0.5, 'rgba(0, 242, 255, 0.15)'); 
    beamGrad.addColorStop(1, 'rgba(0, 242, 255, 0)');
    ctx.fillStyle = beamGrad; ctx.rotate(-15 * Math.PI / 180);
    ctx.fillRect(-size, size / 3, size * 2, 150); ctx.restore();

    // 4. ✅ AVATAR CENTERED (පොටෝ එක හරි මැදට ගත්තා)
    const centerX = size / 2;
    const centerY = size / 2; // මැදටම ගත්තා
    const radius = 250; // පොඩ්ඩක් ලොකු කළා ලස්සන නිසා

    ctx.save();
    ctx.strokeStyle = '#00f2ff'; ctx.lineWidth = 12; ctx.shadowBlur = 40; ctx.shadowColor = '#00f2ff';
    ctx.beginPath(); ctx.arc(centerX, centerY, radius + 15, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    
    ctx.save();
    ctx.beginPath(); ctx.arc(centerX, centerY, radius, 0, Math.PI * 2); ctx.clip();
    ctx.drawImage(img, centerX - radius, centerY - radius, radius * 2, radius * 2); ctx.restore();

    // 5. ✅ TEXT LAYOUT (පිළිවෙළට සකස් කළා)
    ctx.textAlign = 'center';
    
    // 1. "W E L C O M E" Label (මැද රවුමට පහළින්)
    ctx.font = 'bold 60px sans-serif'; 
    ctx.strokeStyle = 'rgba(0, 242, 255, 0.8)';
    ctx.lineWidth = 3; 
    ctx.strokeText("W E L C O M E", centerX, centerY + radius + 120);

    // 2. Group Name & Count (මේක පොඩ්ඩක් ඉහළට ගත්තා)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)'; 
    ctx.font = '35px sans-serif';
    // කලින් තිබ්බ +210 වෙනුවට +190 ට ගත්තා
    ctx.fillText(`${gName} • MEMBER #${count}`, centerX, centerY + radius + 190);

    // 3. Watermark (මේක තවත් පල්ලෙහාට කරා)
    ctx.globalAlpha = 0.3; 
    ctx.font = 'bold 25px sans-serif'; 
    ctx.fillStyle = '#ffffff';
    // කලින් තිබ්බ size - 50 වෙනුවට size - 30 ට ගත්තා
    ctx.fillText(watermark, centerX, size - 30);

    return await canvas.toBuffer('png');
}

async function handleGroupEvent(sock, update) {
    const { id, participants, action } = update;
    
    // 1. Global & Local Switch Check
    const gData = await GlobalData.findById("bot_master_data");
    const GLOBAL_SETTINGS = gData?.settings || { g_welcome: true };
    if (GLOBAL_SETTINGS.g_welcome === false) return;

    let db = await getGroupData(id); 
    if (!db?.settings?.welcome_sys) return;

    // 2. Fetch Group Metadata
    let groupMeta;
    try { 
        groupMeta = await sock.groupMetadata(id); 
    } catch(e) { 
        groupMeta = { subject: 'Community', participants: [] }; 
    }

if (action === 'add') {
        for (const participant of participants) {
            const userJid = participant.id || String(participant);
            if (!userJid.includes('@')) continue;

            // 🕒 1. ටයිම් එක හදාගමු
            const date = new Date().toLocaleDateString('en-GB');
            const time = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

            // 👤 2. [ULTIMATE NAME RESOLVER] - නම්බර් එක වෙනුවට නම ගැනීම
            let userName = userJid.split('@')[0]; // Default එක නම්බර් එක
            
            try {
                // ක්‍රමය A: බොට්ගේ Contact Store එකෙන් නම බැලීම
                const contactName = await sock.getName(userJid);
                
                if (contactName && !contactName.includes('@')) {
                    userName = contactName;
                } else {
                    // ක්‍රමය B: සර්වර් එකෙන් Notify Name එක කෙලින්ම ඉල්ලීම
                    const [res] = await sock.onWhatsApp(userJid);
                    if (res && res.notify) {
                        userName = res.notify;
                    }
                }
            } catch (e) {
                userName = userJid.split('@')[0]; // ඔක්කොම අවුල් නම් නම්බර් එක
            }

            // 🖼️ 3. ප්‍රොෆයිල් පික්චර් එක ගැනීම
            let ppUrl;
            try { ppUrl = await sock.profilePictureUrl(userJid, 'image'); } catch (e) { ppUrl = null; }
            
            // 🎨 4. කැන්වස් එක ඇඳීම (දැන් නම හරියටම පාස් වෙනවා)
           const canvasBuffer = await getWelcomeCanvas(ppUrl, groupMeta.subject, groupMeta.participants.length);

            // 👋 5. වෙල්කම් මැසේජ් එක
            const welcomeCaption = `
┏━━━━〔✨𝐖𝐄𝐋𝐂𝐎𝐌𝐄 〕━━━┓
┃
┃ 👤 *Member:* @${userName}
┃ 🏠 *Group:* ${groupMeta.subject}
┃ 🔢 *Count:* #${groupMeta.participants.length}
┃ 📅 *Joined:* ${date} at ${time}
┃
┣━━━━━━━━━━━━━━━━━━━┫
┃
┃ Hello and warm greetings! 👋
┃
┃ We are thrilled to have 
┃  you here.
┃
┃ Please verify the rules and
┃  make yourself at home.
┃
┗━━━━━━━━━━━━━━━━━━━┛

❝ _${db.settings.welcome_msg}_ ❞
            `.trim();

            // 🚀 6. පින්තූරය යැවීම
            await sock.sendMessage(id, { 
                image: canvasBuffer, 
                caption: welcomeCaption, 
                mentions: [userJid] 
            });
        }
    }
}    
// ============================================================
// ⚙️ MAIN LOGIC CONTROLLER
// ============================================================
async function handleGroupLogic(sock, msg, text, sender, from, isOwner) {
    if (!from.endsWith('@g.us')) return; 

    // 1. Global Settings & Bad Words (Database Fix)
    const gData = await GlobalData.findById("bot_master_data");
    
    // 👇 Playlist Fix: පරණ Database එකක් වුනත් වැඩ කරන්න බලෙන්ම හදනවා
    let GLOBAL_SETTINGS = gData?.settings || {};
    if (GLOBAL_SETTINGS.g_playlist === undefined) GLOBAL_SETTINGS.g_playlist = true;
    if (GLOBAL_SETTINGS.media === undefined) GLOBAL_SETTINGS.media = true;

    const BAD_WORDS = gData?.badWords || [];

    let db = await getGroupData(from); 

    // 🔥 AUTO-FIX: Settings නැත්නම් බොට් ක්‍රෑෂ් නොවී Default ටික දාගන්නවා
    if (!db.settings) {
        // console.log(`♻️ Auto-Healing Group Data: ${from}`);
        db.settings = {
            antilink: false, antibadword: false, antifake: false, 
            antiviewonce: false, antighost: true,
            autotiktok: true, autofb: true, autospotify: true, autoplaylist: false,
            welcome_sys: false, games_sys: false, rank_sys: false, extras_sys: false,
            welcome_msg: "Welcome!", bye_msg: "Bye!",
            auto_timer: false, timer_start: "06:00", timer_end: "22:00"
        };
    }

    let settings = db.settings; // දැන් මේක කවදාවත් undefined වෙන්නේ නෑ
    let saveNeeded = false;
    
    // 2. Participants විස්තර ගන්නවා (Admin කවුද බලන්න)
    let participants = [];
    try { participants = (await sock.groupMetadata(from)).participants; } catch(e) {}
    const mentions = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
    const senderNum = sender.split('@')[0];
    const isSenderAdmin = isOwner || participants.some(p => p.id.includes(senderNum) && (p.admin === 'admin' || p.admin === 'superadmin'));
    const botNum = sock.user.id.split(':')[0];
    const isBotAdmin = participants.some(p => p.id.includes(botNum) && (p.admin === 'admin' || p.admin === 'superadmin'));

   // ============================================================
    // 🔒 3. ADMIN GATEKEEPER (DUAL CHECK - JID & LID)
    // ============================================================
    
    // 1. බොට්ගේ IDs දෙකම ගන්නවා (Phone Number & Long ID)
    const me = sock.authState?.creds?.me || {};
    const botJid = me.id || sock.user?.id || "";   // සාමාන්‍ය ෆෝන් නම්බර් එක
    const botLid = me.lid || "";                   // ඔයා ඔය දකින දිග LID එක

    // දෙකේම අගිසි කපලා නම්බර් ටික විතරක් ගන්නවා
    const botNumber = botJid.split(':')[0].split('@')[0]; 
    const botLidNumber = botLid.split(':')[0].split('@')[0];

    // Debug: ඔයාට Console එකේ බලාගන්න පුලුවන් IDs දෙකම
    // console.log(`🤖 Identity Check: Phone=${botNumber} | LID=${botLidNumber}`);

    // 2. Command Check
    const cmdText = text.toLowerCase().trim();
    const isUnlockCmd = cmdText.startsWith('.activate') || cmdText.startsWith('.unlock');
    const isLockCmd = cmdText.startsWith('.lock') || cmdText.startsWith('.deactivate');

    // 3. 🔥 IS BOT MENTIONED? (දෙකෙන් ඕනම එකක් මැච් වුනොත් හරි)
    const isBotMentioned = (
        // A. Mention List එකේ Phone Number එක හෝ LID එක තියෙනවද?
        mentions.some(jid => jid.includes(botNumber) || jid.includes(botLidNumber)) || 
        
        // B. බොට්ගේ මැසේජ් එකකට Reply කරලද? (දෙකම චෙක් කරනවා)
        (msg.message?.extendedTextMessage?.contextInfo?.participant?.includes(botNumber)) ||
        (msg.message?.extendedTextMessage?.contextInfo?.participant?.includes(botLidNumber)) ||

        // C. Text එකේ @ ගහලා නම්බර් එක ගහලද? (Phone Num හෝ LID)
        text.includes("@" + botNumber) || 
        text.includes("@" + botLidNumber)
    );
    // ============================================================
    // 💤 SIMPLE AFK SYSTEM (LOGIC PART)
    // ============================================================
    
    // 1. Welcome Back (AFK ඉවත් කිරීම)
    // මේක Lock එකට කලින් දුවන්න ඕනේ.
    const isAfkCmdCheck = text.toLowerCase().startsWith('.afk') || text.toLowerCase().startsWith('.setafk');

    // ලිස්ට් එකේ ඉන්න කෙනෙක් නම්, සහ මේ ගහන්නේ .afk කමාන්ඩ් එක නෙවෙයි නම් විතරක් අයින් කරනවා
    if (LOCAL_AFK_DB[sender] && !isAfkCmdCheck) {
        delete LOCAL_AFK_DB[sender];
        saveLocalAfk(); // Save Changes
        
        await sock.sendMessage(from, { 
            text: `👋 *Welcome Back* @${senderNum}!\n✅ AFK Removed.`, 
            mentions: [sender] 
        }, { quoted: msg });
    }

    // 2. Mention Alert (කවුරු හරි AFK කෙනෙක්ව ටැග් කළොත්)
    if (mentions.length > 0) {
        for (let m of mentions) {
            if (LOCAL_AFK_DB[m]) {
                const info = LOCAL_AFK_DB[m];
                const afkTime = new Date(info.time).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
                const senderName = msg.pushName || senderNum;

                // A. Group Reply
                await sock.sendMessage(from, { 
                    text: `🤫 *Shh!* @${m.split('@')[0]} is currently AFK.\n📝 Reason: ${info.reason}\n⏰ Since: ${afkTime}`, 
                    mentions: [m] 
                }, { quoted: msg });

                // B. Inbox Alert (DM) - රහසින් කියනවා
                try {
                    let groupSubject = "Unknown Group";
                    try { const gMeta = await sock.groupMetadata(from); groupSubject = gMeta.subject; } catch(e) {}

                    const alertMsg = `🔔 *YOU WERE MENTIONED!* \n👤 *By:* ${senderName}\n🏠 *Group:* ${groupSubject}\n📝 *Message:* "${text.substring(0, 100)}..."\n_Reason: You are AFK_`;
                    await sock.sendMessage(m, { text: alertMsg });
                } catch (err) {}
            }
        }
    }
    // ============================================================
    // 🔓 UNLOCK LOGIC
    // ============================================================
    if (db.isBotLocked) {
        if (isUnlockCmd) {
            // Admin නම් සහ (Phone එක හෝ LID එක) Tag කරලා නම්
            if (isSenderAdmin && isBotMentioned) {
                db.isBotLocked = false;
                await updateGroupData(from, { isBotLocked: false });
                await sock.sendMessage(from, { text: "🔓 *Bot Activated!*\nSystem is now Online." });
                return true;
            } 
            else if (isSenderAdmin && !isBotMentioned) {
                await sock.sendMessage(from, { text: "⚠️ To unlock, please tag me!\nExample: .unlock @BotName" });
            }
        }
        return false; 
    }
    // ============================================================
    // 🔒 LOCK LOGIC
    // ============================================================
    if (isLockCmd) {
        if (isSenderAdmin) {
            db.isBotLocked = true;
            await updateGroupData(from, { isBotLocked: true });
            await sock.sendMessage(from, { text: "🔒 *Bot Locked!*\nSystem Offline." });
            return false;
        }
    }
    // ============================================================
    // 🛡️ 3. SECURITY & AUTOMATION
    // ============================================================
    
    // A. Anti-Fake (Foreign Numbers)
    if (settings.antifake && !isSenderAdmin) {
        if (senderNum.startsWith('212') || senderNum.startsWith('92') || senderNum.startsWith('1')) {
            if (isBotAdmin) { 
                await sock.sendMessage(from, { text: "🚫 *Security Alert:* Fake/Foreign number detected. Banned." }); 
                await sock.groupParticipantsUpdate(from, [sender], "remove"); 
            }
            return;
        }
    }

    // B. Anti-Link (Smart Whitelist)
    if (settings.antilink && !isSenderAdmin) {
        const links = text.match(/(https?:\/\/[^\s]+)/g);
        if (links) {
            const whitelist = ['google.com', 'youtube.com', 'youtu.be', 'facebook.com', 'instagram.com', 'twitter.com', 'tiktok.com', 'spotify.com'];
            
            // Check if link is NOT in whitelist
            const isBadLink = links.some(link => !whitelist.some(w => link.includes(w))); 
            // Explicitly block WhatsApp Group links even if whitelisted
            const isGroupLink = links.some(l => l.includes('chat.whatsapp.com'));

            if (isBadLink || isGroupLink) {
                if (isBotAdmin) { 
                    await sock.sendMessage(from, { delete: msg.key }); 
                    await sock.sendMessage(from, { text: `⚠️ *Link Removed!* @${senderNum}`, mentions: [sender] });
                } else {
                    await sock.sendMessage(from, { text: `⚠️ *Links are prohibited!*` });
                }
                return;
            }
        }
    }

    // C. Anti-Ghost (Spam Tag Detection)
    if (settings.antighost && !isSenderAdmin && mentions.length > 5) {
        if (isBotAdmin) await sock.sendMessage(from, { delete: msg.key });
        await sock.sendMessage(from, { text: `🚫 *Anti-Spam:* Excessive tagging is not allowed.` });
        return;
    }

    // D. Anti-Badword
    if (settings.antibadword && !isSenderAdmin && BAD_WORDS.length > 0) {
        if (BAD_WORDS.some(w => text.toLowerCase().includes(w.toLowerCase()))) {
            if (isBotAdmin) await sock.sendMessage(from, { delete: msg.key });
            await sock.sendMessage(from, { text: `⚠️ *Language Warning!*` });
            return;
        }
    }

    // E. Anti-ViewOnce (Detect & Reveal)
    if (settings.antiviewonce && msg.message?.viewOnceMessageV2) {
        const vo = msg.message.viewOnceMessageV2.message;
        const type = Object.keys(vo)[0];
        const media = await sock.downloadMediaMessage(msg, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage });
        
        let caption = `👁️ *Anti-ViewOnce Detected*\n👤 User: @${senderNum}`;
        if (vo[type].caption) caption += `\n📝 Caption: ${vo[type].caption}`;

        await sock.sendMessage(from, { [type === 'imageMessage' ? 'image' : 'video']: media, caption: caption, mentions: [sender] });
        return;
    }

    // ============================================================
    // 🔗 4. AUTO MEDIA DOWNLOADERS (DEBUG MODE 🛠️)
    // ============================================================
    if (!text.startsWith('.')) {
        // [DEBUG] ලින්ක් එක බොට්ට පේනවද බලන්න
        console.log(`🔍 [MEDIA DEBUG] Message: ${text.substring(0, 50)}...`);
        console.log(`⚙️ [SETTINGS CHECK] Media=${GLOBAL_SETTINGS.media} | PlaylistGlobal=${GLOBAL_SETTINGS.g_playlist} | GroupAuto=${settings.autoplaylist}`);

        if (GLOBAL_SETTINGS.media) {
            
            // 1. YouTube Playlist Detection
            if (text.includes('youtube.com/playlist')) {
                 console.log("✅ [MEDIA DEBUG] Playlist Link Identified!");

                 if (settings.autoplaylist && GLOBAL_SETTINGS.g_playlist) {
                     console.log("🚀 [MEDIA DEBUG] Starting Playlist Download...");
                     
                     await sock.sendMessage(from, { text: "🔄 *Playlist Detected:* Processing songs..." });
                     
                     try {
                         let listId = text.match(/[?&]list=([^#\&\?]+)/)?.[1];
                         console.log(`🆔 [MEDIA DEBUG] List ID: ${listId}`);
                         
                         if(listId) {
                             const search = await yts({ listId: listId });
                             if (!search || !search.videos) {
                                 console.log("❌ [MEDIA DEBUG] No videos found in playlist.");
                                 return;
                             }
                             
                             const vids = search.videos.slice(0, 10); // පලවෙනි සින්දු 10
                             console.log(`🎵 [MEDIA DEBUG] Found ${vids.length} songs.`);

                             for(let v of vids) {
                                 console.log(`⬇️ [MEDIA DEBUG] Queuing: ${v.title}`);
                                 await Media.handleSong(sock, from, `.ss https://youtu.be/${v.videoId}`);
                                 await new Promise(r => setTimeout(r, 15000)); 
                             }
                             await sock.sendMessage(from, { text: "✅ Playlist Download Complete." });
                         } else {
                             console.log("❌ [MEDIA DEBUG] Could not extract List ID.");
                         }
                     } catch(e) {
                         console.log("💥 [MEDIA DEBUG] Playlist Error:", e);
                     }

                 } else {
                     console.log("⚠️ [MEDIA DEBUG] Feature Disabled! (Check Group or Global Settings)");
                 }
            }

            // Other Downloaders (TikTok, FB etc. - Keep them simple)
            if (settings.autotiktok && GLOBAL_SETTINGS.tiktok && text.includes('tiktok.com')) await Media.downloadTikTok(text, sock, from);
            if (settings.autofb && GLOBAL_SETTINGS.fb && (text.includes('facebook.com') || text.includes('fb.watch'))) await Media.downloadFB(text, sock, from);
            if (settings.autospotify && GLOBAL_SETTINGS.spotify && (text.includes('spotify.com') || text.includes('spotify.link'))) await Media.downloadSpotify(text, sock, from);
        }
        return;
    }

    // ============================================================
    // 🚀 5. COMMAND EXECUTION CENTER
    // ============================================================
    const parts = text.trim().split(' ');
    const rawCmd = parts[0].toLowerCase();
    const args = parts.slice(1);
    const argText = args.join(" ");

    // 🔥 COMPLETE COMMAND MAP
    const cmdMap = {
        // Admin Panel
        '.admin': '.panel', '.panel': '.panel', '.menu': '.panel',
        
        // User Actions
        '.k': '.kick', '.kick': '.kick', '.remove': '.kick',
        '.a': '.add', '.add': '.add',
        '.p': '.promote', '.promote': '.promote',
        '.d': '.demote', '.demote': '.demote',
        '.w': '.warn', '.warn': '.warn',
        '.mt': '.mute', '.mute': '.mute',
        '.umt': '.unmute', '.unmute': '.unmute',
        '.h': '.hidetag', '.hidetag': '.hidetag',
        '.del': '.delete', '.delete': '.delete',
        '.tagall': '.tagall', '.tagadmins': '.tagadmins',
        
        // System Toggles
        '.wel': '.welcome', '.welcome': '.welcome',
        '.gm': '.games', '.games': '.games',
        '.rnk': '.rank', '.rank': '.rank',
        '.ex': '.extras', '.extras': '.extras',
        
        // Security Toggles
        '.alink': '.antilink', '.antilink': '.antilink',
        '.abw': '.antibadword', '.antibadword': '.antibadword',
        '.afake': '.antifake', '.antifake': '.antifake',
        '.avo': '.antiviewonce', '.antiviewonce': '.antiviewonce',
        '.aghost': '.antighost', '.antighost': '.antighost',
        
        // Media Toggles
        '.att': '.autotiktok', '.autotiktok': '.autotiktok',
        '.afb': '.autofb', '.autofb': '.autofb',
        '.asp': '.autospotify', '.autospotify': '.autospotify',
        '.plist': '.playlist', '.playlist': '.playlist',
        
        // Public Tools
        '.g': '.google', '.google': '.google',
        '.s': '.sticker', '.sticker': '.sticker',
        '.afk': '.setafk', '.setafk': '.setafk',
        '.dic': '.define', '.define': '.define',
        '.ping': '.ping', '.ss': '.ss', '.weather': '.weather',

        // Games
        '.math': '.math', '.ship': '.ship', '.rank': '.rank', '.fact': '.fact',

        // Configuration
        '.setname': '.setname', '.setdesc': '.setdesc', 
        '.setwelcome': '.setwelcome', '.setbye': '.setbye',
        '.addbadword': '.addbadword', '.resetgroup': '.resetgroup'
    };
    
    const cmd = cmdMap[rawCmd] || rawCmd;
    // ---------------------------------------------------
    // ⏰ AUTO TIMER COMMANDS (ADMIN ONLY)
    // ---------------------------------------------------
    if (cmd === '.auto') {
        if (!isSenderAdmin) return sock.sendMessage(from, { text: "🚫 Admins Only!" });
        
        let times = argText.split(','); // Input: 7.30,22
        if (times.length !== 2) return sock.sendMessage(from, { text: "⚠️ Example: .auto 7.30,22.00" });

        let start = parseTime(times[0]);
        let end = parseTime(times[1]);

        if (!start || !end) return sock.sendMessage(from, { text: "❌ Invalid Time!" });

        settings.timer_start = start;
        settings.timer_end = end;
        settings.auto_timer = true;
        saveNeeded = true; // Database Save

        await sock.sendMessage(from, { text: `⏰ *Timer Set!* (Active)\n🟢 Start: ${start}\n🔴 End: ${end}` });
    }

    if (cmd === '.timer') {
        if (!isSenderAdmin) return sock.sendMessage(from, { text: "🚫 Admins Only!" });
        if (args[0] === 'on') { settings.auto_timer = true; saveNeeded = true; await sock.sendMessage(from, { text: "⏰ Timer ON" }); }
        else if (args[0] === 'off') { settings.auto_timer = false; saveNeeded = true; await sock.sendMessage(from, { text: "⏰ Timer OFF" }); }
    }

    // ---------------------------------------------------
    // 🔥 MODERN ADMIN PANEL (Updated with New Features)
    // ---------------------------------------------------
    if (cmd === '.panel') {
        if (!isSenderAdmin) return sock.sendMessage(from, { text: "🚫 *Access Denied:* Admins Only." });
        
        const s = (v) => v ? '🟢' : '🔴'; // Status Indicators
        
        const menuText = `
┏━━━〔 🛡️ 𝐆𝐑𝐎𝐔𝐏 𝐂𝐎𝐍𝐓𝐑𝐎𝐋 〕━━━┓
┃
┃ 👮 *Admin:* @${senderNum}
┃ 🏠 *Group:* ${from.split('@')[0]}
┃
┣━━ ⚙️ *SYSTEM SETTINGS* ━━━━━┫
┃
┃ ${s(settings.welcome_sys)} Welcome    
┃ ${s(settings.rank_sys)} Rank       
┃ ${s(settings.games_sys)} Games
┃ ${s(settings.auto_timer)} Auto-Timer
┃
┣━━ 🔒 *SECURITY PROTOCOLS* ━━┫
┃
┃ ${s(settings.antilink)} Anti-Link
┃ ${s(settings.antibadword)} Bad-Word
┃ ${s(settings.antifake)} Anti-Fake
┃ ${s(settings.antighost)} Anti-Spam
┃
┣━━ ⚡ *COMMAND CENTER* ━━━━━━┫
┃
┃ 👥 *Users:* .kick .add .promote .demote
┃ 🔒 *Chat:* .mute .unmute .lock .unlock
┃ 📢 *Notify:* .hidetag .tagall
┃ ⏰ *Timer:* .auto [start],[end]
┃  
┗━━━━━━━━━━━━━━━━━━━━━━┛
> 📢 *Official Channel:* ${CONFIG.CHANNEL_LINK}
_Type any command above to toggle or execute._
`;

       // Send to INBOX (Updated with Config Link)
        await sock.sendMessage(sender, { 
            image: { url: CONFIG.MENU_IMAGE }, 
            caption: menuText 
        });
        
      
        await sock.sendMessage(from, { text: "📩 *Dashboard Sent!* Please check your inbox." });

    }
     // ============================================================
    // 💤 SET AFK COMMAND (COMMAND PART)
    // ============================================================
    if (cmd === '.setafk' || cmd === '.afk') {
        const reason = argText || "Busy";
        
        // 1. ෆයිල් සිස්ටම් එකට දානවා (නම්බර් එකයි, ගෲප් එකයි, වෙලාවයි)
        LOCAL_AFK_DB[sender] = {
            reason: reason,
            time: Date.now(),
            fromGroup: from 
        };
        saveLocalAfk(); // ෆයිල් එක Save කරනවා

        // 2. මැසේජ් එක යවනවා
        await sock.sendMessage(from, { 
            text: `💤 *AFK Activated!*\n📝 Reason: ${reason}\n\n_I will notify you in Inbox if someone tags you._` 
        });
    }
    
    // ---------------------------------------------------
    // 🎮 GAMES & FUN
    // ---------------------------------------------------
    if (settings.games_sys && GLOBAL_SETTINGS.g_games !== false) {
        if (cmd === '.math') {
            const a = Math.floor(Math.random() * 50) + 1;
            const b = Math.floor(Math.random() * 50) + 1;
            ACTIVE_MATH_GAMES[from] = { answer: a + b, time: Date.now() };
            await sock.sendMessage(from, { text: `🧠 *Math Challenge*\nCalculate: ${a} + ${b} = ?` });
        }
        if (cmd === '.ship') {
            const p = Math.floor(Math.random() * 100);
            await sock.sendMessage(from, { text: `💘 *Love Calculator*\n@${senderNum} ❤️ @${mentions[0]?.split('@')[0] || "Someone"}\nMatch Score: ${p}%`, mentions: [sender, mentions[0] || sender] });
        }
        if (cmd === '.fact') await sock.sendMessage(from, { text: `💡 *Did you know?*\n${FACTS[Math.floor(Math.random() * FACTS.length)]}` });
    }

    // ---------------------------------------------------
    // 👮 ADMIN ACTIONS & TOGGLES
    // ---------------------------------------------------
    if (isSenderAdmin) {
        // Feature Toggles
        const toggle = async (k, n) => { 
            settings[k] = args[0] === 'on' ? true : (args[0] === 'off' ? false : !settings[k]); 
            saveNeeded = true; 
            await sock.sendMessage(from, { text: `${n}: ${settings[k] ? '✅ ENABLED' : '🔴 DISABLED'}` }); 
        };
        
        if (cmd === '.welcome') await toggle('welcome_sys', 'Welcome Msg');
        if (cmd === '.games') await toggle('games_sys', 'Games System');
        if (cmd === '.rank') await toggle('rank_sys', 'Ranking System');
        if (cmd === '.extras') await toggle('extras_sys', 'Extra Tools');
        
        if (cmd === '.antilink') await toggle('antilink', 'Anti-Link Protection');
        if (cmd === '.antibadword') await toggle('antibadword', 'Profanity Filter');
        if (cmd === '.antifake') await toggle('antifake', 'Fake Number Blocker');
        if (cmd === '.antiviewonce') await toggle('antiviewonce', 'Anti-ViewOnce');
        if (cmd === '.antighost') await toggle('antighost', 'Anti-Spam Tagging');
        
        if (cmd === '.autotiktok') await toggle('autotiktok', 'Auto TikTok Downloader');
        if (cmd === '.autofb') await toggle('autofb', 'Auto Facebook Downloader');
        if (cmd === '.autospotify') await toggle('autospotify', 'Auto Spotify Downloader');
        if (cmd === '.playlist') await toggle('autoplaylist', 'Auto YouTube Playlist');

        // Group Actions
        const doAct = async (act, usrs) => {
            if (!isBotAdmin) return sock.sendMessage(from, { text: "❌ *Error:* Bot requires Admin privileges." });
            if (!usrs.length) return sock.sendMessage(from, { text: "⚠️ You must tag a user." });
            await sock.sendMessage(from, { text: `⏳ Processing ${usrs.length} users...` });
            for (const u of usrs) { try { await sock.groupParticipantsUpdate(from, [u], act); await new Promise(r=>setTimeout(r,500)); } catch(e) {} }
            await sock.sendMessage(from, { text: "✅ Operation Successful." });
        };
        
        if (cmd === '.kick') await doAct("remove", mentions);
        if (cmd === '.add') await doAct("add", mentions);
        if (cmd === '.promote') await doAct("promote", mentions);
        if (cmd === '.demote') await doAct("demote", mentions);
        
        if (cmd === '.mute') { await sock.groupSettingUpdate(from, 'announcement'); await sock.sendMessage(from, { text: "🔒" }); }
        if (cmd === '.unmute') { await sock.groupSettingUpdate(from, 'not_announcement'); await sock.sendMessage(from, { text: "🔓" }); }
        
        if (cmd === '.hidetag') await sock.sendMessage(from, { text: argText || "📢 *Attention!*", mentions: participants.map(p=>p.id) });
        if (cmd === '.tagall') {
             let txt = `📢 *GROUP ANNOUNCEMENT*\n${argText}\n\n`;
             for (let p of participants) txt += `➥ @${p.id.split('@')[0]}\n`;
             await sock.sendMessage(from, { text: txt, mentions: participants.map(p=>p.id) });
        }
        
        if (cmd === '.delete') {
            if (msg.message.extendedTextMessage?.contextInfo?.stanzaId) {
                const key = { remoteJid: from, id: msg.message.extendedTextMessage.contextInfo.stanzaId, participant: msg.message.extendedTextMessage.contextInfo.participant };
                await sock.sendMessage(from, { delete: key });
            }
        }
        
        if (cmd === '.setwelcome') { settings.welcome_msg = argText; saveNeeded = true; await sock.sendMessage(from, { text: "✅ Welcome Message Updated" }); }
        if (cmd === '.setbye') { settings.bye_msg = argText; saveNeeded = true; await sock.sendMessage(from, { text: "✅ Goodbye Message Updated" }); }
        if (cmd === '.setname') await sock.groupUpdateSubject(from, argText); 
        if (cmd === '.setdesc') await sock.groupUpdateDescription(from, argText); 
        
       if (cmd === '.addbadword' && args[0]) { 
            // කුණුහරුපයක් ඇඩ් කරන්න Global Data අප්ඩේට් කරනවා
            await GlobalData.findByIdAndUpdate("bot_master_data", { $push: { badWords: args[0] } }, { upsert: true });
            sock.sendMessage(from, { text: `✅ Word "${args[0]}" added to Global Blocklist.` }); 
        }

        if (cmd === '.resetgroup') { 
            // MongoDB එකෙන් ගෲප් එක ඩිලීට් කරනවා (Reset)
            await GroupDB.findByIdAndDelete(from);
            sock.sendMessage(from, { text: "⚠️ Group Configurations Reset to Default." }); 
        }
    }

    if (saveNeeded) await updateGroupData(from, db);
    return true;
}
// 🕒 Helper Function: වෙලාව හරියට හදාගන්න (Time Parser)
function parseTime(input) {
    if (!input) return null;
    let clean = input.trim().replace('.', ':');
    let parts = clean.split(':');
    let h = parseInt(parts[0]);
    let m = parts[1] ? parseInt(parts[1]) : 0;
    if (isNaN(h) || h < 0 || h > 23) return null;
    if (isNaN(m) || m < 0 || m > 59) return null;
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
}

module.exports = { handleGroupLogic, handleGroupEvent };
