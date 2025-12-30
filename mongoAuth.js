const mongoose = require('mongoose');
const { BufferJSON, initAuthCreds, proto } = require('@whiskeysockets/baileys');

// ============================================================
// 🛡️ HYBRID SESSION SCHEMA
// ============================================================
const sessionSchema = new mongoose.Schema({
    _id: String,
    creds: Object,
    keys: Object
});

const SessionModel = mongoose.models.Session || mongoose.model('Session', sessionSchema);

const useMongoDBAuthState = async (collectionName) => {
    
    // 1. පටන් ගද්දී විතරක් DB එකෙන් ගන්නවා
    let dbData = await SessionModel.findById(collectionName);
    
    let creds = dbData?.creds ? JSON.parse(JSON.stringify(dbData.creds), BufferJSON.reviver) : initAuthCreds();
    let keys = dbData?.keys ? JSON.parse(JSON.stringify(dbData.keys), BufferJSON.reviver) : {};

    // 2. සේව් කරන Function එක (මේක කෝල් කරොත් විතරයි DB එකට යන්නේ)
    const saveToDB = async () => {
        try {
            await SessionModel.findByIdAndUpdate(
                collectionName, 
                { 
                    _id: collectionName, 
                    creds: JSON.parse(JSON.stringify(creds, BufferJSON.replacer)), 
                    keys: JSON.parse(JSON.stringify(keys, BufferJSON.replacer)) 
                }, 
                { upsert: true }
            );
        } catch (error) {
            console.error('⚠️ Session Backup Failed:', error);
        }
    };

    return {
        state: {
            creds,
            keys: {
                get: (type, ids) => {
                    const data = {};
                    ids.forEach(id => {
                        let value = keys[`${type}-${id}`];
                        if (type === 'app-state-sync-key' && value) {
                            value = proto.Message.AppStateSyncKeyData.fromObject(value);
                        }
                        data[id] = value;
                    });
                    return data;
                },
                set: (data) => {
                    for (const category in data) {
                        for (const id in data[category]) {
                            const value = data[category][id];
                            const key = `${category}-${id}`;
                            if (value) {
                                keys[key] = value;
                            } else {
                                delete keys[key];
                            }
                        }
                    }
                    // මෙතනින් DB එකට සේව් වෙන්නේ නෑ. RAM එකට විතරයි. [cite: 139]
                }
            }
        },
        saveCreds: async () => {
            await saveToDB();
        }
    };
};

module.exports = { useMongoDBAuthState };
