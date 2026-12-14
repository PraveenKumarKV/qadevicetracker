require('dotenv').config();
const express = require('express');
const session = require('express-session');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const db = require('./db');
const { createOtp, checkOtp, mailEnabled, sendMail } = require('./mailer');

const app = express();
const secureCookie = process.env.COOKIE_SECURE === 'true';
if (secureCookie) app.set('trust proxy', 1); // running behind HTTPS on the company subdomain

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: secureCookie, maxAge: 7 * 24 * 60 * 60 * 1000 },
}));

const admins = (process.env.ADMIN_EMAILS || '')
  .split(',')
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);
const domain = (process.env.ALLOWED_DOMAIN || '').toLowerCase();

// Wraps a route so a failure becomes a clean JSON error instead of a crash page.
const wrap = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch((err) => {
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on the server. Try again.' });
  });

// ---------- Accounts ----------
// Only work emails can be used: name@codewave.com (or the ALLOWED_DOMAIN in .env).
const escapeRe = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const EMAIL_RE = new RegExp('^[A-Za-z0-9._%+-]+@' + escapeRe(domain || 'codewave.com') + '$', 'i');
const PASSWORD_MIN = 8;

// Passwords are stored as a salted scrypt hash, never as the password itself.
function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(password), salt, 64);
  return 'scrypt$' + salt.toString('hex') + '$' + hash.toString('hex');
}

