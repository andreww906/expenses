// Schermate dell'utente: accesso, importo, categoria, conferma, "le mie spese".
import { state, api, applyMe, currentProject, esc, money, time, buzz, toast, ask, monthKey, shiftMonth, monthLabel, dayLabel, todayKey } from './core.js';
import { svg, UI, catIcon } from './icons.js';

const root = () => document.getElementById('root');
const amount = { int: '', dec: null };
let last = null; // ultima spesa inserita (per "Annulla")
let mineMonth = monthKey();
let mineScroll = 0; // posizione dell'elenco, ripristinata tornando dalla scheda di una spesa

const cents = () => (+amount.int || 0) * 100 + (amount.dec === null ? 0 : +(amount.dec + '00').slice(0, 2));
const grp = (s) => (s || '0').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
function amtHTML() {
  const tail = amount.dec === null ? '<span class="g">,00</span>'
    : ',' + amount.dec + '<span class="g">' + '0'.repeat(2 - amount.dec.length) + '</span>';
  return '<span class="cur">€</span>' + grp(amount.int) + tail;
}
const resetAmount = () => { amount.int = ''; amount.dec = null; };

let view = null;
export const currentView = () => view;
function show(name, html, cls = 'full') {
  view = name;
  const r = root();
  r.className = cls;
  r.innerHTML = html;
}

// ---------- accesso ----------
export function showLogin(setup = false) {
  show('login', `<section class="scr"><form class="center" id="lf" autocomplete="off">
    <h1>Spese</h1>
    ${setup
      ? `<p>Primo avvio: crea l'account amministratore.</p>
         <input class="field sm" id="nm" placeholder="Il tuo nome" aria-label="Nome" maxlength="60" autocomplete="name">
         <input class="field sm" id="pw" type="password" placeholder="Password (min. 4 caratteri)" aria-label="Password" autocomplete="new-password">
         <input class="field sm" id="pw2" type="password" placeholder="Ripeti la password" aria-label="Ripeti la password" autocomplete="new-password">`
      : `<p>Inserisci la tua password.</p>
         <input class="field" id="pw" type="password" placeholder="Password" aria-label="Password" autocomplete="current-password">`}
    <div class="err" id="err" role="alert"></div>
    <button class="go" type="submit">${setup ? 'Crea e entra' : 'Entra'}</button>
  </form></section>`);
  const f = document.getElementById('lf');
  document.getElementById(setup ? 'nm' : 'pw').focus();
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = document.getElementById('err');
    const pw = document.getElementById('pw').value;
    err.textContent = '';
    try {
      let r;
      if (setup) {
        if (pw !== document.getElementById('pw2').value) { err.textContent = 'Le password non coincidono'; return; }
        r = await api('/api/setup', { method: 'POST', body: { name: document.getElementById('nm').value, password: pw } });
      } else {
        if (!pw) { err.textContent = 'Scrivi la password'; return; }
        r = await api('/api/login', { method: 'POST', body: { password: pw } });
      }
      applyMe(r);
      window.dispatchEvent(new Event('spese:login'));
    } catch (ex) { err.textContent = ex.message; }
  });
}

// Modifica di una spesa esistente: quando "edit" è valorizzato, importo, categoria e nota
// salvano su quella spesa invece di crearne una nuova.
let edit = null;
const setAmount = (c) => { amount.int = c >= 100 ? String(Math.floor(c / 100)) : ''; amount.dec = c % 100 ? String(c % 100).padStart(2, '0') : null; };
async function saveEdit(body, msg) {
  try {
    const r = await api(`/api/expenses/${edit.id}`, { method: 'PATCH', body });
    edit = r.expense; toast(msg); showEdit();
  } catch (ex) { toast(ex.message, true); }
}

// ---------- progetti ----------
const multi = () => state.projects.length > 1;
// tasto per cambiare progetto (solo se l'utente ne ha più di uno)
const projChip = () => (multi()
  ? `<button class="projchip" id="proj" aria-label="Progetto: ${esc(currentProject()?.name || '')}. Cambia progetto">${svg(UI.folder)}<span>${esc(currentProject()?.name || '')}</span>${svg(UI.down, 'dn')}</button>`
  : '');
const bindChip = (back) => document.getElementById('proj')?.addEventListener('click', () => showProjects(back));

function showProjects(back) {
  show('projects', `<section class="scr">
    <div class="top"><button class="round" id="back" aria-label="Indietro">${svg(UI.back)}</button><span class="catamt">Scegli il progetto</span></div>
    <div class="plist">${state.projects.map((p) => `<button class="pitem ${p.id === state.projectId ? 'cur' : ''}" data-p="${p.id}">
      ${svg(UI.folder)}<span>${esc(p.name)}</span>${p.id === state.projectId ? svg(UI.check, 'ck') : ''}</button>`).join('')}</div>
  </section>`);
  document.getElementById('back').addEventListener('click', back);
  root().querySelector('.plist').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-p]'); if (!b) return;
    buzz();
    const id = +b.dataset.p;
    if (id === state.projectId) return back();
    try { applyMe(await api('/api/me/project', { method: 'PUT', body: { project_id: id } })); state.categories = []; back(); }
    catch (ex) { toast(ex.message, true); }
  });
}

