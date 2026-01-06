const moment = require('moment-timezone'); 

let logHistory = []; 
const MAX_LOGS = 50; 

// 🔥 STATS TRACKING
let stats = {
    commands: {}, 
    ai_usage: { pollinations: { success: 0, fail: 0 }, blackbox: { success: 0, fail: 0 }, hercai: { success: 0, fail: 0 } }
};

function log(message) {
    const time = new Date().toLocaleTimeString('en-US', { timeZone: "Asia/Colombo", hour12: false });
    const logLine = `[${time}] ${message}`;
    console.log(logLine);
    logHistory.push(logLine);
    if (logHistory.length > MAX_LOGS) logHistory.shift();
}

function getLogs() {
    return logHistory.join('\n');
}

// Track Commands
function trackCommand(cmd) {
    if (!stats.commands[cmd]) stats.commands[cmd] = 0;
    stats.commands[cmd]++;
}

// Track AI Success/Fail
function trackAI(api, status) {
    if (stats.ai_usage[api]) {
        if (status === 'success') stats.ai_usage[api].success++;
        else stats.ai_usage[api].fail++;
    }
}

function getStats() {
    return stats;
}

module.exports = { log, getLogs, trackCommand, trackAI, getStats };