function passwordMatches(password, stored) {
  if (!stored) return false;
  const [kind, saltHex, hashHex] = stored.split('$');
  if (kind !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(String(password), Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

function passwordProblem(password) {
  const p = String(password || '');
  if (p.length < PASSWORD_MIN) return 'Use a password of at least ' + PASSWORD_MIN + ' characters.';
  if (p.length > 200) return 'That password is too long.';
  return null;
}

const roleFor = (email) => (admins.includes(email) ? 'admin' : 'member');

// Puts the person in the session, keeping their role in step with ADMIN_EMAILS.
function startSession(req, user) {
  const role = roleFor(user.email);
  if (user.role !== role) db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, user.id);
  req.session.user = { id: user.id, name: user.name, email: user.email, role, designation: user.designation || null };
}

// Google sign-in: find the person by email, or create them on first sign-in.
function signInGoogle(req, name, email) {
  email = String(email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return false;
  let user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (user && user.deleted_at) {
    db.prepare('UPDATE users SET deleted_at = NULL, name = ? WHERE id = ?').run(String(name).trim(), user.id);
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  }
  if (!user) {
    const info = db
      .prepare('INSERT INTO users (name, email, role) VALUES (?, ?, ?)')
      .run(String(name).trim(), email, roleFor(email));
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  }
  startSession(req, user);
  return true;
}

// Someone an admin removed is signed out on their next request.
function stillActive(req) {
  if (!req.session.user) return false;
  const row = db.prepare('SELECT deleted_at FROM users WHERE id = ?').get(req.session.user.id);
  if (row && !row.deleted_at) return true;
  req.session.user = null;
  return false;
}

function requireLogin(req, res, next) {
  if (!stillActive(req)) return res.status(401).json({ error: 'Please sign in' });
  next();
}

function requireAdmin(req, res, next) {
  if (!stillActive(req) || req.session.user.role !== 'admin') {
    return res.status(403).json({ error: 'Only admins can do this' });
  }
  next();
}

// ---------- Sign in ----------
// Wrong passwords are counted per address so nobody can guess endlessly.
const failures = new Map(); // ip -> { count, first }
const WINDOW_MS = 15 * 60 * 1000;

function tooManyTries(ip) {
  const f = failures.get(ip);
  if (!f) return false;
  if (Date.now() - f.first > WINDOW_MS) {
    failures.delete(ip);
    return false;
  }
  return f.count >= 10;
}

function noteFailure(ip) {
  const f = failures.get(ip);
  if (!f || Date.now() - f.first > WINDOW_MS) failures.set(ip, { count: 1, first: Date.now() });
  else f.count += 1;
}

app.get('/api/config', (req, res) => {
  res.json({
    googleClientId: process.env.GOOGLE_CLIENT_ID || null,
    emailPattern: EMAIL_RE.source,
    passwordMin: PASSWORD_MIN,
    mailEnabled: mailEnabled(),
    aiEnabled: Boolean(process.env.OPENAI_API_KEY),
    domain,
  });
});

app.post('/api/auth/login', (req, res) => {
  if (tooManyTries(req.ip)) {
    return res.status(429).json({ error: 'Too many wrong passwords. Wait 15 minutes and try again.' });
  }
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (!email || !password) return res.status(400).json({ error: 'Enter your email and password.' });
  const user = db.prepare('SELECT * FROM users WHERE email = ? AND deleted_at IS NULL').get(email);
  if (!user) {
    return res.status(404).json({ error: 'No account found for ' + email + '. Register to create one.', code: 'not_found' });
  }
  if (!user.password_hash) {
    return res.status(400).json({
      error: 'This account has no password yet. Register with this email to set one, or ask an admin.',
      code: 'no_password',
    });
  }
  if (!passwordMatches(password, user.password_hash)) {
    noteFailure(req.ip);
    return res.status(401).json({ error: 'That password is not right. If you forgot it, ask an admin to set a new one.' });
  }
  failures.delete(req.ip);
  startSession(req, user);
  res.json({ ok: true, user: req.session.user });
});

// Registration. An account that already exists without a password (made before passwords,
// or through Google) is completed here instead of being turned away.
app.post('/api/auth/register', (req, res) => {
  const name = String(req.body.name || '').trim();
  const designation = String(req.body.designation || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (name.length < 2 || name.length > 80) return res.status(400).json({ error: 'Enter your full name.' });
  if (designation.length < 2 || designation.length > 80) {
    return res.status(400).json({ error: 'Enter your designation, for example QA Engineer.' });
  }
  if (!EMAIL_RE.test(email)) {
    return res.status(400).json({ error: 'Use your work email ending in @' + (domain || 'codewave.com') + '.' });
  }
  const problem = passwordProblem(password);
  if (problem) return res.status(400).json({ error: problem });

  const existing = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (existing && existing.password_hash && !existing.deleted_at) {
    return res.status(409).json({ error: 'An account already exists for ' + email + '. Sign in instead.', code: 'exists' });
  }
  let user;
  if (existing) {
    // Completes an account without a password, or brings back one an admin removed.
    db.prepare('UPDATE users SET name = ?, designation = ?, password_hash = ?, deleted_at = NULL WHERE id = ?')
      .run(name, designation, hashPassword(password), existing.id);
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(existing.id);
  } else {
    const info = db.prepare('INSERT INTO users (name, email, role, designation, password_hash) VALUES (?, ?, ?, ?, ?)')
      .run(name, email, roleFor(email), designation, hashPassword(password));
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  }
  startSession(req, user);
  res.json({ ok: true, user: req.session.user });
});

app.post('/api/auth/google', wrap(async (req, res) => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) return res.status(404).json({ error: 'Google sign-in is not set up yet' });
  let OAuth2Client;
  try {
    ({ OAuth2Client } = require('google-auth-library'));
  } catch (e) {
    return res.status(500).json({ error: 'Run npm install to add google-auth-library' });
  }
  const client = new OAuth2Client(clientId);
  let payload;
  try {
    const ticket = await client.verifyIdToken({ idToken: req.body.credential, audience: clientId });
    payload = ticket.getPayload();
  } catch (e) {
    return res.status(401).json({ error: 'Google could not confirm your sign-in. Try again.' });
  }
  const hostedDomain = String(payload.hd || '').toLowerCase();
  if (!payload.email_verified || hostedDomain !== domain) {
    return res.status(403).json({ error: 'Use your ' + domain + ' Google account' });
  }
  if (!signInGoogle(req, payload.name || payload.email, payload.email)) {
    return res.status(403).json({ error: 'Use your ' + domain + ' Google account' });
  }
  res.json({ ok: true, user: req.session.user });
}));

app.post('/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.get('/api/me', (req, res) => {
  res.json({ user: stillActive(req) ? req.session.user : null });
});

app.get('/api/users', requireLogin, (req, res) => {
  const users = db.prepare('SELECT id, name, email, designation FROM users WHERE id != ? AND deleted_at IS NULL ORDER BY name')
    .all(req.session.user.id);
  res.json({ users });
});

// Admins who can take a device back. You never check a device in with yourself.
function activeAdmins(exceptId) {
  return db.prepare('SELECT id, name, email, designation FROM users WHERE id != ? AND deleted_at IS NULL ORDER BY name COLLATE NOCASE')
    .all(exceptId)
    .filter((u) => roleFor(u.email) === 'admin');
}

app.get('/api/admins', requireLogin, (req, res) => {
  res.json({ admins: activeAdmins(req.session.user.id) });
});

// ---------- Devices ----------
const DEVICE_SELECT = `
  SELECT d.id, d.name, d.os_version, d.storage, d.ram, d.chipset, d.notes,
         d.photo, d.archived, d.blocked, d.holder_id, d.taken_at, u.name AS holder_name,
         u.designation AS holder_designation,
         d.archive_reason, d.archived_at,
         (SELECT ab.name FROM users ab WHERE ab.id = d.archived_by) AS archived_by_name,
         (SELECT h.purpose FROM handover_log h WHERE h.device_id = d.id AND h.type = 'checkout'
           ORDER BY h.id DESC LIMIT 1) AS taken_for,
         (SELECT MAX(h.created_at) FROM handover_log h WHERE h.device_id = d.id) AS last_activity,
         (SELECT COUNT(*) FROM device_requests r
           WHERE r.device_id = d.id AND r.status = 'open') AS waiting,
         -- On the rack: the admin who took it back last, so people know whom to ask if it is missing.
         CASE WHEN d.holder_id IS NULL THEN
           (SELECT a.name FROM handover_log h JOIN users a ON a.id = h.received_by
             WHERE h.device_id = d.id AND h.type = 'return' ORDER BY h.id DESC LIMIT 1) END AS checked_in_with,
         CASE WHEN d.holder_id IS NULL THEN
           (SELECT h.created_at FROM handover_log h
             WHERE h.device_id = d.id AND h.type = 'return' ORDER BY h.id DESC LIMIT 1) END AS checked_in_at
  FROM devices d
  LEFT JOIN users u ON u.id = d.holder_id
`;

const EVENT_SELECT = `
  SELECT h.id, h.type, h.purpose, h.created_at, h.device_id, dv.name AS device_name,
         h.from_user_id, h.received_by,
         f.name AS from_name, t.name AS to_name, r.name AS received_name
  FROM handover_log h
  JOIN devices dv ON dv.id = h.device_id
  LEFT JOIN users f ON f.id = h.from_user_id
  LEFT JOIN users t ON t.id = h.to_user_id
  LEFT JOIN users r ON r.id = h.received_by
`;

// Device ids this person has an open request for.
function requestedByUser(userId) {
  const rows = db.prepare("SELECT device_id FROM device_requests WHERE requester_id = ? AND status = 'open'")
    .all(userId);
  return new Set(rows.map((r) => r.device_id));
}

app.get('/api/devices', requireLogin, (req, res) => {
  const mine = requestedByUser(req.session.user.id);
  const rows = db.prepare(DEVICE_SELECT + ' WHERE d.archived = 0 ORDER BY d.name').all();
  res.json(rows.map((d) => ({ ...d, requested_by_me: mine.has(d.id) })));
});

app.get('/api/devices/:id', requireLogin, (req, res) => {
  const row = db.prepare(DEVICE_SELECT + ' WHERE d.id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Device not found' });
  const device = { ...row, requested_by_me: requestedByUser(req.session.user.id).has(row.id) };
  const history = db.prepare(EVENT_SELECT + ' WHERE h.device_id = ? ORDER BY h.id DESC LIMIT 10')
    .all(req.params.id);
  const requests = db.prepare(`
    SELECT r.id, r.message, r.created_at, u.id AS requester_id, u.name AS requester_name, u.email AS requester_email
    FROM device_requests r
    JOIN users u ON u.id = r.requester_id
    WHERE r.device_id = ? AND r.status = 'open'
    ORDER BY r.id
  `).all(req.params.id);
  res.json({ device, history, requests });
});

