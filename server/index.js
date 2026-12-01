const crypto = require('node:crypto');
const path = require('node:path');
require('dotenv').config({ path: path.resolve(process.cwd(), '.env') });

const bcrypt = require('bcryptjs');
const express = require('express');
const session = require('express-session');
const connectPgSimple = require('connect-pg-simple');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const { pool } = require('./db');

const app = express();
const isProduction = process.env.NODE_ENV === 'production';
const sessionSecret = process.env.SESSION_SECRET || '';
if (sessionSecret.length < 32) {
  throw new Error('SESSION_SECRET must contain at least 32 characters.');
}
if (isProduction && process.env.TRUST_PROXY === 'true') app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(helmet());
app.use(express.json({ limit: '16kb', strict: true }));

const PgSession = connectPgSimple(session);
app.use(session({
  name: 'formi_admin_session',
  store: new PgSession({ pool, tableName: 'admin_sessions', createTableIfMissing: false, pruneSessionInterval: 15 * 60 }),
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'strict',
    maxAge: 8 * 60 * 60 * 1000,
    path: '/'
  }
}));

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many sign-in attempts. Please try again later.' }
});

function issueCsrfToken(req) {
  if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  return req.session.csrfToken;
}

function requireCsrf(req, res, next) {
  const submitted = req.get('x-csrf-token') || '';
  const stored = req.session.csrfToken || '';
  const validFormat = /^[a-f0-9]{64}$/.test(submitted) && /^[a-f0-9]{64}$/.test(stored);
  if (!validFormat || !crypto.timingSafeEqual(Buffer.from(submitted), Buffer.from(stored))) {
    return res.status(403).json({ error: 'Invalid or expired request token. Refresh and try again.' });
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.session.adminId) return res.status(401).json({ error: 'Authentication required.' });
  next();
}

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok' });
  } catch {
    res.status(503).json({ status: 'unavailable' });
  }
});

app.get('/api/admin/csrf', (req, res, next) => {
  req.session.save((error) => {
    if (error) return next(error);
    res.json({ csrfToken: issueCsrfToken(req) });
  });
});

app.post('/api/admin/login', loginLimiter, requireCsrf, async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (!email || !password || email.length > 254 || password.length > 1024) {
      return res.status(400).json({ error: 'Enter a valid email and password.' });
    }

    const result = await pool.query(
      'SELECT id, email, password_hash, role FROM admin_users WHERE email = $1 AND is_active = TRUE',
      [email]
    );
    const user = result.rows[0];
    const hashToCheck = user?.password_hash || '$2a$12$C6UzMDM.H6dfI/f/IKcEe.9O1x4yQW4yQ7lYh5xV5p8oX1gV3o4vK';
    const passwordMatches = await bcrypt.compare(password, hashToCheck);
    if (!user || !passwordMatches) return res.status(401).json({ error: 'Email or password is incorrect.' });

    req.session.regenerate((error) => {
      if (error) return next(error);
      req.session.adminId = String(user.id);
      req.session.adminEmail = user.email;
      req.session.adminRole = user.role;
      issueCsrfToken(req);
      req.session.save(async (saveError) => {
        if (saveError) return next(saveError);
        try {
          await pool.query('UPDATE admin_users SET last_login_at = now() WHERE id = $1', [user.id]);
          res.json({ user: { email: user.email, role: user.role } });
        } catch (dbError) {
          next(dbError);
        }
      });
    });
  } catch (error) {
    next(error);
  }
});

app.get('/api/admin/me', requireAdmin, (req, res) => {
  res.json({ user: { email: req.session.adminEmail, role: req.session.adminRole } });
});

app.post('/api/admin/logout', requireAdmin, requireCsrf, (req, res, next) => {
  req.session.destroy((error) => {
    if (error) return next(error);
    res.clearCookie('formi_admin_session', { httpOnly: true, secure: isProduction, sameSite: 'strict', path: '/' });
    res.status(204).end();
  });
});

app.use((_req, res) => res.status(404).json({ error: 'Not found.' }));
app.use((error, _req, res, _next) => {
  // Avoid returning database/session internals or submitted personal data to clients.
  console.error('Request failed:', error.message);
  if (res.headersSent) return;
  res.status(500).json({ error: 'The service could not complete the request. Please try again.' });
});

const port = Number(process.env.PORT || 3000);
const server = app.listen(port, () => console.log(`FORMI API listening on port ${port}`));

async function shutdown() {
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