// ---------- importo ----------
export function showAmount() {
  if (location.hash !== '#mie') edit = null; // la modifica avviene solo da "Le mie spese"
  const u = state.user;
  if (!edit && !state.projects.length) {
    show('amount', `<section class="scr"><div class="done">
      <div class="big" style="font-size:28px">Nessun progetto</div>
      <div class="sub">Non sei assegnato a nessun progetto. Chiedi all'amministratore di aggiungerti.</div>
      ${u.role === 'admin' ? `<a class="go" href="#admin-progetti">Crea un progetto</a>` : ''}
      <button class="link" id="out">Esci</button></div></section>`);
    document.getElementById('out').addEventListener('click', () => window.dispatchEvent(new Event('spese:dologout')));
    return;
  }
  show('amount', `<section class="scr">
    ${edit ? `<div class="top"><button class="round" id="back" aria-label="Indietro">${svg(UI.back)}</button><span class="catamt">Modifica importo</span></div>`
    : `<div class="top">
      <div class="hello">Ciao ${esc(u.name)}<small id="today">&nbsp;</small></div>
      <div class="pills">
        ${u.role === 'admin' ? `<a class="pill" href="#admin">${svg(UI.chart)}Dashboard</a>` : ''}
        <a class="pill" href="#mie">${svg(UI.list)}Le mie spese</a>
      </div>
    </div>${multi() ? `<div class="projrow">${projChip()}</div>` : ''}`}
    <div class="disp"><div class="lbl">Importo</div><div class="amt" id="amt" aria-live="polite">${amtHTML()}</div></div>
    <div class="keys">${['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'del'].map((k) =>
      `<button data-k="${k}" aria-label="${k === 'del' ? 'Cancella' : k}">${k === 'del' ? svg(UI.del) : k}</button>`).join('')}</div>
    <button class="go" id="next" ${cents() ? '' : 'disabled'}>${edit ? 'Salva importo' : 'Avanti'}</button>
  </section>`);
  root().querySelector('.keys').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) key(b.dataset.k); });
  document.getElementById('next').addEventListener('click', amountNext);
  if (edit) { document.getElementById('back').addEventListener('click', showEdit); return; }
  bindChip(showAmount);
  api(`/api/expenses/mine?project=${state.projectId}`).then((r) => {
    const t = r.expenses.filter((x) => x.day === todayKey()).reduce((a, x) => a + x.amount_cents, 0);
    const el = document.getElementById('today'); if (el) el.textContent = `Oggi ${money(t)} · mese ${money(r.total)}`;
  }).catch(() => {});
}
function amountNext() {
  if (!cents()) return;
  if (edit) saveEdit({ amount_cents: cents() }, 'Importo aggiornato');
  else showCategory();
}

function key(k) {
  if (view !== 'amount') return;
  if (k === 'del') {
    if (amount.dec !== null) amount.dec = amount.dec.length ? amount.dec.slice(0, -1) : null;
    else amount.int = amount.int.slice(0, -1);
  } else if (k === ',') { if (amount.dec === null) amount.dec = ''; }
  else if (amount.dec !== null) { if (amount.dec.length < 2) amount.dec += k; }
  else if (amount.int.length < 6) { amount.int = (amount.int + k).replace(/^0+/, ''); }
  buzz();
  document.getElementById('amt').innerHTML = amtHTML();
  document.getElementById('next').disabled = !cents();
}

// ---------- categoria ----------
async function showCategory() {
  const pid = edit ? edit.project.id : state.projectId;
  let cats;
  try { cats = (await api(`/api/categories?project=${pid}`)).categories; } catch (e) { return toast(e.message, true); }
  const cur = edit ? edit.category.id : null;
  show('category', `<section class="scr">
    <div class="top"><button class="round" id="back" aria-label="Indietro">${svg(UI.back)}</button>
      <span class="catamt">${edit ? 'Modifica categoria' : money(cents())}${!edit && multi() ? `<small>${esc(currentProject()?.name || '')}</small>` : ''}</span></div>
    ${cats.length ? '' : '<p class="empty">Questo progetto non ha categorie attive. Chiedi all\'amministratore di aggiungerle.</p>'}
    <div class="cats ${cats.length > 10 ? 'many' : ''}">${cats.map((c, i) =>
      `<button class="cat ${c.id === cur ? 'cur' : ''}" data-i="${i}" style="--c:${esc(c.color)}" ${c.id === cur ? 'aria-current="true"' : ''}>${catIcon(c.icon)}<span>${esc(c.name)}</span></button>`).join('')}</div>
  </section>`);
  document.getElementById('back').addEventListener('click', edit ? showEdit : showAmount);
  let busy = false;
  root().querySelector('.cats').addEventListener('click', async (e) => {
    const b = e.target.closest('.cat'); if (!b || busy) return;
    busy = true; buzz();
    const c = cats[+b.dataset.i];
    if (edit) return saveEdit({ category_id: c.id }, 'Categoria aggiornata');
    try {
      const r = await api('/api/expenses', { method: 'POST', body: { amount_cents: cents(), category_id: c.id } });
      last = r.expense; resetAmount(); showDone();
    } catch (ex) { busy = false; toast(ex.message, true); }
  });
}

