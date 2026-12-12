// Avvio e navigazione (hash): #nuova, #mie, #admin, #admin-progetti, #admin-utenti, #admin-categorie
import { state, api, applyMe } from './core.js';
import { showLogin, showAmount, showMine } from './entry.js';
import { showAdmin } from './admin.js';

function route() {
  if (!state.user) return;
  const h = location.hash.slice(1);
  if (h.startsWith('admin') && state.user.role === 'admin') {
    showAdmin(['admin', 'admin-progetti', 'admin-utenti', 'admin-categorie'].includes(h) ? h : 'admin');
  } else if (h === 'mie') showMine();
  else showAmount();
}

async function boot() {
  try {
    applyMe(await api('/api/me'));
    route();
  } catch {
    let setup = false;
    try { setup = (await api('/api/setup')).needed; } catch { /* offline */ }
    showLogin(setup);
  }
}

window.addEventListener('hashchange', route);
window.addEventListener('spese:login', () => {
  const target = state.user.role === 'admin' ? '#admin' : '#nuova';
  if (location.hash === target) route(); else location.hash = target;
});
window.addEventListener('spese:logout', () => { state.user = null; showLogin(false); });
window.addEventListener('spese:route', route);
window.addEventListener('spese:dologout', async () => {
  try { await api('/api/logout', { method: 'POST', body: {} }); } catch { /* già uscito */ }
  state.user = null; history.replaceState(null, '', location.pathname); showLogin(false);
});
boot();
