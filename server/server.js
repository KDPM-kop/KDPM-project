require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const connectDB = require('./config/db');
const { initCronJobs } = require('./services/cronService');

// Import routes
const authRoutes = require('./routes/auth');
const memberRoutes = require('./routes/members');
const sheetsRoutes = require('./routes/sheets');
const publicRoutes = require('./routes/public');
const newsRoutes = require('./routes/news');

const app = express();
const PORT = process.env.PORT || 5000;

// Behind Render/Vercel proxies — needed for per-IP rate limiting on sign-ups
app.set('trust proxy', true);

// Middleware
app.use(cors());
// Sign-up form carries resized images, so it gets a larger body limit
app.use('/api/public/register', express.json({ limit: '4mb' }));
app.use('/api/news', express.json({ limit: '4mb' }));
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

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    message: 'KDPM Server is running',
    timestamp: new Date().toISOString(),
  });
});

// Serve frontend for all non-API routes (SPA-style)
app.get('*', (req, res) => {
  if (!req.path.startsWith('/api')) {
    res.sendFile(path.join(__dirname, '..', 'client', 'index.html'));
  }
});

// Error handling middleware
app.use((err, req, res, next) => {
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

    // Initialize cron jobs
    initCronJobs();

    app.listen(PORT, () => {
      console.log(`\n🏥 KDPM Medical Association Server`);
      console.log(`   ➜ Local:   http://localhost:${PORT}`);
      console.log(`   ➜ API:     http://localhost:${PORT}/api`);
      console.log(`   ➜ Health:  http://localhost:${PORT}/api/health\n`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
};

startServer();