// ---------- conferma ----------
function showDone() {
  const e = last;
  show('done', `<section class="scr"><div class="done">
    <div class="ok">${svg(UI.check)}</div>
    <div class="big">${money(e.amount_cents)}</div>
    <div class="sub">${esc(e.category.name)}${multi() ? ' · ' + esc(e.project.name) : ''} · alle ${time(e.created_at)}</div>
    ${e.note ? `<div class="notetxt">${esc(e.note)}</div>` : ''}
    <button class="go" id="again">Nuova spesa</button>
    <button class="go note" id="note">${svg(UI.note)}${e.note ? 'Modifica nota' : 'Aggiungi nota'}</button>
  </div></section>`);
  document.getElementById('again').addEventListener('click', showAmount);
  document.getElementById('again').focus();
  document.getElementById('note').addEventListener('click', () => showNote(e, showDone));
}

// ---------- nota (per la spesa appena inserita o per quella in modifica) ----------
function showNote(e, back) {
  show('note', `<section class="scr">
    <div class="top"><button class="round" id="back" aria-label="Indietro">${svg(UI.back)}</button>
      <span class="catamt">${money(e.amount_cents)} · ${esc(e.category.name)}</span></div>
    <form class="notebox" id="nf" autocomplete="off">
      <label for="nt" class="lbl">Nota</label>
      <textarea id="nt" class="notearea" maxlength="200" rows="4" placeholder="Es. pizza con amici, bolletta luce…">${esc(e.note || '')}</textarea>
      <div class="cnt" id="cnt"></div>
      <button class="go note" type="submit">${svg(UI.check)}Salva nota</button>
    </form>
  </section>`);
  const ta = document.getElementById('nt'), cnt = document.getElementById('cnt');
  const upd = () => { cnt.textContent = `${ta.value.length}/200`; };
  upd(); ta.addEventListener('input', upd);
  ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
  document.getElementById('back').addEventListener('click', back);
  let busy = false;
  document.getElementById('nf').addEventListener('submit', async (ev) => {
    ev.preventDefault(); if (busy) return; busy = true;
    try {
      const r = await api(`/api/expenses/${e.id}`, { method: 'PATCH', body: { note: ta.value } });
      e.note = r.expense.note; toast(e.note ? 'Nota salvata' : 'Nota rimossa'); back();
    } catch (ex) { busy = false; toast(ex.message, true); }
  });
}

// ---------- scheda di una spesa (modifica / elimina) ----------
function showEdit() {
  const e = edit;
  resetAmount(); // l'importo della tastiera non deve restare quello della spesa modificata
  show('edit', `<section class="scr"><div class="top"><button class="round" id="back" aria-label="Torna a Le mie spese">${svg(UI.back)}</button>
      <span class="hello">${esc(dayLabel(e.day))}, ${time(e.created_at)}</span></div>
    <div class="editbox">
      <div class="big">${money(e.amount_cents)}</div>
      <div class="editcat" style="--c:${esc(e.category.color)}">${catIcon(e.category.icon)}<span>${esc(e.category.name)}</span></div>
      ${e.note ? `<div class="notetxt">${esc(e.note)}</div>` : ''}
      <div class="editbtns">
        <button class="go alt" id="eamt">Cambia importo</button>
        <button class="go alt" id="ecat">Cambia categoria</button>
        <button class="go note" id="enote">${svg(UI.note)}${e.note ? 'Modifica nota' : 'Aggiungi nota'}</button>
        <button class="go danger" id="edel">${svg(UI.trash)}Elimina spesa</button>
      </div>
    </div></section>`);
  document.getElementById('back').addEventListener('click', () => { edit = null; showMine(mineMonth, true); });
  document.getElementById('eamt').addEventListener('click', () => { setAmount(e.amount_cents); showAmount(); });
  document.getElementById('ecat').addEventListener('click', showCategory);
  document.getElementById('enote').addEventListener('click', () => showNote(e, showEdit));
  document.getElementById('edel').addEventListener('click', async () => {
    if (!await ask('Eliminare la spesa?', `${money(e.amount_cents)} · ${e.category.name}. Non si potrà recuperare.`, 'Elimina')) return;
    try { await api(`/api/expenses/${e.id}`, { method: 'DELETE' }); edit = null; toast('Spesa eliminata'); showMine(); }
    catch (ex) { toast(ex.message, true); }
  });
}