// Latest activity across all devices, for the home page.
app.get('/api/handovers/recent', requireLogin, (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 5, 1), 50);
  res.json({ events: db.prepare(EVENT_SELECT + ' ORDER BY h.id DESC LIMIT ?').all(limit) });
});

// Numbers for the home page that need the handover history.
// OUT_TOO_LONG_DAYS in .env sets when a device counts as kept too long (default 3 days).
const OUT_TOO_LONG_DAYS = Math.max(1, parseInt(process.env.OUT_TOO_LONG_DAYS, 10) || 3);
const IDLE_DAYS = 30;

app.get('/api/metrics', requireLogin, (req, res) => {
  const now = Date.now();
  const iso = (ms) => new Date(ms).toISOString();
  const day = 24 * 60 * 60 * 1000;
  // Dates in the log are ISO strings, except very old rows that SQLite stamped as 'YYYY-MM-DD HH:MM:SS'.
  const count = db.prepare(
    "SELECT COUNT(*) AS c FROM handover_log WHERE replace(created_at, ' ', 'T') >= ? AND replace(created_at, ' ', 'T') < ?"
  );
  const thisWeek = count.get(iso(now - 7 * day), iso(now + day)).c;
  const lastWeek = count.get(iso(now - 14 * day), iso(now - 7 * day)).c;

  // Devices on the rack that nobody has taken for a while, longest first.
  const idle = db.prepare(`
    SELECT d.id, d.name,
           (SELECT MAX(replace(h.created_at, ' ', 'T')) FROM handover_log h
             WHERE h.device_id = d.id AND h.type = 'checkout') AS last_taken
    FROM devices d
    WHERE d.archived = 0 AND d.blocked = 0 AND d.holder_id IS NULL
  `).all()
    .filter((d) => !d.last_taken || now - new Date(d.last_taken).getTime() > IDLE_DAYS * day)
    .sort((a, b) => (a.last_taken || '').localeCompare(b.last_taken || ''));

  res.json({
    outLimitDays: OUT_TOO_LONG_DAYS,
    idleDays: IDLE_DAYS,
    handoversThisWeek: thisWeek,
    handoversLastWeek: lastWeek,
    idle,
  });
});

