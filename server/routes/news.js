const express = require('express');
const News = require('../models/News');
const authMiddleware = require('../middleware/auth');
const router = express.Router();

router.use(authMiddleware);

const IMAGE_DATA_URL = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_IMAGE_CHARS = 1.5 * 1024 * 1024;

/**
 * Validate and pick the editable fields from a request body.
 * Returns { data } or { error }.
 */
function readNewsBody(body, { partial = false } = {}) {
  const data = {};

  for (const [field, max] of [['title', 200], ['body', 10000]]) {
    if (body[field] === undefined) {
      if (!partial) return { error: `${field === 'body' ? 'Text' : 'Title'} is required.` };
      continue;
    }
    const value = typeof body[field] === 'string' ? body[field].trim() : '';
    if (!value) return { error: `${field === 'body' ? 'Text' : 'Title'} is required.` };
    if (value.length > max) return { error: `${field} is too long (max ${max} characters).` };
    data[field] = value;
  }

  if (body.publishedAt !== undefined && body.publishedAt !== '') {
    const date = new Date(body.publishedAt);
    if (Number.isNaN(date.getTime())) return { error: 'Invalid date.' };
    data.publishedAt = date;
  }

  // image: data URL to set, '' to remove, undefined to keep
  if (body.image !== undefined) {
    if (body.image === '') {
      data.image = '';
    } else if (typeof body.image !== 'string' || !IMAGE_DATA_URL.test(body.image)) {
      return { error: 'Image must be a JPG, PNG or WebP picture.' };
    } else if (body.image.length > MAX_IMAGE_CHARS) {
      return { error: 'Image is too large.' };
    } else {
      data.image = body.image;
    }
  }

  return { data };
}

/** GET /api/news — all posts, newest first */
router.get('/', async (req, res) => {
  try {
    const news = await News.find().sort({ publishedAt: -1, createdAt: -1 }).lean();
    res.json({ success: true, data: news });
  } catch (error) {
    console.error('List news error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch news.' });
  }
});

/** POST /api/news — create a post */
router.post('/', async (req, res) => {
  try {
    const { data, error } = readNewsBody(req.body || {});
    if (error) return res.status(400).json({ success: false, message: error });
    const post = await News.create(data);
    res.status(201).json({ success: true, message: 'News posted.', data: post });
  } catch (error) {
    console.error('Create news error:', error);
    res.status(500).json({ success: false, message: 'Failed to create news.' });
  }
});

/** PUT /api/news/:id — update a post */
router.put('/:id', async (req, res) => {
  try {
    const { data, error } = readNewsBody(req.body || {}, { partial: true });
    if (error) return res.status(400).json({ success: false, message: error });
    const post = await News.findByIdAndUpdate(req.params.id, { $set: data }, { new: true });
    if (!post) return res.status(404).json({ success: false, message: 'News post not found.' });
    res.json({ success: true, message: 'News updated.', data: post });
  } catch (error) {
    console.error('Update news error:', error);
    res.status(500).json({ success: false, message: 'Failed to update news.' });
  }
});

/** DELETE /api/news/:id */
router.delete('/:id', async (req, res) => {
  try {
    const post = await News.findByIdAndDelete(req.params.id);
    if (!post) return res.status(404).json({ success: false, message: 'News post not found.' });
    res.json({ success: true, message: 'News deleted.' });
  } catch (error) {
    console.error('Delete news error:', error);
    res.status(500).json({ success: false, message: 'Failed to delete news.' });
  }
});

module.exports = router;
