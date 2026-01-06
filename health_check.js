const axios = require('axios');
const CONFIG = require('./config');
const Logger = require('./logger');

// සර්වර් වල තත්ත්වය සහ අන්තිමට Alert කරපු වෙලාව
let serverState = {
    gemini: { isWorking: true, lastAlertTime: 0 },
    darkyasiya: { isWorking: true, lastAlertTime: 0 },
    media: { isWorking: true, lastAlertTime: 0 }
};

// පැය 24 = මිලි තත්පර වලින්
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

async function checkServers(sock) {
    // Logger.log("🏥 Running Hourly Health Check..."); // Log එක ඕනනම් uncomment කරන්න
    let downServices = [];

    // --- HELPER FUNCTION ---
    function updateState(service, isNowWorking) {
        const now = Date.now();
        
        if (isNowWorking) {
            serverState[service].isWorking = true;
            serverState[service].lastAlertTime = 0; 
            return false; 
        } else {
            if (serverState[service].isWorking) {
                // First Time Down
                serverState[service].isWorking = false;
                serverState[service].lastAlertTime = now;
                return true; 
            } else {
                // Still Down (Check 24h reminder)
                if (now - serverState[service].lastAlertTime > ONE_DAY_MS) {
                    serverState[service].lastAlertTime = now; 
                    return true; 
                }
                return false; 
            }
        }
    }

    // 3. MEDIA SERVER CHECK
    let mediaWorking = false;
    try {
        await axios.get(`https://api.siputzx.my.id/`, { timeout: 10000 });
        mediaWorking = true;
    } catch (e) { mediaWorking = false; }

    if (updateState('media', mediaWorking)) {
        downServices.push("❌ Media APIs (Is Down)");
    }

    // 🔥 ALERT SENDING PART (FIXED)
    if (downServices.length > 0) {
        const alertMsg = `🚨 *SERVER STATUS ALERT*\n\n${downServices.join('\n')}\n\n(Notification repeats every 24h if still down)`;
        
        // FIX: Use OWNER_PHONE directly
        const ownerJid = CONFIG.OWNER_PHONE + "@s.whatsapp.net";
        
        try { 
            await sock.sendMessage(ownerJid, { text: alertMsg }); 
            Logger.log("Health Alert Sent to Owner.");
        } catch (e) {
            console.error("Failed to send health alert:", e.message);
        }
    } else {
        // Logger.log("✅ Health Check Passed.");
    }
}

module.exports = { checkServers };