const puppeteer = require('puppeteer');
const axios = require('axios');
const fs = require('fs');

// 💾 SESSION STORAGE
let USER_SESSIONS = {}; 

// 🕵️ REAL BROWSER ENGINE (Image Based Selector)

const browseSinhalaSub = async (query) => {
    let browser = null;
    try {
        console.log(`🚀 Launching Browser for: ${query}`);
        
        browser = await puppeteer.launch({
            headless: "new",
            args: [
                '--no-sandbox', 
                '--disable-setuid-sandbox',
                '--disable-blink-features=AutomationControlled',
                '--window-size=1280,800'
            ]
        });

        const page = await browser.newPage();
        await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
        
        // 1️⃣ SPLASH SCREEN BYPASS
        try {
            console.log("🌏 Visiting Homepage...");
            await page.goto('https://sinhalasub.lk/', { waitUntil: 'domcontentloaded', timeout: 60000 });
            
            const [button] = await page.$x("//a[contains(., 'Go to Homepage')]");
            if (button) {
                console.log("👉 Splash Screen Detected! Clicking...");
                await button.click();
                await new Promise(r => setTimeout(r, 5000));
            }
        } catch (e) {
            console.log("⚠️ Splash check skipped.");
        }

        // 2️⃣ SEARCH PAGE
        console.log(`🔍 Navigating to Search: ${query}`);
        await page.goto(`https://sinhalasub.lk/?s=${encodeURIComponent(query)}`, { 
            waitUntil: 'networkidle2', 
            timeout: 60000 
        });

        // 3️⃣ SCRAPING (IMAGE BASED - MOST RELIABLE)
        const results = await page.evaluate(() => {
            let data = [];
            
            const allLinks = document.querySelectorAll('a');

            allLinks.forEach(el => {
                const imgEl = el.querySelector('img');
                
                let title = el.innerText.trim();
                if (!title && imgEl) title = imgEl.alt.trim();
                
                const link = el.href;

                
                if (link.includes('sinhalasub.lk') && title.length > 2 && imgEl && !link.includes('/page/') && !link.includes('/category/')) {
                    
                    data.push({
                        title: title,
                        link: link,
                        image: imgEl.src,
                        year: ''
                    });
                }
            });
            return data;
        });

        console.log(`✅ Raw Found: ${results.length}`);

        const filtered = results.filter(r => {
            const searchWords = query.toLowerCase().split(' ');
            return searchWords.some(w => r.title.toLowerCase().includes(w));
        });
        
        const uniqueResults = [...new Map(filtered.map(item => [item['link'], item])).values()];

        console.log(`✅ Filtered Movies: ${uniqueResults.length}`);

        if (uniqueResults.length === 0) {
            console.log("📸 No movies found. Taking Debug Screenshot...");
            await page.screenshot({ path: 'debug_error.png' });
        }

        return uniqueResults.slice(0, 3).map(r => ({ source: 'SinhalaSub.lk', ...r, type: 'puppeteer' }));

    } catch (e) {
        console.error("Puppeteer Error:", e.message);
        return [];
    } finally {
        if (browser) await browser.close();
    }
};

// YTS Search (API)
const searchYTS = async (query) => {
    try {
        const { data } = await axios.get(`https://yts.mx/api/v2/list_movies.json?query_term=${query}&limit=5`);
        if (data.data.movies) {
            return data.data.movies.map(m => ({
                source: 'YTS (English)',
                title: m.title_long,
                link: m.id, 
                image: m.medium_cover_image,
                type: 'yts',
                year: m.year
            }));
        }
        return [];
    } catch (e) { return []; }
};

// 📥 DETAILS FETCHERS

const getPuppeteerDetails = async (url) => {
    let browser = null;
    try {
        console.log(`🌍 Opening Movie Page: ${url}`);
        browser = await puppeteer.launch({ headless: "new", args: ['--no-sandbox'] });
        const page = await browser.newPage();
        await page.setUserAgent('Mozilla/5.0');
        
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
        await new Promise(r => setTimeout(r, 2000));

        const details = await page.evaluate(() => {
            const title = document.querySelector('h1') ? document.querySelector('h1').innerText.trim() : 'Unknown';
            const pTags = document.querySelectorAll('.entry-content p');
            let desc = '';
            if(pTags.length > 0) desc = pTags[0].innerText.substring(0, 300);
            
            const img = document.querySelector('meta[property="og:image"]') ? document.querySelector('meta[property="og:image"]').content : '';

            let links = [];
            document.querySelectorAll('a').forEach(a => {
                const txt = a.innerText.toLowerCase();
                const h = a.href;
                if (h.includes('pixeldrain') || h.includes('drive.google') || h.includes('mega.nz')) {
                    links.push({ quality: "⚡ Direct Link", url: h, size: "Unknown" });
                } else if ((txt.includes('download') || txt.includes('ලබා ගන්න')) && !h.includes('#')) {
                    links.push({ quality: "📥 Download Page", url: h, size: "Click" });
                }
            });

            return { title, desc, image: img, links: links.slice(0, 5) };
        });

        details.data = { imdb: "N/A", country: "N/A", duration: "N/A" };
        return details;

    } catch (e) {
        console.error("Puppeteer Details Error:", e);
        return null;
    } finally {
        if (browser) await browser.close();
    }
};

