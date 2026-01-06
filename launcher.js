const { fork } = require('child_process');
const fs = require('fs');
const axios = require('axios');

// ==========================================
// ⚙️ SETTINGS
// ==========================================
// ⚠️ ඔයා දුන්න Token එක (ආරක්ෂාව සඳහා අලුත් එකක් හදාගන්න එක හොඳයි)
const GITHUB_TOKEN = ""; 

const USERNAME = "chamimusiccreation-png"; // GitHub Username
const REPO = "update";                   // Repository Name
const BRANCH = "main";                   // Branch Name

// ==========================================
// 🚀 BOT RUNNER LOGIC
// ==========================================
function startBot() {
    console.log("🚀 Launcher: Starting Bot (index.js)...");
    
    let botProcess = fork('index.js');

    botProcess.on('exit', async (code) => {
        console.log(`⚠️ Bot stopped with Code: ${code}`);

        if (code === 200) {
            console.log("🔄 Update Signal Received! Checking for ALL files...");
            await updateAllFiles();
            console.log("✅ Update Complete. Restarting Bot...");
            startBot(); 
        } else {
            console.log("❌ Bot Crashed. Auto-Restarting in 3s...");
            setTimeout(startBot, 3000);
        }
    });
}

// ==========================================
// 📥 DYNAMIC DOWNLOADER (AUTO DETECT FILES)
// ==========================================
async function updateAllFiles() {
    const headers = {
        'Authorization': `token ${GITHUB_TOKEN}`,
        'Accept': 'application/vnd.github.v3+json'
    };

    try {
        // 1. Repo එකේ තියෙන ෆයිල් ලිස්ට් එක ඉල්ලනවා
        const listUrl = `https://api.github.com/repos/${USERNAME}/${REPO}/contents?ref=${BRANCH}`;
        console.log(`🔍 Scanning GitHub Repo: ${listUrl}`);
        
        const listResponse = await axios.get(listUrl, { headers: headers });
        const items = listResponse.data;

        // 2. එකින් එක ඩවුන්ලෝඩ් කරනවා
        for (const item of items) {
            // ෆෝල්ඩර් (dir) සහ අනවශ්‍ය ෆයිල් (README) මගහරිනවා
            if (item.type === 'file' && item.name !== 'README.md') {
                
                // launcher.js එක තමන්වම අප්ඩේට් කරගන්න එක භයානකයි, ඒ නිසා ඒක ස්කිප් කරනවා (ආරක්ෂාවට)
                if (item.name === 'launcher.js') continue;

                console.log(`📥 Downloading: ${item.name}...`);
                
                // ෆයිල් එකේ ඇත්ත කන්ටෙන්ට් එක (Raw Content) ගන්නවා
                const fileResponse = await axios.get(item.download_url, { 
                    responseType: 'arraybuffer' // පින්තූර/වීඩියෝ වුනත් අවුලක් නොවෙන්න Buffer විදියට ගන්නවා
                });
                
                fs.writeFileSync(item.name, fileResponse.data);
                console.log(`✅ Updated: ${item.name}`);
            }
        }

    } catch (e) {
        console.error("❌ Update Failed:", e.message);
        if (e.response) console.error("GitHub Error:", e.response.data);
    }
}

// Launcher එක පටන් ගන්නවා
startBot();