require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const connectDB = require('./config/db');
const { initCronJobs } = require('./services/cronService');
const { checkEmailSetup } = require('./services/emailService');
const { assignMissingMembershipNumbers } = require('./services/membershipNumbers');
const { normalizeDesignations } = require('./services/designations');
const Member = require('./models/Member');
const { loadSigningKey, adminPasswordIsUnsafe } = require('./config/secrets');

// Import routes
const authRoutes = require('./routes/auth');
const memberRoutes = require('./routes/members');
const sheetsRoutes = require('./routes/sheets');
const publicRoutes = require('./routes/public');
const newsRoutes = require('./routes/news');
const accountRoutes = require('./routes/account');

const app = express();
const PORT = process.env.PORT || 5000;

app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin', // invite and reset links carry a code
  });
  next();
});

// Behind Render/Vercel proxies — needed for per-IP rate limiting on sign-ups
app.set('trust proxy', true);

// Middleware
app.use(cors());
// Sign-up form carries resized images, so it gets a larger body limit
app.use('/api/public/register', express.json({ limit: '4mb' }));
app.use('/api/news', express.json({ limit: '4mb' }));
app.use('/api/members', express.json({ limit: '4mb' })); // profile photos
app.use('/api/account', express.json({ limit: '4mb' })); // members' own photos
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static frontend files
app.use(express.static(path.join(__dirname, '..', 'client')));

// API Routes
app.use('/api/public', publicRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/members', memberRoutes);
app.use('/api/sheets', sheetsRoutes);
app.use('/api/news', newsRoutes);
app.use('/api/account', accountRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    message: 'APMKD server is running',
    timestamp: new Date().toISOString(),
  });
});

app.use('/api', (req, res) => {
  res.status(404).json({ success: false, message: 'Not found.' });
});

// Serve frontend for all non-API routes (SPA-style)
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'client', 'index.html'));
});

// Error handling middleware
app.use((err, req, res, next) => {
  if (err.type === 'entity.too.large') {
    return res.status(413).json({
      success: false,
      message: 'The request is too large. Use a smaller image.',
    });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ success: false, message: 'The request could not be read.' });
  }
  console.error('Unhandled error:', err);
  res.status(500).json({
    success: false,
    message: 'Internal server error',
  });
});

// Start server
const startServer = async () => {
  try {
    // Connect to MongoDB
    await connectDB();
    await loadSigningKey();
    if (adminPasswordIsUnsafe()) {
      console.error('❌ Admin login is OFF: ADMIN_PASSWORD is missing or is the public sample. Set a new one.');
    }

    // Designation is a fixed list now; move old free-text values to jobTitle
    try {
      const fixed = await normalizeDesignations();
      if (fixed) console.log(`🏷️  Updated designation on ${fixed} member(s).`);
    } catch (err) {
      console.error('❌ Designation update failed:', err.message);
    }

    // Lifetime memberships never expire: repair any marked otherwise
    try {
      const { modifiedCount } = await Member.updateMany(
        { membershipType: 'Lifetime Membership', membershipStatus: { $ne: 'active' } },
        { $set: { membershipStatus: 'active' } }
      );
      if (modifiedCount) console.log(`♾️  Re-activated ${modifiedCount} lifetime member(s).`);
    } catch (err) {
      console.error('❌ Lifetime status check failed:', err.message);
    }

    // Number any approved members that don't have a membership number yet
    // (on first run this numbers all existing members, oldest first)
    try {
      const numbered = await assignMissingMembershipNumbers();
      if (numbered) console.log(`🔢 Assigned membership numbers to ${numbered} member(s).`);
    } catch (err) {
      console.error('❌ Membership numbering failed:', err.message);
    }

    // Initialize cron jobs
    initCronJobs();

    app.listen(PORT, () => {
      console.log(`\n🏥 APMKD Server`);
      console.log(`   ➜ Local:   http://localhost:${PORT}`);
      console.log(`   ➜ API:     http://localhost:${PORT}/api`);
      console.log(`   ➜ Health:  http://localhost:${PORT}/api/health\n`);
      checkEmailSetup(); // logs whether email works; never blocks startup
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
};

startServer();
