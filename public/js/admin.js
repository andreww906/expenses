// Dashboard amministratore: riepiloghi, utenti, categorie.
import { state, api, esc, money, time, toast, ask, genPassword, monthKey, shiftMonth, monthLabel, dayLabel, pad } from './core.js';
import { svg, UI, catIcon } from './icons.js';

const PALETTE = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#0aac23', '#6a4ce2', '#ec4647', '#6b7280'];
const f = { unit: 'month', month: monthKey(), year: new Date().getFullYear(), user: '', category: '' };
let tab = 'admin';

const root = () => document.getElementById('root');
const main = () => document.getElementById('amain');

export function showAdmin(hash) {
  tab = hash;
  const tabs = [['admin', 'Riepilogo'], ['admin-utenti', 'Utenti'], ['admin-categorie', 'Categorie']];
  // l'intestazione resta al suo posto cambiando scheda: si aggiorna solo il contenuto
  if (root().querySelector('.ahead')) {
    root().querySelectorAll('.tabs a').forEach((a) => {
      if (a.getAttribute('href') === '#' + tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    return ({ admin: summary, 'admin-utenti': users, 'admin-categorie': categories })[tab]();
  }
  root().className = 'adm';
  root().innerHTML = `<header class="ahead"><div class="hin">
      <div class="brand">Spese<small>Amministrazione · ${esc(state.user.name)}</small></div>
      <nav class="tabs" aria-label="Sezioni">${tabs.map(([h, l]) => `<a href="#${h}" ${h === tab ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>
      <a class="btn pri" href="#nuova">${svg(UI.plus)}Inserisci spesa</a>
      <button class="btn" id="aout">${svg(UI.out)}Esci</button>
    </div></header><main class="main" id="amain"></main>`;
  document.getElementById('aout').addEventListener('click', () => window.dispatchEvent(new Event('spese:dologout')));
  ({ admin: summary, 'admin-utenti': users, 'admin-categorie': categories })[tab]();
}

// =============== RIEPILOGO ===============
const pq = () => {
  const p = new URLSearchParams(f.unit === 'month' ? { month: f.month } : { year: String(f.year) });
  if (f.user) p.set('user', f.user);
  if (f.category) p.set('category', f.category);
  return p.toString();
};
const MONTHS = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];

async function summary() {
  const m = main();
  let s, us, cs;
  try {
    [s, us, cs] = await Promise.all([api('/api/admin/summary?' + pq()), api('/api/admin/users'), api('/api/admin/categories')]);
  } catch (e) { m.innerHTML = `<p class="empty">${esc(e.message)}</p>`; return; }
  if (tab !== 'admin') return;

  const label = f.unit === 'month' ? monthLabel(f.month) : String(f.year);
  const isCurrent = f.unit === 'month' ? f.month >= monthKey() : f.year >= new Date().getFullYear();
  // serie temporale completa (anche i giorni/mesi senza spese)
  const keys = [];
  if (f.unit === 'month') { const [y, mo] = f.month.split('-').map(Number); const n = new Date(y, mo, 0).getDate(); for (let d = 1; d <= n; d++) keys.push(`${f.month}-${pad(d)}`); }
  else for (let i = 1; i <= 12; i++) keys.push(`${f.year}-${pad(i)}`);
  const tmap = new Map(s.byTime.map((x) => [x.k, x]));
  const maxT = Math.max(1, ...s.byTime.map((x) => x.total));
  // giorni trascorsi nel periodo per la media
  const now = new Date();
  let span = keys.length;
  if (isCurrent) span = f.unit === 'month' ? now.getDate() : now.getMonth() + 1;
  const avg = s.total / Math.max(1, span);
  const delta = s.prevTotal ? (s.total - s.prevTotal) / s.prevTotal : null;
  const maxC = Math.max(1, ...s.byCategory.map((x) => x.total));
  const maxU = Math.max(1, ...s.byUser.map((x) => x.total));
  const top = s.byCategory[0];
  const who = f.user ? us.users.find((u) => String(u.id) === f.user)?.name : '';
  const catName = f.category ? cs.categories.find((c) => String(c.id) === f.category)?.name : '';

  m.innerHTML = `
  <div class="bar">
    <div class="seg" role="group" aria-label="Periodo">
      <button data-unit="month" aria-pressed="${f.unit === 'month'}">Mese</button><button data-unit="year" aria-pressed="${f.unit === 'year'}">Anno</button>
    </div>
    <div class="per"><button class="iconbtn" data-shift="-1" aria-label="Periodo precedente">${svg(UI.left)}</button>
      <b>${esc(label)}</b>
      <button class="iconbtn" data-shift="1" aria-label="Periodo successivo" ${isCurrent ? 'disabled' : ''}>${svg(UI.right)}</button></div>
    <select class="sel" id="fu" aria-label="Utente"><option value="">Tutti gli utenti</option>${us.users.map((u) =>
      `<option value="${u.id}" ${String(u.id) === f.user ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select>
    <select class="sel" id="fc" aria-label="Categoria"><option value="">Tutte le categorie</option>${cs.categories.map((c) =>
      `<option value="${c.id}" ${String(c.id) === f.category ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
    <a class="btn" href="/api/admin/export.csv?${pq()}">${svg(UI.dl)}CSV</a>
  </div>
  <h2>${s.count ? `${money(s.total)} spesi in ${esc(label)}${who ? ' da ' + esc(who) : ''}${catName ? ' · ' + esc(catName) : ''}${!catName && top ? `, soprattutto in ${esc(top.name)}` : ''}` : `Nessuna spesa in ${esc(label)}`}</h2>
  <div class="grid">
    <div class="card kpi c3"><div class="l">Totale</div><div class="n">${money(s.total)}</div>
      <div class="d">${delta === null ? 'nessun dato nel periodo di confronto' : `<span class="${delta > 0 ? 'up' : 'down'}">${delta > 0 ? '+' : ''}${Math.round(delta * 100)}%</span> rispetto a ${money(s.prevTotal)} ${s.partial ? 'nello stesso periodo ' + (f.unit === 'month' ? 'del mese scorso' : 'dell\'anno scorso') : (f.unit === 'month' ? 'del mese prima' : 'dell\'anno prima')}`}</div></div>
    <div class="card kpi c3"><div class="l">Spese inserite</div><div class="n">${s.count}</div><div class="d">${s.count ? 'media ' + money(Math.round(s.total / s.count)) + ' a spesa' : '&nbsp;'}</div></div>
    <div class="card kpi c3"><div class="l">Media ${f.unit === 'month' ? 'al giorno' : 'al mese'}</div><div class="n">${money(Math.round(avg))}</div><div class="d">su ${span} ${f.unit === 'month' ? (span === 1 ? 'giorno' : 'giorni') : (span === 1 ? 'mese' : 'mesi')}</div></div>
    <div class="card kpi c3"><div class="l">Categoria principale</div><div class="n" style="font-size:clamp(22px,2.6vw,30px)">${top ? esc(top.name) : '—'}</div><div class="d">${top ? `${money(top.total)} · ${Math.round(top.total / s.total * 100)}% del totale` : '&nbsp;'}</div></div>

    <div class="card c12"><h3>Spese ${f.unit === 'month' ? 'per giorno' : 'per mese'}</h3>
      <div class="cols" role="list">${keys.map((k) => {
        const x = tmap.get(k); const v = x ? x.total : 0;
        const lab = f.unit === 'month' ? dayLabel(k) : `${MONTHS[+k.slice(5) - 1]} ${f.year}`;
        return `<div class="c ${v ? '' : 'z'}" role="listitem" tabindex="0" aria-label="${esc(lab)}: ${money(v)}"><i style="height:${(v / maxT * 100).toFixed(2)}%"></i><span class="tip">${esc(lab)} · ${money(v)}${x ? ` · ${x.count} spes${x.count === 1 ? 'a' : 'e'}` : ''}</span></div>`;
      }).join('')}</div>
      <div class="axis">${f.unit === 'month' ? `<span>1</span><span>${Math.ceil(keys.length / 2)}</span><span>${keys.length}</span>` : `<span>gen</span><span>giu</span><span>dic</span>`}</div>
    </div>

    <div class="card c7"><h3>Per categoria</h3>${s.byCategory.length ? `<div class="hbars">${s.byCategory.map((c) => `
      <button class="hb ${String(c.id) === f.category ? 'on' : ''}" data-cat="${c.id}" style="--c:${esc(c.color)}" title="Filtra per ${esc(c.name)}">
        <span class="nm">${catIcon(c.icon)}${esc(c.name)}</span><span class="tr"><i style="width:${(c.total / maxC * 100).toFixed(2)}%"></i></span>
        <span class="vl">${money(c.total)}<small>${Math.round(c.total / s.total * 100)}%</small></span></button>`).join('')}</div>` : '<p class="empty">Nessun dato</p>'}</div>
    <div class="card c5"><h3>Per utente</h3>${s.byUser.length ? `<div class="hbars">${s.byUser.map((u) => `
      <button class="hb ${String(u.id) === f.user ? 'on' : ''}" data-user="${u.id}" style="--c:#257de0" title="Filtra per ${esc(u.name)}">
        <span class="nm">${esc(u.name)}</span><span class="tr"><i style="width:${(u.total / maxU * 100).toFixed(2)}%"></i></span>
        <span class="vl">${money(u.total)}<small>${u.count}</small></span></button>`).join('')}</div>` : '<p class="empty">Nessun dato</p>'}</div>

    <div class="card c12"><h3>Elenco spese${s.expenses.length >= 500 ? ' (ultime 500)' : ''}</h3>${s.expenses.length ? `<div class="scroll"><table class="stack">
      <thead><tr><th>Quando</th><th>Utente</th><th>Categoria</th><th class="n">Importo</th><th></th></tr></thead><tbody>
      ${s.expenses.map((x) => `<tr><td>${esc(dayLabel(x.day))}, ${time(x.created_at)}</td><td>${esc(x.user)}</td>
        <td><span class="tag" style="--c:${esc(x.color)}"><i></i>${esc(x.category)}</span>${x.note ? `<div class="tnote">${esc(x.note)}</div>` : ''}</td><td class="n"><b>${money(x.amount_cents)}</b></td>
        <td class="n"><button class="mini" data-del="${x.id}">Elimina</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">Nessuna spesa nel periodo.</p>'}</div>
  </div>`;

  m.querySelectorAll('[data-unit]').forEach((b) => b.addEventListener('click', () => { f.unit = b.dataset.unit; summary(); }));
  m.querySelectorAll('[data-shift]').forEach((b) => b.addEventListener('click', () => {
    if (f.unit === 'month') f.month = shiftMonth(f.month, +b.dataset.shift); else f.year += +b.dataset.shift;
    summary();
  }));
  document.getElementById('fu').addEventListener('change', (e) => { f.user = e.target.value; summary(); });
  document.getElementById('fc').addEventListener('change', (e) => { f.category = e.target.value; summary(); });
  m.querySelectorAll('[data-cat]').forEach((b) => b.addEventListener('click', () => { f.category = f.category === b.dataset.cat ? '' : b.dataset.cat; summary(); }));
  m.querySelectorAll('[data-user]').forEach((b) => b.addEventListener('click', () => { f.user = f.user === b.dataset.user ? '' : b.dataset.user; summary(); }));
  m.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    if (!await ask('Eliminare la spesa?', 'La spesa verrà cancellata definitivamente.', 'Elimina')) return;
    try { await api(`/api/expenses/${b.dataset.del}`, { method: 'DELETE' }); toast('Spesa eliminata'); summary(); }
    catch (e) { toast(e.message, true); }
  }));
}

// =============== UTENTI ===============
async function users() {
  const m = main();
  let r;
  try { r = await api('/api/admin/users'); } catch (e) { m.innerHTML = `<p class="empty">${esc(e.message)}</p>`; return; }
  if (tab !== 'admin-utenti') return;
  const fmtDate = (ms) => ms ? `${dayLabel(new Date(ms).toLocaleDateString('sv-SE'))}, ${time(ms)}` : '—';
  m.innerHTML = `
  <h2>Utenti</h2>
  <div class="grid">
  <div class="card c12"><h3>Nuovo utente</h3>
    <form class="form" id="nu" autocomplete="off">
      <label>Nome<input class="in" id="nun" maxlength="60" required></label>
      <label>Password<span class="pwrow"><input class="in" id="nup" required minlength="4"><button type="button" class="btn" id="gen">Genera</button></span></label>
      <label>Ruolo<select class="in" id="nur"><option value="user">Utente (solo inserimento)</option><option value="admin">Amministratore</option></select></label>
      <button class="btn pri" type="submit" style="height:48px">${svg(UI.plus)}Crea utente</button>
    </form>
    <div class="msg" id="num" role="status"></div>
    <p style="color:var(--muted);margin:4px 0 0;font-size:14px">L'accesso avviene con la sola password, quindi ogni password deve essere diversa. Annotala e comunicala all'utente: dopo non sarà più visibile.</p>
  </div>
  <div class="card c12"><div class="scroll"><table class="stack">
    <thead><tr><th>Nome</th><th>Ruolo</th><th class="n">Spese</th><th>Ultima spesa</th><th></th></tr></thead>
    <tbody>${r.users.map((u) => `<tr data-id="${u.id}">
      <td><b>${esc(u.name)}</b>${u.id === state.user.id ? ' <span class="badge">tu</span>' : ''} ${u.active ? '' : '<span class="badge off">disattivato</span>'}</td>
      <td><span class="badge ${u.role === 'admin' ? 'ad' : ''}">${u.role === 'admin' ? 'Amministratore' : 'Utente'}</span></td>
      <td class="n">${u.expenses}</td><td>${fmtDate(u.last_expense)}</td>
      <td><div class="acts"><button class="btn" data-edit="${u.id}">Modifica</button></div></td></tr>
      <tr class="edrow" data-for="${u.id}" hidden><td colspan="5"><form class="edit form" data-uid="${u.id}" autocomplete="off">
        <label>Nome<input class="in" name="name" value="${esc(u.name)}" maxlength="60"></label>
        <label>Nuova password<span class="pwrow"><input class="in" name="password" placeholder="lascia vuoto per non cambiarla"><button type="button" class="btn" data-gen>Genera</button></span></label>
        <label>Ruolo<select class="in" name="role"><option value="user" ${u.role === 'user' ? 'selected' : ''}>Utente</option><option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Amministratore</option></select></label>
        <div class="acts" style="justify-content:flex-start">
          <button class="btn pri" type="submit">Salva</button>
          <button class="btn" type="button" data-toggle="${u.active ? 0 : 1}">${u.active ? 'Disattiva' : 'Riattiva'}</button>
          ${u.expenses === 0 && u.id !== state.user.id ? '<button class="btn warn" type="button" data-remove>Elimina</button>' : ''}
        </div></form></td></tr>`).join('')}</tbody></table></div></div></div>`;

  document.getElementById('gen').addEventListener('click', () => { document.getElementById('nup').value = genPassword(); });
  document.getElementById('nu').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('num');
    const name = document.getElementById('nun').value, password = document.getElementById('nup').value;
    try {
      await api('/api/admin/users', { method: 'POST', body: { name, password, role: document.getElementById('nur').value } });
      await users();
      const mm = document.getElementById('num'); mm.className = 'msg s';
      mm.textContent = `Creato ${name}. Password: ${password}`;
    } catch (ex) { msg.className = 'msg e'; msg.textContent = ex.message; }
  });
  m.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => {
    const row = m.querySelector(`.edrow[data-for="${b.dataset.edit}"]`); row.hidden = !row.hidden;
  }));
  m.querySelectorAll('[data-gen]').forEach((b) => b.addEventListener('click', () => { b.previousElementSibling.value = genPassword(); }));
  m.querySelectorAll('form.edit').forEach((fm) => {
    const id = fm.dataset.uid;
    const done = async (txt) => { toast(txt); await users(); };
    fm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = { name: fm.elements.name.value, role: fm.elements.role.value };
      if (fm.elements.password.value) body.password = fm.elements.password.value;
      try { await api(`/api/admin/users/${id}`, { method: 'PATCH', body }); await done(body.password ? `Salvato. Nuova password: ${body.password}` : 'Salvato'); }
      catch (ex) { toast(ex.message, true); }
    });
    fm.querySelector('[data-toggle]').addEventListener('click', async (e) => {
      const active = e.target.dataset.toggle === '1';
      if (!active && !await ask('Disattivare l\'utente?', 'Non potrà più entrare. Le sue spese restano nei riepiloghi.', 'Disattiva')) return;
      try { await api(`/api/admin/users/${id}`, { method: 'PATCH', body: { active } }); await done(active ? 'Utente riattivato' : 'Utente disattivato'); }
      catch (ex) { toast(ex.message, true); }
    });
    fm.querySelector('[data-remove]')?.addEventListener('click', async () => {
      if (!await ask('Eliminare l\'utente?', 'L\'utente verrà cancellato definitivamente.', 'Elimina')) return;
      try { await api(`/api/admin/users/${id}`, { method: 'DELETE' }); await done('Utente eliminato'); }
      catch (ex) { toast(ex.message, true); }
    });
  });
}

// =============== CATEGORIE ===============
async function categories() {
  const m = main();
  let r;
  try { r = await api('/api/admin/categories'); } catch (e) { m.innerHTML = `<p class="empty">${esc(e.message)}</p>`; return; }
  if (tab !== 'admin-categorie') return;
  const cats = r.categories;
  const active = cats.filter((c) => c.active);
  const draft = { name: '', color: PALETTE[active.length % PALETTE.length], icon: 'dots' };

  const editor = (c, id) => `
    <div class="swatches" role="group" aria-label="Colore">${PALETTE.map((p) =>
      `<button type="button" style="--c:${p}" data-color="${p}" aria-label="Colore ${p}" aria-pressed="${p === c.color}"></button>`).join('')}
      <input type="color" value="${esc(c.color)}" aria-label="Altro colore" data-custom></div>
    <div class="iconpick" role="group" aria-label="Icona">${r.icons.map((i) =>
      `<button type="button" data-icon="${i}" aria-label="Icona ${i}" aria-pressed="${i === c.icon}">${catIcon(i)}</button>`).join('')}</div>`;

  m.innerHTML = `
  <h2>Categorie</h2>
  <div class="grid">
  <div class="card c12"><h3>Nuova categoria</h3>
    <form id="nc" autocomplete="off" style="display:grid;gap:12px">
      <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
        <div class="preview" id="ncp" style="--c:${draft.color}">${catIcon(draft.icon)}<span>Nuova</span></div>
        <input class="in" id="ncn" placeholder="Nome categoria" maxlength="30" required style="flex:1;min-width:180px">
        <button class="btn pri" type="submit" style="height:48px">${svg(UI.plus)}Aggiungi</button>
      </div>
      ${editor(draft)}
    </form></div>
  <div class="card c12"><h3>Nell'ordine in cui appaiono all'utente</h3>
    ${cats.map((c, i) => `<div class="catrow ${c.active ? '' : 'off'}" data-id="${c.id}">
      <div class="ord">${c.active ? `<button data-mv="-1" aria-label="Sposta su" ${i === 0 ? 'disabled' : ''}>${svg(UI.up)}</button>
        <button data-mv="1" aria-label="Sposta giù" ${i === active.length - 1 ? 'disabled' : ''}>${svg(UI.down)}</button>` : ''}</div>
      <div class="preview" style="--c:${esc(c.color)}">${catIcon(c.icon)}<span>${esc(c.name)}</span></div>
      <div><b>${esc(c.name)}</b>${c.active ? '' : ' <span class="badge off">nascosta</span>'}<div style="color:var(--muted);font-size:14px">${c.expenses} spese</div></div>
      <div class="acts"><button class="btn" data-ed>Modifica</button>
        <button class="btn" data-hide="${c.active ? 0 : 1}">${c.active ? 'Nascondi' : 'Mostra'}</button>
        ${c.expenses === 0 ? '<button class="btn warn" data-rm>Elimina</button>' : ''}</div>
      <form class="edit" data-cid="${c.id}" hidden style="grid-column:1/-1;display:grid;gap:12px" autocomplete="off">
        <div style="display:flex;gap:12px;flex-wrap:wrap"><input class="in" name="name" value="${esc(c.name)}" maxlength="30" style="flex:1;min-width:180px">
        <button class="btn pri" type="submit" style="height:48px">Salva</button></div>
        ${editor(c)}
      </form></div>`).join('')}
  </div></div>`;

  // selettori colore/icona (nuova categoria e modifica)
  const wire = (scope, model, preview) => {
    const paint = () => {
      scope.querySelectorAll('[data-color]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.color === model.color));
      scope.querySelectorAll('[data-icon]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.icon === model.icon));
      if (preview) { preview.style.setProperty('--c', model.color); preview.firstElementChild.outerHTML = catIcon(model.icon); }
    };
    scope.addEventListener('click', (e) => {
      const c = e.target.closest('[data-color]'); const i = e.target.closest('[data-icon]');
      if (c) model.color = c.dataset.color; else if (i) model.icon = i.dataset.icon; else return;
      paint();
    });
    scope.querySelector('[data-custom]').addEventListener('input', (e) => { model.color = e.target.value; paint(); });
  };
  const nc = document.getElementById('nc');
  wire(nc, draft, document.getElementById('ncp'));
  document.getElementById('ncn').addEventListener('input', (e) => { document.querySelector('#ncp span').textContent = e.target.value || 'Nuova'; });
  nc.addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api('/api/admin/categories', { method: 'POST', body: { ...draft, name: document.getElementById('ncn').value } }); toast('Categoria aggiunta'); categories(); }
    catch (ex) { toast(ex.message, true); }
  });

  m.querySelectorAll('.catrow').forEach((row) => {
    const id = +row.dataset.id; const c = cats.find((x) => x.id === id);
    const fm = row.querySelector('form.edit');
    const model = { color: c.color, icon: c.icon };
    wire(fm, model, row.querySelector('.preview'));
    row.querySelector('[data-ed]').addEventListener('click', () => { fm.hidden = !fm.hidden; });
    fm.addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await api(`/api/admin/categories/${id}`, { method: 'PATCH', body: { name: fm.elements.name.value, ...model } }); toast('Salvato'); categories(); }
      catch (ex) { toast(ex.message, true); }
    });
    row.querySelector('[data-hide]').addEventListener('click', async (e) => {
      const show = e.target.dataset.hide === '1';
      try { await api(`/api/admin/categories/${id}`, { method: 'PATCH', body: { active: show } }); toast(show ? 'Categoria visibile' : 'Categoria nascosta agli utenti'); categories(); }
      catch (ex) { toast(ex.message, true); }
    });
    row.querySelector('[data-rm]')?.addEventListener('click', async () => {
      if (!await ask('Eliminare la categoria?', `"${c.name}" verrà cancellata.`, 'Elimina')) return;
      try { await api(`/api/admin/categories/${id}`, { method: 'DELETE' }); toast('Categoria eliminata'); categories(); }
      catch (ex) { toast(ex.message, true); }
    });
    row.querySelectorAll('[data-mv]').forEach((b) => b.addEventListener('click', async () => {
      const ids = active.map((x) => x.id); const i = ids.indexOf(id); const j = i + +b.dataset.mv;
      [ids[i], ids[j]] = [ids[j], ids[i]];
      try { await api('/api/admin/categories/order', { method: 'POST', body: { ids } }); categories(); }
      catch (ex) { toast(ex.message, true); }
    }));
  });
}
