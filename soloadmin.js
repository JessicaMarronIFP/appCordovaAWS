/**
 * 🛡️ guardOnlyAdmin(redirect)
 * 
 * Redirige a `redirect` si el perfil activo NO es Admin del hogar seleccionado.
 * - Junior => siempre redirige.
 * - Miembro/Usuario => redirige.
 * - Admin => se queda.
 * 
 * Se ejecuta al cargar y cada vez que se cambia el perfil o el hogar en el topbar.
 */
function guardOnlyAdmin(redirect = "inicio.html") {
  const getProfile = () =>
    typeof window.getCurrentProfile === "function"
      ? window.getCurrentProfile()
      : null;

  const getHome = () =>
    typeof window.getCurrentHome === "function"
      ? window.getCurrentHome()
      : null;

  const isAdminNow = () => {
    const p = getProfile();
    if (p?.type === "JUNIOR") return false; // junior nunca pasa
    const rol = (getHome()?.rol || "").toUpperCase(); // rol del hogar actual
    return rol === "ADMIN";
  };

  const check = () => {
    if (!isAdminNow()) {
      // replace evita que el usuario vuelva con "atrás"
      window.location.replace(redirect);
    }
  };

  // Comprobación inicial
  document.addEventListener("DOMContentLoaded", () => {
    // pequeño delay por si el topbar tarda en montar
    setTimeout(check, 0);
  });

  // Reaccionar a cambios de topbar
  window.addEventListener("profileChanged", check);
  window.addEventListener("homeChanged", check); // si tu topbar emite este evento
}

/* 
=============================================
💡 Ejemplo de uso en una página:

<script src="js/soloadmin.js"></script>
<script>
  // Si no eres admin, vuelve al inicio
  guardOnlyAdmin("inicio.html");
</script>
=============================================
*/