// Every active device with its last 10 events, for the history page.
app.get('/api/history', requireLogin, (req, res) => {
  const devices = db.prepare(DEVICE_SELECT + ' WHERE d.archived = 0 ORDER BY d.name').all();
  const stmt = db.prepare(EVENT_SELECT + ' WHERE h.device_id = ? ORDER BY h.id DESC LIMIT 10');
  res.json({ devices: devices.map((d) => ({ device: d, events: stmt.all(d.id) })) });
});

// ---------- Admin: people ----------
// Admins see everyone and can set a new password for someone who forgot theirs.
// Passwords are stored hashed, so nobody (admins included) can read an existing one.
app.get('/api/admin/users', requireAdmin, (req, res) => {
  const users = db.prepare(`
    SELECT u.id, u.name, u.email, u.designation, u.role,
           (u.password_hash IS NOT NULL) AS has_password,
           (SELECT COUNT(*) FROM devices d WHERE d.holder_id = u.id) AS holding
    FROM users u WHERE u.deleted_at IS NULL ORDER BY u.name COLLATE NOCASE
  `).all();
  res.json(users.map((u) => ({ ...u, role: roleFor(u.email), has_password: Boolean(u.has_password) })));
});

app.put('/api/admin/users/:id', requireAdmin, (req, res) => {
  const name = String(req.body.name || '').trim();
  const designation = String(req.body.designation || '').trim();
  if (name.length < 2 || name.length > 80) return res.status(400).json({ error: 'Enter a full name.' });
  if (designation.length > 80) return res.status(400).json({ error: 'That designation is too long.' });
  const info = db.prepare('UPDATE users SET name = ?, designation = ? WHERE id = ?')
    .run(name, designation || null, req.params.id);
  if (!info.changes) return res.status(404).json({ error: 'User not found' });
  res.json({ ok: true });
});

// Removes someone who no longer needs access. Admins cannot be removed here: take them out of
// ADMIN_EMAILS in .env first. Their handover history stays, and they can register again later.
app.delete('/api/admin/users/:id', requireAdmin, (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL').get(req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  if (user.id === req.session.user.id) return res.status(400).json({ error: 'You cannot remove yourself.' });
  if (roleFor(user.email) === 'admin') {
    return res.status(400).json({ error: user.name + ' is an admin. Remove them from ADMIN_EMAILS in .env first.' });
  }
  const held = db.prepare('SELECT name FROM devices WHERE holder_id = ?').all(user.id).map((d) => d.name);
  if (held.length) {
    return res.status(400).json({
      error: user.name + ' still has ' + held.join(', ') + '. The device has to come back to the rack first.',
    });
  }
  db.transaction(() => {
    db.prepare('UPDATE users SET deleted_at = ?, password_hash = NULL WHERE id = ?').run(new Date().toISOString(), user.id);
    db.prepare("UPDATE device_requests SET status = 'closed' WHERE requester_id = ? AND status = 'open'").run(user.id);
    db.prepare('UPDATE otp_requests SET used = 1 WHERE user_id = ? AND used = 0').run(user.id);
  })();
  res.json({ ok: true });
});

app.put('/api/admin/users/:id/password', requireAdmin, (req, res) => {
  const problem = passwordProblem(req.body.password);
  if (problem) return res.status(400).json({ error: problem });
  const info = db.prepare('UPDATE users SET password_hash = ? WHERE id = ?')
    .run(hashPassword(req.body.password), req.params.id);
  if (!info.changes) return res.status(404).json({ error: 'User not found' });
  res.json({ ok: true });
});

// ---------- Admin: add, edit, archive, restore ----------
app.get('/api/admin/devices', requireAdmin, (req, res) => {
  res.json(db.prepare(DEVICE_SELECT + ' ORDER BY d.archived, d.name').all());
});

app.post('/api/admin/devices', requireAdmin, (req, res) => {
  const { name, os_version, storage, ram, chipset, notes } = req.body;
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'Device name is required' });
  const info = db.prepare(`INSERT INTO devices (name, os_version, storage, ram, chipset, notes)
    VALUES (?, ?, ?, ?, ?, ?)`).run(
    String(name).trim(), os_version || null, storage || null, ram || null, chipset || null, notes || null
  );
  res.json({ ok: true, id: Number(info.lastInsertRowid) });
});

