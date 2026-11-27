const fs = require('fs');
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const env = require('./src/config/env');
const store = require('./src/db/store');
const publicRoutes = require('./src/routes/publicRoutes');
const authRoutes = require('./src/routes/authRoutes');
const deskRoutes = require('./src/routes/deskRoutes');
const kitchenRoutes = require('./src/routes/kitchenRoutes');
const accountsRoutes = require('./src/routes/accountsRoutes');

const app = express();

// Trust proxy when deployed behind Render/Vercel/Nginx/Cloudflare
app.set('trust proxy', 1);

// Security headers (PRD S33)
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: ["'self'"],
        frameAncestors: ["'none'"]
      }
    },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
  })
);

app.use(cookieParser());
app.use(express.json({ limit: '2mb' }));

// API Routes
app.use('/api', publicRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/desk', deskRoutes);
app.use('/api/desk', kitchenRoutes);
app.use('/api/desk/accounts', accountsRoutes);

const ROOT_DIR = fs.existsSync(path.join(__dirname, 'public', 'desk.html')) ? __dirname : process.cwd();

// Dedicated Portal Routes
app.get('/desk', (req, res) => {
  res.sendFile(path.join(ROOT_DIR, 'public', 'desk.html'));
});

app.get('/approve/:token', (req, res) => {
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.sendFile(path.join(ROOT_DIR, 'public', 'approve.html'));
});

// Serve static assets from public/ and existing root website files
app.use(express.static(path.join(ROOT_DIR, 'public')));
app.use('/Galary', express.static(path.join(ROOT_DIR, 'Galary')));

app.get('/', (req, res) => {
  res.sendFile(path.join(ROOT_DIR, 'index.html'));
});

app.get('/style.css', (req, res) => {
  res.sendFile(path.join(ROOT_DIR, 'style.css'));
});

app.get('/app.js', (req, res) => {
  res.sendFile(path.join(ROOT_DIR, 'app.js'));
});

app.get('/logo.png', (req, res) => {
  res.sendFile(path.join(ROOT_DIR, 'logo.png'));
});

app.get('/owner.jpg', (req, res) => {
  res.sendFile(path.join(ROOT_DIR, 'owner.jpg'));
});

// Central error handler (no stack traces leaked to client)
app.use((err, req, res, _next) => {
  console.error('[AeroSky Server Error]', err.message);
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'Uploaded file exceeds the 8 MB limit.' });
  }
  res.status(err.status || 500).json({
    error: env.IS_PROD ? 'An unexpected error occurred.' : err.message
  });
});

if (require.main === module) {
  store
    .ensureDefaultTenant()
    .then(() => {
      app.listen(env.PORT, () => {
        console.log(`AeroSky Catering Desk running at ${env.APP_BASE_URL} [backend=${store.getBackendMode()}]`);
      });
    })
    .catch((err) => {
      console.error('Failed to initialize backend:', err);
      process.exit(1);
    });
}

module.exports = app;

