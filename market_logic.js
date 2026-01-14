const mongoose = require('mongoose');
const WebSocket = require('ws'); 
const axios = require('axios');
const fs = require('fs');
const { Canvas, loadImage } = require('skia-canvas');
// ============================================================
// 💾 1. DATABASE ACCESS (DIRECT DRIVER METHOD)
// ============================================================
function getGroupCollection() {
    return mongoose.connection.collection('groupdbs');
}

async function getP2PRate() {
    try {
        const url = 'https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search';
        const payload = {
            "asset": "USDT",
            "fiat": "LKR",
            "merchantCheck": false,
            "page": 1,
            "payTypes": [],
            "publisherType": null,
            "rows": 5,
            "tradeType": "BUY"
        };

        const { data } = await axios.post(url, payload);
        
        if (data && data.data.length > 0) {
            const avgPrice = parseFloat(data.data[0].adv.price);
            saveToP2PHistory(avgPrice); // මිල සේව් කරනවා
            return avgPrice;
        }
        return null;
    } catch (e) {
        console.error("❌ P2P Error:", e.message);
        return null;
    }
}
async function getCBSLRate() {
    try {
        // මහ බැංකු අනුපාතික වලට සමාන දත්ත ලබා දෙන විශ්වාසවන්ත API එකක් පාවිච්චි කරමු
        const { data } = await axios.get('https://api.exchangerate-api.com/v4/latest/USD');
        const lkrRate = parseFloat(data.rates.LKR).toFixed(2);
        saveToForexHistory(parseFloat(lkrRate));
        return lkrRate;
    } catch (e) {
        console.error("❌ Forex Error:", e.message);
        return null;
    }
}
async function getFearGreedIndex() {
    try {
        const { data } = await axios.get('https://api.alternative.me/fng/');
        const val = parseInt(data.data[0].value);
        const classification = data.data[0].value_classification;
        
        saveToFearHistory(val); // ඉතිහාසයට එක් කරයි
        return { value: val, status: classification };
    } catch (e) {
        console.error("❌ Fear & Greed Error:", e.message);
        return null;
    }
}
async function getGoldPrice() {
    try {
        // ලෝක වෙළඳපොළේ රන් මිල (USD per Ounce) ලබාගැනීම
        const { data } = await axios.get('https://api.gold-api.com/updates'); 
        const spotPriceUSD = parseFloat(data.price); 
        
        // දැනට තියෙන ඩොලර් රේට් එක මහ බැංකු API එකෙන් ගන්නවා
        const forex = await getCBSLRate();
        const lkrRate = parseFloat(forex);

        // රන් පවුමක (8g) මිල ගණනය කිරීම (Ounce 1 = 31.1035g)
        const pricePerGram = (spotPriceUSD / 31.1035) * lkrRate;
        const price24K = Math.round(pricePerGram * 8); // 24K පවුම
        const price22K = Math.round(pricePerGram * 8 * 0.9167); // 22K පවුම

        saveToGoldHistory(price24K);
        return { poun24: price24K, poun22: price22K, spot: spotPriceUSD };
    } catch (e) {
        console.error("❌ Gold Price Error:", e.message);
        return null;
    }
}
async function getCSEMappings() {
    try {
        // ලංකාවේ කොටස් වෙළඳපොළ දත්ත ලබා දෙන නිල නොවන නමුත් විශ්වාසවන්ත API එකක් හෝ Scraping ලොජික් එකක්
        // සටහන: CSE සඳහා සෘජු නොමිලේ API අඩු නිසා අපි කරන්ට් දර්ශකය මෙතැනින් ලබා ගනිමු
        const response = await axios.get('https://www.cse.lk/api/indexData'); 
        const aspi = response.data.find(i => i.indexName === 'ASPI');
        const sp20 = response.data.find(i => i.indexName === 'S&P SL20');

        const currentVal = parseFloat(aspi.indexValue.replace(/,/g, ''));
        saveToCSEHistory(currentVal);

        return {
            aspi: aspi.indexValue,
            aspiChange: aspi.percentageChange,
            sp20: sp20.indexValue,
            sp20Change: sp20.percentageChange,
            status: aspi.marketStatus
        };
    } catch (e) {
        console.error("❌ CSE Error:", e.message);
        return null;
    }
}
// ============================================================
// 🧠 2. GLOBAL CACHE MEMORY
// ============================================================
let GROUP_LIST_CACHE = []; 
let COIN_COOLDOWNS = {}; // එකම කොයින් එක ගැන ආයේ මැසේජ් යවන්න වෙලාව බලන්න


const CSE_HISTORY_FILE = './cse_history.json';

function getCSEHistory() {
    if (fs.existsSync(CSE_HISTORY_FILE)) return JSON.parse(fs.readFileSync(CSE_HISTORY_FILE));
    return [];
}

function saveToCSEHistory(aspiValue) {
    let history = getCSEHistory();
    const now = new Date().toLocaleString('en-GB', { day: '2-digit', month: '2-digit' });
    
    if (history.length === 0 || history[history.length - 1].value !== aspiValue) {
        history.push({ date: now, value: aspiValue });
        if (history.length > 20) history.shift(); 
        fs.writeFileSync(CSE_HISTORY_FILE, JSON.stringify(history, null, 2));
    }
}
const GOLD_HISTORY_FILE = './gold_history.json';

function getGoldHistory() {
    if (fs.existsSync(GOLD_HISTORY_FILE)) return JSON.parse(fs.readFileSync(GOLD_HISTORY_FILE));
    return [];
}