const getYTSDetails = async (movieId) => {
    try {
        const { data } = await axios.get(`https://yts.mx/api/v2/movie_details.json?movie_id=${movieId}`);
        const m = data.data.movie;
        let links = m.torrents.map(t => ({
            quality: `${t.quality.toUpperCase()} (${t.type})`,
            size: t.size,
            url: t.url 
        }));
        return {
            title: m.title_long,
            desc: m.description_full,
            image: m.large_cover_image,
            data: { imdb: m.rating, country: 'USA', duration: `${m.runtime} min` },
            links: links
        };
    } catch (e) { return null; }
};

// 🚀 MAIN HANDLER
const handleMovie = async (sock, from, text, senderNum) => {
    try {
        const cleanText = text.trim();

        if (text.toLowerCase().startsWith('.movie')) {
            const query = text.replace(/^\.movie\s+/i, "").trim();
            if (!query) return await sock.sendMessage(from, { text: "Ex: .movie Mission Impossible" });

            await sock.sendMessage(from, { text: `🔎 Searching for: *${query}*...` });

            const [sin, yts] = await Promise.all([
                browseSinhalaSub(query),
                searchYTS(query)
            ]);

            const allResults = [...sin, ...yts];

            if (allResults.length === 0) {
                if (fs.existsSync('debug_error.png')) {
                    await sock.sendMessage(from, { image: fs.readFileSync('debug_error.png'), caption: "⚠️ Error! I can see the page, but I can't read the text." });
                }
                return await sock.sendMessage(from, { text: "⚠️ කිසිම ෆිල්ම් එකක් හමු නොවීය." });
            }

            let msg = `🎬 *MOVIE SEARCH RESULTS* 🎬\n\n`;
            allResults.forEach((m, i) => {
                msg += `*${i + 1}.* ${m.title}\n${m.source.includes('Sinhala') ? '🇱🇰' : '🌍'} Source: ${m.source}\n\n`;
            });
            msg += `_Reply with the number._`;

            USER_SESSIONS[senderNum] = { step: 'SELECT_MOVIE', results: allResults };
            const cover = allResults[0].image || "https://i.imgur.com/P4MhN2w.png";
            return await sock.sendMessage(from, { image: { url: cover }, caption: msg });
        }

        if (cleanText.match(/^\d+$/) && USER_SESSIONS[senderNum]) {
            const session = USER_SESSIONS[senderNum];
            const selection = parseInt(cleanText) - 1;

            if (session.step === 'SELECT_MOVIE') {
                if (!session.results[selection]) return await sock.sendMessage(from, { text: "⚠️ වැරදි අංකයක්." });

                const selectedMovie = session.results[selection];
                await sock.sendMessage(from, { text: `🔄 Opening: *${selectedMovie.title}*...` });

                let details;
                if (selectedMovie.type === 'yts') {
                    details = await getYTSDetails(selectedMovie.link);
                } else {
                    details = await getPuppeteerDetails(selectedMovie.link);
                }

                if (!details || details.links.length === 0) {
                    return await sock.sendMessage(from, { text: "⚠️ ලින්ක් සොයාගත නොහැක." });
                }

                let msg = `🎥 *${details.title}*\n\n`;
                msg += `📝 ${details.desc}\n\n`;
                msg += `⬇️ *LINKS:*\n`;
                details.links.forEach((link, i) => {
                    msg += `*${i + 1}.* ${link.quality} - ${link.size}\n`;
                });
                msg += `\n_Reply with number to get the LINK._`;

                USER_SESSIONS[senderNum] = { step: 'SELECT_QUALITY', links: details.links, movieName: details.title };
                return await sock.sendMessage(from, { image: { url: details.image || "https://i.imgur.com/P4MhN2w.png" }, caption: msg });
            }

            if (session.step === 'SELECT_QUALITY') {
                const finalLink = session.links[selection];
                await sock.sendMessage(from, { text: `✅ *LINK:* \n${finalLink.url}` });
                delete USER_SESSIONS[senderNum]; 
            }
        }
    } catch (e) {
        console.error("Handler Error:", e);
    }
};

module.exports = { handleMovie };