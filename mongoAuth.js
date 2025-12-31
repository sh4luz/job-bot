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
    
    // 1. පටන් ගද්දී DB එකෙන් ගන්නවා
    let dbData = await SessionModel.findById(collectionName);
    
    let creds = dbData?.creds ? JSON.parse(JSON.stringify(dbData.creds), BufferJSON.reviver) : initAuthCreds();
    let keys = dbData?.keys ? JSON.parse(JSON.stringify(dbData.keys), BufferJSON.reviver) : {};

    // 🔥 FIX: එකපාර Save දෙකක් නොවෙන්න "Lock" එකක් දානවා (Error #2 & #7 Solved)
    let isSaving = false;

    const saveToDB = async () => {
        // දැනටමත් Save වෙනවා නම්, ආයේ අත දාන්න එපා (Return)
        if (isSaving) return;
        isSaving = true;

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
            console.error('⚠️ Session Save Failed:', error);
        } finally {
            // වැඩේ ඉවර වුනාම Lock එක අරිනවා
            isSaving = false;
        }
    };

    // 3. Session මකන Function එක
    const clearSession = async () => {
        try {
            await SessionModel.findByIdAndDelete(collectionName);
            console.log('🗑️ Corrupted Session Deleted from DB.');
        } catch (error) {
            console.error('⚠️ Failed to clear session:', error);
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
                    // මෙතන තිබ්බ saveToDB() අයින් කළා. දැන් Auto Save එකෙන් විතරයි යන්නේ.
                }
            }
        },
        saveCreds: async () => {
            await saveToDB();
        },
        saveSessionToDB: saveToDB,
        clearSession: clearSession
    };
};

module.exports = { useMongoDBAuthState };
