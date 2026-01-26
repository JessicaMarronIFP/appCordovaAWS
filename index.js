// js/index.js
(function () {

  // Evita parpadeo visual
  const onReady = () => document.body.classList.add('ready');

  // ============================================================
  //  Cargar logo (solo si existe el contenedor)
  // ============================================================
  const header = document.getElementById('site-header');
  if (header) {
    fetch('logo.html')
      .then(r => r.text())
      .then(html => (header.innerHTML = html))
      .catch(console.error);
  }

  // ============================================================
  //  Navegación básica (solo en pantalla de inicio)
  // ============================================================
  const btnLogin = document.getElementById('btnLogin');
  if (btnLogin) {
    btnLogin.addEventListener('click', () => {
      window.location.href = 'userpassword.html';
    });
  }

  const btnRegistro = document.getElementById('btnRegistro');
  if (btnRegistro) {
    btnRegistro.addEventListener('click', () => {
      window.location.href = 'login.html';
    });
  }

  // ============================================================
  //  Comprobación de sesión con Cognito (solo en index.html)
  // ============================================================
  async function checkSession() {
    try {
      const Amplify = window.aws_amplify?.default || window.aws_amplify;
      const Auth = Amplify?.Auth;

      // Si no hay Auth o no estamos en la pantalla de inicio,
      // no hacemos nada y mostramos la página normalmente
      if (!Auth || !btnLogin) return onReady();

      await Auth.currentAuthenticatedUser();

      // Sesión activa: entrar directo a la app
      window.location.href = 'inicio.html';

    } catch {
      //  No hay sesión: mostrar botones normales
      onReady();
    }
  }

  document.addEventListener('deviceready', checkSession, false);
  window.addEventListener('DOMContentLoaded', checkSession);

})();