function saveToGoldHistory(price) {
    let history = getGoldHistory();
    const now = new Date().toLocaleString('en-GB', { day: '2-digit', month: '2-digit' });
    
    if (history.length === 0 || history[history.length - 1].price !== price) {
        history.push({ date: now, price: price });
        if (history.length > 15) history.shift(); 
        fs.writeFileSync(GOLD_HISTORY_FILE, JSON.stringify(history, null, 2));
    }
}

const FEAR_HISTORY_FILE = './fear_history.json';

function getFearHistory() {
    if (fs.existsSync(FEAR_HISTORY_FILE)) return JSON.parse(fs.readFileSync(FEAR_HISTORY_FILE));
    return [];
}

function saveToFearHistory(value) {
    let history = getFearHistory();
    const now = new Date().toLocaleString('en-GB', { day: '2-digit', month: '2-digit' });
    
    if (history.length === 0 || history[history.length - 1].value !== value) {
        history.push({ date: now, value: value });
        if (history.length > 15) history.shift(); 
        fs.writeFileSync(FEAR_HISTORY_FILE, JSON.stringify(history, null, 2));
    }
}
const FOREX_HISTORY_FILE = './forex_history.json';

function getForexHistory() {
    if (fs.existsSync(FOREX_HISTORY_FILE)) return JSON.parse(fs.readFileSync(FOREX_HISTORY_FILE));
    return [];
}

function saveToForexHistory(rate) {
    let history = getForexHistory();
    const now = new Date().toLocaleString('en-GB', { day: '2-digit', month: '2-digit' });
    // මිල වෙනස් නම් විතරක් දිනපතා සේව් කරනවා
    if (history.length === 0 || history[history.length - 1].rate !== rate) {
        history.push({ date: now, rate: rate });
        if (history.length > 20) history.shift();
        fs.writeFileSync(FOREX_HISTORY_FILE, JSON.stringify(history, null, 2));
    }
}
// ============================================================
// 📊 1.1 USDT/LKR HISTORY TRACKER (FOR CHARTS)
// ============================================================
const P2P_HISTORY_FILE = './p2p_history.json';

// පරණ මිල ගණන් කියවනවා
function getP2PHistory() {
    if (fs.existsSync(P2P_HISTORY_FILE)) {
        return JSON.parse(fs.readFileSync(P2P_HISTORY_FILE));
    }
    return [];
}

// අලුත් මිලක් ආවම ඒක ඉතිහාසයට එකතු කරනවා (මිල ගණන් 20ක් විතර තියාගන්නවා)
function saveToP2PHistory(price) {
    let history = getP2PHistory();
    const now = new Date().toLocaleString('en-GB', { hour: '2-digit', minute: '2-digit' });
    
    // අවසන් මිලට වඩා වෙනස් නම් විතරක් සේව් කරමු
    if (history.length === 0 || history[history.length - 1].price !== price) {
        history.push({ time: now, price: price });
        if (history.length > 20) history.shift(); // පරණම එක අයින් කරනවා
        fs.writeFileSync(P2P_HISTORY_FILE, JSON.stringify(history, null, 2));
    }
}


// ============================================================
// 🖼️ 3. INTERNAL CANVAS CHART GENERATOR (NO MORE 500 ERROR)
// ============================================================
async function generateChart(symbol, currentPrice, change) {
    try {
        // 1. දත්ත ලබා ගැනීම (Candles 80-100ක් අතර ප්‍රමාණයක් හොඳටම ඇති)
        const klineUrl = `https://api.binance.com/api/v3/klines?symbol=${symbol.toUpperCase()}&interval=1h&limit=80`;
        const { data } = await axios.get(klineUrl);

        const candles = data.map(k => ({
            open: parseFloat(k[1]),
            high: parseFloat(k[2]),
            low: parseFloat(k[3]),
            close: parseFloat(k[4]),
            volume: parseFloat(k[5])
        }));

        const width = 1200;
        const height = 700;
        const canvas = new Canvas(width, height);
        const ctx = canvas.getContext('2d');

        // Background
        ctx.fillStyle = '#131722';
        ctx.fillRect(0, 0, width, height);

        // Chart Area Constants
        const paddingRight = 100;
        const paddingTop = 80;
        const paddingBottom = 100;
        const chartW = width - paddingRight - 60;
        const chartH = height - paddingTop - paddingBottom;

        const minPrice = Math.min(...candles.map(c => c.low));
        const maxPrice = Math.max(...candles.map(c => c.high));
        const priceRange = maxPrice - minPrice;
        const maxVolume = Math.max(...candles.map(c => c.volume));

        // 🔥 FIXED: getY Function එක loop එකෙන් එළියට ගත්තා
        const getY = (price) => paddingTop + (chartH - ((price - minPrice) / priceRange) * chartH);

        // 2. Grid Lines (Horizontal)
        ctx.strokeStyle = '#2a2e39';
        ctx.lineWidth = 1;
        for (let i = 0; i <= 5; i++) {
            const y = paddingTop + (i * (chartH / 5));
            ctx.beginPath(); ctx.moveTo(50, y); ctx.lineTo(width - paddingRight, y); ctx.stroke();
        }

        // 3. Drawing Candlesticks & Volume
        const candleSpace = chartW / candles.length;
        const candleWidth = candleSpace * 0.8;

        candles.forEach((c, i) => {
            const x = 50 + (i * candleSpace);
            const isUp = c.close >= c.open;
            const color = isUp ? '#089981' : '#f23645';

            // A. Volume Bars (Translucent)
            const volH = (c.volume / maxVolume) * 120;
            ctx.fillStyle = isUp ? 'rgba(8, 153, 129, 0.15)' : 'rgba(242, 54, 69, 0.15)';
            ctx.fillRect(x, height - paddingBottom, candleWidth, -volH);

            // B. Wick (නූල)
            ctx.strokeStyle = color;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(x + candleWidth / 2, getY(c.high));
            ctx.lineTo(x + candleWidth / 2, getY(c.low));
            ctx.stroke();

            // C. Body (මැද කොටස)
            ctx.fillStyle = color;
            const bodyTop = getY(Math.max(c.open, c.close));
            const bodyBottom = getY(Math.min(c.open, c.close));
            ctx.fillRect(x, bodyTop, candleWidth, Math.max(bodyBottom - bodyTop, 1));
        });

        // 4. Texts & UI
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 42px sans-serif';
        ctx.fillText(`${symbol} / USDT`, 50, 55);

        ctx.fillStyle = change >= 0 ? '#089981' : '#f23645';
        ctx.font = '32px sans-serif';
        ctx.fillText(`${change >= 0 ? '▲' : '▼'} ${change}%`, 50, 100);

        // Price Labels on Right
        ctx.fillStyle = '#787b86';
        ctx.font = '22px sans-serif';
        ctx.fillText(maxPrice.toFixed(2), width - 90, getY(maxPrice));
        ctx.fillText(minPrice.toFixed(2), width - 90, getY(minPrice));
        ctx.fillText(currentPrice, width - 90, getY(currentPrice));

        // Watermark
        ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
        ctx.font = 'bold 20px sans-serif';
        ctx.fillText('⚡ Cipher-MD RealTime Engine', width - 320, height - 30);

        return await canvas.toBuffer('png');

    } catch (e) {
        console.error("❌ Candlestick Error:", e.message);
        return null;
    }
}


