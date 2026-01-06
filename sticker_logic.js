const { downloadMediaMessage } = require('@whiskeysockets/baileys');
const { Sticker, StickerTypes } = require('wa-sticker-formatter');
const fs = require('fs');

async function handleSticker(sock, msg, from, sender) {
    try {
        // 1. Message Type එක චෙක් කිරීම
        const isImage = msg.message.imageMessage;
        const isVideo = msg.message.videoMessage;
        const isQuotedImage = msg.message.extendedTextMessage?.contextInfo?.quotedMessage?.imageMessage;
        const isQuotedVideo = msg.message.extendedTextMessage?.contextInfo?.quotedMessage?.videoMessage;

        if (!isImage && !isVideo && !isQuotedImage && !isQuotedVideo) {
            return await sock.sendMessage(from, { text: "❌ Please send an image or video with .sticker" });
        }

        // වීඩියෝ එකක්ද කියලා බලනවා
        const isVideoType = isVideo || isQuotedVideo;

        // Status Update එකක් යැවීම
        await sock.sendMessage(from, { text: isVideoType ? "⏳ Creating Animated Sticker..." : "⏳ Creating Sticker..." }, { quoted: msg });

        // 2. Media එක Download කරගැනීම
        let messageToDownload = isQuotedImage ? { message: { imageMessage: isQuotedImage } } :
                                isQuotedVideo ? { message: { videoMessage: isQuotedVideo } } : msg;

        const buffer = await downloadMediaMessage(
            messageToDownload,
            'buffer',
            {},
            { reuploadRequest: sock.updateMediaMessage }
        );

        // 3. Sticker එක නිර්මාණය කිරීම (wa-sticker-formatter භාවිතයෙන්)
        const sticker = new Sticker(buffer, {
            pack: 'Agent_z', // ඔයාගේ බොට්ගේ නම මෙතනට දාන්න
            author: 'Sh4lu_z',   // ඔයාගේ නම මෙතනට දාන්න
            type: StickerTypes.FULL, // සම්පූර්ණ Sticker එකක් ලෙස (Crop නොවී)
            categories: ['🤩', '🎉'], // Sticker එකේ Emoji categories
            id: '12345',
            quality: 50, // Quality එක 50% තියනවා (Size එක අඩු කරගන්න)
            background: 'transparent' // පසුබිම විනිවිද පෙනෙන ලෙස
        });

        // 4. Sticker එක යැවීම
        const stickerBuffer = await sticker.toBuffer(); // Buffer එකක් විදියට ගන්නවා
        await sock.sendMessage(from, { sticker: stickerBuffer }, { quoted: msg });

    } catch (e) {
        console.error("Sticker Error:", e);
        await sock.sendMessage(from, { text: "❌ Failed to create sticker." });
    }
}

module.exports = { handleSticker };