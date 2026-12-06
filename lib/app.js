'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { open } = require('./db');
const { loadSecret, createAuth } = require('./auth');

const PUBLIC = path.join(__dirname, '..', 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' };
const ICONS = ['cart', 'food', 'car', 'home', 'star', 'heart', 'bag', 'dots', 'coffee', 'fuel', 'gift', 'paw', 'book', 'phone', 'bolt', 'plane', 'shirt', 'child'];
const COLOR = /^#[0-9a-f]{6}$/i;

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = (msg) => { throw new HttpError(400, msg); };

function createApp({ dataDir = path.join(__dirname, '..', 'data'), dbFile, tz = process.env.TZ_APP || 'Europe/Rome', secureCookie = false } = {}) {
  const db = open(dbFile || path.join(dataDir, 'spese.db'));
  const auth = createAuth(db, loadSecret(dataDir));
  const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
  const localDay = (ms) => dayFmt.format(new Date(ms));

  // ---------- helpers ----------
  const send = (res, status, data, headers = {}) => {
    const body = typeof data === 'string' ? data : JSON.stringify(data);
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
    res.end(body);
  };
  const cookieOf = (req, name) => {
    const m = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(name + '='));
    return m ? decodeURIComponent(m.slice(name.length + 1)) : null;
  };
  const setCookie = (token, maxAge) =>
    `sid=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secureCookie ? '; Secure' : ''}`;
  async function readJson(req) {
    if (!/^application\/json/.test(req.headers['content-type'] || '')) throw new HttpError(415, 'Serve JSON');
    let size = 0; const chunks = [];
    for await (const c of req) { size += c.length; if (size > 20000) throw new HttpError(413, 'Richiesta troppo grande'); chunks.push(c); }
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { bad('JSON non valido'); }
  }
  const str = (v, max, label) => {
    if (typeof v !== 'string' || !v.trim()) bad(`${label} obbligatorio`);
    v = v.trim(); if (v.length > max) bad(`${label} troppo lungo`); return v;
  };
  const intId = (v) => { const n = Number(v); if (!Number.isInteger(n) || n <= 0) bad('Id non valido'); return n; };
  const activeAdmins = () => db.prepare("SELECT COUNT(*) n FROM users WHERE role='admin' AND active=1").get().n;
  const userOut = (u) => ({ id: u.id, name: u.name, role: u.role });

  // ---------- periodo per i riepiloghi ----------
  function period(q) {
    const pad = (n) => String(n).padStart(2, '0');
    const today = localDay(Date.now());
    if (/^\d{4}$/.test(q.get('year') || '')) {
      const y = +q.get('year');
      // anno in corso: confronto con lo stesso periodo dell'anno precedente
      const partial = String(y) === today.slice(0, 4);
      return { from: `${y}-01-01`, to: `${y}-12-31`, pFrom: `${y - 1}-01-01`, pTo: partial ? `${y - 1}-${today.slice(5)}` : `${y - 1}-12-31`, unit: 'month', partial };
    }
    let m = q.get('month');
    if (!/^\d{4}-\d{2}$/.test(m || '')) m = today.slice(0, 7);
    const [y, mo] = m.split('-').map(Number);
    const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
    const py = mo === 1 ? y - 1 : y, pm = mo === 1 ? 12 : mo - 1;
    const plast = new Date(Date.UTC(py, pm, 0)).getUTCDate();
    // mese in corso: confronto con gli stessi giorni del mese precedente
    const partial = m === today.slice(0, 7);
    const pday = partial ? Math.min(+today.slice(8), plast) : plast;
    return { from: `${m}-01`, to: `${m}-${pad(last)}`, pFrom: `${py}-${pad(pm)}-01`, pTo: `${py}-${pad(pm)}-${pad(pday)}`, unit: 'day', partial };
  }

  // ---------- rotte API ----------
  const routes = [];
  const route = (method, pattern, role, fn) => routes.push({ method, pattern, role, fn });

  route('GET', /^\/api\/setup$/, null, () => ({ needed: activeAdmins() === 0 && db.prepare('SELECT COUNT(*) n FROM users').get().n === 0 }));
  route('POST', /^\/api\/setup$/, null, async ({ req, res }) => {
    if (db.prepare('SELECT COUNT(*) n FROM users').get().n > 0) throw new HttpError(409, 'Configurazione già fatta');
    const b = await readJson(req);
    const name = str(b.name, 60, 'Nome');
    const err = auth.validatePassword(b.password); if (err) bad(err);
    const r = db.prepare("INSERT INTO users (name, role, pw_lookup, pw_hash, created_at) VALUES (?, 'admin', ?, ?, ?)")
      .run(name, auth.lookup(b.password), auth.hash(b.password), Date.now());
    const s = auth.createSession(Number(r.lastInsertRowid));
    res.setHeader('Set-Cookie', setCookie(s.token, s.maxAge));
    return { user: { id: Number(r.lastInsertRowid), name, role: 'admin' } };
  });

  route('POST', /^\/api\/login$/, null, async ({ req, res, ip }) => {
    if (auth.loginBlocked(ip)) throw new HttpError(429, 'Troppi tentativi. Riprova tra qualche minuto.');
    const b = await readJson(req);
    const u = auth.findByPassword(b.password);
    if (!u) { auth.loginFailed(ip); throw new HttpError(401, 'Password non valida'); }
    auth.loginOk(ip);
    const s = auth.createSession(u.id);
    res.setHeader('Set-Cookie', setCookie(s.token, s.maxAge));
    return { user: userOut(u) };
  });
  route('POST', /^\/api\/logout$/, null, ({ req, res }) => {
    const t = cookieOf(req, 'sid'); if (t) auth.destroySession(t);
    res.setHeader('Set-Cookie', setCookie('', 0));
    return { ok: true };
  });
  route('GET', /^\/api\/me$/, 'any', ({ user }) => ({ user }));

  route('GET', /^\/api\/categories$/, 'any', () =>
    ({ categories: db.prepare('SELECT id, name, color, icon FROM categories WHERE active = 1 ORDER BY sort, id').all() }));

  route('POST', /^\/api\/expenses$/, 'any', async ({ req, user }) => {
    const b = await readJson(req);
    const cents = b.amount_cents;
    if (!Number.isInteger(cents) || cents <= 0 || cents > 100000000) bad('Importo non valido');
    const cat = db.prepare('SELECT id, name, color, icon FROM categories WHERE id = ? AND active = 1').get(intId(b.category_id));
    if (!cat) bad('Categoria non valida');
    const now = Date.now();
    const r = db.prepare('INSERT INTO expenses (user_id, category_id, amount_cents, created_at, day) VALUES (?, ?, ?, ?, ?)')
      .run(user.id, cat.id, cents, now, localDay(now));
    return { expense: { id: Number(r.lastInsertRowid), amount_cents: cents, created_at: now, category: cat } };
  });

  // Ogni utente può modificare ed eliminare le proprie spese; l'amministratore tutte.
  function editableExpense(user, id) {
    const e = db.prepare('SELECT * FROM expenses WHERE id = ?').get(intId(id));
    if (!e) throw new HttpError(404, 'Spesa non trovata');
    if (user.role !== 'admin' && e.user_id !== user.id) throw new HttpError(403, 'Non puoi modificare questa spesa');
    return e;
  }
  const cleanNote = (v) => {
    if (v !== null && typeof v !== 'string') bad('Nota non valida');
    const note = (v || '').trim().replace(/\s+/g, ' ');
    if (note.length > 200) bad('Nota troppo lunga (massimo 200 caratteri)');
    return note || null;
  };
  const expenseOut = (id) => {
    const x = db.prepare(`SELECT e.id, e.amount_cents, e.created_at, e.day, e.note, e.category_id,
      c.name, c.color, c.icon FROM expenses e JOIN categories c ON c.id = e.category_id WHERE e.id = ?`).get(id);
    return { id: x.id, amount_cents: x.amount_cents, created_at: x.created_at, day: x.day, note: x.note,
      category: { id: x.category_id, name: x.name, color: x.color, icon: x.icon } };
  };

  route('DELETE', /^\/api\/expenses\/(\d+)$/, 'any', ({ user, m }) => {
    const e = editableExpense(user, m[1]);
    db.prepare('DELETE FROM expenses WHERE id = ?').run(e.id);
    return { ok: true };
  });

  route('PATCH', /^\/api\/expenses\/(\d+)$/, 'any', async ({ req, user, m }) => {
    const e = editableExpense(user, m[1]);
    const b = await readJson(req);
    const next = { amount_cents: e.amount_cents, category_id: e.category_id, note: e.note };
    if (b.amount_cents !== undefined) {
      if (!Number.isInteger(b.amount_cents) || b.amount_cents <= 0 || b.amount_cents > 100000000) bad('Importo non valido');
      next.amount_cents = b.amount_cents;
    }
    if (b.category_id !== undefined) {
      const cid = intId(b.category_id);
      // si può tenere la categoria attuale anche se nel frattempo è stata nascosta
      if (cid !== e.category_id && !db.prepare('SELECT id FROM categories WHERE id = ? AND active = 1').get(cid)) bad('Categoria non valida');
      next.category_id = cid;
    }
    if (b.note !== undefined) next.note = cleanNote(b.note);
    db.prepare('UPDATE expenses SET amount_cents = ?, category_id = ?, note = ? WHERE id = ?')
      .run(next.amount_cents, next.category_id, next.note, e.id);
    return { expense: expenseOut(e.id) };
  });

  // compatibilità: salva solo la nota
  route('PUT', /^\/api\/expenses\/(\d+)\/note$/, 'any', async ({ req, user, m }) => {
    const e = editableExpense(user, m[1]);
    const note = cleanNote((await readJson(req)).note);
    db.prepare('UPDATE expenses SET note = ? WHERE id = ?').run(note, e.id);
    return { note };
  });

  route('GET', /^\/api\/expenses\/mine$/, 'any', ({ user, q }) => {
    const p = period(q);
    const list = db.prepare(`SELECT e.id, e.amount_cents, e.created_at, e.day, e.note, e.category_id, c.name category, c.color, c.icon
      FROM expenses e JOIN categories c ON c.id = e.category_id
      WHERE e.user_id = ? AND e.day BETWEEN ? AND ? ORDER BY e.created_at DESC`).all(user.id, p.from, p.to);
    return { from: p.from, to: p.to, total: list.reduce((a, x) => a + x.amount_cents, 0), expenses: list };
  });

  // ---------- amministratore ----------
  route('GET', /^\/api\/admin\/users$/, 'admin', () => ({
    users: db.prepare(`SELECT u.id, u.name, u.role, u.active, u.created_at,
      (SELECT COUNT(*) FROM expenses e WHERE e.user_id = u.id) expenses,
      (SELECT MAX(created_at) FROM expenses e WHERE e.user_id = u.id) last_expense
      FROM users u ORDER BY u.active DESC, u.name COLLATE NOCASE`).all(),
  }));
  route('POST', /^\/api\/admin\/users$/, 'admin', async ({ req }) => {
    const b = await readJson(req);
    const name = str(b.name, 60, 'Nome');
    const role = b.role === 'admin' ? 'admin' : 'user';
    const err = auth.validatePassword(b.password); if (err) bad(err);
    const r = db.prepare('INSERT INTO users (name, role, pw_lookup, pw_hash, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(name, role, auth.lookup(b.password), auth.hash(b.password), Date.now());
    return { id: Number(r.lastInsertRowid) };
  });
  route('PATCH', /^\/api\/admin\/users\/(\d+)$/, 'admin', async ({ req, user, m }) => {
    const id = intId(m[1]);
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!u) throw new HttpError(404, 'Utente non trovato');
    const b = await readJson(req);
    const next = { name: u.name, role: u.role, active: u.active };
    if (b.name !== undefined) next.name = str(b.name, 60, 'Nome');
    if (b.role !== undefined) next.role = b.role === 'admin' ? 'admin' : 'user';
    if (b.active !== undefined) next.active = b.active ? 1 : 0;
    const losesAdmin = u.role === 'admin' && u.active && (next.role !== 'admin' || !next.active);
    if (losesAdmin && id === user.id) bad('Non puoi togliere i permessi a te stesso');
    if (losesAdmin && activeAdmins() <= 1) bad('Serve almeno un amministratore attivo');
    db.prepare('UPDATE users SET name = ?, role = ?, active = ? WHERE id = ?').run(next.name, next.role, next.active, id);
    if (b.password !== undefined) {
      const err = auth.validatePassword(b.password, id); if (err) bad(err);
      db.prepare('UPDATE users SET pw_lookup = ?, pw_hash = ? WHERE id = ?').run(auth.lookup(b.password), auth.hash(b.password), id);
      if (id !== user.id) auth.destroyUserSessions(id);
    }
    if (!next.active) auth.destroyUserSessions(id);
    return { ok: true };
  });
  route('DELETE', /^\/api\/admin\/users\/(\d+)$/, 'admin', ({ user, m }) => {
    const id = intId(m[1]);
    if (id === user.id) bad('Non puoi eliminare te stesso');
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!u) throw new HttpError(404, 'Utente non trovato');
    if (db.prepare('SELECT COUNT(*) n FROM expenses WHERE user_id = ?').get(id).n > 0)
      bad('L\'utente ha spese registrate: disattivalo invece di eliminarlo');
    if (u.role === 'admin' && u.active && activeAdmins() <= 1) bad('Serve almeno un amministratore attivo');
    db.prepare('DELETE FROM users WHERE id = ?').run(id);
    return { ok: true };
  });

  route('GET', /^\/api\/admin\/categories$/, 'admin', () => ({
    icons: ICONS,
    categories: db.prepare(`SELECT c.*, (SELECT COUNT(*) FROM expenses e WHERE e.category_id = c.id) expenses
      FROM categories c ORDER BY c.active DESC, c.sort, c.id`).all(),
  }));
  const catFields = (b, cur = {}) => {
    const out = { ...cur };
    if (b.name !== undefined || !cur.name) out.name = str(b.name, 30, 'Nome');
    if (b.color !== undefined || !cur.color) { if (!COLOR.test(b.color || '')) bad('Colore non valido'); out.color = b.color.toLowerCase(); }
    if (b.icon !== undefined || !cur.icon) { if (!ICONS.includes(b.icon)) bad('Icona non valida'); out.icon = b.icon; }
    if (b.active !== undefined) out.active = b.active ? 1 : 0;
    return out;
  };
  route('POST', /^\/api\/admin\/categories$/, 'admin', async ({ req }) => {
    const c = catFields(await readJson(req));
    const sort = db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 s FROM categories').get().s;
    const r = db.prepare('INSERT INTO categories (name, color, icon, sort) VALUES (?, ?, ?, ?)').run(c.name, c.color, c.icon, sort);
    return { id: Number(r.lastInsertRowid) };
  });
  route('PATCH', /^\/api\/admin\/categories\/(\d+)$/, 'admin', async ({ req, m }) => {
    const cur = db.prepare('SELECT * FROM categories WHERE id = ?').get(intId(m[1]));
    if (!cur) throw new HttpError(404, 'Categoria non trovata');
    const c = catFields(await readJson(req), cur);
    if (!c.active && db.prepare('SELECT COUNT(*) n FROM categories WHERE active = 1 AND id != ?').get(cur.id).n === 0)
      bad('Serve almeno una categoria attiva');
    db.prepare('UPDATE categories SET name = ?, color = ?, icon = ?, active = ? WHERE id = ?').run(c.name, c.color, c.icon, c.active, cur.id);
    return { ok: true };
  });
  route('POST', /^\/api\/admin\/categories\/order$/, 'admin', async ({ req }) => {
    const b = await readJson(req);
    if (!Array.isArray(b.ids)) bad('Ordine non valido');
    const up = db.prepare('UPDATE categories SET sort = ? WHERE id = ?');
    db.exec('BEGIN'); try { b.ids.forEach((id, i) => up.run(i, intId(id))); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
    return { ok: true };
  });
  route('DELETE', /^\/api\/admin\/categories\/(\d+)$/, 'admin', ({ m }) => {
    const id = intId(m[1]);
    if (db.prepare('SELECT COUNT(*) n FROM expenses WHERE category_id = ?').get(id).n > 0)
      bad('La categoria ha spese registrate: nascondila invece di eliminarla');
    if (db.prepare('SELECT COUNT(*) n FROM categories WHERE active = 1 AND id != ?').get(id).n === 0) bad('Serve almeno una categoria attiva');
    db.prepare('DELETE FROM categories WHERE id = ?').run(id);
    return { ok: true };
  });

  function filterSql(q, p) {
    const where = ['e.day BETWEEN ? AND ?']; const args = [p.from, p.to];
    if (q.get('user')) { where.push('e.user_id = ?'); args.push(intId(q.get('user'))); }
    if (q.get('category')) { where.push('e.category_id = ?'); args.push(intId(q.get('category'))); }
    return { where: where.join(' AND '), args };
  }
  route('GET', /^\/api\/admin\/summary$/, 'admin', ({ q }) => {
    const p = period(q);
    const f = filterSql(q, p);
    const prevF = filterSql(q, { from: p.pFrom, to: p.pTo });
    const one = (sql, a) => db.prepare(sql).get(...a);
    const all = (sql, a) => db.prepare(sql).all(...a);
    const tot = one(`SELECT COALESCE(SUM(amount_cents),0) total, COUNT(*) count FROM expenses e WHERE ${f.where}`, f.args);
    const prev = one(`SELECT COALESCE(SUM(amount_cents),0) total FROM expenses e WHERE ${prevF.where}`, prevF.args);
    const bucket = p.unit === 'day' ? 'e.day' : 'substr(e.day,1,7)';
    return {
      from: p.from, to: p.to, unit: p.unit, partial: !!p.partial,
      total: tot.total, count: tot.count, prevTotal: prev.total,
      byCategory: all(`SELECT c.id, c.name, c.color, c.icon, SUM(e.amount_cents) total, COUNT(*) count
        FROM expenses e JOIN categories c ON c.id = e.category_id WHERE ${f.where} GROUP BY c.id ORDER BY total DESC`, f.args),
      byUser: all(`SELECT u.id, u.name, SUM(e.amount_cents) total, COUNT(*) count
        FROM expenses e JOIN users u ON u.id = e.user_id WHERE ${f.where} GROUP BY u.id ORDER BY total DESC`, f.args),
      byTime: all(`SELECT ${bucket} k, SUM(e.amount_cents) total, COUNT(*) count FROM expenses e WHERE ${f.where} GROUP BY k ORDER BY k`, f.args),
      expenses: all(`SELECT e.id, e.amount_cents, e.created_at, e.day, e.note, u.name user, c.name category, c.color
        FROM expenses e JOIN users u ON u.id = e.user_id JOIN categories c ON c.id = e.category_id
        WHERE ${f.where} ORDER BY e.created_at DESC LIMIT 500`, f.args),
    };
  });
  route('GET', /^\/api\/admin\/export\.csv$/, 'admin', ({ q, res }) => {
    const p = period(q); const f = filterSql(q, p);
    const rows = db.prepare(`SELECT e.day, e.created_at, u.name user, c.name category, e.amount_cents, e.note
      FROM expenses e JOIN users u ON u.id = e.user_id JOIN categories c ON c.id = e.category_id
      WHERE ${f.where} ORDER BY e.created_at`).all(...f.args);
    const cell = (v) => { v = String(v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[";\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
    const time = new Intl.DateTimeFormat('it-IT', { timeZone: tz, hour: '2-digit', minute: '2-digit' });
    const csv = '﻿Data;Ora;Utente;Categoria;Importo;Note\r\n' + rows.map((r) =>
      [r.day, time.format(new Date(r.created_at)), r.user, r.category, (r.amount_cents / 100).toFixed(2).replace('.', ','), r.note || ''].map(cell).join(';')).join('\r\n');
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store',
      'Content-Disposition': `attachment; filename="spese_${p.from}_${p.to}.csv"` });
    res.end(csv);
    return undefined;
  });

  // ---------- file statici ----------
  function serveStatic(req, res, pathname) {
    let rel = pathname === '/' || pathname === '/admin' ? '/index.html' : pathname;
    const file = path.normalize(path.join(PUBLIC, rel));
    if (!file.startsWith(PUBLIC + path.sep)) return send(res, 404, { error: 'Non trovato' });
    fs.readFile(file, (err, buf) => {
      if (err) return send(res, 404, { error: 'Non trovato' });
      const ext = path.extname(file);
      res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream',
        'Cache-Control': ext === '.woff2' || ext === '.png' ? 'public, max-age=604800' : 'no-cache' });
      res.end(req.method === 'HEAD' ? undefined : buf);
    });
  }

  async function handler(req, res) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'");
    const url = new URL(req.url, 'http://x');
    try {
      if (!url.pathname.startsWith('/api/')) {
        if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Metodo non consentito' });
        return serveStatic(req, res, url.pathname);
      }
      // Protezione CSRF: le richieste che modificano dati devono venire dalla stessa origine.
      if (req.method !== 'GET' && req.headers.origin && new URL(req.headers.origin).host !== req.headers.host)
        throw new HttpError(403, 'Origine non consentita');
      const r = routes.find((x) => x.method === req.method && x.pattern.test(url.pathname));
      if (!r) throw new HttpError(404, 'Non trovato');
      const user = auth.userFromToken(cookieOf(req, 'sid'));
      if (r.role && !user) throw new HttpError(401, 'Accesso richiesto');
      if (r.role === 'admin' && user.role !== 'admin') throw new HttpError(403, 'Solo per amministratori');
      const ip = req.socket.remoteAddress || '';
      const out = await r.fn({ req, res, user, ip, q: url.searchParams, m: url.pathname.match(r.pattern) });
      if (out !== undefined) send(res, 200, out);
    } catch (e) {
      if (e instanceof HttpError) return send(res, e.status, { error: e.message });
      console.error(e);
      send(res, 500, { error: 'Errore del server' });
    }
  }

  return { handler, db };
}

module.exports = { createApp };