// ============================================================
// 📊 3.1 ARBITRAGE DASHBOARD (BINANCE, BYBIT, KUCOIN, OKX, MEXC)
// ============================================================
async function generateArbChart(symbol) {
    try {
        const coin = symbol.toUpperCase();
        // Exchanges 5කින් එකපාර data ගන්නවා
        const [binance, bybit, kucoin, okx, mexc] = await Promise.all([
            axios.get(`https://api.binance.com/api/v3/ticker/price?symbol=${coin}USDT`).catch(() => null),
            axios.get(`https://api.bybit.com/v5/market/tickers?category=linear&symbol=${coin}USDT`).catch(() => null),
            axios.get(`https://api.kucoin.com/api/v1/market/orderbook/level1?symbol=${coin}-USDT`).catch(() => null),
            axios.get(`https://www.okx.com/api/v5/market/ticker?instId=${coin}-USDT`).catch(() => null),
            axios.get(`https://www.mexc.com/open/api/v2/market/ticker?symbol=${coin}_USDT`).catch(() => null)
        ]);

        const exData = [
            { name: "Binance", price: binance ? parseFloat(binance.data.price) : 0 },
            { name: "Bybit", price: bybit ? parseFloat(bybit.data.result.list[0].lastPrice) : 0 },
            { name: "KuCoin", price: kucoin ? parseFloat(kucoin.data.data.price) : 0 },
            { name: "OKX", price: okx ? parseFloat(okx.data.data[0].last) : 0 },
            { name: "MEXC", price: mexc ? parseFloat(mexc.data.mexcPrice || mexc.data.data?.[0]?.last) : 0 }
        ].filter(d => d.price > 0);

        if (exData.length === 0) return null;

        const canvas = new Canvas(900, 600);
        const ctx = canvas.getContext('2d');

        // Dark Professional Theme
        ctx.fillStyle = '#0d1117';
        ctx.fillRect(0, 0, 900, 600);

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 45px sans-serif';
        ctx.fillText(`📊 ${coin} Arbitrage Dashboard`, 50, 80);

        let y = 180;
        const avg = exData.reduce((a, b) => a + b.price, 0) / exData.length;

        exData.forEach(ex => {
            ctx.fillStyle = '#161b22';
            ctx.roundRect(50, y - 55, 800, 85, 12).fill();
            
            ctx.fillStyle = '#8b949e'; ctx.font = '30px sans-serif';
            ctx.fillText(ex.name, 80, y);

            ctx.fillStyle = '#ffffff'; ctx.font = 'bold 32px sans-serif'; ctx.textAlign = 'right';
            ctx.fillText(`$${ex.price.toLocaleString()}`, 650, y);

            const diff = (((ex.price - avg) / avg) * 100).toFixed(3);
            ctx.fillStyle = diff >= 0 ? '#238636' : '#da3633';
            ctx.fillText(`${diff >= 0 ? '+' : ''}${diff}%`, 830, y);
            ctx.textAlign = 'left';
            y += 100;
        });

        ctx.fillStyle = 'rgba(255,255,255,0.2)';
        ctx.font = '18px sans-serif';
        ctx.fillText('🤖 Cipher-MD Arbitrage Engine', 600, 570);

        return await canvas.toBuffer('png');
    } catch (e) { return null; }
}

