// Schermate dell'utente: accesso, importo, categoria, conferma, "le mie spese".
import { state, api, esc, money, time, buzz, toast, monthKey, shiftMonth, monthLabel, dayLabel, todayKey } from './core.js';
import { svg, UI, catIcon } from './icons.js';

const root = () => document.getElementById('root');
const amount = { int: '', dec: null };
let last = null; // ultima spesa inserita (per "Annulla")
let mineMonth = monthKey();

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
      state.user = r.user;
      window.dispatchEvent(new Event('spese:login'));
    } catch (ex) { err.textContent = ex.message; }
  });
}

// ---------- importo ----------
export function showAmount() {
  const u = state.user;
  show('amount', `<section class="scr">
    <div class="top">
      <div class="hello">Ciao ${esc(u.name)}<small id="today">&nbsp;</small></div>
      <div class="pills">
        ${u.role === 'admin' ? `<a class="pill" href="#admin">${svg(UI.chart)}Dashboard</a>` : ''}
        <a class="pill" href="#mie">${svg(UI.list)}Le mie spese</a>
      </div>
    </div>
    <div class="disp"><div class="lbl">Importo</div><div class="amt" id="amt" aria-live="polite">${amtHTML()}</div></div>
    <div class="keys">${['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'del'].map((k) =>
      `<button data-k="${k}" aria-label="${k === 'del' ? 'Cancella' : k}">${k === 'del' ? svg(UI.del) : k}</button>`).join('')}</div>
    <button class="go" id="next" ${cents() ? '' : 'disabled'}>Avanti</button>
  </section>`);
  root().querySelector('.keys').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) key(b.dataset.k); });
  document.getElementById('next').addEventListener('click', () => cents() && showCategory());
  api('/api/expenses/mine').then((r) => {
    const t = r.expenses.filter((x) => x.day === todayKey()).reduce((a, x) => a + x.amount_cents, 0);
    const el = document.getElementById('today'); if (el) el.textContent = `Oggi ${money(t)} · mese ${money(r.total)}`;
  }).catch(() => {});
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
  try { state.categories = (await api('/api/categories')).categories; } catch (e) { if (!state.categories.length) return toast(e.message, true); }
  const cats = state.categories;
  show('category', `<section class="scr">
    <div class="top"><button class="round" id="back" aria-label="Indietro">${svg(UI.back)}</button><span class="catamt">${money(cents())}</span></div>
    <div class="cats ${cats.length > 10 ? 'many' : ''}">${cats.map((c, i) =>
      `<button class="cat" data-i="${i}" style="--c:${esc(c.color)}">${catIcon(c.icon)}<span>${esc(c.name)}</span></button>`).join('')}</div>
  </section>`);
  document.getElementById('back').addEventListener('click', showAmount);
  let busy = false;
  root().querySelector('.cats').addEventListener('click', async (e) => {
    const b = e.target.closest('.cat'); if (!b || busy) return;
    busy = true; buzz();
    const c = cats[+b.dataset.i];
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
    <div class="sub">${esc(e.category.name)} · alle ${time(e.created_at)}</div>
    ${e.note ? `<div class="notetxt">${esc(e.note)}</div>` : ''}
    <button class="go" id="again">Nuova spesa</button>
    <button class="go note" id="note">${svg(UI.note)}${e.note ? 'Modifica nota' : 'Aggiungi nota'}</button>
  </div></section>`);
  document.getElementById('again').addEventListener('click', showAmount);
  document.getElementById('again').focus();
  document.getElementById('note').addEventListener('click', showNote);
}

// ---------- nota ----------
function showNote() {
  const e = last;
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
  document.getElementById('back').addEventListener('click', showDone);
  let busy = false;
  document.getElementById('nf').addEventListener('submit', async (ev) => {
    ev.preventDefault(); if (busy) return; busy = true;
    try {
      const r = await api(`/api/expenses/${e.id}/note`, { method: 'PUT', body: { note: ta.value } });
      e.note = r.note; toast(r.note ? 'Nota salvata' : 'Nota rimossa'); showDone();
    } catch (ex) { busy = false; toast(ex.message, true); }
  });
}

// ---------- le mie spese ----------
export async function showMine() {
  show('mine', `<div class="wrap"><div class="top" style="padding-inline:0">
      <a class="round" href="#nuova" aria-label="Torna all'inserimento">${svg(UI.back)}</a>
      <a class="pill" href="#nuova">${svg(UI.plus)}Nuova spesa</a></div>
    <div class="monthnav">
      <button class="iconbtn" id="pm" aria-label="Mese precedente">${svg(UI.left)}</button>
      <b id="ml">${monthLabel(mineMonth)}</b>
      <button class="iconbtn" id="nm" aria-label="Mese successivo" ${mineMonth >= monthKey() ? 'disabled' : ''}>${svg(UI.right)}</button>
    </div>
    <div id="mlist"><p class="empty">Carico…</p></div>
    <button class="outbtn" id="out">${svg(UI.out)}Esci</button>
  </div>`, 'page');
  document.getElementById('pm').addEventListener('click', () => { mineMonth = shiftMonth(mineMonth, -1); showMine(); });
  document.getElementById('nm').addEventListener('click', () => { mineMonth = shiftMonth(mineMonth, 1); showMine(); });
  document.getElementById('out').addEventListener('click', () => window.dispatchEvent(new Event('spese:dologout')));
  let r;
  try { r = await api(`/api/expenses/mine?month=${mineMonth}`); } catch (e) { return toast(e.message, true); }
  if (view !== 'mine') return;
  const byDay = new Map();
  r.expenses.forEach((x) => { if (!byDay.has(x.day)) byDay.set(x.day, []); byDay.get(x.day).push(x); });
  const recent = (x) => Date.now() - x.created_at < 9.5 * 60e3;
  document.getElementById('mlist').innerHTML = `
    <div class="hero">${money(r.total)}</div>
    <div style="color:var(--muted)">${r.expenses.length} ${r.expenses.length === 1 ? 'spesa' : 'spese'} in ${esc(monthLabel(mineMonth))}</div>
    ${r.expenses.length ? [...byDay].map(([day, xs]) => `
      <div class="dayh"><span>${esc(dayLabel(day))}</span><span>${money(xs.reduce((a, x) => a + x.amount_cents, 0))}</span></div>
      <div class="rows">${xs.map((x) => `<div class="row">
        <div class="dot" style="--c:${esc(x.color)}">${catIcon(x.icon)}</div>
        <div class="t">${esc(x.category)}<small>${time(x.created_at)}${x.note ? ' · ' + esc(x.note) : ''}</small></div>
        ${recent(x) ? `<button class="mini" data-del="${x.id}">Annulla</button>` : ''}
        <div class="v">${money(x.amount_cents)}</div></div>`).join('')}</div>`).join('')
    : '<p class="empty">Nessuna spesa in questo mese.</p>'}`;
  document.getElementById('mlist').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-del]'); if (!b) return;
    try { await api(`/api/expenses/${b.dataset.del}`, { method: 'DELETE' }); toast('Spesa annullata'); showMine(); }
    catch (ex) { toast(ex.message, true); }
  });
}

// Tastiera fisica (utile da computer).
document.addEventListener('keydown', (e) => {
  if (e.target.closest?.('input,select,textarea')) return;
  if (view === 'amount') {
    if (/^\d$/.test(e.key)) key(e.key);
    else if (e.key === ',' || e.key === '.') key(',');
    else if (e.key === 'Backspace') key('del');
    else if (e.key === 'Enter' && cents()) { e.preventDefault(); showCategory(); }
  } else if (view === 'category') {
    const n = +e.key;
    if (n >= 1 && n <= 9) root().querySelector(`.cat[data-i="${n - 1}"]`)?.click();
    else if (e.key === 'Escape' || e.key === 'Backspace') showAmount();
  }
});
