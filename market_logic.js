const mongoose = require('mongoose');
const WebSocket = require('ws'); 
const axios = require('axios');
const fs = require('fs');

// ============================================================
// 💾 1. DATABASE ACCESS (DIRECT DRIVER METHOD)
// ============================================================
function getGroupCollection() {
    return mongoose.connection.collection('groupdbs');
}

// ============================================================
// 🧠 2. GLOBAL CACHE MEMORY
// ============================================================
let GROUP_LIST_CACHE = []; 
let COIN_COOLDOWNS = {}; // එකම කොයින් එක ගැන ආයේ මැසේජ් යවන්න වෙලාව බලන්න

// ============================================================
// 🖼️ 3. CHART IMAGE GENERATOR (REAL-TIME CHARTS)
// ============================================================
async function getMarketImage(symbol) {
    try {
        // 🔥 ඔයාගේ Hugging Face Chart Server URL එක
        const HF_API_URL = "https://shaluka123-biologic.hf.space/generate"; 
        
        // Chart Server එකට Coin Symbol එක යවනවා (උදා: BTCUSDT)
        const response = await axios.post(HF_API_URL, {
            title: symbol
        }, { responseType: 'arraybuffer', timeout: 10000 });
        
        return Buffer.from(response.data, 'binary');
    } catch (e) {
        console.log("Chart Gen Error (Ignored):", e.message);
        return null; 
    }
}

// Text Panel Generator (Menus සඳහා)
function getTextPanel(title, status, details) {
    let panel = `┏━━━〔 ${status ? '🟢' : '🔴'} ${title} 〕━━━┓\n┃\n`;
    details.forEach(line => { panel += `┃ ${line}\n`; });
    panel += `┃\n┗━━━━━━━━━━━━━━━━━━━━━━┛\n> System: Active`;
    return panel;
}

