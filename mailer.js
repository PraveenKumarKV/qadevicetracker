const crypto = require('crypto');
const db = require('./db');

function hash(code) {
  return crypto.createHash('sha256').update(String(code)).digest('hex');
}

function mailEnabled() {
  return process.env.MAIL_ENABLED === 'true';
}

async function sendMail(to, subject, text, replyTo) {
  if (!mailEnabled()) {
    console.log('--- EMAIL (not sent, MAIL_ENABLED is not true) ---');
    console.log('To: ' + to + (replyTo ? '\nReply-To: ' + replyTo : '') + '\nSubject: ' + subject + '\n' + text);
    console.log('---------------------------------------------------');
    return;
  }
  // Loaded only when real email is on, so the app runs without it during testing.
  const nodemailer = require('nodemailer');
  const transport = nodemailer.createTransport({
    service: 'gmail',
    auth: { user: process.env.MAIL_USER, pass: process.env.MAIL_PASS },
  });
  await transport.sendMail({ from: process.env.MAIL_USER, to, subject, text, replyTo });
}

const WORDING = {
  checkout: (device) => 'take "' + device + '"',
  // Sent to the admin who takes the device back, not to the person returning it.
  return: (device, extra) =>
    extra && extra.fromName ? 'take back "' + device + '" from ' + extra.fromName : 'return "' + device + '"',
  handover: (device, extra) => 'receive "' + device + '"' + (extra && extra.fromName ? ' from ' + extra.fromName : ''),
};

// Create an OTP for this user, device and action, and email it to that user.
async function createOtp(user, deviceId, action, deviceName, extra) {
  const code = String(crypto.randomInt(100000, 1000000));
  const expires = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  db.prepare('UPDATE otp_requests SET used = 1 WHERE user_id = ? AND device_id = ? AND used = 0')
    .run(user.id, deviceId);
  db.prepare(`INSERT INTO otp_requests (device_id, user_id, action, code_hash, expires_at)
              VALUES (?, ?, ?, ?, ?)`).run(deviceId, user.id, action, hash(code), expires);
  const what = (WORDING[action] || WORDING.checkout)(deviceName, extra);
  await sendMail(
    user.email,
    'Your device code: ' + code,
    'Hi ' + user.name + ',\n\nYour code to ' + what + ' is ' + code +
      '.\n' + (action === 'return' && extra && extra.fromName ? 'Read it out to them only once the device is in your hand.\n' : '') +
      'It works for 10 minutes. If you did not expect this, ignore this email.\n\nDevice Rack'
  );
}

// Check a code. A correct code works once, then it is used up.
function checkOtp(userId, deviceId, action, code) {
  const row = db.prepare(`SELECT * FROM otp_requests
    WHERE user_id = ? AND device_id = ? AND action = ? AND used = 0
    ORDER BY id DESC LIMIT 1`).get(userId, deviceId, action);
  if (!row) return { ok: false, error: 'No active code. Send a new one.' };
  if (new Date(row.expires_at) < new Date()) {
    return { ok: false, error: 'This code has expired. Send a new one.' };
  }
  if (row.attempts >= 5) {
    return { ok: false, error: 'Too many wrong tries. Send a new code.' };
  }
  if (row.code_hash !== hash(code || '')) {
    db.prepare('UPDATE otp_requests SET attempts = attempts + 1 WHERE id = ?').run(row.id);
    return { ok: false, error: 'That code is not right. Check it and try again.' };
  }
  db.prepare('UPDATE otp_requests SET used = 1 WHERE id = ?').run(row.id);
  return { ok: true };
}

module.exports = { createOtp, checkOtp, mailEnabled, sendMail };