app.put('/api/admin/devices/:id', requireAdmin, (req, res) => {
  const { name, os_version, storage, ram, chipset, notes, blocked } = req.body;
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'Device name is required' });
  db.prepare(`UPDATE devices SET name = ?, os_version = ?, storage = ?, ram = ?,
    chipset = ?, notes = ? WHERE id = ?`).run(
    String(name).trim(), os_version || null, storage || null, ram || null, chipset || null,
    notes || null, req.params.id
  );
  if (blocked !== undefined) {
    db.prepare('UPDATE devices SET blocked = ? WHERE id = ?').run(blocked ? 1 : 0, req.params.id);
  }
  res.json({ ok: true });
});

const ARCHIVE_REASON_MIN = 5;
const ARCHIVE_REASON_MAX = 100;

app.post('/api/admin/devices/:id/archive', requireAdmin, (req, res) => {
  const d = db.prepare('SELECT holder_id FROM devices WHERE id = ?').get(req.params.id);
  if (!d) return res.status(404).json({ error: 'Device not found' });
  if (d.holder_id) return res.status(400).json({ error: 'This device is with someone. It has to be returned first.' });
  const reason = String((req.body && req.body.reason) || '').trim().replace(/\s+/g, ' ');
  if (reason.length < ARCHIVE_REASON_MIN || reason.length > ARCHIVE_REASON_MAX) {
    return res.status(400).json({
      error: 'Give a reason between ' + ARCHIVE_REASON_MIN + ' and ' + ARCHIVE_REASON_MAX + ' characters.',
    });
  }
  db.prepare("UPDATE devices SET archived = 1, archive_reason = ?, archived_at = ?, archived_by = ? WHERE id = ?")
    .run(reason, new Date().toISOString(), req.session.user.id, req.params.id);
  res.json({ ok: true });
});

app.post('/api/admin/devices/:id/restore', requireAdmin, (req, res) => {
  db.prepare('UPDATE devices SET archived = 0, archive_reason = NULL, archived_at = NULL, archived_by = NULL WHERE id = ?')
    .run(req.params.id);
  res.json({ ok: true });
});

// ---------- Device photos ----------
// Photos live in uploads/devices on disk. The database keeps only the file name.
// With no photo, the app shows its default drawing of the device.
const PHOTO_DIR = path.join(__dirname, 'uploads', 'devices');
fs.mkdirSync(PHOTO_DIR, { recursive: true });
const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

// Trust the file's first bytes, not its name, to decide what kind of image it is.
function imageType(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (buf.length > 6 && /^GIF8[79]a$/.test(buf.toString('ascii', 0, 6))) return 'gif';
  return null;
}

function removePhotoFile(name) {
  if (!name) return;
  fs.unlink(path.join(PHOTO_DIR, path.basename(name)), () => {});
}

app.get('/api/devices/:id/photo', requireLogin, (req, res) => {
  const d = db.prepare('SELECT photo FROM devices WHERE id = ?').get(req.params.id);
  if (!d || !d.photo) return res.status(404).json({ error: 'No photo for this device' });
  res.set('Cache-Control', 'private, max-age=31536000, immutable');
  res.set('X-Content-Type-Options', 'nosniff');
  res.sendFile(path.join(PHOTO_DIR, path.basename(d.photo)), (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: 'Photo file is missing' });
  });
});

app.post(
  '/api/admin/devices/:id/photo',
  requireAdmin,
  express.raw({ type: 'image/*', limit: PHOTO_MAX_BYTES }),
  (req, res) => {
    const d = db.prepare('SELECT id, photo FROM devices WHERE id = ?').get(req.params.id);
    if (!d) return res.status(404).json({ error: 'Device not found' });
    const buf = Buffer.isBuffer(req.body) ? req.body : null;
    if (!buf || buf.length === 0) return res.status(400).json({ error: 'Choose a photo to upload.' });
    const ext = imageType(buf);
    if (!ext) return res.status(400).json({ error: 'Use a JPG, PNG, WebP or GIF image.' });
    const name = d.id + '-' + crypto.randomBytes(6).toString('hex') + '.' + ext;
    fs.writeFileSync(path.join(PHOTO_DIR, name), buf);
    db.prepare('UPDATE devices SET photo = ? WHERE id = ?').run(name, d.id);
    removePhotoFile(d.photo);
    res.json({ ok: true, photo: name });
  }
);

app.delete('/api/admin/devices/:id/photo', requireAdmin, (req, res) => {
  const d = db.prepare('SELECT id, photo FROM devices WHERE id = ?').get(req.params.id);
  if (!d) return res.status(404).json({ error: 'Device not found' });
  db.prepare('UPDATE devices SET photo = NULL WHERE id = ?').run(d.id);
  removePhotoFile(d.photo);
  res.json({ ok: true });
});