// ============================================================
// 🎨 3.2 NFT TRACKER (OPENSEA FLOOR PRICE CARD)
// ============================================================
async function generateNftCard(slug) {
    try {
        // 1. OpenSea API එකෙන් දත්ත ගන්නවා (Collection Slug එක පාවිච්චි කරලා)
        const url = `https://api.opensea.io/api/v2/collections/${slug}`;
        // ⚠️ සටහන: OpenSea API එකට API Key එකක් අවශ්‍යයි. දැනට Key එකක් නැතුව ට්‍රයි කරමු.
        const { data } = await axios.get(url, {
            headers: { 'accept': 'application/json' }
        });

        const canvas = new Canvas(800, 400);
        const ctx = canvas.getContext('2d');

        // Background
        ctx.fillStyle = '#0a0b0d';
        ctx.roundRect(0, 0, 800, 400, 25).fill();

        // 🖼️ Collection Image එක ලෝඩ් කරනවා
        if (data.image_url) {
            const img = await loadImage(data.image_url);
            ctx.save();
            ctx.beginPath();
            ctx.roundRect(40, 40, 200, 200, 20).clip();
            ctx.drawImage(img, 40, 40, 200, 200);
            ctx.restore();
        }

        // 📝 විස්තර ලියනවා
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 40px sans-serif';
        ctx.fillText(data.name.substring(0, 20), 270, 80);

        ctx.fillStyle = '#8a939b';
        ctx.font = '24px sans-serif';
        ctx.fillText(`Chain: ${data.chain.toUpperCase()}`, 270, 120);

        // Floor Price (විශාලව පෙන්වනවා)
        ctx.fillStyle = '#2081e2'; // OpenSea Blue Color
        ctx.font = 'bold 60px sans-serif';
        ctx.fillText(`${data.floor_price || 'N/A'} ${data.floor_price_symbol || ''}`, 270, 210);
        
        ctx.fillStyle = '#ffffff';
        ctx.font = '20px sans-serif';
        ctx.fillText('FLOOR PRICE', 270, 245);

        // Stats (Volume / Items)
        ctx.fillStyle = '#161b22';
        ctx.roundRect(270, 270, 480, 80, 15).fill();

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 22px sans-serif';
        ctx.fillText(`Total Volume: ${Math.round(data.total_volume)}`, 290, 315);
        ctx.fillText(`Owners: ${data.owner_count}`, 550, 315);

        // Watermark
        ctx.fillStyle = 'rgba(255,255,255,0.1)';
        ctx.fillText('🤖 Cipher-MD NFT Tracker', 550, 385);

        return await canvas.toBuffer('png');

    } catch (e) {
        console.error("❌ NFT Error:", e.message);
        return null;
    }
}
async function generateP2PChart() {
    const history = getP2PHistory();
    if (history.length < 2) return null; // අවම මිල ගණන් 2ක්වත් ඕනේ

    const canvas = new Canvas(1000, 500); // skia-canvas භාවිතය
    const ctx = canvas.getContext('2d');

    // Styling (TradingView Blue/White Theme)
    ctx.fillStyle = '#0a0b0d'; ctx.fillRect(0, 0, 1000, 500);
    
    const prices = history.map(h => h.price);
    const min = Math.min(...prices) * 0.999;
    const max = Math.max(...prices) * 1.001;
    const range = max - min;

    // Line Chart අඳිනවා
    ctx.beginPath();
    ctx.strokeStyle = '#2081e2'; ctx.lineWidth = 5;
    history.forEach((h, i) => {
        const x = (i / (history.length - 1)) * 900 + 50;
        const y = 450 - ((h.price - min) / range) * 350;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Labels
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 40px sans-serif';
    ctx.fillText(`USDT / LKR P2P Rate`, 50, 60);
    
    ctx.font = '35px sans-serif';
    ctx.fillText(`Rs. ${prices[prices.length-1].toFixed(2)}`, 50, 110);

    return await canvas.toBuffer('png'); // await අනිවාර්යයි
}
async function generateForexChart() {
    const history = getForexHistory();
    if (history.length < 2) return null;

    const canvas = new Canvas(1000, 500); // skia-canvas
    const ctx = canvas.getContext('2d');

    // Dark Gold Theme (ඩොලර් සහ රත්තරන් වලට ගැලපෙන පාට)
    ctx.fillStyle = '#0d1117'; ctx.fillRect(0, 0, 1000, 500);
    
    const rates = history.map(h => h.rate);
    const min = Math.min(...rates) * 0.998;
    const max = Math.max(...rates) * 1.002;
    const range = max - min;

    // Line Chart (Gold Color)
    ctx.beginPath();
    ctx.strokeStyle = '#f1c40f'; ctx.lineWidth = 6;
    history.forEach((h, i) => {
        const x = (i / (history.length - 1)) * 900 + 50;
        const y = 450 - ((h.rate - min) / range) * 350;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();

    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 45px sans-serif';
    ctx.fillText(`USD / LKR Official Rate`, 50, 70);
    
    ctx.font = '35px sans-serif';
    ctx.fillText(`Current: Rs. ${rates[rates.length-1]}`, 50, 120);

    return await canvas.toBuffer('png'); // skia-canvas async buffer
}
async function generateFearChart() {
    const history = getFearHistory();
    if (history.length < 2) return null;

    const canvas = new Canvas(1000, 500); // skia-canvas භාවිතය
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#0d1117'; ctx.fillRect(0, 0, 1000, 500);
    
    const values = history.map(h => h.value);
    const min = 0; const max = 100;
    const range = 100;

    // Gradient Line Chart
    const grad = ctx.createLinearGradient(0, 0, 1000, 0);
    grad.addColorStop(0, '#ff3355'); // Extreme Fear (Red)
    grad.addColorStop(0.5, '#f1c40f'); // Neutral (Yellow)
    grad.addColorStop(1, '#00ff88'); // Extreme Greed (Green)

    ctx.beginPath();
    ctx.strokeStyle = grad; ctx.lineWidth = 8;
    history.forEach((h, i) => {
        const x = (i / (history.length - 1)) * 900 + 50;
        const y = 450 - (h.value / range) * 350;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();

    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 45px sans-serif';
    ctx.fillText(`Crypto Fear & Greed Index`, 50, 70);
    
    const current = values[values.length - 1];
    ctx.fillStyle = current > 50 ? '#00ff88' : '#ff3355';
    ctx.font = 'bold 40px sans-serif';
    ctx.fillText(`Level: ${current}/100`, 50, 125);

    return await canvas.toBuffer('png'); // skia-canvas async buffer
}
async function generateGoldChart() {
    const history = getGoldHistory();
    if (history.length < 2) return null;

    const canvas = new Canvas(1000, 550);
    const ctx = canvas.getContext('2d');

    // Rich Gold & Black Theme
    ctx.fillStyle = '#050505'; ctx.fillRect(0, 0, 1000, 550);
    
    const prices = history.map(h => h.price);
    const min = Math.min(...prices) * 0.995;
    const max = Math.max(...prices) * 1.005;
    const range = max - min;

    // Glowing Gold Line
    ctx.shadowBlur = 15; ctx.shadowColor = '#d4af37';
    ctx.beginPath();
    ctx.strokeStyle = '#d4af37'; ctx.lineWidth = 7;
    history.forEach((h, i) => {
        const x = (i / (history.length - 1)) * 850 + 75;
        const y = 480 - ((h.price - min) / range) * 350;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 45px sans-serif';
    ctx.fillText(`Gold Price (24K Poun) - LKR`, 50, 70);
    
    ctx.fillStyle = '#d4af37'; ctx.font = 'bold 40px sans-serif';
    ctx.fillText(`Current: Rs. ${prices[prices.length-1].toLocaleString()}`, 50, 130);

    return await canvas.toBuffer('png');
}
async function generateCSEChart() {
    const history = getCSEHistory();
    if (history.length < 2) return null;

    const canvas = new Canvas(1000, 500);
    const ctx = canvas.getContext('2d');

    // Corporate Blue & White Theme (කොටස් වෙළඳපොළට ගැලපෙන පාට)
    ctx.fillStyle = '#f4f7f6'; ctx.fillRect(0, 0, 1000, 500);
    
    const values = history.map(h => h.value);
    const min = Math.min(...values) * 0.995;
    const max = Math.max(...values) * 1.005;
    const range = max - min;

    // Smooth Line Chart (Blue Color)
    ctx.beginPath();
    ctx.strokeStyle = '#003366'; ctx.lineWidth = 5;
    history.forEach((h, i) => {
        const x = (i / (history.length - 1)) * 900 + 50;
        const y = 450 - ((h.value - min) / range) * 350;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();

    ctx.fillStyle = '#003366'; ctx.font = 'bold 45px sans-serif';
    ctx.fillText(`CSE - ASPI Index Performance`, 50, 70);
    
    ctx.font = 'bold 35px sans-serif';
    ctx.fillText(`Latest: ${values[values.length-1].toLocaleString()}`, 50, 125);

    return await canvas.toBuffer('png');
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
    // 🛡️ OWNER MASTER CONTROL (.market)
    // --------------------------------------------------------
    if (cmd === '.market') {
        if (!isOwner) return sock.sendMessage(from, { text: "⛔ *Access Denied*" });
        const subCmd = args[1] ? args[1].toLowerCase() : null;

        // A. 📖 OWNER HELP PANEL (නිකන් .market ගැහුවම එන පැනල් එක)
        if (!subCmd || subCmd === 'help') {
            const ownerMenu = `
🛡️ *CIPHER-MD OWNER PANEL* 🛡️

*--- 🕹️ Group Management ---*
📌 *.market list* - පර්මිෂන් ලයිට් පෙන්වයි
📌 *.market u <id> <c/a/n/p>* - Unlock
📌 *.market l <id> <c/a/n/p>* - Lock

*--- 🔑 Permission Key ---*
1️⃣ *c* : Crypto Alerts & Fear Index
2️⃣ *a* : Arbitrage Dashboard
3️⃣ *n* : NFT Floor Tracker
4️⃣ *p* : SL Hub (Gold, Dollar, P2P, CSE)

*--- 💹 Commands ---*
💰 .p2p 
🏦 .dollar 
🏆 .gold 
📈 .cse 
📊 .fg
            `.trim();
            return sock.sendMessage(from, { text: ownerMenu });
        }

        // B. 📊 ගෲප් ලැයිස්තුව (Numbered Emoji Status)
        if (subCmd === 'list') {
            const allGroups = await sock.groupFetchAllParticipating();
            GROUP_LIST_CACHE = [];
            let listMsg = `📊 *CIPHER-MD NODE MANAGER*\n\n`;
            
            let counter = 1;
            for (const jid in allGroups) {
                const db = await getGroupCollection().findOne({ _id: jid });
                const rawName = allGroups[jid].subject || "Group";
                const name = rawName.length > 15 ? rawName.substring(0, 12) + "..." : rawName;
                const p = db?.owner_perms || { crypto: false, arb: false, nft: false, price: false };
                
                GROUP_LIST_CACHE.push({ id: counter, jid: jid, name: rawName });

                // 🔢 ඉලක්කම් ඉමෝජි ලයිට් සිස්ටම් එක
                const s1 = p.crypto ? '1️⃣🟢' : '1️⃣🔴';
                const s2 = p.arb    ? '2️⃣🟢' : '2️⃣🔴';
                const s3 = p.nft    ? '3️⃣🟢' : '3️⃣🔴';
                const s4 = p.price  ? '4️⃣🟢' : '4️⃣🔴';

                listMsg += `*${counter.toString().padStart(2, '0')}.* ${name} [${db?.isBotLocked ? '🔒' : '🔓'}]\n`;
                listMsg += `   └ ${s1} ${s2} ${s3} ${s4}\n`;
                counter++;
            }

            const legendMsg = `📖 *PERMISSION KEY*\n\n1️⃣ : Crypto Alerts\n2️⃣ : Arbitrage Dashboard\n3️⃣ : NFT Tracker\n4️⃣ : SL Price Hub (LKR/Gold/Dollar/CSE)\n\n🟢: Enabled | 🔴: Disabled\n\n*Command:* .market u 1 p`;
            
            await sock.sendMessage(from, { text: listMsg });
            return sock.sendMessage(from, { text: legendMsg });
        }

        // C. ⚡ UNLOCK / LOCK Logic (Shorthand: u/l)
        if (subCmd === 'u' || subCmd === 'l' || subCmd === 'unlock' || subCmd === 'lock') {
            const isUnlock = subCmd === 'u' || subCmd === 'unlock';
            const idx = parseInt(args[2]);
            const modShort = args[3]; 

            const modMap = { 'c': 'crypto', 'a': 'arb', 'n': 'nft', 'p': 'price' };
            const service = modMap[modShort] || modShort;

            if (!service || !GROUP_LIST_CACHE[idx - 1]) return sock.sendMessage(from, { text: "⚠️ Use: .market u <id> <c/a/n/p>" });
            
            const target = GROUP_LIST_CACHE[idx - 1];
            const update = {}; update[`owner_perms.${service}`] = isUnlock;

            await getGroupCollection().updateOne({ _id: target.jid }, { $set: update }, { upsert: true });
            return sock.sendMessage(from, { text: `✅ *${service.toUpperCase()}* ${isUnlock ? 'Unlocked' : 'Locked'} for ${target.name}` });
        }
    }

    // --------------------------------------------------------
    // 🚦 SECURITY CHECK & PUBLIC COMMANDS
    // --------------------------------------------------------
    async function checkPermission(moduleName) {
        const db = await getGroupCollection().findOne({ _id: from });
        if (db?.isBotLocked) return { allowed: false, msg: "🔒 *Bot is Locked!*" };
        if (!db?.owner_perms?.[moduleName]) return { allowed: false, msg: "⛔ *Premium Feature*" };
        return { allowed: true, isActive: db?.admin_settings?.[`${moduleName}_on`] };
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
    if (cmd === '.fear' || cmd === '.fg') {
        const check = await checkPermission('crypto'); // ක්‍රිප්ටෝ පර්මිෂන් එක බලනවා
        if (!check.allowed) return sock.sendMessage(from, { text: check.msg });

        await sock.sendMessage(from, { text: "📊 Analyzing Market Sentiment..." });
        
        const data = await getFearGreedIndex();
        const chart = await generateFearChart();

        if (data) {
            const msg = `📊 *CRYPTO FEAR & GREED INDEX*\n\n🎯 *Value:* ${data.value}/100\n📈 *Status:* ${data.status}\n\n_Data updated every 24 hours._`;
            if (chart) {
                await sock.sendMessage(from, { image: chart, caption: msg });
            } else {
                await sock.sendMessage(from, { text: msg + "\n\n_(Chart will be ready in next update)_" });
            }
        }
    }
    if (cmd === '.dollar' || cmd === '.forex') {
        const check = await checkPermission('price'); // පර්මිෂන් චෙක් එක
        if (!check.allowed) return sock.sendMessage(from, { text: check.msg });

        await sock.sendMessage(from, { text: "🏦 Fetching Official CBSL Rates..." });
        
        const rate = await getCBSLRate();
        const chart = await generateForexChart();

        if (chart) {
            await sock.sendMessage(from, { 
                image: chart, 
                caption: `🏦 *Official Exchange Rate*\n\n💵 1 USD = Rs. ${rate}\n\n_Data updated daily via CBSL/API_` 
            });
        } else {
            await sock.sendMessage(from, { text: `💵 Current Rate: Rs. ${rate}\n(Chart will be available soon)` });
        }
    }
    if (cmd === '.gold' || cmd === '.goldprice') {
        const check = await checkPermission('price'); // price පර්මිෂන් එක පාවිච්චි කරමු
        if (!check.allowed) return sock.sendMessage(from, { text: check.msg });

        await sock.sendMessage(from, { text: "🟡 Fetching Real-time Gold Market Rates..." });
        
        const data = await getGoldPrice();
        const chart = await generateGoldChart();

        if (data) {
            const msg = `🏆 *SRI LANKA GOLD PRICE* 🏆\n\n✨ *24K (1 Poun):* Rs. ${data.poun24.toLocaleString()}\n✨ *22K (1 Poun):* Rs. ${data.poun22.toLocaleString()}\n🌍 *Global Spot:* $${data.spot} /oz\n\n_Note: Prices are approximate based on global rates._`;
            
            if (chart) {
                await sock.sendMessage(from, { image: chart, caption: msg });
            } else {
                await sock.sendMessage(from, { text: msg + "\n\n_(History chart building up...)_" });
            }
        }
    }
    if (cmd === '.cse' || cmd === '.stock') {
        const check = await checkPermission('price');
        if (!check.allowed) return sock.sendMessage(from, { text: check.msg });

        await sock.sendMessage(from, { text: "📉 Analyzing Colombo Stock Exchange Data..." });
        
        const data = await getCSEMappings();
        const chart = await generateCSEChart();

        if (data) {
            const msg = `🏙️ *COLOMBO STOCK EXCHANGE (CSE)*\n\n📊 *ASPI:* ${data.aspi} (${data.aspiChange}%)\n📈 *S&P SL20:* ${data.sp20} (${data.sp20Change}%)\n🚦 *Market:* ${data.status}\n\n_Real-time updates from CSE.lk_`;
            
            if (chart) {
                await sock.sendMessage(from, { image: chart, caption: msg });
            } else {
                await sock.sendMessage(from, { text: msg + "\n\n_(Building Market History...)_" });
            }
        }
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
            return sock.sendMessage(from, { text: `🔄 Arbitrage Alerts: *${isOn ? 'ON' : 'OFF'}*` });
        }

        const coin = args[1] || 'BTC';
        await sock.sendMessage(from, { text: `📊 Fetching *${coin}* prices from 5 exchanges...` });
        const arbImg = await generateArbChart(coin);
        if (arbImg) return sock.sendMessage(from, { image: arbImg, caption: `✅ *${coin} Arbitrage Scan Complete*` });
    }
    // ========================================================
    // 3. NFT TRACKER COMMAND
    // ========================================================
    if (cmd === '.nft') {
        const check = await checkPermission('nft');
        if (!check.allowed) return sock.sendMessage(from, { text: check.msg });

        if (args[1] === 'on' || args[1] === 'off') {
            const isOn = args[1] === 'on';
            await getGroupCollection().updateOne({ _id: from }, { $set: { "admin_settings.nft_on": isOn } }, { upsert: true });
            return sock.sendMessage(from, { text: `🎨 NFT Tracker: *${isOn ? 'ON' : 'OFF'}*` });
        }

        // Collection Slug එක ගන්නවා (උදා: .nft boredapeyachtclub)
        const slug = args[1];
        if (!slug) return sock.sendMessage(from, { text: "⚠️ Collection Slug එක ලබා දෙන්න.\nඋදා: `.nft boredapeyachtclub`" });

        await sock.sendMessage(from, { text: `🔍 Fetching *${slug}* NFT data...` });

        const nftImg = await generateNftCard(slug);
        if (nftImg) {
            return sock.sendMessage(from, { 
                image: nftImg, 
                caption: `✅ *NFT Data Found for ${slug}*\n\n_Generated by Cipher-MD_` 
            });
        } else {
            return sock.sendMessage(from, { text: "❌ දත්ත ලබා ගැනීමට නොහැකි විය. Slug එක නිවැරදිදැයි පරීක්ෂා කරන්න හෝ පසුව උත්සාහ කරන්න." });
        }
    }
    
}

// ============================================================
// 📡 5. REAL-TIME WEBSOCKET ENGINE (WITH STARTUP FIX)
// ============================================================
async function startSocketEngine(sock) {
    console.log("🚀 Market Engine Started: Monitoring Top 20 Coins...");
   
    const coins = [
        'btcusdt', 'ethusdt', 'bnbusdt', 'solusdt', 'xrpusdt', 
        'dogeusdt', 'adausdt', 'trxusdt', 'maticusdt', 'shibusdt',
        'ltcusdt', 'dotusdt', 'avaxusdt', 'linkusdt', 'uniusdt',
        'atomusdt', 'ftmusdt', 'nearusdt', 'sandusdt', 'manausdt'
    ];

    // 🔥 1. BURST PREVENT: බොටා ස්ටාර්ට් වෙද්දී එකපාර මැසේජ් යන එක නවත්වනවා
    coins.forEach(c => {
        COIN_COOLDOWNS[c.toUpperCase()] = Date.now(); 
    });

    // 🚀 2. STARTUP SIGNAL: ස්ටාර්ට් වෙලා තත්පර 15කින් BTC ගැන විතරක් යවනවා
    setTimeout(async () => {
        try {
            const { data } = await axios.get('https://api.binance.com/api/v3/ticker/24hr?symbol=BTCUSDT');
            const price = parseFloat(data.lastPrice).toFixed(2);
            const change = parseFloat(data.priceChangePercent);
            
            console.log("🚀 Sending Startup BTC Signal...");
            await broadcastRealTimeAlert(sock, 'BTCUSDT', price, change);
            
            // BTC එක යැවූ පසු ඒක විතරක් Cooldown එකට දානවා
            COIN_COOLDOWNS['BTCUSDT'] = Date.now();
        } catch (e) { console.log("❌ Startup BTC Alert Failed"); }
    }, 15000);

    const streams = coins.map(c => `${c}@ticker`).join('/');
    const wsUrl = `wss://stream.binance.com:9443/stream?streams=${streams}`;
    const ws = new WebSocket(wsUrl);

    ws.on('open', () => console.log("✅ Connected to Binance Top 20 Stream!"));

    ws.on('message', async (data) => {
        try {
            const json = JSON.parse(data);
            const stream = json.data;
            const symbol = stream.s;
            const price = parseFloat(stream.c).toFixed(2);
            const change = parseFloat(stream.P);

            const now = Date.now();
            const lastTime = COIN_COOLDOWNS[symbol] || 0;
            const isCool = (now - lastTime) > 21600000; // පැය 6ක cooldown
            const isBigMove = Math.abs(change) >= 5.0; // 5% ක අවම වෙනස

            if (isBigMove && isCool) {
                COIN_COOLDOWNS[symbol] = now;
                console.log(`🚨 Big Move Detected: ${symbol} ${change}%`);
                await broadcastRealTimeAlert(sock, symbol, price, change);
            }
        } catch (e) {}
    });

    ws.on('close', () => {
        console.log("⚠️ WS Closed. Reconnecting in 10s...");
        setTimeout(() => startSocketEngine(sock), 10000); // 10s කින් රිකනෙක්ට් වෙනවා
    });

    // 🕒 3. DAILY BROADCAST: පැය 12කට වතාවක් දුවන ටයිමර් එක
    // global check එකක් දාන්නේ රිකනෙක්ට් වෙද්දී ටයිමර්ස් දෙකක් හැදෙන එක නවත්තන්නයි.
    if (!global.dailyBroadcastInterval) {
        global.dailyBroadcastInterval = setInterval(() => {
            broadcastDailyMarketUpdates(sock);
        }, 43200000);
    }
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
    
    const msgText = `┏━━〔 ${emoji} 𝐌𝐀𝐑𝐊𝐄𝐓 𝐀𝐋𝐄𝐑𝐓 〕━━┓\n┃\n┃ 💎 *Coin:* ${symbol}\n┃ 📊 *Status:* ${status}\n┃ 💰 *Price:* $${price}\n┃ 📉 *Change:* ${change}%\n┃\n┗━━━━━━━━━━━━━━━━━━━━┛`;

    // 🖼️ Generate Real Chart from HF Server
    const imgBuffer = await generateChart(symbol, price, change);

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

// ============================================================
// 📢 6. DAILY MARKET BROADCAST (AUTO EVERY 12 HOURS)
// ============================================================
async function broadcastDailyMarketUpdates(sock) {
    console.log("🕒 Starting Daily Market Broadcast...");

    // 1. Permission තියෙන ගෲප් විතරක් තෝරාගන්නවා (Price Permission එක බලනවා)
    const validGroups = await getGroupCollection().find({
        "isBotLocked": false,
        "owner_perms.price": true,
        // සටහන: ඇඩ්මින්ලාට මේක On/Off කරන්න admin_settings.price_on පාවිච්චි කළ හැක
    }).toArray();

    if (validGroups.length === 0) return;

    try {
        // 2. දත්ත සහ චාට්ස් ලෑස්ති කරගන්නවා
        const p2pRate = await getP2PRate();
        const p2pChart = await generateP2PChart();
        
        const forexRate = await getCBSLRate();
        const forexChart = await generateForexChart();

        const goldData = await getGoldPrice();
        const goldChart = await generateGoldChart();

        const cseData = await getCSEMappings();
        const cseChart = await generateCSEChart();

        // 3. හැම ගෲප් එකකටම පිළිවෙළට යවනවා
        for (const group of validGroups) {
            try {
                // P2P Update
                if (p2pChart) await sock.sendMessage(group._id, { 
                    image: p2pChart, 
                    caption: `📊 *DAILY P2P UPDATE*\n\n💰 USDT/LKR: Rs. ${p2pRate}` 
                });

                await new Promise(r => setTimeout(r, 2000)); // Delay for safety

                // Forex & Gold Update (මේ දෙක එක මැසේජ් එකක යවමු)
                if (forexChart) await sock.sendMessage(group._id, { 
                    image: forexChart, 
                    caption: `🏦 *OFFICIAL RATES & GOLD*\n\n💵 USD: Rs. ${forexRate}\n🏆 24K Gold: Rs. ${goldData?.poun24.toLocaleString()}` 
                });

                await new Promise(r => setTimeout(r, 2000));

                // CSE Update
                if (cseChart) await sock.sendMessage(group._id, { 
                    image: cseChart, 
                    caption: `📈 *STOCK MARKET UPDATE*\n\n📊 ASPI: ${cseData?.aspi} (${cseData?.aspiChange}%)` 
                });

                console.log(`✅ Broadcast sent to: ${group._id}`);
                await new Promise(r => setTimeout(r, 5000)); // ගෲප් අතර ලොකු පරතරයක් තියන්න
            } catch (err) {
                console.log(`❌ Broadcast failed for ${group._id}:`, err.message);
            }
        }
    } catch (e) {
        console.error("❌ Daily Broadcast Error:", e.message);
    }
}
// ============================================================
// 🚀 7. BOT STARTUP SIGNAL (ONLY ONE MAIN COIN)
// ============================================================
async function sendStartupSignal(sock) {
    console.log("📡 Sending Startup Signal (BTC)...");

    // පර්මිෂන් තියෙන ගෲප් විතරක් ගන්නවා
    const groups = await getGroupCollection().find({
        "isBotLocked": false,
        "owner_perms.crypto": true
    }).toArray();

    if (groups.length === 0) return;

    try {
        // BTC වල කරන්ට් ඩේටා ගන්නවා
        const { data } = await axios.get('https://api.binance.com/api/v3/ticker/24hr?symbol=BTCUSDT');
        const price = parseFloat(data.lastPrice).toFixed(2);
        const change = parseFloat(data.priceChangePercent).toFixed(2);

        // චාට් එක හදනවා
        const chart = await generateChart('BTC', price, change);

        const msg = `🚀 *CIPHER-MD ONLINE* 🚀\n\n💎 *Status:* Market Monitoring Active\n🎯 *BTC/USDT:* $${price} (${change}%)\n\n_System restarted successfully._`;

        for (const group of groups) {
            if (chart) {
                await sock.sendMessage(group._id, { image: chart, caption: msg });
            } else {
                await sock.sendMessage(group._id, { text: msg });
            }
            await new Promise(r => setTimeout(r, 2000)); // Delay
        }
    } catch (e) { console.log("❌ Startup Signal Error:", e.message); }
}
module.exports = { handleMarket, startSocketEngine };