// ---------- le mie spese ----------
// I dati vengono caricati prima di cambiare schermata, così non si vede una pagina vuota.
const shortMonth = (key) => { const [y, m] = key.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('it-IT', { month: 'short' }).replace('.', ''); };
export async function showMine(month = mineMonth, keepScroll = false) {
  let r;
  try { r = await api(`/api/expenses/mine?month=${month}&project=${state.projectId}`); } catch (e) { return toast(e.message, true); }
  if (location.hash !== '#mie') return; // nel frattempo l'utente è andato altrove
  mineMonth = month; edit = null;
  const byDay = new Map();
  r.expenses.forEach((x) => { if (!byDay.has(x.day)) byDay.set(x.day, []); byDay.get(x.day).push(x); });
  const prev = shiftMonth(mineMonth, -1), next = shiftMonth(mineMonth, 1);
  show('mine', `<div class="wrap">
    <div class="top" style="padding-inline:0"><h1 class="ptitle">Le mie spese</h1>
      <a class="pill" href="#nuova">${svg(UI.plus)}Nuova spesa</a></div>
    ${projChip()}
    <div class="monthbar" role="group" aria-label="Mese">
      <button id="pm" aria-label="Mese precedente: ${esc(monthLabel(prev))}">${svg(UI.left)}${esc(shortMonth(prev))}</button>
      <b>${esc(monthLabel(mineMonth))}</b>
      <button id="nm" aria-label="Mese successivo: ${esc(monthLabel(next))}" ${mineMonth >= monthKey() ? 'disabled' : ''}>${esc(shortMonth(next))}${svg(UI.right)}</button>
    </div>
    <div class="hero">${money(r.total)}</div>
    <div style="color:var(--muted)">${r.expenses.length} ${r.expenses.length === 1 ? 'spesa' : 'spese'}${r.expenses.length ? ' · tocca una spesa per modificarla' : ''}</div>
    <div id="mlist">${r.expenses.length ? [...byDay].map(([day, xs]) => `
      <div class="dayh"><span>${esc(dayLabel(day))}</span><span>${money(xs.reduce((a, x) => a + x.amount_cents, 0))}</span></div>
      <div class="rows">${xs.map((x) => `<button class="row" data-open="${x.id}">
        <div class="dot" style="--c:${esc(x.color)}">${catIcon(x.icon)}</div>
        <div class="t">${esc(x.category)}<small>${time(x.created_at)}${x.note ? ' · ' + esc(x.note) : ''}</small></div>
        <div class="v">${money(x.amount_cents)}</div>${svg(UI.right, 'chev')}</button>`).join('')}</div>`).join('')
    : '<p class="empty">Nessuna spesa in questo mese.</p>'}</div>
    <button class="outbtn" id="out">${svg(UI.out)}Esci</button>
  </div>`, 'page');
  window.scrollTo(0, keepScroll ? mineScroll : 0);
  bindChip(() => showMine(mineMonth));
  document.getElementById('pm').addEventListener('click', () => showMine(prev));
  document.getElementById('nm').addEventListener('click', () => showMine(next));
  document.getElementById('out').addEventListener('click', () => window.dispatchEvent(new Event('spese:dologout')));
  document.getElementById('mlist').addEventListener('click', (e) => {
    const b = e.target.closest('[data-open]'); if (!b) return;
    mineScroll = window.scrollY;
    const x = r.expenses.find((z) => z.id === +b.dataset.open);
    edit = { id: x.id, amount_cents: x.amount_cents, created_at: x.created_at, day: x.day, note: x.note, project: r.project,
      category: { id: x.category_id, name: x.category, color: x.color, icon: x.icon } };
    showEdit();
  });
}

// Tastiera fisica (utile da computer).
document.addEventListener('keydown', (e) => {
  if (e.target.closest?.('input,select,textarea')) return;
  if (view === 'amount') {
    if (/^\d$/.test(e.key)) key(e.key);
    else if (e.key === ',' || e.key === '.') key(',');
    else if (e.key === 'Backspace') key('del');
    else if (e.key === 'Enter' && cents()) { e.preventDefault(); amountNext(); }
  } else if (view === 'category') {
    const n = +e.key;
    if (n >= 1 && n <= 9) root().querySelector(`.cat[data-i="${n - 1}"]`)?.click();
    else if (e.key === 'Escape' || e.key === 'Backspace') (edit ? showEdit : showAmount)();
  }
});