// ---------- Admin: AI helper that fills in device details ----------
// The OpenAI key stays here on the server. The browser never sees it.
const AI_SYSTEM_PROMPT =
  'You help a QA team fill in a list of test phones and tablets. The user pastes one or more devices, ' +
  'one per line or separated by commas. Reply with JSON only, in this shape: ' +
  '{"devices":[{"name":"","os_version":"","storage":"","ram":"","chipset":"","notes":""}]}. ' +
  'Rules: keep each device name as the user wrote it, fixing only obvious typos and capitalisation. ' +
  'Keep any storage, RAM or OS value the user gave, exactly as written. ' +
  'Fill other fields only when you are confident for that exact model, and use an empty string when you are not. ' +
  'os_version is the OS the device launched with, for example "iOS 15" or "Android 12". ' +
  'Storage and RAM are the common variant if the model has several, otherwise empty. ' +
  'notes holds what a tester wants to know about the screen and hardware, as up to 8 short lines separated by a newline, ' +
  'each written as "Label: value". Use these labels when you are confident: ' +
  '"Screen" (size in inches and panel type such as OLED or LCD), "Resolution" (pixels), ' +
  '"Display shape" (flat, or curved edges, and any notch, Dynamic Island or punch-hole), "Refresh rate", ' +
  '"Viewport" (portrait size in CSS pixels, and the device pixel ratio), "Ports" (USB-C or Lightning), ' +
  '"Connectivity" (5G or 4G, SIM type), "Battery". ' +
  'If the user wrote a note, keep it as the first line. Leave out any line you are not sure of. ' +
  'Never invent details. Return one entry per device.';

async function askAi(text) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  let response;
  try {
    response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + process.env.OPENAI_API_KEY,
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: AI_SYSTEM_PROMPT },
          { role: 'user', content: text },
        ],
      }),
      signal: controller.signal,
    });
  } catch (err) {
    const e = new Error('ai-network');
    e.userMessage = err.name === 'AbortError'
      ? 'OpenAI took too long to answer. Try again.'
      : 'Could not reach OpenAI. Check the internet connection on the server.';
    throw e;
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    const e = new Error('ai-status-' + response.status);
    if (response.status === 401) e.userMessage = 'OpenAI rejected the API key. Check OPENAI_API_KEY in the .env file.';
    else if (response.status === 429) e.userMessage = 'OpenAI says the account is out of credit or too busy. Check billing, then try again.';
    else if (response.status === 404) e.userMessage = 'OpenAI does not know the model name in OPENAI_MODEL. Check the spelling.';
    else e.userMessage = 'OpenAI could not answer (error ' + response.status + '). Try again.';
    throw e;
  }

  const data = await response.json();
  let parsed;
  try {
    parsed = JSON.parse(data.choices[0].message.content);
  } catch (err) {
    const e = new Error('ai-bad-json');
    e.userMessage = 'The AI answered in a format the app could not read. Try again.';
    throw e;
  }
  const clean = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  return (Array.isArray(parsed.devices) ? parsed.devices : [])
    .slice(0, 50)
    .map((d) => ({
      name: clean(d.name),
      os_version: clean(d.os_version),
      storage: clean(d.storage),
      ram: clean(d.ram),
      chipset: clean(d.chipset),
      notes: clean(d.notes, 900),
    }))
    .filter((d) => d.name);
}

app.post('/api/admin/ai/devices', requireAdmin, wrap(async (req, res) => {
  if (!process.env.OPENAI_API_KEY) {
    return res.status(400).json({ error: 'AI is not set up. Add OPENAI_API_KEY to the .env file and restart the server.' });
  }
  const text = String(req.body.text || '').trim().slice(0, 4000);
  if (!text) return res.status(400).json({ error: 'Type or paste at least one device name.' });
  try {
    res.json({ devices: await askAi(text) });
  } catch (err) {
    if (err.userMessage) {
      console.error('AI helper:', err.message);
      return res.status(502).json({ error: err.userMessage });
    }
    throw err;
  }
}));

// ---------- Take ----------
const BLOCKED_MSG = 'Device is blocked';
app.post('/api/devices/:id/checkout/request', requireLogin, wrap(async (req, res) => {
  const d = db.prepare('SELECT * FROM devices WHERE id = ? AND archived = 0').get(req.params.id);
  if (!d) return res.status(404).json({ error: 'Device not found' });
  if (d.holder_id) return res.status(400).json({ error: 'Someone already has this device' });
  if (d.blocked) return res.status(403).json({ error: BLOCKED_MSG, code: 'blocked' });
  await createOtp(req.session.user, d.id, 'checkout', d.name);
  res.json({ ok: true });
}));

