const mongoose = require('mongoose');
const { proto, initAuthCreds, BufferJSON } = require('@whiskeysockets/baileys');

const authSchema = new mongoose.Schema({ _id: String, creds: Object });
const Auth = mongoose.model('Auth', authSchema);
// Instance එකක් දැනට වැඩද බලන්න පාවිච්චි කරන මොඩල් එක
const lockSchema = new mongoose.Schema({ 
    _id: String, 
    active: Boolean, 
    lastHeartbeat: Date 
});
const InstanceLock = mongoose.model('InstanceLock', lockSchema);

const useMongoDBAuthState = async (collectionName) => {
    
    // Data ලියන විදිහ (Buffer -> JSON)
    const writeData = (data, id) => {
        return { _id: id, creds: JSON.parse(JSON.stringify(data, BufferJSON.replacer)) };
    };

    // Data කියවන විදිහ (JSON -> Buffer)
    const readData = async (id) => {
        try {
            const data = await Auth.findById(id);
            if (!data) return null;
            return JSON.parse(JSON.stringify(data.creds), BufferJSON.reviver);
        } catch (error) { 
            return null; 
        }
    };

    const removeData = async (id) => {
        try { await Auth.findByIdAndDelete(id); } catch (error) {}
    };

    const creds = await readData(collectionName) || initAuthCreds();

    return {
        state: {
            creds,
            keys: {
                get: async (type, ids) => {
                    const data = {};
                    await Promise.all(ids.map(async (id) => {
                        let value = await readData(`${collectionName}-${type}-${id}`);
                        if (type === 'app-state-sync-key' && value) {
                            value = proto.Message.AppStateSyncKeyData.fromObject(value);
                        }
                        data[id] = value;
                    }));
                    return data;
                },
                set: async (data) => {
                    const tasks = [];
                    for (const category in data) {
                        for (const id in data[category]) {
                            const value = data[category][id];
                            const key = `${collectionName}-${category}-${id}`;
                            if (value) {
                                tasks.push(Auth.findByIdAndUpdate(key, writeData(value, key), { upsert: true, new: true }));
                            } else {
                                tasks.push(removeData(key));
                            }
                        }
                    }
                    await Promise.all(tasks);
                }
            }
        },
        saveCreds: async () => {
            await Auth.findByIdAndUpdate(collectionName, writeData(creds, collectionName), { upsert: true, new: true });
        }
    };
};

module.exports = { useMongoDBAuthState, InstanceLock };

