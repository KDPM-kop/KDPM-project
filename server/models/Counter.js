const mongoose = require('mongoose');

/**
 * Named counters that only ever go up (e.g. membership numbers).
 */
const counterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0 },
});

const Counter = mongoose.model('Counter', counterSchema);

/**
 * Atomically increment a counter and return the new value.
 */
async function nextSequence(name) {
  const doc = await Counter.findOneAndUpdate(
    { _id: name },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return doc.seq;
}

/**
 * Make sure a counter is at least `value` (never lowers it).
 */
async function raiseSequence(name, value) {
  await Counter.updateOne({ _id: name }, { $max: { seq: value } }, { upsert: true });
}

module.exports = { Counter, nextSequence, raiseSequence };