// ============================================================
// ⚙️ 4. MAIN COMMAND HANDLER
// ============================================================
async function handleMarket(sock, msg, text, sender, from, isOwner) {
    const args = text.trim().split(/\s+/);
    const cmd = args[0].toLowerCase();
    
    // --------------------------------------------------------
    // 🛡️ OWNER CONTROL PANEL (.market)
    // --------------------------------------------------------
    if (cmd === '.market') {
        if (!isOwner) return sock.sendMessage(from, { text: "⛔ *Access Denied*" });

        const subCmd = args[1];

        // A. LIST GROUPS (IMPROVED DISPLAY)
        if (subCmd === 'list') {
            const allGroups = await sock.groupFetchAllParticipating();
            GROUP_LIST_CACHE = []; 
            let listMsg = `┏━━━〔 🛡️ 𝐌𝐀𝐑𝐊𝐄𝐓 𝐂𝐎𝐍𝐓𝐑𝐎𝐋 〕━━━┓\n┃\n`;
            let counter = 1;

            for (const jid in allGroups) {
                const metadata = allGroups[jid];
                const groupName = metadata.subject || "Unknown Group";
                
                // 🔥 Direct DB Check
                const db = await getGroupCollection().findOne({ _id: jid });
                
                // Permission Check
                const p = db?.owner_perms || { crypto: false, arb: false, nft: false, price: false };
                const isLocked = db?.isBotLocked === true;

                // Status Icons
                const lockIcon = isLocked ? '🔒' : '🔓';
                const cIcon = p.crypto ? '🟢' : '🔴';
                const aIcon = p.arb ? '🟢' : '🔴';
                const nIcon = p.nft ? '🟢' : '🔴';
                const prIcon = p.price ? '🟢' : '🔴';

                // Cache Update
                GROUP_LIST_CACHE.push({ id: counter, jid: jid, name: groupName });

                // Display Line
                listMsg += `┃ *${counter}.* ${groupName}\n`;
                listMsg += `┃ ${lockIcon} Bot | 📈C:${cIcon} 🔄A:${aIcon} 🎨N:${nIcon} 🛍️P:${prIcon}\n`;
                listMsg += `┃ ----------------------\n`;
                counter++;
            }
            listMsg += `┃\n┗━━━━━━━━━━━━━━━━━━━━━━┛\n\n👉 Unlock Example:\n.market unlock 1 crypto`;
            return sock.sendMessage(from, { text: listMsg });
        }

        // B. UNLOCK / LOCK Logic
        if (subCmd === 'unlock' || subCmd === 'lock') {
            const targetIndex = parseInt(args[2]);
            const service = args[3];
            
            // 🔥 TYPO VALIDATION (නම වරදින එක නවත්තන්න)
            const validModules = ['crypto', 'arb', 'nft', 'price', 'all'];
            if (!validModules.includes(service)) {
                return sock.sendMessage(from, { text: "❌ Invalid Module Name!\nUse: crypto, arb, nft, price, all" });
            }

            const isUnlock = subCmd === 'unlock';
            if (!GROUP_LIST_CACHE.length) return sock.sendMessage(from, { text: "⚠️ Run .market list first" });
            const targetGroup = GROUP_LIST_CACHE.find(g => g.id === targetIndex);
            if (!targetGroup) return sock.sendMessage(from, { text: "❌ Invalid ID" });

            const updateField = {};
            if (service === 'all') {
                updateField['owner_perms'] = { crypto: isUnlock, arb: isUnlock, nft: isUnlock, price: isUnlock };
            } else {
                updateField[`owner_perms.${service}`] = isUnlock;
            }

            // 🔥 Direct DB Update with Safe Insert
            await getGroupCollection().updateOne(
                { _id: targetGroup.jid }, 
                { 
                    $set: updateField,
                    $setOnInsert: { 
                        isBotLocked: true, // Default Lock Status
                        settings: { antifake: false, antilink: false } 
                    }
                }, 
                { upsert: true }
            );
            return sock.sendMessage(from, { text: `✅ Permission Updated for ${service} in ${targetGroup.name}` });
        }
    }

    // --------------------------------------------------------
    // 🚦 SECURITY CHECK FUNCTION
    // --------------------------------------------------------
    async function checkPermission(moduleName) {
        const db = await getGroupCollection().findOne({ _id: from });
        
        const isLocked = db?.isBotLocked === true; 
        if (isLocked) return { allowed: false, msg: "🔒 *Bot is Locked!*" };
        
        const ownerPerms = db?.owner_perms || {};
        if (!ownerPerms[moduleName]) return { allowed: false, msg: "⛔ *Premium Feature*\nAsk Owner to Unlock." };
        
        const adminSettings = db?.admin_settings || {};
        return { allowed: true, isActive: adminSettings[`${moduleName}_on`], db: db };
    }

    // ========================================================
    // 1. CRYPTO PANEL
    // ========================================================
    if (cmd === '.crypto') {
        const check = await checkPermission('crypto');
        if (!check.allowed) return sock.sendMessage(from, { text: check.msg });

        if (args[1] === 'on' || args[1] === 'off') {
            const isOn = args[1] === 'on';
            await getGroupCollection().updateOne({ _id: from }, { $set: { "admin_settings.crypto_on": isOn } }, { upsert: true });
            return sock.sendMessage(from, { text: `📈 Crypto Signals turned *${isOn ? 'ON' : 'OFF'}*` });
        }

        const details = ["📡 Source: Binance Top 20", "⚡ Alert: > 5% Moves", "💎 Type: Pumps & Dumps", "👉 Command: .crypto on | off"];
        // Menu එක Text Panel එකක් විදියට යවනවා (Chart Server එක මෙනු හදන්නේ නැති නිසා)
        return sock.sendMessage(from, { text: getTextPanel("CRYPTO SIGNALS", check.isActive, details) });
    }

    // ========================================================
    // 2. ARBITRAGE PANEL
    // ========================================================
    if (cmd === '.arb') {
        const check = await checkPermission('arb');
        if (!check.allowed) return sock.sendMessage(from, { text: check.msg });
        
        if (args[1] === 'on' || args[1] === 'off') {
            const isOn = args[1] === 'on';
            await getGroupCollection().updateOne({ _id: from }, { $set: { "admin_settings.arb_on": isOn } }, { upsert: true });
            return sock.sendMessage(from, { text: `🔄 Arb Alerts turned *${isOn ? 'ON' : 'OFF'}*` });
        }
        return sock.sendMessage(from, { text: getTextPanel("ARBITRAGE SCANNER", check.isActive, ["🏦 Binance vs KuCoin", "👉 Command: .arb on"]) });
    }

    // ========================================================
    // 3. NFT PANEL
    // ========================================================
    if (cmd === '.nft') {
        const check = await checkPermission('nft');
        if (!check.allowed) return sock.sendMessage(from, { text: check.msg });

        if (args[1] === 'on' || args[1] === 'off') {
            const isOn = args[1] === 'on';
            await getGroupCollection().updateOne({ _id: from }, { $set: { "admin_settings.nft_on": isOn } }, { upsert: true });
            return sock.sendMessage(from, { text: `🎨 NFT Tracker turned *${isOn ? 'ON' : 'OFF'}*` });
        }
        return sock.sendMessage(from, { text: getTextPanel("NFT TRACKER", check.isActive, ["🖼️ OpenSea Floor Price", "👉 Command: .nft on"]) });
    }

    // ========================================================
    // 4. PRICE DROP PANEL
    // ========================================================
    if (cmd === '.price') {
        const check = await checkPermission('price');
        if (!check.allowed) return sock.sendMessage(from, { text: check.msg });

        if (args[1] === 'on' || args[1] === 'off') {
            const isOn = args[1] === 'on';
            await getGroupCollection().updateOne({ _id: from }, { $set: { "admin_settings.price_on": isOn } }, { upsert: true });
            return sock.sendMessage(from, { text: `🛍️ Shopping Alerts turned *${isOn ? 'ON' : 'OFF'}*` });
        }
        return sock.sendMessage(from, { text: getTextPanel("PRICE DROPS", check.isActive, ["🛒 Daraz/Amazon Watchlist", "👉 Command: .price on"]) });
    }
}

