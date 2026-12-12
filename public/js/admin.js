// Dashboard amministratore: riepiloghi, progetti, utenti, categorie.
import { state, api, applyMe, esc, money, time, toast, ask, genPassword, monthKey, shiftMonth, monthLabel, dayLabel, pad } from './core.js';
import { svg, UI, catIcon } from './icons.js';

const PALETTE = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#0aac23', '#6a4ce2', '#ec4647', '#6b7280'];
const f = { unit: 'month', month: monthKey(), year: new Date().getFullYear(), project: '', user: '', category: '' };
let catProject = null; // progetto scelto nella scheda Categorie
let tab = 'admin';

const root = () => document.getElementById('root');
const main = () => document.getElementById('amain');

export function showAdmin(hash) {
  tab = hash;
  const tabs = [['admin', 'Riepilogo'], ['admin-progetti', 'Progetti'], ['admin-utenti', 'Utenti'], ['admin-categorie', 'Categorie']];
  // l'intestazione resta al suo posto cambiando scheda: si aggiorna solo il contenuto
  if (root().querySelector('.ahead')) {
    root().querySelectorAll('.tabs a').forEach((a) => {
      if (a.getAttribute('href') === '#' + tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    return VIEWS[tab]();
  }
  root().className = 'adm';
  root().innerHTML = `<header class="ahead"><div class="hin">
      <div class="brand">Spese<small>Amministrazione · ${esc(state.user.name)}</small></div>
      <nav class="tabs" aria-label="Sezioni">${tabs.map(([h, l]) => `<a href="#${h}" ${h === tab ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>
      <a class="btn pri" href="#nuova">${svg(UI.plus)}Inserisci spesa</a>
      <button class="btn" id="aout">${svg(UI.out)}Esci</button>
    </div></header><main class="main" id="amain"></main>`;
  document.getElementById('aout').addEventListener('click', () => window.dispatchEvent(new Event('spese:dologout')));
  VIEWS[tab]();
}

// =============== RIEPILOGO ===============
const pq = () => {
  const p = new URLSearchParams(f.unit === 'month' ? { month: f.month } : { year: String(f.year) });
  if (f.project) p.set('project', f.project);
  if (f.user) p.set('user', f.user);
  if (f.category) p.set('category', f.category);
  return p.toString();
};
const MONTHS = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];

async function summary() {
  const m = main();
  let s, us, cs, ps;
  try {
    [s, us, cs, ps] = await Promise.all([api('/api/admin/summary?' + pq()), api('/api/admin/users'),
      f.project ? api(`/api/admin/categories?project=${f.project}`) : { categories: [] }, api('/api/admin/projects')]);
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
  const catName = f.category ? (cs.categories.find((c) => String(c.id) === f.category) || s.byCategory.find((c) => String(c.id) === f.category))?.name : '';
  const projName = f.project ? ps.projects.find((p) => String(p.id) === f.project)?.name : '';
  const manyProj = !f.project && ps.projects.length > 1; // mostra il progetto accanto alle categorie
  const maxP = Math.max(1, ...s.byProject.map((x) => x.total));

  m.innerHTML = `
  <div class="bar">
    <div class="seg" role="group" aria-label="Periodo">
      <button data-unit="month" aria-pressed="${f.unit === 'month'}">Mese</button><button data-unit="year" aria-pressed="${f.unit === 'year'}">Anno</button>
    </div>
    <div class="per"><button class="iconbtn" data-shift="-1" aria-label="Periodo precedente">${svg(UI.left)}</button>
      <b>${esc(label)}</b>
      <button class="iconbtn" data-shift="1" aria-label="Periodo successivo" ${isCurrent ? 'disabled' : ''}>${svg(UI.right)}</button></div>
    <select class="sel" id="fp" aria-label="Progetto"><option value="">Tutti i progetti</option>${ps.projects.map((p) =>
      `<option value="${p.id}" ${String(p.id) === f.project ? 'selected' : ''}>${esc(p.name)}${p.active ? '' : ' (archiviato)'}</option>`).join('')}</select>
    <select class="sel" id="fu" aria-label="Utente"><option value="">Tutti gli utenti</option>${us.users.map((u) =>
      `<option value="${u.id}" ${String(u.id) === f.user ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select>
    ${f.project ? `<select class="sel" id="fc" aria-label="Categoria"><option value="">Tutte le categorie</option>${cs.categories.map((c) =>
      `<option value="${c.id}" ${String(c.id) === f.category ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>` : ''}
    <a class="btn" href="/api/admin/export.csv?${pq()}">${svg(UI.dl)}CSV</a>
  </div>
  <h2>${s.count ? `${money(s.total)} spesi in ${esc(label)}${projName ? ' · ' + esc(projName) : ''}${who ? ' da ' + esc(who) : ''}${catName ? ' · ' + esc(catName) : ''}${!catName && top ? `, soprattutto in ${esc(top.name)}` : ''}` : `Nessuna spesa in ${esc(label)}`}</h2>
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

    ${manyProj && s.byProject.length ? `<div class="card c12"><h3>Per progetto</h3><div class="hbars">${s.byProject.map((p) => `
      <button class="hb" data-proj="${p.id}" style="--c:#0aac23" title="Mostra solo ${esc(p.name)}">
        <span class="nm">${svg(UI.folder)}${esc(p.name)}</span><span class="tr"><i style="width:${(p.total / maxP * 100).toFixed(2)}%"></i></span>
        <span class="vl">${money(p.total)}<small>${Math.round(p.total / s.total * 100)}%</small></span></button>`).join('')}</div></div>` : ''}
    <div class="card c7"><h3>Per categoria</h3>${s.byCategory.length ? `<div class="hbars">${s.byCategory.map((c) => `
      <button class="hb ${String(c.id) === f.category ? 'on' : ''}" data-cat="${c.id}" data-catp="${c.project_id}" style="--c:${esc(c.color)}" title="Filtra per ${esc(c.name)}">
        <span class="nm">${catIcon(c.icon)}${esc(c.name)}${manyProj ? `<small class="pj">${esc(c.project || '')}</small>` : ''}</span><span class="tr"><i style="width:${(c.total / maxC * 100).toFixed(2)}%"></i></span>
        <span class="vl">${money(c.total)}<small>${Math.round(c.total / s.total * 100)}%</small></span></button>`).join('')}</div>` : '<p class="empty">Nessun dato</p>'}</div>
    <div class="card c5"><h3>Per utente</h3>${s.byUser.length ? `<div class="hbars">${s.byUser.map((u) => `
      <button class="hb ${String(u.id) === f.user ? 'on' : ''}" data-user="${u.id}" style="--c:#257de0" title="Filtra per ${esc(u.name)}">
        <span class="nm">${esc(u.name)}</span><span class="tr"><i style="width:${(u.total / maxU * 100).toFixed(2)}%"></i></span>
        <span class="vl">${money(u.total)}<small>${u.count}</small></span></button>`).join('')}</div>` : '<p class="empty">Nessun dato</p>'}</div>

    <div class="card c12"><h3>Elenco spese${s.expenses.length >= 500 ? ' (ultime 500)' : ''}</h3>${s.expenses.length ? `<div class="scroll"><table class="stack">
      <thead><tr><th>Quando</th><th>Utente</th>${manyProj ? '<th>Progetto</th>' : ''}<th>Categoria</th><th class="n">Importo</th><th></th></tr></thead><tbody>
      ${s.expenses.map((x) => `<tr><td>${esc(dayLabel(x.day))}, ${time(x.created_at)}</td><td>${esc(x.user)}</td>${manyProj ? `<td>${esc(x.project || '')}</td>` : ''}
        <td><span class="tag" style="--c:${esc(x.color)}"><i></i>${esc(x.category)}</span>${x.note ? `<div class="tnote">${esc(x.note)}</div>` : ''}</td><td class="n"><b>${money(x.amount_cents)}</b></td>
        <td class="n"><button class="mini" data-del="${x.id}">Elimina</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">Nessuna spesa nel periodo.</p>'}</div>
  </div>`;

  m.querySelectorAll('[data-unit]').forEach((b) => b.addEventListener('click', () => { f.unit = b.dataset.unit; summary(); }));
  m.querySelectorAll('[data-shift]').forEach((b) => b.addEventListener('click', () => {
    if (f.unit === 'month') f.month = shiftMonth(f.month, +b.dataset.shift); else f.year += +b.dataset.shift;
    summary();
  }));
  document.getElementById('fu').addEventListener('change', (e) => { f.user = e.target.value; summary(); });
  document.getElementById('fp').addEventListener('change', (e) => { f.project = e.target.value; f.category = ''; summary(); });
  document.getElementById('fc')?.addEventListener('change', (e) => { f.category = e.target.value; summary(); });
  m.querySelectorAll('[data-proj]').forEach((b) => b.addEventListener('click', () => { f.project = b.dataset.proj; f.category = ''; summary(); }));
  m.querySelectorAll('[data-cat]').forEach((b) => b.addEventListener('click', () => {
    if (f.category === b.dataset.cat) f.category = '';
    else { f.category = b.dataset.cat; f.project = b.dataset.catp; } // una categoria appartiene a un solo progetto
    summary();
  }));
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
  let r, ps;
  try { [r, ps] = await Promise.all([api('/api/admin/users'), api('/api/admin/projects')]); } catch (e) { m.innerHTML = `<p class="empty">${esc(e.message)}</p>`; return; }
  if (tab !== 'admin-utenti') return;
  const projs = ps.projects.filter((p) => p.active);
  const pname = new Map(ps.projects.map((p) => [p.id, p.name]));
  const fmtDate = (ms) => ms ? `${dayLabel(new Date(ms).toLocaleDateString('sv-SE'))}, ${time(ms)}` : '—';
  m.innerHTML = `
  <h2>Utenti</h2>
  <div class="grid">
  <div class="card c12"><h3>Nuovo utente</h3>
    <form class="form" id="nu" autocomplete="off">
      <label>Nome<input class="in" id="nun" maxlength="60" required></label>
      <label>Password<span class="pwrow"><input class="in" id="nup" required minlength="4"><button type="button" class="btn" id="gen">Genera</button></span></label>
      <label>Ruolo<select class="in" id="nur"><option value="user">Utente (solo inserimento)</option><option value="admin">Amministratore</option></select></label>
      ${projChecks(projs, projs.length === 1 ? [projs[0].id] : [], 'nupj')}
      <button class="btn pri" type="submit" style="height:48px">${svg(UI.plus)}Crea utente</button>
    </form>
    <div class="msg" id="num" role="status"></div>
    <p style="color:var(--muted);margin:4px 0 0;font-size:14px">L'accesso avviene con la sola password, quindi ogni password deve essere diversa. Annotala e comunicala all'utente: dopo non sarà più visibile.</p>
  </div>
  <div class="card c12"><div class="scroll"><table class="stack">
    <thead><tr><th>Nome</th><th>Ruolo</th><th>Progetti</th><th class="n">Spese</th><th>Ultima spesa</th><th></th></tr></thead>
    <tbody>${r.users.map((u) => `<tr data-id="${u.id}">
      <td><b>${esc(u.name)}</b>${u.id === state.user.id ? ' <span class="badge">tu</span>' : ''} ${u.active ? '' : '<span class="badge off">disattivato</span>'}</td>
      <td><span class="badge ${u.role === 'admin' ? 'ad' : ''}">${u.role === 'admin' ? 'Amministratore' : 'Utente'}</span></td>
      <td>${u.role === 'admin' ? '<span class="muted">tutti</span>' : (u.project_ids.length ? u.project_ids.map((id) => `<span class="badge">${esc(pname.get(id) || '')}</span>`).join(' ') : '<span class="badge off">nessuno</span>')}</td>
      <td class="n">${u.expenses}</td><td>${fmtDate(u.last_expense)}</td>
      <td><div class="acts"><button class="btn" data-edit="${u.id}">Modifica</button></div></td></tr>
      <tr class="edrow" data-for="${u.id}" hidden><td colspan="6"><form class="edit form" data-uid="${u.id}" autocomplete="off">
        <label>Nome<input class="in" name="name" value="${esc(u.name)}" maxlength="60"></label>
        <label>Nuova password<span class="pwrow"><input class="in" name="password" placeholder="lascia vuoto per non cambiarla"><button type="button" class="btn" data-gen>Genera</button></span></label>
        <label>Ruolo<select class="in" name="role"><option value="user" ${u.role === 'user' ? 'selected' : ''}>Utente</option><option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Amministratore</option></select></label>
        ${projChecks(projs, u.project_ids)}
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
      await api('/api/admin/users', { method: 'POST', body: { name, password, role: document.getElementById('nur').value, project_ids: checked(document.getElementById('nu')) } });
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
      const body = { name: fm.elements.name.value, role: fm.elements.role.value, project_ids: checked(fm) };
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
  let r, ps;
  try {
    ps = await api('/api/admin/projects');
    r = await api('/api/admin/categories' + (catProject ? `?project=${catProject}` : ''));
  } catch (e) { m.innerHTML = `<p class="empty">${esc(e.message)}</p>`; return; }
  if (tab !== 'admin-categorie') return;
  if (!r.project) { m.innerHTML = '<h2>Categorie</h2><p class="empty">Crea prima un progetto.</p>'; return; }
  catProject = r.project.id;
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
  <div class="bar"><h2 style="margin:0">Categorie del progetto</h2>
    <select class="sel" id="cproj" aria-label="Progetto">${ps.projects.map((p) =>
      `<option value="${p.id}" ${p.id === catProject ? 'selected' : ''}>${esc(p.name)}${p.active ? '' : ' (archiviato)'}</option>`).join('')}</select></div>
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
  document.getElementById('cproj').addEventListener('change', (e) => { catProject = +e.target.value; categories(); });
  const nc = document.getElementById('nc');
  wire(nc, draft, document.getElementById('ncp'));
  document.getElementById('ncn').addEventListener('input', (e) => { document.querySelector('#ncp span').textContent = e.target.value || 'Nuova'; });
  nc.addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api('/api/admin/categories', { method: 'POST', body: { ...draft, name: document.getElementById('ncn').value, project_id: catProject } }); toast('Categoria aggiunta'); categories(); }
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

// =============== PROGETTI ===============
// caselle per scegliere progetti (scheda utente) o utenti (scheda progetto)
function projChecks(projs, selected, id = '') {
  if (!projs.length) return '';
  return `<fieldset class="checks" ${id ? `id="${id}"` : ''}><legend>Progetti</legend>${projs.map((p) =>
    `<label class="chk"><input type="checkbox" value="${p.id}" ${selected.includes(p.id) ? 'checked' : ''}>${esc(p.name)}</label>`).join('')}</fieldset>`;
}
function userChecks(us, selected) {
  const list = us.filter((u) => u.role !== 'admin' && u.active);
  return `<fieldset class="checks"><legend>Utenti assegnati</legend>${list.length ? list.map((u) =>
    `<label class="chk"><input type="checkbox" value="${u.id}" ${selected.includes(u.id) ? 'checked' : ''}>${esc(u.name)}</label>`).join('')
    : '<span class="muted">Nessun utente: creali nella scheda Utenti.</span>'}
    <span class="muted" style="width:100%">Gli amministratori vedono sempre tutti i progetti.</span></fieldset>`;
}
const checked = (scope) => [...scope.querySelectorAll('.checks input:checked')].map((i) => +i.value);

async function projects() {
  const m = main();
  let ps, us;
  try { [ps, us] = await Promise.all([api('/api/admin/projects'), api('/api/admin/users')]); } catch (e) { m.innerHTML = `<p class="empty">${esc(e.message)}</p>`; return; }
  if (tab !== 'admin-progetti') return;
  const uname = new Map(us.users.map((u) => [u.id, u.name]));
  m.innerHTML = `
  <h2>Progetti</h2>
  <div class="grid">
  <div class="card c12"><h3>Nuovo progetto</h3>
    <form id="np" autocomplete="off" style="display:grid;gap:12px">
      <div class="form">
        <label>Nome<input class="in" id="npn" maxlength="40" required placeholder="Es. Casa, Viaggio Spagna, Lavoro"></label>
        <label>Categorie iniziali<select class="in" id="npc"><option value="">Categorie predefinite</option>${ps.projects.map((p) =>
          `<option value="${p.id}">Copia da ${esc(p.name)}</option>`).join('')}</select></label>
      </div>
      ${userChecks(us.users, [])}
      <div><button class="btn pri" type="submit" style="height:48px">${svg(UI.plus)}Crea progetto</button></div>
    </form></div>
  ${ps.projects.map((p) => `<div class="card c12 prow ${p.active ? '' : 'off'}" data-id="${p.id}">
    <div class="phead">
      <div><h3 style="margin:0">${svg(UI.folder, 'pic')}${esc(p.name)} ${p.active ? '' : '<span class="badge off">archiviato</span>'}</h3>
        <div class="muted">${p.expenses} spese · ${money(p.total)} · ${p.categories} categorie</div>
        <div class="members">${p.user_ids.length ? p.user_ids.map((id) => `<span class="badge">${esc(uname.get(id) || '')}</span>`).join(' ') : '<span class="muted">Nessun utente assegnato</span>'}</div></div>
      <div class="acts">
        <button class="btn" data-ed>Modifica</button>
        <a class="btn" href="#admin-categorie" data-cats>Categorie</a>
        <button class="btn" data-arch="${p.active ? 0 : 1}">${p.active ? 'Archivia' : 'Riattiva'}</button>
        ${p.expenses === 0 ? '<button class="btn warn" data-rm>Elimina</button>' : ''}
      </div>
    </div>
    <form class="edit" hidden autocomplete="off" style="display:grid;gap:12px">
      <label class="lab">Nome<input class="in" name="name" value="${esc(p.name)}" maxlength="40"></label>
      ${userChecks(us.users, p.user_ids)}
      <div><button class="btn pri" type="submit">Salva</button></div>
    </form>
  </div>`).join('')}
  </div>`;

  document.getElementById('np').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fm = e.target;
    try {
      await api('/api/admin/projects', { method: 'POST', body: { name: document.getElementById('npn').value,
        copy_from: document.getElementById('npc').value ? +document.getElementById('npc').value : null, user_ids: checked(fm) } });
      toast('Progetto creato'); await refreshMe(); projects();
    } catch (ex) { toast(ex.message, true); }
  });
  m.querySelectorAll('.prow').forEach((row) => {
    const id = +row.dataset.id; const p = ps.projects.find((x) => x.id === id);
    const fm = row.querySelector('form.edit');
    row.querySelector('[data-ed]').addEventListener('click', () => { fm.hidden = !fm.hidden; });
    row.querySelector('[data-cats]').addEventListener('click', () => { catProject = id; });
    fm.addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await api(`/api/admin/projects/${id}`, { method: 'PATCH', body: { name: fm.elements.name.value, user_ids: checked(fm) } }); toast('Salvato'); await refreshMe(); projects(); }
      catch (ex) { toast(ex.message, true); }
    });
    row.querySelector('[data-arch]').addEventListener('click', async (e) => {
      const active = e.target.dataset.arch === '1';
      if (!active && !await ask('Archiviare il progetto?', `"${p.name}" sparirà dall'inserimento spese. Le spese restano nei riepiloghi e potrai riattivarlo.`, 'Archivia')) return;
      try { await api(`/api/admin/projects/${id}`, { method: 'PATCH', body: { active } }); toast(active ? 'Progetto riattivato' : 'Progetto archiviato'); await refreshMe(); projects(); }
      catch (ex) { toast(ex.message, true); }
    });
    row.querySelector('[data-rm]')?.addEventListener('click', async () => {
      if (!await ask('Eliminare il progetto?', `"${p.name}" e le sue categorie verranno cancellati.`, 'Elimina')) return;
      try { await api(`/api/admin/projects/${id}`, { method: 'DELETE' }); toast('Progetto eliminato'); if (catProject === id) catProject = null; await refreshMe(); projects(); }
      catch (ex) { toast(ex.message, true); }
    });
  });
}
// i progetti dell'amministratore cambiano: aggiorna quelli usati per inserire le spese
async function refreshMe() { try { applyMe(await api('/api/me')); } catch { /* ignora */ } }

const VIEWS = { admin: summary, 'admin-progetti': projects, 'admin-utenti': users, 'admin-categorie': categories };
