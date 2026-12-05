/* Inicialização, roteamento por hash (#/rota?param=valor) e casca da aplicação. */
(function (BH) {
  'use strict';

  const { store, auth, ui, views } = BH;

  const ROUTES = Object.freeze({
    dashboard: { view: views.dashboard, label: 'Início', admin: false },
    ponto: { view: views.records, label: 'Ponto', admin: false },
    relatorios: { view: views.reports, label: 'Relatórios', admin: false },
    usuarios: { view: views.users, label: 'Usuários', admin: true },
    perfil: { view: views.profile, label: 'Perfil', admin: false },
  });
  const DEFAULT_ROUTE = 'dashboard';

  let cleanups = [];

  function parseHash() {
    const raw = location.hash.replace(/^#\/?/, '');
    const [path, query = ''] = raw.split('?');
    return { name: path || DEFAULT_ROUTE, params: Object.fromEntries(new URLSearchParams(query)) };
  }

  const navigate = (name) => {
    if (location.hash === `#/${name}`) return render();
    location.hash = `#/${name}`;
    return undefined;
  };

  function renderNav(me, active) {
    const nav = document.getElementById('main-nav');
    const header = document.getElementById('app-header');
    header.hidden = !me;
    if (!me) return;
    nav.innerHTML = Object.entries(ROUTES)
      .filter(([, r]) => !r.admin || auth.isAdmin(me))
      .map(([name, r]) => `<a href="#/${name}" ${name === active ? 'aria-current="page"' : ''}>${ui.esc(r.label)}</a>`)
      .join('');
    document.getElementById('current-user').textContent = me.name;
  }

  function render() {
    cleanups.forEach((fn) => fn());
    cleanups = [];

    const main = document.getElementById('app');
    // Um contêiner novo por renderização: os ouvintes da tela anterior são descartados junto.
    const root = document.createElement('div');
    root.className = 'view';
    main.replaceChildren(root);

    const hasUsers = store.getUsers().length > 0;
    const me = hasUsers ? auth.currentUser() : null;
    const route = parseHash();
    const ctx = {
      me,
      params: route.params,
      hasUsers,
      navigate,
      refreshShell: render,
      onCleanup: (fn) => cleanups.push(fn),
    };

    if (!me) {
      renderNav(null);
      views.login.render(root, ctx);
      return;
    }

    const known = ROUTES[route.name];
    const allowed = known && (!known.admin || auth.isAdmin(me));
    const name = allowed ? route.name : DEFAULT_ROUTE;
    renderNav(me, name);
    ROUTES[name].view.render(root, ctx);
    main.focus({ preventScroll: true });
  }

  function safeRender() {
    try {
      render();
    } catch (err) {
      document.getElementById('app').innerHTML = `<div class="alert error" role="alert">${ui.esc(err.message)}</div>`;
      throw err;
    }
  }

  window.addEventListener('hashchange', safeRender);
  // Mantém abas diferentes do mesmo navegador sincronizadas.
  window.addEventListener('storage', safeRender);
  document.getElementById('logout').addEventListener('click', () => {
    auth.logout();
    navigate(DEFAULT_ROUTE);
  });
  safeRender();
})(window.BH);
