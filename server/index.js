const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
require('dotenv').config({ path: path.resolve(process.cwd(), '.env') });

const bcrypt = require('bcryptjs');
const express = require('express');
const session = require('express-session');
const connectPgSimple = require('connect-pg-simple');
const helmet = require('helmet');
const multer = require('multer');
const { rateLimit } = require('express-rate-limit');
const { pool } = require('./db');
const { normalizeProject, validateProject, safeUploadPath } = require('./project-validation');

const ROOT = path.resolve(__dirname, '..');
const ADMIN_FILES = path.join(__dirname, 'admin');
const UPLOAD_DIRECTORY = path.join(ROOT, 'uploads');
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const EXTENSIONS = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const app = express();
const isProduction = process.env.NODE_ENV === 'production';
const sessionSecret = process.env.SESSION_SECRET || '';
if (sessionSecret.length < 32) throw new Error('SESSION_SECRET must contain at least 32 characters.');
if (isProduction && process.env.TRUST_PROXY === 'true') app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(helmet());
app.use(express.json({ limit: '128kb', strict: true }));

const PgSession = connectPgSimple(session);
app.use(session({
  name: 'formi_admin_session',
  store: new PgSession({ pool, tableName: 'admin_sessions', createTableIfMissing: false, pruneSessionInterval: 15 * 60 }),
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: { httpOnly: true, secure: isProduction, sameSite: 'strict', maxAge: 8 * 60 * 60 * 1000, path: '/' }
}));

const loginLimiter = rateLimit({ windowMs: 15 *  60 * 1000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Too many sign-in attempts. Please try again later.' } });
const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, callback) => callback(null, UPLOAD_DIRECTORY),
    filename: (_req, _file, callback) => callback(null, `${crypto.randomUUID()}.upload`)
  }),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => callback(null, ALLOWED_MIME.has(file.mimetype))
});

function issueCsrfToken(req) {
  if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  return req.session.csrfToken;
}
function requireCsrf(req, res, next) {
  const submitted = req.get('x-csrf-token') || '';
  const stored = req.session.csrfToken || '';
  if (!/^[a-f0-9]{64}$/.test(submitted) || !/^[a-f0-9]{64}$/.test(stored) ||
      !crypto.timingSafeEqual(Buffer.from(submitted), Buffer.from(stored))) {
    return res.status(403).json({ error: 'Invalid or expired request token. Refresh and try again.' });
  }
  next();
}
function requireAdmin(req, res, next) {
  if (!req.session.adminId) return res.status(401).json({ error: 'Authentication required.' });
  next();
}
function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}
function sendAdminFile(name) {
  return (_req, res) => res.sendFile(path.join(ADMIN_FILES, name));
}
async function inTransaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

const PROJECT_SELECT = `
  SELECT p.*,
    COALESCE((SELECT json_agg(c.name ORDER BY c.name)
      FROM project_category_links l JOIN project_categories c ON c.id=l.category_id WHERE l.project_id=p.id), '[]'::json) AS categories,
    COALESCE((SELECT json_agg(s.name ORDER BY s.name)
      FROM project_service_links l JOIN project_services s ON s.id=l.service_id WHERE l.project_id=p.id), '[]'::json) AS services,
    COALESCE((SELECT json_agg(json_build_object('id',m.id,'storageKey',m.storage_key,'role',pm.role,
      'sortOrder',pm.sort_order,'altText',pm.alt_text,'caption',pm.caption) ORDER BY pm.sort_order,pm.id)
      FROM project_media pm JOIN media m ON m.id=pm.media_id WHERE pm.project_id=p.id), '[]'::json) AS media
  FROM projects p`;

