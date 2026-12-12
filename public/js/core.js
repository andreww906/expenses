// Funzioni comuni: chiamate API, formattazione, avvisi.
export const state = { user: null, projects: [], projectId: null, categories: [] };
// dati di /api/me (anche dopo login, setup e cambio progetto)
export function applyMe(r) {
  state.user = r.user; state.projects = r.projects || []; state.projectId = r.project_id;
}
export const currentProject = () => state.projects.find((p) => p.id === state.projectId) || null;

export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method, credentials: 'same-origin',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try { data = await res.json(); } catch { /* risposta vuota */ }
  if (!res.ok) {
    const err = new Error(data.error || `Errore ${res.status}`);
    err.status = res.status;
    if (res.status === 401 && path !== '/api/login') window.dispatchEvent(new Event('spese:logout'));
    throw err;
  }
  return data;
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const eur = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const money = (c) => '€ ' + eur.format((c || 0) / 100);
export const time = (ms) => new Date(ms).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
export const pad = (n) => String(n).padStart(2, '0');
export const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const monthKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
export const shiftMonth = (key, n) => { const [y, m] = key.split('-').map(Number); return monthKey(new Date(y, m - 1 + n, 1)); };
export const monthLabel = (key) => { const [y, m] = key.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' }); };
export const dayLabel = (key) => {
  if (key === todayKey()) return 'Oggi';
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const yest = new Date(); yest.setDate(yest.getDate() - 1);
  if (dt.toDateString() === yest.toDateString()) return 'Ieri';
  return dt.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
};
export const buzz = () => { try { navigator.vibrate?.(8); } catch { /* non supportato */ } };

let toastTimer;
export function toast(text, isErr = false) {
  let t = document.querySelector('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.textContent = text; t.classList.toggle('e', isErr); t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 3200);
}

// Finestra di conferma (sostituisce confirm()).
export function ask(title, text, okLabel = 'Conferma', danger = true) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.innerHTML = `<h3>${esc(title)}</h3><p>${esc(text)}</p><div class="acts">
      <button class="btn" value="no">Annulla</button><button class="btn ${danger ? 'red' : 'pri'}" value="ok">${esc(okLabel)}</button></div>`;
    document.body.append(d);
    d.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) d.close(b.value); });
    d.addEventListener('close', () => { resolve(d.returnValue === 'ok'); d.remove(); });
    d.showModal();
  });
}

// Password leggibili e facili da dettare, es. "mela-vento-48".
const WORDS = ['mela', 'pera', 'luna', 'sole', 'mare', 'vento', 'neve', 'fiume', 'monte', 'bosco', 'prato', 'rosa', 'lupo', 'gatto', 'volpe', 'orso',
  'tigre', 'pane', 'sale', 'miele', 'zucca', 'fico', 'kiwi', 'lime', 'nube', 'onda', 'stella', 'faro', 'ponte', 'torre', 'vela', 'remo', 'piuma', 'perla',
  'corallo', 'cedro', 'olivo', 'quercia', 'salice', 'menta', 'basilico', 'limone', 'arancia', 'cielo', 'sabbia', 'roccia', 'ghiaccio', 'tuono'];
export function genPassword() {
  const r = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
  return `${WORDS[r(WORDS.length)]}-${WORDS[r(WORDS.length)]}-${10 + r(90)}`;
}
