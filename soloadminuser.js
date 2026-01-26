/**
 * 🛡️ guardAdminUser(redirect)
 *
 * Permite el acceso solo a ADMIN o USUARIO/MIEMBRO.
 * - Junior => redirige a la página indicada (por defecto "inicio.html")
 * - Admin / Usuario => pueden quedarse
 *
 * Se ejecuta al cargar y también cuando se cambia de perfil o de hogar en el topbar.
 */
function guardAdminUser(redirect = "inicio.html") {
  const getProfile = () =>
    typeof window.getCurrentProfile === "function"
      ? window.getCurrentProfile()
      : null;

  const getHome = () =>
    typeof window.getCurrentHome === "function"
      ? window.getCurrentHome()
      : null;

  const isAllowedNow = () => {
    const p = getProfile();
    if (!p) return false;

    // Si el perfil es Junior, no pasa
    if (p.type === "JUNIOR") return false;

    // Si el rol del hogar es ADMIN o MIEMBRO, pasa
    const rol = (getHome()?.rol || "").toUpperCase();
    return rol === "ADMIN" || rol === "MIEMBRO" || rol === "USUARIO";
  };

  const check = () => {
    if (!isAllowedNow()) {
      window.location.replace(redirect); // replace evita volver atrás
    }
  };

  // Comprobación inicial
  document.addEventListener("DOMContentLoaded", () => {
    setTimeout(check, 0); // pequeño delay por si el topbar tarda en montar
  });

  // Reacción a cambios en topbar
  window.addEventListener("profileChanged", check);
  window.addEventListener("homeChanged", check);
}

/* 
=============================================
💡 Ejemplo de uso en una página:

<script src="js/soloadminuser.js"></script>
<script>
  // Solo Admin y Usuario pueden ver esta página
  guardAdminUser("inicio.html");
</script>
=============================================
*/