async function replaceNames(client, projectId, names, table, linkTable, relationId) {
  await client.query(`DELETE FROM ${linkTable} WHERE project_id=$1`, [projectId]);
  for (const name of names) {
    const inserted = await client.query(`INSERT INTO ${table} (name) VALUES ($1) ON CONFLICT(name) DO UPDATE SET name=EXCLUDED.name RETURNING id`, [name]);
    await client.query(`INSERT INTO ${linkTable} (project_id, ${relationId}) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [projectId, inserted.rows[0].id]);
  }
}
async function replaceProjectMedia(client, projectId, media) {
  await client.query('DELETE FROM project_media WHERE project_id=$1', [projectId]);
  for (const item of media) {
    const exists = await client.query('SELECT 1 FROM media WHERE id=$1', [item.mediaId]);
    if (!exists.rowCount) {
      const error = new Error(`Media item ${item.mediaId} does not exist.`);
      error.status = 400;
      throw error;
    }
    await client.query(
      `INSERT INTO project_media (project_id,media_id,role,sort_order,alt_text,caption) VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (project_id,media_id,role) DO UPDATE SET sort_order=EXCLUDED.sort_order,alt_text=EXCLUDED.alt_text,caption=EXCLUDED.caption`,
      [projectId, item.mediaId, item.role, item.sortOrder, item.altText, item.caption]
    );
  }
}
async function saveProject(client, project, id = null) {
  const values = [project.name, project.slug, project.projectType, project.status, project.featured, project.sortOrder,
    project.year, project.location, project.scope, project.shortDescription, project.concept, project.projectStory,
    project.materialsDescription, project.materialTags, project.seoTitle, project.metaDescription];
  let projectId;
  if (id) {
    const result = await client.query(
      `UPDATE projects SET name=$1,slug=$2,project_type=$3,status=$4,featured=$5,sort_order=$6,year=$7,location=$8,
       scope=$9,short_description=$10,concept=$11,project_story=$12,materials_description=$13,material_tags=$14,
       seo_title=$15,meta_description=$16,updated_at=now(),published_at=CASE WHEN $4='published' THEN COALESCE(published_at,now()) ELSE published_at END
       WHERE id=$17 RETURNING id`, [...values, id]);
    if (!result.rowCount) return null;
    projectId = result.rows[0].id;
  } else {
    const result = await client.query(
      `INSERT INTO projects (name,slug,project_type,status,featured,sort_order,year,location,scope,short_description,
       concept,project_story,materials_description,material_tags,seo_title,meta_description,published_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,CASE WHEN $4='published' THEN now() ELSE NULL END) RETURNING id`, values);
    projectId = result.rows[0].id;
  }
  await replaceNames(client, projectId, project.categories, 'project_categories', 'project_category_links', 'category_id');
  await replaceNames(client, projectId, project.services, 'project_services', 'project_service_links', 'service_id');
  await replaceProjectMedia(client, projectId, project.media);
  return projectId;
}

app.get('/api/health', asyncRoute(async (_req, res) => {
  await pool.query('SELECT 1');
  res.json({ status: 'ok' });
}));
app.get('/api/admin/csrf', (req, res, next) => {
  issueCsrfToken(req);
  req.session.save((error) => error ? next(error) : res.json({ csrfToken: req.session.csrfToken }));
});
app.post('/api/admin/login', loginLimiter, requireCsrf, asyncRoute(async (req, res, next) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!email || !password || email.length > 254 || password.length > 1024) return res.status(400).json({ error: 'Enter a valid email and password.' });
  const result = await pool.query('SELECT id,email,password_hash,role FROM admin_users WHERE email=$1 AND is_active=TRUE', [email]);
  const user = result.rows[0];
  const dummyHash = '$2a$12$C6UzMDM.H6dfI/f/IKcEe.9O1x4yQW4yQ7lYh5xV5p8oX1gV3o4vK';
  if (!await bcrypt.compare(password, user?.password_hash || dummyHash) || !user) return res.status(401).json({ error: 'Email or password is incorrect.' });
  req.session.regenerate((error) => {
    if (error) return next(error);
    req.session.adminId = String(user.id);
    req.session.adminEmail = user.email;
    req.session.adminRole = user.role;
    issueCsrfToken(req);
    req.session.save(async (saveError) => {
      if (saveError) return next(saveError);
      try {
        await pool.query('UPDATE admin_users SET last_login_at=now() WHERE id=$1', [user.id]);
        res.json({ user: { email: user.email, role: user.role } });
      } catch (dbError) { next(dbError); }
    });
  });
}));
app.get('/api/admin/me', requireAdmin, (req, res) => res.json({ user: { email: req.session.adminEmail, role: req.session.adminRole } }));
app.post('/api/admin/logout', requireAdmin, requireCsrf, (req, res, next) => {
  req.session.destroy((error) => {
    if (error) return next(error);
    res.clearCookie('formi_admin_session', { httpOnly: true, secure: isProduction, sameSite: 'strict', path: '/' });
    res.status(204).end();
  });
});

app.get('/api/admin/dashboard', requireAdmin, asyncRoute(async (_req, res) => {
  const result = await pool.query(`SELECT count(*)::int AS total,
    count(*) FILTER (WHERE status='published')::int AS published,
    count(*) FILTER (WHERE status='draft')::int AS drafts,
    count(*) FILTER (WHERE featured)::int AS featured FROM projects`);
  res.json(result.rows[0]);
}));
app.get('/api/admin/projects', requireAdmin, asyncRoute(async (req, res) => {
  const status = ['draft', 'published', 'archived'].includes(req.query.status) ? req.query.status : null;
  const result = await pool.query(`${PROJECT_SELECT} ${status ? 'WHERE p.status=$1' : ''} ORDER BY p.sort_order,p.updated_at DESC LIMIT 200`, status ? [status] : []);
  res.json({ projects: result.rows });
}));
app.get('/api/admin/projects/:id', requireAdmin, asyncRoute(async (req, res) => {
  const result = await pool.query(`${PROJECT_SELECT} WHERE p.id=$1`, [req.params.id]);
  if (!result.rowCount) return res.status(404).json({ error: 'Project not found.' });
  res.json({ project: result.rows[0] });
}));
app.post('/api/admin/projects', requireAdmin, requireCsrf, asyncRoute(async (req, res) => {
  const project = normalizeProject(req.body);
  const errors = validateProject(project);
  if (errors.length) return res.status(400).json({ error: errors.join(' ') });
  const id = await inTransaction((client) => saveProject(client, project));
  const created = await pool.query(`${PROJECT_SELECT} WHERE p.id=$1`, [id]);
  res.status(201).json({ project: created.rows[0] });
}));
app.put('/api/admin/projects/:id', requireAdmin, requireCsrf, asyncRoute(async (req, res) => {
  const project = normalizeProject(req.body);
  const errors = validateProject(project);
  if (errors.length) return res.status(400).json({ error: errors.join(' ') });
  const id = await inTransaction((client) => saveProject(client, project, req.params.id));
  if (!id) return res.status(404).json({ error: 'Project not found.' });
  const updated = await pool.query(`${PROJECT_SELECT} WHERE p.id=$1`, [id]);
  res.json({ project: updated.rows[0] });
}));
app.post('/api/admin/projects/:id/publish', requireAdmin, requireCsrf, asyncRoute(async (req, res) => {
  const result = await pool.query("UPDATE projects SET status='published',published_at=COALESCE(published_at,now()),updated_at=now() WHERE id=$1 RETURNING id", [req.params.id]);
  if (!result.rowCount) return res.status(404).json({ error: 'Project not found.' });
  res.json({ status: 'published' });
}));
app.post('/api/admin/projects/:id/draft', requireAdmin, requireCsrf, asyncRoute(async (req, res) => {
  const result = await pool.query("UPDATE projects SET status='draft',updated_at=now() WHERE id=$1 RETURNING id", [req.params.id]);
  if (!result.rowCount) return res.status(404).json({ error: 'Project not found.' });
  res.json({ status: 'draft' });
}));
app.delete('/api/admin/projects/:id', requireAdmin, requireCsrf, asyncRoute(async (req, res) => {
  const result = await pool.query('DELETE FROM projects WHERE id=$1', [req.params.id]);
  if (!result.rowCount) return res.status(404).json({ error: 'Project not found.' });
  res.status(204).end();
}));

app.post('/api/admin/media', requireAdmin, requireCsrf, upload.single('image'), asyncRoute(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Choose a JPEG, PNG, or WebP image up to 10 MB.' });
  const tempPath = req.file.path;
  const buffer = await fs.readFile(tempPath);
  let extension = null;
  if (buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) extension = '.jpg';
  else if (buffer.subarray(0, 8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]))) extension = '.png';
  else if (buffer.subarray(0, 4).toString() === 'RIFF' && buffer.subarray(8, 12).toString() === 'WEBP') extension = '.webp';
  if (!extension || extension !== EXTENSIONS[req.file.mimetype]) {
    await fs.unlink(tempPath).catch(() => {});
    return res.status(415).json({ error: 'Image contents do not match an allowed JPEG, PNG, or WebP file.' });
  }
  const storageKey = `${path.basename(tempPath, '.upload')}${extension}`;
  const finalPath = path.join(UPLOAD_DIRECTORY, storageKey);
  await fs.rename(tempPath, finalPath);
  try {
    const result = await pool.query(
      'INSERT INTO media (storage_key,original_name,mime_type,byte_size) VALUES ($1,$2,$3,$4) RETURNING id,storage_key,original_name,mime_type,byte_size',
      [`uploads/${storageKey}`, path.basename(req.file.originalname).slice(0, 255), req.file.mimetype, req.file.size]);
    res.status(201).json({ media: { ...result.rows[0], url: `/api/admin/media/${result.rows[0].id}/content` } });
  } catch (error) {
    await fs.unlink(finalPath).catch(() => {});
    throw error;
  }
}));
app.get('/api/admin/media/:id/content', requireAdmin, asyncRoute(async (req, res) => {
  const result = await pool.query('SELECT storage_key,mime_type FROM media WHERE id=$1', [req.params.id]);
  if (!result.rowCount) return res.status(404).end();
  const filePath = safeUploadPath(result.rows[0].storage_key, UPLOAD_DIRECTORY);
  if (!filePath) return res.status(404).end();
  res.type(result.rows[0].mime_type || 'application/octet-stream');
  res.set('X-Content-Type-Options', 'nosniff');
  res.sendFile(filePath, (error) => { if (error && !res.headersSent) res.status(error.statusCode || 404).end(); });
}));

app.get('/admin/login', sendAdminFile('login.html'));
app.get(['/admin', '/admin/'], requireAdmin, sendAdminFile('dashboard.html'));
app.use('/admin/assets', express.static(ADMIN_FILES, { index: false, dotfiles: 'deny', fallthrough: false }));
app.use((_req, res) => res.status(404).json({ error: 'Not found.' }));
app.use((error, _req, res, _next) => {
  console.error('Request failed:', error.message);
  if (res.headersSent) return;
  if (error instanceof multer.MulterError) return res.status(400).json({ error: error.code === 'LIMIT_FILE_SIZE' ? 'Image exceeds the 10 MB upload limit.' : 'Invalid upload.' });
  if (error.code === '23505') return res.status(409).json({ error: 'A project with that slug already exists.' });
  res.status(error.status || 500).json({ error: error.status ? error.message : 'The service could not complete the request. Please try again.' });
});

fs.mkdir(UPLOAD_DIRECTORY, { recursive: true }).catch((error) => console.error('Could not prepare uploads directory:', error.message));
const port = Number(process.env.PORT || 3000);
const server = app.listen(port, () => console.log(`FORMI admin CMS listening on port ${port}`));
async function shutdown() {
  server.close(async () => { await pool.end(); process.exit(0); });
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
