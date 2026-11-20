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
document.querySelectorAll('[data-close]').forEach((button) => {
  button.addEventListener('click', () => {
    const target = document.getElementById(button.dataset.close);
    if (target) target.setAttribute('aria-hidden', 'true');
  });
});
