const { downloadMediaMessage } = require('@whiskeysockets/baileys');
const { Sticker, StickerTypes } = require('wa-sticker-formatter');
const fs = require('fs');

async function handleSticker(sock, msg, from, sender) {
    try {
        const isImage = msg.message.imageMessage;
        const isVideo = msg.message.videoMessage;
        const isQuotedImage = msg.message.extendedTextMessage?.contextInfo?.quotedMessage?.imageMessage;
        const isQuotedVideo = msg.message.extendedTextMessage?.contextInfo?.quotedMessage?.videoMessage;

        if (!isImage && !isVideo && !isQuotedImage && !isQuotedVideo) {
            return await sock.sendMessage(from, { text: "❌ Please send an image or video with .sticker" });
        }

        const isVideoType = isVideo || isQuotedVideo;

        await sock.sendMessage(from, { text: isVideoType ? "⏳ Creating Animated Sticker..." : "⏳ Creating Sticker..." }, { quoted: msg });

        let messageToDownload = isQuotedImage ? { message: { imageMessage: isQuotedImage } } :
                                isQuotedVideo ? { message: { videoMessage: isQuotedVideo } } : msg;

        const buffer = await downloadMediaMessage(
            messageToDownload,
            'buffer',
            {},
            { reuploadRequest: sock.updateMediaMessage }
        );

        const sticker = new Sticker(buffer, {
            pack: 'Agent_z',
            author: 'Sh4lu_z',
            type: StickerTypes.FULL,
            categories: ['🤩', '🎉'],
            id: '12345',
            quality: 50,
            background: 'transparent'
        });

        const stickerBuffer = await sticker.toBuffer();
        await sock.sendMessage(from, { sticker: stickerBuffer }, { quoted: msg });

    } catch (e) {
        console.error("Sticker Error:", e);
        await sock.sendMessage(from, { text: "❌ Failed to create sticker." });
    }
}

module.exports = { handleSticker };