app.post('/api/devices/:id/checkout/confirm', requireLogin, (req, res) => {
  const { code, purpose } = req.body;
  const d = db.prepare('SELECT * FROM devices WHERE id = ? AND archived = 0').get(req.params.id);
  if (!d) return res.status(404).json({ error: 'Device not found' });
  if (d.holder_id) return res.status(400).json({ error: 'Someone already has this device' });
  if (d.blocked) return res.status(403).json({ error: BLOCKED_MSG, code: 'blocked' });
  const result = checkOtp(req.session.user.id, d.id, 'checkout', code);
  if (!result.ok) return res.status(400).json({ error: result.error });
  const now = new Date().toISOString();
  const where = purpose === 'home' ? 'home' : 'office';
  db.prepare('UPDATE devices SET holder_id = ?, taken_at = ? WHERE id = ?')
    .run(req.session.user.id, now, d.id);
  db.prepare(`INSERT INTO handover_log (device_id, from_user_id, to_user_id, type, purpose, created_at)
    VALUES (?, NULL, ?, 'checkout', ?, ?)`).run(d.id, req.session.user.id, where, now);
  // They have the device now, so their own request is done.
  db.prepare("UPDATE device_requests SET status = 'closed' WHERE device_id = ? AND requester_id = ? AND status = 'open'")
    .run(d.id, req.session.user.id);
  res.json({ ok: true });
});

// ---------- Ask for a device someone else has ----------
// Emails the current holder. People who ask are emailed again when it comes back.
app.post('/api/devices/:id/request-access', requireLogin, wrap(async (req, res) => {
  const me = req.session.user;
  const d = db.prepare(DEVICE_SELECT + ' WHERE d.id = ? AND d.archived = 0').get(req.params.id);
  if (!d) return res.status(404).json({ error: 'Device not found' });
  if (d.blocked) return res.status(403).json({ error: BLOCKED_MSG, code: 'blocked' });
  if (!d.holder_id) return res.status(400).json({ error: 'This device is on the rack. You can take it now.' });
  if (d.holder_id === me.id) return res.status(400).json({ error: 'You already have this device' });
  const existing = db.prepare(
    "SELECT id FROM device_requests WHERE device_id = ? AND requester_id = ? AND status = 'open'"
  ).get(d.id, me.id);
  if (existing) {
    return res.status(400).json({ error: 'You already asked for this device. ' + d.holder_name + ' has been emailed.' });
  }
  const message = String(req.body.message || '').trim().slice(0, 300);
  db.prepare('INSERT INTO device_requests (device_id, requester_id, message, created_at) VALUES (?, ?, ?, ?)')
    .run(d.id, me.id, message || null, new Date().toISOString());

  const holder = db.prepare('SELECT name, email FROM users WHERE id = ?').get(d.holder_id);
  const text =
    'Hi ' + holder.name + ',\n\n' +
    me.name + ' (' + me.email + ') needs "' + d.name + '", which you have right now.\n' +
    (message ? '\nTheir note: ' + message + '\n' : '') +
    '\nWhen you are done, put it back on the rack or hand it over in Device Rack. ' +
    'You can also reply to this email to reach ' + me.name + '.\n\nDevice Rack';
  let emailed = true;
  try {
    await sendMail(holder.email, me.name + ' needs ' + d.name, text, me.email);
  } catch (err) {
    console.error(err);
    emailed = false;
  }
  res.json({ ok: true, emailed });
}));

// ---------- Return ----------
// The device goes back through an admin. The code is emailed to the ADMIN, who reads it out
// once the device is in their hand, and the returner enters it. The log keeps who took it back.
// An admin returning their own device needs nobody else: the code comes to them and they check it in.
function pickAdmin(req) {
  const me = req.session.user;
  if (roleFor(me.email) === 'admin') {
    return db.prepare('SELECT id, name, email, designation FROM users WHERE id = ?').get(me.id) || null;
  }
  const id = Number(req.body.adminId);
  return activeAdmins(me.id).find((a) => a.id === id) || null;
}

app.post('/api/devices/:id/return/request', requireLogin, wrap(async (req, res) => {
  const d = db.prepare('SELECT * FROM devices WHERE id = ?').get(req.params.id);
  if (!d || d.holder_id !== req.session.user.id) {
    return res.status(400).json({ error: 'You are not holding this device' });
  }
  const admin = pickAdmin(req);
  if (!admin) return res.status(400).json({ error: 'Choose the admin you are giving the device to' });
  await createOtp(admin, d.id, 'return', d.name, admin.id === req.session.user.id ? {} : { fromName: req.session.user.name });
  res.json({ ok: true, admin: { id: admin.id, name: admin.name } });
}));

