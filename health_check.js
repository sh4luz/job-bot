const axios = require('axios');
const CONFIG = require('./config');
const Logger = require('./logger');
const Groq = require("groq-sdk"); 
require('dotenv').config();

// 🏥 SYSTEM STATUS TRACKER (GLOBAL MEMORY)
let serverState = {
    groq: { isWorking: true, lastAlertTime: 0 },     // AI Brain
    news: { isWorking: true, lastAlertTime: 0 },     // News API
    media: { isWorking: true, lastAlertTime: 0 },    // Downloaders
    crypto: { isWorking: true, lastAlertTime: 0 },   // Binance/Charts
    weather: { isWorking: true, lastAlertTime: 0 }   // OpenWeather
};

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

async function checkServers(sock) {
    // Logger.log("🏥 Running Comprehensive Health Check..."); 
    let downServices = [];

    function updateState(service, isNowWorking) {
        const now = Date.now();
        if (isNowWorking) {
            serverState[service].isWorking = true;
            serverState[service].lastAlertTime = 0; 
            return false; 
        } else {
            if (serverState[service].isWorking) {
                serverState[service].isWorking = false;
                serverState[service].lastAlertTime = now;
                return true; // First time down
            } else {
                if (now - serverState[service].lastAlertTime > ONE_DAY_MS) {
                    serverState[service].lastAlertTime = now; 
                    return true; // Reminder alert
                }
                return false; 
            }
        }
    }

    // 1. 🔥 CHECK GROQ AI SERVER (THE BRAIN)
    let groqWorking = false;
    try {
        const groq = new Groq({ apiKey: process.env.GROQ_API_KEY_1 });
        await groq.chat.completions.create({
            messages: [{ role: "user", content: "ping" }],
            model: "llama-3.1-8b-instant",
            max_tokens: 1
        });
        groqWorking = true; 
    } catch (e) { 
        console.error("Health: Groq Failed:", e.message);
        groqWorking = false; 
    }
    if (updateState('groq', groqWorking)) downServices.push("❌ Groq AI Platform (Main Brain Is Down)");

    // 2. 📰 CHECK NEWS SERVER (ESANA)
    let newsWorking = false;
    try {
        await axios.get('https://esena-news-api-v3.vercel.app/', { timeout: 5000 });
        newsWorking = true;
    } catch (e) { 
        newsWorking = false; 
    }
    if (updateState('news', newsWorking)) downServices.push("❌ News API (Esana Server Down)");

    // 3. 📥 CHECK MEDIA DOWNLOADER APIs (CORE)
    let mediaWorking = false;
    try {
        const check1 = axios.get('https://api.siputzx.my.id/', { timeout: 5000 });
        const check2 = axios.get('https://api.ryzendesu.vip/', { timeout: 5000 });
        
        await Promise.any([check1, check2]);
        mediaWorking = true;
    } catch (e) { 
        mediaWorking = false; 
    }
    if (updateState('media', mediaWorking)) downServices.push("❌ Media APIs (Downloads Might Fail)");

    // 4. 📉 CHECK CRYPTO & CHART SERVERS
    let cryptoWorking = false;
    try {
        await axios.get('https://api.binance.com/api/v3/ping', { timeout: 5000 });
        
        cryptoWorking = true;
    } catch (e) { 
        cryptoWorking = false; 
    }
    if (updateState('crypto', cryptoWorking)) downServices.push("❌ Crypto Market Data (Binance API Down)");

    // 5. 🌤️ CHECK WEATHER API (OPENWEATHER)
    let weatherWorking = false;
    try {
        const testUrl = `https://api.openweathermap.org/data/2.5/weather?q=Colombo&appid=060a6bcfa19809c2cd4d97a212b19273`;
        await axios.get(testUrl, { timeout: 5000 });
        weatherWorking = true;
    } catch (e) { 
        weatherWorking = false; 
    }
    if (updateState('weather', weatherWorking)) downServices.push("❌ Weather API (OpenWeatherMap Down)");

    // 🚀 ALERT DISPATCHER
    if (downServices.length > 0) {
        const alertMsg = `🚨 *SYSTEM HEALTH ALERT* 🚨\n\n${downServices.join('\n')}\n\n> 🤖 Cipher-MD Auto Diagnostics\n> ⏳ Check repeats every hour.`;
        
        const ownerNum = CONFIG.OWNER_PHONE || CONFIG.OWNER_NUMBER;
        const ownerJid = ownerNum.replace(/[^0-9]/g, "") + "@s.whatsapp.net";
        
        try { 
            if (sock) {
                await sock.sendMessage(ownerJid, { text: alertMsg }); 
                Logger.log("🚨 Comprehensive Health Alert Sent to Owner.");
            }
        } catch (e) {
            console.error("Failed to send health alert:", e.message);
        }
    } else {
        // Logger.log("✅ All Systems Operational.");
    }
}

module.exports = { checkServers };