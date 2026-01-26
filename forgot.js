
    (function () {
      const ready = () => document.body.classList.add('ready');

      // Cargar logo (corregido)
      fetch('logo.html')
        .then(r => r.text())
        .then(html => document.getElementById('site-header').innerHTML = html)
        .catch(console.error);

      const Amplify = window.aws_amplify?.default || window.aws_amplify;
      const Auth = Amplify?.Auth;

      async function gate() {
        try {
          await Auth.currentAuthenticatedUser();
          location.href = 'inicio.html';
        } catch {
          // no hay sesión → mostrar pantalla
        } finally {
          // asegúrate de mostrar la UI aunque algo haya fallado
          ready();
        }
      }
      document.addEventListener('deviceready', gate, false);
      window.addEventListener('DOMContentLoaded', gate);

      document.getElementById('formForgot').addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = document.getElementById('email').value.trim();
        if (!email) return alert('Escribe tu email.');
        try {
          await Auth.forgotPassword(email);
          alert('Te hemos enviado un código a tu correo.');
          location.href = 'reset.html?email=' + encodeURIComponent(email);
        } catch (err) {
          console.error('forgotPassword:', err);
          if (err?.code === 'UserNotFoundException') alert('No existe ese usuario. Revisa el email o regístrate.');
          else if (err?.code === 'LimitExceededException') alert('Has solicitado demasiados códigos. Espera unos minutos.');
          else alert(err?.message || 'No se pudo iniciar la recuperación.');
        }
      });
    })();
