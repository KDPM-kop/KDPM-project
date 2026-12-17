const mongoose = require('mongoose');

/**
 * News / announcement posts shown on the public home page.
 */
const newsSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Title is required'],
      trim: true,
      maxlength: 200,
    },
    body: {
      type: String,
      required: [true, 'Text is required'],
      trim: true,
      maxlength: 10000,
    },
    // Optional picture, resized in the browser and stored as a data URL
    image: {
      type: String,
      default: '',
    },
    publishedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

newsSchema.index({ publishedAt: -1 });

module.exports = mongoose.model('News', newsSchema);
