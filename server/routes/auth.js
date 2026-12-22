const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const authMiddleware = require('../middleware/auth');
const { jwtSecret, adminPasswordIsUnsafe } = require('../config/secrets');
const { recordHit, isOver } = require('../utils/rateLimit');
const router = express.Router();

// Wrong passwords allowed per 15 minutes: per visitor, and in total (a
// visitor's address can be faked, the total can't)
const WINDOW = 15 * 60 * 1000;
const PER_VISITOR = 10;
const IN_TOTAL = 60;

// In-memory admin — password is hashed on first server start
let hashedPassword = null;

const getHashedPassword = async () => {
  if (!hashedPassword) {
    hashedPassword = await bcrypt.hash(process.env.ADMIN_PASSWORD, 12);
  }
  return hashedPassword;
};

/**
 * POST /api/auth/login
 * Admin login — single admin from env vars
 */
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};

    if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Email and password are required.',
      });
    }

    const visitor = `admin:${req.ip}`;
    if (isOver(visitor, PER_VISITOR, WINDOW) || isOver('admin', IN_TOTAL, WINDOW)) {
      return res.status(429).json({
        success: false,
        message: 'Too many attempts. Please wait 15 minutes and try again.',
      });
    }
    const countFailure = () => {
      recordHit(visitor, WINDOW);
      recordHit('admin', WINDOW);
    };

    if (adminPasswordIsUnsafe()) {
      return res.status(503).json({
        success: false,
        message: 'Admin login is switched off because ADMIN_PASSWORD is the public sample. Set a new one in the hosting settings.',
      });
    }

    // Verify admin email
    if (email.trim().toLowerCase() !== process.env.ADMIN_EMAIL.trim().toLowerCase()) {
      countFailure();
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials.',
      });
    }

    // Verify password
    const hashed = await getHashedPassword();
    const isMatch = await bcrypt.compare(password, hashed);

    if (!isMatch) {
      countFailure();
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials.',
      });
    }

    // Generate JWT
    const token = jwt.sign(
      { email: process.env.ADMIN_EMAIL, role: 'admin' },
      jwtSecret(),
      { expiresIn: process.env.JWT_EXPIRES_IN || '24h' }
    );

    res.json({
      success: true,
      message: 'Login successful.',
      token,
      admin: {
        email: process.env.ADMIN_EMAIL,
        role: 'admin',
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error during login.',
    });
  }
});

/**
 * GET /api/auth/verify
 * Verify current admin token validity
 */
router.get('/verify', authMiddleware, (req, res) => {
  res.json({ success: true, valid: true, admin: req.admin });
});

module.exports = router;
