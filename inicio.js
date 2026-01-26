
// Proteger la página y logout
(function () {
  const A = window.aws_amplify?.default || window.aws_amplify;
  const Auth = A && (A.Auth || (A.Amplify && A.Amplify.Auth));

  document.addEventListener('deviceready', check, false);
  window.addEventListener('DOMContentLoaded', check);

  async function check() {
    try { await Auth.currentAuthenticatedUser(); }
    catch { window.location.href = 'index.html'; }
  }

  document.getElementById('btnLogout')?.addEventListener('click', async () => {
    try { await Auth.signOut(); }
    finally { window.location.href = 'index.html'; }
  });
})();

// --- Menú según rol del usuario ---
(function () {
  const ADMIN = 'ADMIN';

  function unhideAllInMenu() {
    document.querySelectorAll('.menu-grid [data-visible-for]')
      .forEach(el => el.removeAttribute('hidden'));
  }

  function applyVisibility(role) {
    if (!role) return;
    if (role === ADMIN) {
      unhideAllInMenu();
      return;
    }
    document.querySelectorAll('.menu-grid [data-visible-for]').forEach(el => {
      const allowed = (el.getAttribute('data-visible-for') || '')
        .split(',').map(s => s.trim().toUpperCase());
      el.toggleAttribute('hidden', !allowed.includes(role));
    });
  }

  function currentRoleFromTopbar() {
    try {
      const home = typeof window.getCurrentHome === 'function' ? window.getCurrentHome() : null;
      return home?.rol ? String(home.rol).toUpperCase() : null;
    } catch { return null; }
  }

  document.addEventListener('DOMContentLoaded', () => applyVisibility(currentRoleFromTopbar()));
  window.addEventListener('homeChanged', ev => {
    unhideAllInMenu();
    applyVisibility(ev?.detail?.rol?.toUpperCase());
  });
  window.addEventListener('profileChanged', () => {
    setTimeout(() => {
      unhideAllInMenu();
      applyVisibility(currentRoleFromTopbar());
    }, 0);
  });
})();

// Redirección dinámica del botón "Tareas"
(function () {
  function resolveDestino() {
    const profile = window.getCurrentProfile?.();
    if (profile?.type === "JUNIOR") return "mistareas.html";
    const home = window.getCurrentHome?.();
    const rol = (home?.rol || "").toUpperCase();
    return rol === "ADMIN" ? "tareas.html" : "mistareas.html";
  }

  function hook(el) {
    if (!el) return;
    el.addEventListener("click", function (ev) {
      ev.preventDefault();
      window.location.href = resolveDestino();
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    let el = document.getElementById("link-tareas") 
             || document.querySelector('a[href$="tareas.html"]');
    hook(el);
  });
})();

// Marcar que el usuario ya visitó esta página para logros
if (!localStorage.getItem('visited:inicio')) {
  localStorage.setItem('visited:inicio', '1');
}
