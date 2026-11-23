/* Mi Anime Complete Rebuild — accessible authentication controls.
   Supabase identities and the existing auth flow remain owned by js/app.js. */
const password = document.getElementById('authPassword');
const toggle = document.getElementById('authPasswordToggle');
if (password && toggle) {
  toggle.addEventListener('click', () => {
    const reveal = password.type === 'password';
    password.type = reveal ? 'text' : 'password';
    toggle.textContent = reveal ? 'Ocultar' : 'Mostrar';
    toggle.setAttribute('aria-label', reveal ? 'Ocultar contraseña' : 'Mostrar contraseña');
    toggle.setAttribute('aria-pressed', String(reveal));
    password.focus({ preventScroll: true });
  });
}
const authForm = document.getElementById('authForm');
const email = document.getElementById('authEmail');
if (authForm && email) {
  email.addEventListener('input', () => {
    email.setCustomValidity('');
    if (email.value && !email.validity.valid) email.setCustomValidity('Escribe un correo electrónico válido.');
  });
  email.addEventListener('blur', () => {
    if (email.value) email.reportValidity();
  });
}


/* StreamHub is the default surface. /admin is a dedicated page, not a modal over the player. */
(() => {
  const appView = document.getElementById('appView');
  if (!appView) return;
  let host = null, streamStyle = null, adminStyle = null, adminBar = null;
  const isAdminRoute = () => location.pathname.replace(/\/+$/, '') === '/admin' || document.body.classList.contains('page-admin');

  const ensureAdminPage = () => {
    if (!adminStyle) {
      adminStyle = document.createElement('style');
      adminStyle.id = 'mi-anime-admin-page-style';
      adminStyle.textContent = [
        'body.admin-standalone,body.admin-standalone html{min-height:100%;height:auto!important;overflow-x:hidden!important;overflow-y:auto!important;background:#080b16!important}',
        'body.admin-standalone #appView{display:block!important;position:relative!important;min-height:100vh!important;height:auto!important;max-height:none!important;overflow:visible!important;padding:76px clamp(12px,3vw,34px) 48px!important}',
        'body.admin-standalone #appView>aside,body.admin-standalone #appView>header,body.admin-standalone #appView>#offlineStatus,body.admin-standalone #appView>main,body.admin-standalone #appView>footer,body.admin-standalone #streamhubHost{display:none!important}',
        'body.admin-standalone #appView>.modal:not(#adminModal){display:none!important}',
        'body.admin-standalone #appView>#adminModal.open{display:block!important;position:relative!important;inset:auto!important;z-index:1!important;width:100%!important;min-height:calc(100vh - 100px)!important;height:auto!important;overflow:visible!important;padding:0!important;margin:0!important;background:transparent!important;backdrop-filter:none!important}',
        'body.admin-standalone #appView>.modal:not(#adminModal).open{display:flex!important;position:fixed!important;inset:0!important;z-index:1201!important;align-items:center!important;justify-content:center!important;padding:clamp(8px,2vw,28px)!important;background:#000d!important;backdrop-filter:blur(10px)!important}',
        'body.admin-standalone #adminModal .modal-panel{display:block!important;position:relative!important;width:100%!important;max-width:1400px!important;max-height:none!important;height:auto!important;min-height:calc(100vh - 110px)!important;margin:0 auto!important;overflow:visible!important;border-radius:16px!important;box-shadow:0 18px 70px #0008!important}',
        'body.admin-standalone #adminModal .modal-x{display:none!important}',
        'body.admin-standalone #adminModal .admin-panel{padding:clamp(16px,3vw,34px)!important}',
        'body.admin-standalone .form-panel{width:min(820px,100%)!important}',
        'body.admin-standalone .admin-route-bar{position:sticky;z-index:20000;inset:0 0 auto 0;min-height:60px;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px clamp(12px,3vw,34px);background:#0b1020f5;border-bottom:1px solid #ffffff18;backdrop-filter:blur(16px)}',
        'body.admin-standalone .admin-route-brand{color:#fff;font-weight:900;letter-spacing:.04em}',
        'body.admin-standalone .admin-route-brand span{color:#f04452}',
        'body.admin-standalone .admin-route-actions{display:flex;gap:8px;flex-wrap:wrap}',
        'body.admin-standalone .admin-route-actions button{min-height:38px;padding:8px 13px;border:1px solid #ffffff28;border-radius:8px;background:#1b2335;color:#fff;font-weight:700;cursor:pointer}',
        'body.admin-standalone .admin-route-actions button.primary{background:#e50914;border-color:#e50914}',
        '@media(max-width:560px){body.admin-standalone #appView{padding:70px 10px 24px!important}body.admin-standalone .admin-route-bar{min-height:56px;padding:8px 10px}body.admin-standalone .admin-route-actions button{min-height:34px;padding:6px 9px;font-size:12px}}'
      ].join('\n');
      document.head.appendChild(adminStyle);
    }
    if (!adminBar) {
      adminBar = document.createElement('div');
      adminBar.className = 'admin-route-bar';
      adminBar.innerHTML = '<div class="admin-route-brand">MI<span>ANIME</span> · ADMINISTRACIÓN</div><div class="admin-route-actions"><button type="button" data-admin-return>Volver al catálogo</button><button type="button" class="primary" data-admin-home>Ir al inicio</button></div>';
      document.body.appendChild(adminBar);
      adminBar.querySelector('[data-admin-return]').addEventListener('click', () => {
        const entry = document.getElementById('profileMenuAdmin');
        if (entry && !entry.classList.contains('hidden')) entry.click();
      });
      adminBar.querySelector('[data-admin-home]').addEventListener('click', () => location.assign('/'));
    }
  };

  const mountStreamHub = () => {
    if (isAdminRoute() || document.getElementById('streamhubFrame')) return;
    if (!streamStyle) {
      streamStyle = document.createElement('style');
      streamStyle.id = 'streamhub-exclusive-style';
      streamStyle.textContent = [
        '#appView>aside,#appView>header,#appView>#offlineStatus,#appView>main,#appView>footer,#appView>.modal,#appView>section.modal,#appView>section.player-page,#appView>#playerModal,#appView>#profileModal{display:none!important}',
        '#streamhubHost{position:fixed!important;inset:0!important;z-index:9999!important;display:block!important;background:#080b16}',
        '#streamhubHost.admin-mode{display:none!important}',
        '#streamhubFrame{width:100%;height:100%;border:0;display:block;background:#080b16}'
      ].join('\n');
      document.head.appendChild(streamStyle);
    }
    const streamHost = document.createElement('div');
    streamHost.id = 'streamhubHost';
    host = streamHost;
    const frame = document.createElement('iframe');
    frame.id = 'streamhubFrame';
    frame.title = 'Mi Anime';
    frame.src = '/streamhub/index.html';
    frame.allow = 'autoplay; fullscreen; picture-in-picture; encrypted-media';
    frame.setAttribute('allowfullscreen', '');
    streamHost.appendChild(frame);
    appView.appendChild(streamHost);
  };

  const syncRouteMode = () => {
    const admin = isAdminRoute();
    document.body.classList.toggle('admin-standalone', admin);
    if (admin) {
      ensureAdminPage();
      if (host) host.classList.add('admin-mode');
      if (adminBar) adminBar.hidden = false;
    } else {
      if (adminBar) adminBar.hidden = true;
      if (host) host.classList.remove('admin-mode');
      if (!appView.classList.contains('hidden')) mountStreamHub();
    }
  };
  const check = () => {
    if (appView.classList.contains('hidden')) return;
    syncRouteMode();
    if (!isAdminRoute()) mountStreamHub();
  };
  check();
  new MutationObserver(check).observe(appView, { attributes:true, attributeFilter:['class','style'] });
  new MutationObserver(syncRouteMode).observe(document.body, { attributes:true, attributeFilter:['class'] });
  window.addEventListener('popstate', syncRouteMode);

  const frameMessage = event => {
    const frame = document.getElementById('streamhubFrame');
    if (!frame || event.source !== frame.contentWindow || event.origin !== location.origin) return;
    const adminEntry = document.getElementById('profileMenuAdmin');
    const isAdmin = !!adminEntry && !adminEntry.classList.contains('hidden');
    if (event.data?.type === 'MIANIME_ADMIN_STATUS_REQUEST') frame.contentWindow.postMessage({ type:'MIANIME_ADMIN_STATUS', enabled:isAdmin }, location.origin);
    if (event.data?.type === 'MIANIME_ADMIN_OPEN' && isAdmin) {
      if (host) host.classList.add('admin-mode');
      adminEntry.click();
      syncRouteMode();
    }
  };
  window.addEventListener('message', frameMessage);
  const adminEntry = document.getElementById('profileMenuAdmin');
  const publishAdminStatus = () => {
    const frame = document.getElementById('streamhubFrame');
    if (!frame?.contentWindow) return;
    const enabled = !!adminEntry && !adminEntry.classList.contains('hidden');
    frame.contentWindow.postMessage({ type:'MIANIME_ADMIN_STATUS', enabled }, location.origin);
  };
  if (adminEntry) new MutationObserver(publishAdminStatus).observe(adminEntry, { attributes:true, attributeFilter:['class'] });
  window.addEventListener('load', publishAdminStatus, { once:true });
  const adminModal = document.getElementById('adminModal');
  if (adminModal) new MutationObserver(syncRouteMode).observe(adminModal, { attributes:true, attributeFilter:['class'] });
  syncRouteMode();
})();
