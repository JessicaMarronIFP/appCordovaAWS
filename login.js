// js/login.js
(function () {
  const ready = () => document.body.classList.add('ready');

  // Cargar logo
  fetch('logo.html')
    .then(r => r.text())
    .then(html => (document.getElementById('site-header').innerHTML = html))
    .catch(console.error);

  const Amplify = window.aws_amplify?.default || window.aws_amplify;
  const Auth = Amplify.Auth;

  const form = document.getElementById('formRegistro');
  const confirmBox = document.getElementById('confirmBox');
  const btnConfirmar = document.getElementById('btnConfirmar');
  const btnReenviar = document.getElementById('btnReenviar');
  let currentEmail = '';

  // Si ya hay sesión activa, entra directo a la app
  async function checkSession() {
    try {
      await Auth.currentAuthenticatedUser();
      window.location.href = 'inicio.html';
    } catch {
      ready();
    }
  }

  document.addEventListener('deviceready', checkSession, false);
  window.addEventListener('DOMContentLoaded', checkSession);

  // Registro nuevo usuario
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const nombre = document.getElementById('nombre').value.trim();
    const telefono = document.getElementById('telefono').value.trim();
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value.trim();

    if (!email || !password) {
      alert('Email y contraseña son obligatorios.');
      return;
    }

    try {
      await Auth.signUp({
        username: email,
        password,
        attributes: {
          name: nombre,
          email,
          phone_number: telefono ? '+34' + telefono : undefined
        }
      });
      currentEmail = email;
      confirmBox.style.display = 'block';
      alert('Te hemos enviado un código de confirmación a tu correo.');
    } catch (err) {
      console.error('Error signUp:', err);
      alert(err.message || 'Error al registrar usuario.');
    }
  });

  // Confirmar cuenta
  btnConfirmar.addEventListener('click', async () => {
    const codigo = document.getElementById('codigo').value.trim();
    if (!currentEmail || !codigo) {
      alert('Introduce el código recibido en tu correo.');
      return;
    }

    try {
      await Auth.confirmSignUp(currentEmail, codigo);
      alert('Cuenta confirmada. Ya puedes iniciar sesión.');
      window.location.href = 'userpassword.html';
    } catch (err) {
      console.error('Error confirmSignUp:', err);
      alert(err.message || 'Error al confirmar usuario.');
    }
  });

  // Reenviar código
  btnReenviar.addEventListener('click', async () => {
    if (!currentEmail) {
      alert('Regístrate primero para reenviar el código.');
      return;
    }

    try {
      await Auth.resendSignUp(currentEmail);
      alert('Código reenviado a tu correo.');
    } catch (err) {
      console.error('Error resendSignUp:', err);
      alert(err.message || 'Error al reenviar código.');
    }
  });
})();
