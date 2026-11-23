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


/* StreamHub is the only active catalog/player surface after authentication. */
(() => {
  const appView = document.getElementById('appView');
  if (!appView) return;

  let host = null;
  const mount = () => {
    if (document.getElementById('streamhubFrame')) return;
    const style = document.createElement('style');
    style.id = 'streamhub-exclusive-style';
    style.textContent = `
      #appView > aside,
      #appView > header,
      #appView > #offlineStatus,
      #appView > main,
      #appView > footer,
      #appView > .modal,
      #appView > section.modal,
      #appView > section.player-page,
      #appView > #playerModal,
      #appView > #profileModal { display:none !important; }
      #streamhubHost { position:fixed !important; inset:0 !important; z-index:9999 !important; display:block !important; background:#080b16; }
      #streamhubHost.admin-mode { display:none !important; }
      #streamhubFrame { width:100%; height:100%; border:0; display:block; background:#080b16; }
    `;
    document.head.appendChild(style);

    host = document.createElement('div');
    host.id = 'streamhubHost';
    const frame = document.createElement('iframe');
    frame.id = 'streamhubFrame';
    frame.title = 'Mi Anime';
    frame.src = '/streamhub/index.html';
    frame.allow = 'autoplay; fullscreen; picture-in-picture; encrypted-media';
    frame.setAttribute('allowfullscreen', '');
    host.appendChild(frame);
    appView.appendChild(host);
  };

  const check = () => {
    if (!appView.classList.contains('hidden')) mount();
  };

  check();
  new MutationObserver(check).observe(appView, { attributes:true, attributeFilter:['class','style'] });
  const frameMessage = event => {
    const frame = document.getElementById('streamhubFrame');
    if (!frame || event.source !== frame.contentWindow || event.origin !== location.origin) return;
    const adminEntry = document.getElementById('profileMenuAdmin');
    const isAdmin = !!adminEntry && !adminEntry.classList.contains('hidden');
    if (event.data?.type === 'MIANIME_ADMIN_STATUS_REQUEST') {
      frame.contentWindow.postMessage({ type:'MIANIME_ADMIN_STATUS', enabled:isAdmin }, location.origin);
    }
    if (event.data?.type === 'MIANIME_ADMIN_OPEN' && isAdmin) {
      host.classList.add('admin-mode');
      adminEntry.click();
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
  if (adminModal) {
    const syncAdminLayer = () => {
      host.classList.toggle('admin-mode', adminModal.classList.contains('open'));
    };
    new MutationObserver(syncAdminLayer).observe(adminModal, { attributes:true, attributeFilter:['class'] });
    syncAdminLayer();
  }

})();
