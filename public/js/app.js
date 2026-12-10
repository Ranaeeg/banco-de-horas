/* Inicialização, sessão, roteamento por hash (#/rota?param=valor) e casca da aplicação. */
import { C, MSG } from '/shared/constants.js';
import { ApiError, UNAUTHORIZED_EVENT, api } from './api.js';
import * as ui from './ui/ui.js';
import * as adjustments from './views/adjustments.js';
import * as dashboard from './views/dashboard.js';
import * as holidays from './views/holidays.js';
import * as login from './views/login.js';
import * as profile from './views/profile.js';
import * as records from './views/records.js';
import * as reports from './views/reports.js';
import * as users from './views/users.js';

const ROUTES = Object.freeze({
  dashboard: { view: dashboard, label: 'Início', admin: false },
  ponto: { view: records, label: 'Ponto', admin: false },
  relatorios: { view: reports, label: 'Relatórios', admin: false },
  ajustes: { view: adjustments, label: 'Ajustes', admin: false },
  feriados: { view: holidays, label: 'Feriados', admin: false },
  usuarios: { view: users, label: 'Usuários', admin: true },
  perfil: { view: profile, label: 'Perfil', admin: false },
});
const DEFAULT_ROUTE = 'dashboard';
const PRESENCE_URL = '/api/presenca';
const PRESENCE_INTERVAL_MS = 30_000;

let presenceTimer;

async function sendPresence() {
  try {
    await fetch(PRESENCE_URL, { method: 'POST', keepalive: true });
  } catch {
    // A próxima tentativa ocorre no próximo intervalo.
  }
}

window.addEventListener('pageshow', () => {
  void sendPresence();
  presenceTimer = window.setInterval(sendPresence, PRESENCE_INTERVAL_MS);
});
window.addEventListener('pagehide', () => {
  window.clearInterval(presenceTimer);
  navigator.sendBeacon(PRESENCE_URL);
});

const state = { me: null, needsSetup: false };
let cleanups = [];

const isAdmin = (user) => Boolean(user) && user.access === C.ACCESS.ADMIN;

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, query = ''] = raw.split('?');
  return { name: path || DEFAULT_ROUTE, params: Object.fromEntries(new URLSearchParams(query)) };
}

function navigate(name) {
  if (location.hash === `#/${name}`) return render();
  location.hash = `#/${name}`;
  return undefined;
}

function renderNav(me, active) {
  const nav = document.getElementById('main-nav');
  const header = document.getElementById('app-header');
  header.hidden = !me;
  if (!me) return;
  nav.innerHTML = Object.entries(ROUTES)
    .filter(([, r]) => !r.admin || isAdmin(me))
    .map(([name, r]) => `<a href="#/${name}" ${name === active ? 'aria-current="page"' : ''}>${ui.esc(r.label)}</a>`)
    .join('');
  document.getElementById('current-user').textContent = me.name;
}

/** Descobre se há sessão válida (cookie httpOnly) ou se o sistema ainda precisa da configuração inicial. */
async function resolveSession() {
  try {
    state.me = (await api.me()).user;
    state.needsSetup = false;
  } catch (err) {
    if (!(err instanceof ApiError) || err.status !== 401) throw err;
    state.me = null;
    state.needsSetup = (await api.setupStatus()).needsSetup;
  }
}

const ctx = () => ({
  me: state.me,
  needsSetup: state.needsSetup,
  params: parseHash().params,
  navigate,
  isAdmin: isAdmin(state.me),
  /** Após login/configuração inicial. */
  signedIn(user) {
    state.me = user;
    state.needsSetup = false;
    navigate(DEFAULT_ROUTE);
  },
  /** Após o próprio usuário alterar o perfil: atualiza o nome no cabeçalho. */
  updateMe(user) {
    state.me = user;
    renderNav(user, parseHash().name);
  },
  onCleanup: (fn) => cleanups.push(fn),
});

function render() {
  cleanups.forEach((fn) => fn());
  cleanups = [];

  const main = document.getElementById('app');
  // Um contêiner novo por renderização: os ouvintes da tela anterior são descartados junto.
  const root = document.createElement('div');
  root.className = 'view';
  main.replaceChildren(root);

  if (!state.me) {
    renderNav(null);
    login.render(root, ctx());
    return;
  }

  const route = parseHash();
  const known = ROUTES[route.name];
  const allowed = known && (!known.admin || isAdmin(state.me));
  const name = allowed ? route.name : DEFAULT_ROUTE;
  renderNav(state.me, name);
  ui.guard(() => ROUTES[name].view.render(root, ctx()));
  main.focus({ preventScroll: true });
}

async function boot() {
  const main = document.getElementById('app');
  const host = document.createElement('div');
  main.replaceChildren(host);
  // Falha de rede mostra o erro com "Tentar novamente"; o sucesso desenha a tela da rota.
  await ui.load(host, resolveSession, render, { label: 'Conectando ao servidor...' });
}

window.addEventListener('hashchange', render);
// Sessão expirada ou revogada em qualquer chamada: volta para o login.
window.addEventListener(UNAUTHORIZED_EVENT, () => {
  if (!state.me) return;
  state.me = null;
  state.needsSetup = false;
  ui.toast(MSG.unauthorized, 'error');
  render();
});
document.getElementById('logout').addEventListener('click', () =>
  ui.guard(async () => {
    await api.logout();
    state.me = null;
    navigate(DEFAULT_ROUTE);
  }),
);
boot();
