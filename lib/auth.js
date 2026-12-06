'use strict';
// Login con sola password: la password identifica l'utente, quindi deve essere unica.
// - pw_lookup: HMAC-SHA256(segreto del server, password) -> ricerca dell'utente (indice UNIQUE)
// - pw_hash:   scrypt con sale casuale -> verifica lenta, resistente a brute force offline
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const SESSION_DAYS = 90;
const MIN_PASSWORD = 6;

function loadSecret(dataDir) {
  if (process.env.APP_SECRET) return process.env.APP_SECRET;
  const file = path.join(dataDir, 'secret.key');
  try {
    return fs.readFileSync(file, 'utf8').trim();
  } catch {
    fs.mkdirSync(dataDir, { recursive: true });
    const s = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(file, s, { mode: 0o600 });
    return s;
  }
}

function createAuth(db, secret) {
  const lookup = (pw) => crypto.createHmac('sha256', secret).update(pw, 'utf8').digest('hex');

  function hash(pw) {
    const salt = crypto.randomBytes(16);
    const key = crypto.scryptSync(pw, salt, 32);
    return `${salt.toString('hex')}:${key.toString('hex')}`;
  }
  function verify(pw, stored) {
    const [s, k] = stored.split(':');
    const key = crypto.scryptSync(pw, Buffer.from(s, 'hex'), 32);
    return crypto.timingSafeEqual(key, Buffer.from(k, 'hex'));
  }

  function validatePassword(pw, exceptUserId = null) {
    if (typeof pw !== 'string' || pw.length < MIN_PASSWORD) return `La password deve avere almeno ${MIN_PASSWORD} caratteri`;
    if (pw.length > 200) return 'Password troppo lunga';
    const other = db.prepare('SELECT id FROM users WHERE pw_lookup = ?').get(lookup(pw));
    if (other && other.id !== exceptUserId) return 'Password già usata da un altro utente: scegline un\'altra';
    return null;
  }

  function findByPassword(pw) {
    if (typeof pw !== 'string' || !pw) return null;
    const u = db.prepare('SELECT * FROM users WHERE pw_lookup = ? AND active = 1').get(lookup(pw));
    if (!u || !verify(pw, u.pw_hash)) return null;
    return u;
  }

  function createSession(userId) {
    const token = crypto.randomBytes(32).toString('base64url');
    const expires = Date.now() + SESSION_DAYS * 864e5;
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
    db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(token, userId, expires);
    return { token, maxAge: SESSION_DAYS * 86400 };
  }
  function userFromToken(token) {
    if (!token) return null;
    return db.prepare(`SELECT u.id, u.name, u.role FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token = ? AND s.expires_at > ? AND u.active = 1`).get(token, Date.now()) || null;
  }
  const destroySession = (token) => db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  const destroyUserSessions = (userId) => db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);

  // Limite tentativi di login per IP: 10 errori in 15 minuti -> blocco di 15 minuti.
  const attempts = new Map();
  function loginBlocked(ip) {
    const a = attempts.get(ip);
    return !!(a && a.n >= 10 && Date.now() - a.t < 15 * 60e3);
  }
  function loginFailed(ip) {
    const a = attempts.get(ip);
    if (!a || Date.now() - a.t > 15 * 60e3) attempts.set(ip, { n: 1, t: Date.now() });
    else a.n++;
  }
  const loginOk = (ip) => attempts.delete(ip);

  return { lookup, hash, validatePassword, findByPassword, createSession, userFromToken,
    destroySession, destroyUserSessions, loginBlocked, loginFailed, loginOk };
}

module.exports = { loadSecret, createAuth, MIN_PASSWORD };
