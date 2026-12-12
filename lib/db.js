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
  // ---- progetti ----
  db.exec(`
    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      sort INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS project_users (
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      PRIMARY KEY (project_id, user_id)
    );
  `);
  const addCol = (table, col, def) => {
    if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
  };
  addCol('categories', 'project_id', 'INTEGER REFERENCES projects(id)');
  addCol('expenses', 'project_id', 'INTEGER REFERENCES projects(id)');
  addCol('users', 'last_project_id', 'INTEGER');
  db.exec('CREATE INDEX IF NOT EXISTS expenses_project_day ON expenses(project_id, day)');
  db.exec('CREATE INDEX IF NOT EXISTS categories_project ON categories(project_id)');

  // Primo avvio o aggiornamento da una versione senza progetti: un progetto "Principale"
  // raccoglie categorie e spese esistenti ed è assegnato a tutti gli utenti.
  if (db.prepare('SELECT COUNT(*) n FROM projects').get().n === 0) {
    const pid = Number(db.prepare("INSERT INTO projects (name, created_at) VALUES ('Principale', ?)").run(Date.now()).lastInsertRowid);
    db.prepare('UPDATE categories SET project_id = ? WHERE project_id IS NULL').run(pid);
    db.prepare('UPDATE expenses SET project_id = ? WHERE project_id IS NULL').run(pid);
    db.prepare('INSERT OR IGNORE INTO project_users (project_id, user_id) SELECT ?, id FROM users').run(pid);
    if (db.prepare('SELECT COUNT(*) n FROM categories WHERE project_id = ?').get(pid).n === 0) seedCategories(db, pid);
  }
  // spese rimaste senza progetto (non dovrebbe succedere): prendono quello della categoria
  db.exec('UPDATE expenses SET project_id = (SELECT project_id FROM categories c WHERE c.id = expenses.category_id) WHERE project_id IS NULL');
  return db;
}

function seedCategories(db, projectId) {
  const ins = db.prepare('INSERT INTO categories (name, color, icon, sort, project_id) VALUES (?, ?, ?, ?, ?)');
  DEFAULT_CATEGORIES.forEach(([name, color, icon], i) => ins.run(name, color, icon, i, projectId));
}

module.exports = { open, seedCategories };
