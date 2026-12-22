const mongoose = require('mongoose');

/**
 * Members deleted on the website whose Google Sheet row hasn't been marked
 * yet. Keeps the next sync from importing them again; the entry is dropped
 * once their row says "Removed" (see services/sheetWriteBack.js).
 */
const removedMemberSchema = new mongoose.Schema({
  emails: { type: [String], default: [] },
  phone: { type: String, default: '' },
  removedAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model('RemovedMember', removedMemberSchema);
