'use strict';
// Database SQLite (modulo integrato node:sqlite, Node >= 22.13).
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DEFAULT_CATEGORIES = [
  ['Spesa', '#0aac23', 'cart'],
  ['Ristorante', '#ec4647', 'food'],
  ['Trasporti', '#257de0', 'car'],
  ['Casa', '#f47230', 'home'],
  ['Svago', '#6a4ce2', 'star'],
  ['Salute', '#ee7fac', 'heart'],
  ['Shopping', '#00b894', 'bag'],
  ['Altro', '#6b7280', 'dots'],
];

function open(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin','user')),
      pw_lookup TEXT NOT NULL UNIQUE,
      pw_hash TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      color TEXT NOT NULL,
      icon TEXT NOT NULL,
      sort INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      category_id INTEGER NOT NULL REFERENCES categories(id),
      amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
      created_at INTEGER NOT NULL,
      day TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS expenses_day ON expenses(day);
    CREATE INDEX IF NOT EXISTS expenses_user_day ON expenses(user_id, day);
  `);
  // migrazione: campo note sulle spese
  if (!db.prepare('PRAGMA table_info(expenses)').all().some((c) => c.name === 'note')) db.exec('ALTER TABLE expenses ADD COLUMN note TEXT');
  const n = db.prepare('SELECT COUNT(*) AS n FROM categories').get().n;
  if (n === 0) {
    const ins = db.prepare('INSERT INTO categories (name, color, icon, sort) VALUES (?, ?, ?, ?)');
    DEFAULT_CATEGORIES.forEach(([name, color, icon], i) => ins.run(name, color, icon, i));
  }
  return db;
}

module.exports = { open };
