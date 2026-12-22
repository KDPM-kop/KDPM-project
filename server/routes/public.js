const express = require('express');
const Member = require('../models/Member');
const { formatDoctorName } = require('../utils/formatName');
const News = require('../models/News');
const { DESIGNATIONS } = require('../config/designations');
const { LIFETIME } = require('../config/membership');
const { recordHit, isOver } = require('../utils/rateLimit');
const router = express.Router();

/**
 * GET /api/public/members
 * Public member directory: only what's on the front of a card.
 * Excludes pending applicants. Details need a member login.
 */
router.get('/members', async (req, res) => {
  try {
    const members = await Member.find({
      // members in their renewal window are still members
      membershipStatus: { $in: ['active', 'pending_renewal'] },
      approvalStatus: { $ne: 'pending' },
    })
      // Card front only: profile details are for logged-in members
      // (see /api/account/members)
      .select('fullName membershipNumber designation customRole qualification profilePhoto')
      .sort({ fullName: 1 });

    res.json({
      success: true,
      data: members,
      designations: DESIGNATIONS, // display order, highest first
    });
  } catch (error) {
    console.error('Error fetching public members:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching members',
    });
  }
});

/**
 * GET /api/public/news
 * Latest news posts for the home page. ?limit= (default 12, max 50)
 */
router.get('/news', async (req, res) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit) || 12, 1), 50);
    const news = await News.find({ publishedAt: { $lte: new Date() } })
      .sort({ publishedAt: -1, createdAt: -1 })
      .limit(limit)
      .select('title body image publishedAt')
      .lean();
    res.json({ success: true, data: news });
  } catch (error) {
    console.error('Error fetching public news:', error);
    res.status(500).json({ success: false, message: 'Server error while fetching news' });
  }
});

// ---- Sign-up ----

// Applications accepted per hour: per visitor, and in total (a visitor's
// address can be faked, and each application stores images)
const RATE_WINDOW_MS = 60 * 60 * 1000;
const PER_VISITOR = 5;
const IN_TOTAL = 40;

const isRateLimited = (ip) =>
  isOver(`signup:${ip}`, PER_VISITOR, RATE_WINDOW_MS) || isOver('signup', IN_TOTAL, RATE_WINDOW_MS);

function recordSubmission(ip) {
  recordHit(`signup:${ip}`, RATE_WINDOW_MS);
  recordHit('signup', RATE_WINDOW_MS);
}

// Max lengths for text fields; anything not listed here is ignored
const TEXT_FIELDS = {
  firstName: 100,
  lastName: 100,
  email: 200,
  phone: 20,
  gender: 20,
  dob: 20,
  qualification: 200,
  specialization: 200,
  mmcNumber: 50,
  jobTitle: 200,
  primaryAssociation: 300,
  address: 500,
  labAttachments: 500,
  hobbies: 1000,
  specialInterests: 1000,
};

const IMAGE_DATA_URL = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_IMAGE_CHARS = 1.5 * 1024 * 1024; // ~1.1 MB decoded

/**
 * POST /api/public/register
 * Membership application from the website. Saved as a pending member
 * that an admin must approve before it appears anywhere public.
 */
router.post('/register', async (req, res) => {
  try {
    const body = req.body || {};

    // Honeypot: real users never see or fill this field
    if (body.website) {
      return res.status(201).json({ success: true, message: 'Application received.' });
    }

    if (isRateLimited(req.ip)) {
      return res.status(429).json({
        success: false,
        message: 'Too many submissions. Please try again later.',
      });
    }

    // Collect and trim text fields
    const data = {};
    for (const [field, maxLen] of Object.entries(TEXT_FIELDS)) {
      const value = typeof body[field] === 'string' ? body[field].trim() : '';
      if (value.length > maxLen) {
        return res.status(400).json({
          success: false,
          message: `${field} is too long (max ${maxLen} characters).`,
        });
      }
      data[field] = value;
    }

    // Required fields
    const missing = ['firstName', 'lastName', 'email', 'phone', 'qualification'].filter(
      (f) => !data[f]
    );
    if (missing.length) {
      return res.status(400).json({
        success: false,
        message: `Please fill in: ${missing.join(', ')}.`,
      });
    }

    if (!/^\S+@\S+\.\S+$/.test(data.email)) {
      return res.status(400).json({ success: false, message: 'Please enter a valid email.' });
    }
    if (!/^\+?[\d\s-]{8,16}$/.test(data.phone)) {
      return res.status(400).json({ success: false, message: 'Please enter a valid phone number.' });
    }

    // Images (resized in the browser, sent as data URLs)
    const { paymentScreenshot, profilePhoto } = body;
    if (!paymentScreenshot) {
      return res.status(400).json({
        success: false,
        message: 'Please upload the payment screenshot.',
      });
    }
    for (const [label, img] of [
      ['Payment screenshot', paymentScreenshot],
      ['Profile photo', profilePhoto],
    ]) {
      if (!img) continue;
      if (typeof img !== 'string' || !IMAGE_DATA_URL.test(img)) {
        return res.status(400).json({ success: false, message: `${label} must be a JPG, PNG or WebP image.` });
      }
      if (img.length > MAX_IMAGE_CHARS) {
        return res.status(400).json({ success: false, message: `${label} is too large.` });
      }
    }

    const email = data.email.toLowerCase();
    const phone = data.phone.replace(/[\s-]/g, '');

    const existing = await Member.findOne({ $or: [{ email }, { phone }] });
    if (existing) {
      return res.status(409).json({
        success: false,
        message:
          existing.approvalStatus === 'pending'
            ? 'An application with this email or phone is already awaiting approval.'
            : 'A member with this email or phone is already registered.',
      });
    }

    recordSubmission(req.ip);

    const { firstName, lastName, ...rest } = data;
    const member = new Member({
      ...rest,
      fullName: formatDoctorName({ _firstName: firstName, _lastName: lastName }),
      email,
      phone,
      membershipType: LIFETIME, // the only membership offered
      paymentScreenshot,
      profilePhoto: profilePhoto || '',
      source: 'website',
      approvalStatus: 'pending',
    });
    await member.save();

    res.status(201).json({
      success: true,
      message: 'Application received. You will be notified once it is approved.',
    });
  } catch (error) {
    console.error('Registration error:', error);
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'A member with this email or phone is already registered.',
      });
    }
    res.status(500).json({
      success: false,
      message: 'Could not submit your application. Please try again.',
    });
  }
});

module.exports = router;
