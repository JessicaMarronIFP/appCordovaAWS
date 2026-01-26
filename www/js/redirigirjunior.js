// js/redigirirjunior.js
(function () {

  function obtenerPerfil() {
    // 1) Intentar usar la API del topbar
    if (typeof window.getCurrentProfile === "function") {
      try {
        return window.getCurrentProfile() || null;
      } catch (e) {
        console.warn("[redigirirJunior] error getCurrentProfile:", e);
      }
    }

    // 2) Caer a localStorage
    try {
      return JSON.parse(localStorage.getItem("currentProfile") || "null");
    } catch (e) {
      console.warn("[redigirirJunior] error leyendo currentProfile de localStorage:", e);
      return null;
    }
  }

  function esJunior(perfil) {
    if (!perfil) return false;
    // topbar.js usa 'type: "JUNIOR"'
    if (perfil.type === "JUNIOR") return true;
    // por si acaso algún sitio guarda 'rol: "JUNIOR"'
    if (perfil.rol === "JUNIOR") return true;
    return false;
  }

  function comprobar(url, perfilEvento, origen) {
    const perfil = perfilEvento || obtenerPerfil();
    console.log("[redigirirJunior] comprobar desde:", origen, "perfil:", perfil);

    if (esJunior(perfil)) {
      console.log("[redigirirJunior] es JUNIOR, redirigiendo a:", url);
      window.location.href = url;
    }
  }

  // USO: redigirirJunior("inicio.html");
  window.redigirirJunior = function (url) {
    if (!url) return;

    // 1) Comprobar una vez nada más llamar (por si ya es junior)
    comprobar(url, null, "llamada directa");

    // 2) Al cargar DOM (por si topbar tarda un poco en inicializar)
    document.addEventListener("DOMContentLoaded", () => {
      comprobar(url, null, "DOMContentLoaded");
    });

    // 3) Cada vez que cambia el perfil en el topbar
    window.addEventListener("profileChanged", (ev) => {
      comprobar(url, ev.detail, "profileChanged");
    });
  };

})();