// ============================================================
// 📡 5. REAL-TIME WEBSOCKET ENGINE (TOP 20 + SMART FILTER)
// ============================================================
async function startSocketEngine(sock) {
    console.log("🚀 Market Engine Started: Monitoring Top 20 Coins...");

    // 🇱🇰 Sri Lanka Popular Top 20 Coins List
    const coins = [
        'btcusdt', 'ethusdt', 'bnbusdt', 'solusdt', 'xrpusdt', 
        'dogeusdt', 'adausdt', 'trxusdt', 'maticusdt', 'shibusdt',
        'ltcusdt', 'dotusdt', 'avaxusdt', 'linkusdt', 'uniusdt',
        'atomusdt', 'ftmusdt', 'nearusdt', 'sandusdt', 'manausdt'
    ];

    // WebSocket URL Creation
    const streams = coins.map(c => `${c}@ticker`).join('/');
    const wsUrl = `wss://stream.binance.com:9443/stream?streams=${streams}`;

    const ws = new WebSocket(wsUrl);

    ws.on('open', () => console.log("✅ Connected to Binance Top 20 Stream!"));

    ws.on('message', async (data) => {
        try {
            const json = JSON.parse(data);
            const stream = json.data;
            const symbol = stream.s; // Coin Name (BTCUSDT)
            const price = parseFloat(stream.c).toFixed(2); // Current Price
            const change = parseFloat(stream.P); // 24h % Change

            // 🔥 SMART FILTER LOGIC (To limit msg to ~5 per day)

            // 1. Threshold: 5% ට වඩා වැඩි වෙනසක් වෙන්න ඕනේ (ලොකු පම්ප්/ඩම්ප් විතරයි)
            const isBigMove = Math.abs(change) >= 5.0; 

            // 2. Cooldown: එකම Coin එක ගැන ආයේ මැසේජ් යවන්න පැය 6ක් ඉන්නවා.
            // 21600000 ms = 6 Hours
            const now = Date.now();
            const lastTime = COIN_COOLDOWNS[symbol] || 0;
            const isCool = (now - lastTime) > 21600000; 

            if (isBigMove && isCool) {
                // වෙලාව සටහන් කරගන්නවා
                COIN_COOLDOWNS[symbol] = now;
                
                console.log(`🚨 Big Move Detected: ${symbol} ${change}%`);
                await broadcastRealTimeAlert(sock, symbol, price, change);
            }

        } catch (e) { 
            // JSON parse errors are ignored
        }
    });

    ws.on('close', () => {
        console.log("⚠️ WS Closed. Reconnecting in 10s...");
        setTimeout(() => startSocketEngine(sock), 10000);
    });

    ws.on('error', (err) => console.error("❌ WS Error:", err.message));
}

// 📢 BROADCAST SYSTEM (CHART INCLUDED)
async function broadcastRealTimeAlert(sock, symbol, price, change) {
    // 🔥 Direct DB Filter (Schema bypass) to find active groups
    const validGroups = await getGroupCollection().find({
        "isBotLocked": false,
        "owner_perms.crypto": true,
        "admin_settings.crypto_on": true
    }).toArray();

    if (validGroups.length === 0) return;

    const emoji = change >= 0 ? "🚀" : "📉";
    const status = change >= 0 ? "PUMPING" : "DUMPING";
    
    const msgText = `┏━━━〔 ${emoji} 𝐌𝐀𝐑𝐊𝐄𝐓 𝐀𝐋𝐄𝐑𝐓 〕━━━┓\n┃\n┃ 💎 *Coin:* ${symbol}\n┃ 📊 *Status:* ${status}\n┃ 💰 *Price:* $${price}\n┃ 📉 *Change:* ${change}%\n┃\n┗━━━━━━━━━━━━━━━━━━━━━━┛`;

    // 🖼️ Generate Real Chart from HF Server
    const imgBuffer = await getMarketImage(symbol);

    for (const group of validGroups) {
        try {
            if (imgBuffer) {
                // Chart එකත් එක්ක යවනවා
                await sock.sendMessage(group._id, { image: imgBuffer, caption: msgText });
            } else {
                // Chart එක ෆේල් වුනොත් Text විතරක් යවනවා
                await sock.sendMessage(group._id, { text: msgText });
            }
            // තත්පර 2ක පරතරයක් තියලා යවනවා (Ban නොවෙන්න)
            await new Promise(r => setTimeout(r, 2000)); 
        } catch (e) { console.log(`❌ Failed: ${group._id}`); }
    }
}

module.exports = { handleMarket, startSocketEngine };