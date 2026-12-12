'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../lib/app');

let server, base, dir;
before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spese-'));
  const { handler } = createApp({ dataDir: dir });
  server = http.createServer(handler);
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

// piccolo client con cookie
function client() {
  let cookie = '';
  return async (method, p, body) => {
    const res = await fetch(base + p, {
      method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const text = await res.text();
    let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data };
  };
}

const admin = client(), anna = client(), bruno = client(), anon = client();

test('primo avvio: crea amministratore una sola volta', async () => {
  assert.equal((await anon('GET', '/api/setup')).data.needed, true);
  const r = await admin('POST', '/api/setup', { name: 'Andrea', password: '1234' });
  assert.equal(r.status, 200); assert.equal(r.data.user.role, 'admin');
  assert.equal((await anon('POST', '/api/setup', { name: 'X', password: 'other-pass' })).status, 409);
  assert.equal((await anon('GET', '/api/setup')).data.needed, false);
});

test('password unica: non si possono creare due utenti con la stessa', async () => {
  assert.equal((await admin('POST', '/api/admin/users', { name: 'Anna', password: 'anna-secret', project_ids: [1] })).status, 200);
  assert.equal((await admin('POST', '/api/admin/users', { name: 'Bruno', password: 'bruno-secret', project_ids: [1] })).status, 200);
  const dup = await admin('POST', '/api/admin/users', { name: 'Carlo', password: 'anna-secret' });
  assert.equal(dup.status, 400); assert.match(dup.data.error, /già usata/);
  assert.equal((await admin('POST', '/api/admin/users', { name: 'Corto', password: '123' })).status, 400);
  assert.equal((await admin('POST', '/api/admin/users', { name: 'Pin', password: '4821', project_ids: [1] })).status, 200);
});

test('login con sola password identifica l\'utente', async () => {
  assert.equal((await anna('POST', '/api/login', { password: 'sbagliata' })).status, 401);
  const r = await anna('POST', '/api/login', { password: 'anna-secret' });
  assert.equal(r.data.user.name, 'Anna'); assert.equal(r.data.user.role, 'user');
  assert.equal((await bruno('POST', '/api/login', { password: 'bruno-secret' })).data.user.name, 'Bruno');
});

test('utente: inserisce spese e vede solo le sue', async () => {
  const cats = (await anna('GET', '/api/categories')).data.categories;
  assert.equal(cats.length, 8);
  assert.equal((await anna('POST', '/api/expenses', { amount_cents: 1250, category_id: cats[0].id })).status, 200);
  assert.equal((await anna('POST', '/api/expenses', { amount_cents: 800, category_id: cats[1].id })).status, 200);
  assert.equal((await bruno('POST', '/api/expenses', { amount_cents: 5000, category_id: cats[2].id })).status, 200);
  assert.equal((await anna('POST', '/api/expenses', { amount_cents: 0, category_id: cats[0].id })).status, 400);
  assert.equal((await anna('POST', '/api/expenses', { amount_cents: 12.5, category_id: cats[0].id })).status, 400);
  const mine = (await anna('GET', '/api/expenses/mine')).data;
  assert.equal(mine.expenses.length, 2); assert.equal(mine.total, 2050);
  assert.equal((await bruno('GET', '/api/expenses/mine')).data.total, 5000);
});

test('utente: niente accesso all\'amministrazione', async () => {
  for (const p of ['/api/admin/users', '/api/admin/summary', '/api/admin/categories'])
    assert.equal((await anna('GET', p)).status, 403);
  assert.equal((await anon('GET', '/api/expenses/mine')).status, 401);
});

test('utente: modifica ed elimina solo le proprie spese', async () => {
  const bru = (await bruno('GET', '/api/expenses/mine')).data.expenses[0];
  assert.equal((await anna('DELETE', `/api/expenses/${bru.id}`)).status, 403);
  assert.equal((await anna('PATCH', `/api/expenses/${bru.id}`, { amount_cents: 1 })).status, 403);
  const cats = (await anna('GET', '/api/categories')).data.categories;
  const e = (await anna('POST', '/api/expenses', { amount_cents: 100, category_id: cats[0].id })).data.expense;
  const up = await anna('PATCH', `/api/expenses/${e.id}`, { amount_cents: 2550, category_id: cats[3].id, note: 'corretta' });
  assert.equal(up.status, 200);
  assert.equal(up.data.expense.amount_cents, 2550); assert.equal(up.data.expense.category.id, cats[3].id); assert.equal(up.data.expense.note, 'corretta');
  assert.equal((await anna('PATCH', `/api/expenses/${e.id}`, { amount_cents: -5 })).status, 400);
  assert.equal((await anna('PATCH', `/api/expenses/${e.id}`, { category_id: 9999 })).status, 400);
  // anche una spesa vecchia si può modificare ed eliminare
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(path.join(dir, 'spese.db'));
  db.prepare('UPDATE expenses SET created_at = ? WHERE id = ?').run(Date.now() - 30 * 864e5, e.id); db.close();
  assert.equal((await anna('PATCH', `/api/expenses/${e.id}`, { amount_cents: 100 })).status, 200);
  assert.equal((await anna('DELETE', `/api/expenses/${e.id}`)).status, 200);
  assert.equal((await anna('DELETE', `/api/expenses/${e.id}`)).status, 404);
});

test('amministratore: riepilogo per categoria e utente', async () => {
  const s = (await admin('GET', '/api/admin/summary')).data;
  assert.equal(s.total, 7050); assert.equal(s.count, 3);
  assert.equal(s.byUser[0].name, 'Bruno');
  assert.equal(s.byCategory.reduce((a, c) => a + c.total, 0), 7050);
  const users = (await admin('GET', '/api/admin/users')).data.users;
  const annaId = users.find((u) => u.name === 'Anna').id;
  assert.equal((await admin('GET', `/api/admin/summary?user=${annaId}`)).data.total, 2050);
  const csv = await admin('GET', '/api/admin/export.csv');
  assert.match(csv.data, /Anna;Principale;Spesa;12,50/);
});

test('amministratore: categorie', async () => {
  const add = await admin('POST', '/api/admin/categories', { name: 'Animali', color: '#257de0', icon: 'paw', project_id: 1 });
  assert.equal(add.status, 200);
  assert.equal((await admin('POST', '/api/admin/categories', { name: 'X', color: 'red', icon: 'paw', project_id: 1 })).status, 400);
  assert.equal((await anna('GET', '/api/categories')).data.categories.length, 9);
  await admin('PATCH', `/api/admin/categories/${add.data.id}`, { active: false });
  assert.equal((await anna('GET', '/api/categories')).data.categories.length, 8);
  // una categoria con spese non si elimina
  const used = (await admin('GET', '/api/admin/summary')).data.byCategory[0].id;
  assert.equal((await admin('DELETE', `/api/admin/categories/${used}`)).status, 400);
  assert.equal((await admin('DELETE', `/api/admin/categories/${add.data.id}`)).status, 200);
});

test('amministratore: disattivare un utente chiude la sua sessione', async () => {
  const users = (await admin('GET', '/api/admin/users')).data.users;
  const b = users.find((u) => u.name === 'Bruno');
  await admin('PATCH', `/api/admin/users/${b.id}`, { active: false });
  assert.equal((await bruno('GET', '/api/me')).status, 401);
  assert.equal((await bruno('POST', '/api/login', { password: 'bruno-secret' })).status, 401);
  const me = users.find((u) => u.name === 'Andrea');
  assert.equal((await admin('PATCH', `/api/admin/users/${me.id}`, { role: 'user' })).status, 400);
});

test('cambio password: la vecchia smette di funzionare', async () => {
  const users = (await admin('GET', '/api/admin/users')).data.users;
  const a = users.find((u) => u.name === 'Anna');
  assert.equal((await admin('PATCH', `/api/admin/users/${a.id}`, { password: '1234' })).status, 400);
  assert.equal((await admin('PATCH', `/api/admin/users/${a.id}`, { password: 'anna-nuova' })).status, 200);
  assert.equal((await anon('POST', '/api/login', { password: 'anna-secret' })).status, 401);
  assert.equal((await anon('POST', '/api/login', { password: 'anna-nuova' })).status, 200);
});

test('nota: l\'utente la scrive sulle proprie spese, l\'admin la vede', async () => {
  await anna('POST', '/api/login', { password: 'anna-nuova' });
  const cats = (await anna('GET', '/api/categories')).data.categories;
  const e = (await anna('POST', '/api/expenses', { amount_cents: 4200, category_id: cats[0].id })).data.expense;
  const r = await anna('PUT', `/api/expenses/${e.id}/note`, { note: '  pizza   con amici ' });
  assert.equal(r.status, 200); assert.equal(r.data.note, 'pizza con amici');
  assert.equal((await anna('PUT', `/api/expenses/${e.id}/note`, { note: 'x'.repeat(201) })).status, 400);
  const other = client(); await other('POST', '/api/login', { password: '4821' });
  assert.equal((await other('PUT', `/api/expenses/${e.id}/note`, { note: 'hack' })).status, 403);
  assert.equal((await anna('GET', '/api/expenses/mine')).data.expenses.find((x) => x.id === e.id).note, 'pizza con amici');
  assert.equal((await admin('GET', '/api/admin/summary')).data.expenses.find((x) => x.id === e.id).note, 'pizza con amici');
  assert.match((await admin('GET', '/api/admin/export.csv')).data, /42,00;pizza con amici/);
  assert.equal((await anna('PUT', `/api/expenses/${e.id}/note`, { note: '' })).data.note, null);
});

test('progetti: creazione, assegnazione, categorie separate e ultimo usato', async () => {
  const users = (await admin('GET', '/api/admin/users')).data.users;
  const annaId = users.find((u) => u.name === 'Anna').id;
  // nuovo progetto con categorie predefinite, assegnato solo ad Anna
  const pr = await admin('POST', '/api/admin/projects', { name: 'Viaggio', user_ids: [annaId] });
  assert.equal(pr.status, 200);
  const vid = pr.data.id;
  await anna('POST', '/api/login', { password: 'anna-nuova' });
  const me = (await anna('GET', '/api/me')).data;
  assert.deepEqual(me.projects.map((p) => p.name).sort(), ['Principale', 'Viaggio']);
  // le categorie del progetto Viaggio sono sue, diverse da quelle di Principale
  const vc = (await anna('GET', `/api/categories?project=${vid}`)).data.categories;
  const pc = (await anna('GET', '/api/categories?project=1')).data.categories;
  assert.equal(vc.length, 8);
  assert.ok(vc.every((c) => !pc.some((x) => x.id === c.id)));
  // una categoria aggiunta a Viaggio non compare in Principale
  await admin('POST', '/api/admin/categories', { name: 'Hotel', color: '#257de0', icon: 'home', project_id: vid });
  assert.ok((await anna('GET', `/api/categories?project=${vid}`)).data.categories.some((c) => c.name === 'Hotel'));
  assert.ok(!(await anna('GET', '/api/categories?project=1')).data.categories.some((c) => c.name === 'Hotel'));
  // inserendo una spesa nel progetto Viaggio diventa il progetto corrente
  const e = (await anna('POST', '/api/expenses', { amount_cents: 9900, category_id: vc[0].id })).data.expense;
  assert.equal(e.project.id, vid);
  assert.equal((await anna('GET', '/api/me')).data.project_id, vid);
  assert.equal((await anna('GET', '/api/expenses/mine')).data.total, 9900); // solo il progetto attivo
  // non può spostare la spesa su una categoria di un altro progetto
  assert.equal((await anna('PATCH', `/api/expenses/${e.id}`, { category_id: pc[0].id })).status, 400);
  // cambio manuale del progetto corrente
  assert.equal((await anna('PUT', '/api/me/project', { project_id: 1 })).data.project_id, 1);
  // Bruno-like: un utente non assegnato non vede né usa il progetto
  const pin = client(); await pin('POST', '/api/login', { password: '4821' });
  assert.deepEqual((await pin('GET', '/api/me')).data.projects.map((p) => p.id), [1]);
  assert.equal((await pin('GET', `/api/categories?project=${vid}`)).status, 403);
  assert.equal((await pin('POST', '/api/expenses', { amount_cents: 100, category_id: vc[0].id })).status, 403);
  assert.equal((await pin('PUT', '/api/me/project', { project_id: vid })).status, 403);
  // riepilogo filtrato per progetto
  const s = (await admin('GET', `/api/admin/summary?project=${vid}`)).data;
  assert.equal(s.total, 9900); assert.equal(s.byProject[0].name, 'Viaggio');
  assert.match((await admin('GET', '/api/admin/export.csv')).data, /Anna;Viaggio;Spesa;99,00/);
  // archiviato: sparisce per l'utente, il progetto corrente torna valido
  await anna('PUT', '/api/me/project', { project_id: vid });
  await admin('PATCH', `/api/admin/projects/${vid}`, { active: false });
  const me2 = (await anna('GET', '/api/me')).data;
  assert.deepEqual(me2.projects.map((p) => p.id), [1]); assert.equal(me2.project_id, 1);
  // con spese non si elimina; un progetto vuoto sì
  assert.equal((await admin('DELETE', `/api/admin/projects/${vid}`)).status, 400);
  const empty = (await admin('POST', '/api/admin/projects', { name: 'Vuoto', copy_from: 1 })).data.id;
  assert.equal((await admin('GET', `/api/admin/categories?project=${empty}`)).data.categories.length,
    (await admin('GET', '/api/admin/categories?project=1')).data.categories.filter((c) => c.active).length);
  assert.equal((await admin('DELETE', `/api/admin/projects/${empty}`)).status, 200);
  // utente: assegnazione progetti dalla scheda utente
  await admin('PATCH', `/api/admin/users/${annaId}`, { project_ids: [] });
  assert.deepEqual((await anna('GET', '/api/me')).data.projects, []);
  await admin('PATCH', `/api/admin/users/${annaId}`, { project_ids: [1] });
});

test('richieste da altra origine e senza JSON rifiutate', async () => {
  const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' }, body: '{"password":"x"}' });
  assert.equal(r.status, 403);
  const r2 = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'password=x' });
  assert.equal(r2.status, 415);
  assert.equal((await fetch(base + '/../lib/app.js')).status, 404);
});