app.post('/api/devices/:id/return/confirm', requireLogin, (req, res) => {
  const d = db.prepare('SELECT * FROM devices WHERE id = ?').get(req.params.id);
  if (!d || d.holder_id !== req.session.user.id) {
    return res.status(400).json({ error: 'You are not holding this device' });
  }
  const admin = pickAdmin(req);
  if (!admin) return res.status(400).json({ error: 'Choose the admin you are giving the device to' });
  const result = checkOtp(admin.id, d.id, 'return', req.body.code);
  if (!result.ok) return res.status(400).json({ error: result.error });
  const now = new Date().toISOString();
  // Back on the rack: nobody holds it. The admin is only recorded as the one who took it back.
  db.prepare('UPDATE devices SET holder_id = NULL, taken_at = NULL WHERE id = ?').run(d.id);
  db.prepare(`INSERT INTO handover_log (device_id, from_user_id, to_user_id, received_by, type, created_at)
    VALUES (?, ?, NULL, ?, 'return', ?)`).run(d.id, req.session.user.id, admin.id, now);
  // Tell everyone who asked for it, then clear the requests.
  const waiting = db.prepare(`
    SELECT u.name, u.email FROM device_requests r
    JOIN users u ON u.id = r.requester_id
    WHERE r.device_id = ? AND r.status = 'open'
  `).all(d.id);
  db.prepare("UPDATE device_requests SET status = 'closed' WHERE device_id = ? AND status = 'open'").run(d.id);
  waiting.forEach((w) => {
    sendMail(
      w.email,
      d.name + ' is back on the rack',
      'Hi ' + w.name + ',\n\n"' + d.name + '" was just returned to ' + admin.name +
        '. Open Device Rack to take it before someone else does.\n\nDevice Rack'
    ).catch((err) => console.error(err));
  });
  res.json({ ok: true });
});

// ---------- Handover to another person ----------
// The code goes to the RECEIVER's email. The receiver reads it out, and the holder enters it.
app.post('/api/devices/:id/handover/request', requireLogin, wrap(async (req, res) => {
  const me = req.session.user;
  const d = db.prepare('SELECT * FROM devices WHERE id = ?').get(req.params.id);
  if (!d || d.holder_id !== me.id) {
    return res.status(400).json({ error: 'You are not holding this device' });
  }
  const receiver = db.prepare('SELECT id, name, email FROM users WHERE id = ?').get(req.body.toUserId);
  if (!receiver || receiver.id === me.id) {
    return res.status(400).json({ error: 'Choose a teammate to hand the device to' });
  }
  await createOtp(receiver, d.id, 'handover', d.name, { fromName: me.name });
  res.json({ ok: true, receiver: { id: receiver.id, name: receiver.name } });
}));

app.post('/api/devices/:id/handover/confirm', requireLogin, (req, res) => {
  const me = req.session.user;
  const d = db.prepare('SELECT * FROM devices WHERE id = ?').get(req.params.id);
  if (!d || d.holder_id !== me.id) {
    return res.status(400).json({ error: 'You are not holding this device' });
  }
  const receiver = db.prepare('SELECT id, name FROM users WHERE id = ?').get(req.body.toUserId);
  if (!receiver || receiver.id === me.id) {
    return res.status(400).json({ error: 'Choose a teammate to hand the device to' });
  }
  const result = checkOtp(receiver.id, d.id, 'handover', req.body.code);
  if (!result.ok) return res.status(400).json({ error: result.error });
  const now = new Date().toISOString();
  db.prepare('UPDATE devices SET holder_id = ?, taken_at = ? WHERE id = ?').run(receiver.id, now, d.id);
  db.prepare(`INSERT INTO handover_log (device_id, from_user_id, to_user_id, type, created_at)
    VALUES (?, ?, ?, 'handover', ?)`).run(d.id, me.id, receiver.id, now);
  // If the new holder had asked for this device, that request is done.
  db.prepare("UPDATE device_requests SET status = 'closed' WHERE device_id = ? AND requester_id = ? AND status = 'open'")
    .run(d.id, receiver.id);
  res.json({ ok: true });
});

// ---------- Serve the React app ----------
const dist = path.join(__dirname, 'client', 'dist');
app.use(express.static(dist));
app.use((req, res, next) => {
  if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
  const index = path.join(dist, 'index.html');
  if (!fs.existsSync(index)) {
    return res
      .status(200)
      .send('The app is not built yet. In the qadevices folder run: npm run build');
  }
  res.sendFile(index);
});

app.use((err, req, res, next) => {
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'That photo is too big. Use one under 5 MB.' });
  }
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server. Try again.' });
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log('Running on http://localhost:' + port));
