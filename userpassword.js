// js/userpassword.js
(function () {
  const ready = () => document.body.classList.add('ready');

  // Logo
  fetch('logo.html')
    .then(r => r.text())
    .then(html => (document.getElementById('site-header').innerHTML = html))
    .catch(console.error);

  const Amplify = window.aws_amplify?.default || window.aws_amplify;
  const Auth = Amplify?.Auth;

  // refs
  const form = document.getElementById('formLogin');
  const linkForgot = document.getElementById('linkForgot');
  const resetBox = document.getElementById('resetBox');
  const btnEnviarCodigo = document.getElementById('btnEnviarCodigo');
  const btnConfirmReset = document.getElementById('btnConfirmReset');
  const btnCancelarReset = document.getElementById('btnCancelarReset');

  function showResetBox() {
    resetBox.style.display = '';
    document.getElementById('email')?.focus();
  }

  // Proteger / saltar si ya hay sesión
  async function gate() {
    try {
      if (!Auth) return ready();
      await Auth.currentAuthenticatedUser();
      window.location.href = 'inicio.html';
    } catch {
      ready();
      // si venimos desde index con #forgot, abrir caja y opcionalmente enviar código
      if (location.hash.startsWith('#forgot')) {
        showResetBox();
        const qs = location.hash.split('?')[1] || '';
        const emailParam = new URLSearchParams(qs).get('email');
        if (emailParam) {
          const emailInput = document.getElementById('email');
          if (emailInput) emailInput.value = emailParam;
          sendForgotCode(); // auto-envía si vino en el hash
        }
      }
    }
  }
  document.addEventListener('deviceready', gate, false);
  window.addEventListener('DOMContentLoaded', gate);

  // LOGIN
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('contrasena').value.trim();

    try {
      await Auth.signIn(email, password);
      window.location.href = 'inicio.html';
    } catch (err) {
      console.error('signIn error:', err);
      if (err?.code === 'UserNotConfirmedException') return alert('Tu cuenta no está confirmada. Ve a “Registrarse” para confirmar.');
      if (err?.code === 'NotAuthorizedException')   return alert('Usuario o contraseña incorrectos.');
      if (err?.code === 'UserNotFoundException')     return alert('No existe ese usuario. Regístrate primero.');
      if (err?.challengeName === 'NEW_PASSWORD_REQUIRED') return alert('Debes establecer una nueva contraseña.');
      alert(err?.message || 'No se pudo iniciar sesión.');
    }
  });

  // Olvidé la contraseña (mostrar caja)
  linkForgot?.addEventListener('click', (e) => { e.preventDefault(); showResetBox(); });

  // Enviar código al email
  async function sendForgotCode() {
    const email = document.getElementById('email').value.trim();
    if (!email) return alert('Escribe tu email y pulsa “Enviar código”.');
    try {
      await Auth.forgotPassword(email);
      alert('Te hemos enviado un código a tu correo.');
      document.getElementById('codigoReset').focus();
    } catch (err) {
      console.error('forgotPassword:', err);
      if (err?.code === 'UserNotFoundException') return alert('No existe ese usuario. Revisa el email o regístrate.');
      if (err?.code === 'LimitExceededException') return alert('Has solicitado demasiados códigos. Espera unos minutos.');
      alert(err?.message || 'No se pudo iniciar la recuperación.');
    }
  }
  btnEnviarCodigo?.addEventListener('click', sendForgotCode);

  // Confirmar nueva contraseña con el código recibido
  btnConfirmReset?.addEventListener('click', async () => {
    const email = document.getElementById('email').value.trim();
    const code = document.getElementById('codigoReset').value.trim();
    const newPass = document.getElementById('nuevaPass').value.trim();
    if (!email || !code || !newPass) return alert('Rellena email, código y nueva contraseña.');

    try {
      await Auth.forgotPasswordSubmit(email, code, newPass);
      alert('Contraseña cambiada. Ya puedes iniciar sesión.');
      resetBox.style.display = 'none';
      document.getElementById('contrasena').value = '';
    } catch (err) {
      console.error('forgotPasswordSubmit:', err);
      if (err?.code === 'CodeMismatchException')  return alert('Código incorrecto.');
      if (err?.code === 'ExpiredCodeException')   return alert('El código ha caducado. Pide otro.');
      if (err?.code === 'InvalidPasswordException') return alert('La nueva contraseña no cumple la política.');
      alert(err?.message || 'No se pudo cambiar la contraseña.');
    }
  });

  // Cancelar
  btnCancelarReset?.addEventListener('click', () => { resetBox.style.display = 'none'; });
})();
