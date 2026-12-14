const Database = require('better-sqlite3');
const db = new Database('tracker.db');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    role TEXT NOT NULL DEFAULT 'member'
  );

  CREATE TABLE IF NOT EXISTS devices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    os_version TEXT,
    storage TEXT,
    ram TEXT,
    chipset TEXT,
    notes TEXT,
    archived INTEGER NOT NULL DEFAULT 0,
    holder_id INTEGER REFERENCES users(id),
    taken_at TEXT
  );

  CREATE TABLE IF NOT EXISTS handover_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    device_id INTEGER NOT NULL REFERENCES devices(id),
    from_user_id INTEGER REFERENCES users(id),
    to_user_id INTEGER REFERENCES users(id),
    type TEXT NOT NULL,
    purpose TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS otp_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    device_id INTEGER NOT NULL REFERENCES devices(id),
    user_id INTEGER NOT NULL REFERENCES users(id),
    action TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    used INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS device_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    device_id INTEGER NOT NULL REFERENCES devices(id),
    requester_id INTEGER NOT NULL REFERENCES users(id),
    message TEXT,
    status TEXT NOT NULL DEFAULT 'open',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

// Older databases were made before device photos existed: add the column.
const deviceCols = db.prepare('PRAGMA table_info(devices)').all().map((c) => c.name);
if (!deviceCols.includes('photo')) db.exec('ALTER TABLE devices ADD COLUMN photo TEXT');
// Why an admin took a device off the rack, who did it and when. Cleared on restore.
if (!deviceCols.includes('archive_reason')) db.exec('ALTER TABLE devices ADD COLUMN archive_reason TEXT');
if (!deviceCols.includes('archived_at')) db.exec('ALTER TABLE devices ADD COLUMN archived_at TEXT');
if (!deviceCols.includes('archived_by')) db.exec('ALTER TABLE devices ADD COLUMN archived_by INTEGER REFERENCES users(id)');
// A blocked device stays with its owner: nobody can take or request it until an admin unblocks it.
if (!deviceCols.includes('blocked')) db.exec('ALTER TABLE devices ADD COLUMN blocked INTEGER NOT NULL DEFAULT 0');

// Accounts made before registration existed have no designation or password yet.
const userCols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
if (!userCols.includes('designation')) db.exec('ALTER TABLE users ADD COLUMN designation TEXT');
if (!userCols.includes('password_hash')) db.exec('ALTER TABLE users ADD COLUMN password_hash TEXT');
// Removed people are marked, not erased, so the handover history keeps their names.
if (!userCols.includes('deleted_at')) db.exec('ALTER TABLE users ADD COLUMN deleted_at TEXT');

// Returns go through an admin, who confirms they got the device back.
const logCols = db.prepare('PRAGMA table_info(handover_log)').all().map((c) => c.name);
if (!logCols.includes('received_by')) db.exec('ALTER TABLE handover_log ADD COLUMN received_by INTEGER REFERENCES users(id)');

const count = db.prepare('SELECT COUNT(*) AS c FROM devices').get().c;
if (count === 0) {
  const starter = [
    ['iPhone XR', null, '64GB'],
    ['iPhone 12 mini', null, '64GB'],
    ['iPhone 11', null, '64GB'],
    ['iPad', null, null],
    ['Poco M3', null, null],
    ['realme 8s', null, null],
    ['Samsung F23', null, null],
    ['Moto G40 Fusion', null, null],
    ['Google Pixel 7', null, null],
    ['iPhone 14 Plus', null, null],
  ];
  const insert = db.prepare('INSERT INTO devices (name, os_version, storage) VALUES (?, ?, ?)');
  for (const d of starter) insert.run(...d);
}

module.exports = db;
