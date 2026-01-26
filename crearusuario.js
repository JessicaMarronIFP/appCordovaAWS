/* ============================================================================
   crearusuario.js
   ---------------------------------------------------------------------------
   Lógica de la pantalla "Crear usuario / junior".

   Gestiona:
     • Carga del logo y topbar
     • Obtención del hogar activo desde el topbar
     • Validación del formulario de creación de Junior
     • Creación de un nuevo perfil Junior (GraphQL)
     • Asociación del Junior al hogar actual
     • Refresco del topbar tras la creación
     • Limpieza del formulario
     • Cierre de sesión para crear cuentas nuevas

   NOTA:
   Este archivo NO define estilos ni píldoras. Para eso están:
     - comun.css (estilos globales)
     - comun.js  (píldoras Hogar/Usuario)
   ============================================================================ */

// ---------------------------------------------------------------------------
// CARGA DEL LOGO (logo.html → #site-header)
// ---------------------------------------------------------------------------
document.addEventListener("DOMContentLoaded", () => {
  fetch("logo.html")
    .then(r => r.text())
    .then(html => {
      const el = document.getElementById("site-header");
      if (el) el.innerHTML = html;
    })
    .catch(err => console.warn("No se pudo cargar logo.html:", err));
});


// ---------------------------------------------------------------------------
// CARGA DEL TOPBAR (topbar.html → #site-topbar)
// Una vez montado:
//   - initTopbar() inicializa el selector de hogar/usuario
//   - refreshTopbar() repinta datos dinámicos
//   - Se muestra el nombre del hogar activo en #nombreHogarActual
// ---------------------------------------------------------------------------
document.addEventListener("DOMContentLoaded", () => {
  fetch("topbar.html")
    .then(r => r.text())
    .then(html => {
      const mount = document.getElementById("site-topbar");
      if (!mount) return;

      mount.innerHTML = html;

      // Función interna: inicializar topbar + actualizar mensaje hogar
      const iniciar = () => {
        if (typeof window.initTopbar !== "function") return;

        // Inicializar topbar
        window.initTopbar(mount);

        // Actualizar el "Hogar: X" de la sección de creación
        try {
          const span = document.getElementById("nombreHogarActual");
          const pTxt = document.getElementById("textoHogarActual");
          if (!span) return;

          const home = window.getCurrentHome?.();
          if (home?.nombre) {
            span.textContent = home.nombre;
          } else {
            span.textContent = "ningún hogar seleccionado";
            if (pTxt) pTxt.style.color = "#b33434"; // aviso visual
          }
        } catch (err) {
          console.warn("No se pudo obtener el hogar actual:", err);
        }
      };

      // initTopbar puede tardar en estar disponible
      if (window.initTopbar) {
        iniciar();
      } else {
        const iv = setInterval(() => {
          if (window.initTopbar) {
            clearInterval(iv);
            iniciar();
          }
        }, 50);
        setTimeout(() => clearInterval(iv), 5000); // seguridad
      }
    })
    .catch(err => console.warn("No se pudo montar topbar:", err));
});



// ============================================================================
// LÓGICA PRINCIPAL — Crear Junior, limpiar formulario, cerrar sesión
// ============================================================================
(function () {

  // -------------------------------------------------------------------------
  // 1) CONFIGURACIÓN AMPLIFY (Auth + API)
  // -------------------------------------------------------------------------
  const A = window.aws_amplify?.default || window.aws_amplify;
  if (!A) {
    console.error("aws-amplify no disponible");
    return;
  }

  const AmplifyNS = A.configure ? A : A.Amplify;
  if (!AmplifyNS?.configure) {
    console.error("Amplify.configure no disponible");
    return;
  }

  AmplifyNS.configure(window.aws_exports);

  const { API, Auth } = A;


  // -------------------------------------------------------------------------
  // 2) MUTATIONS GraphQL NECESARIAS
  // -------------------------------------------------------------------------
  const M_CREATE_JUNIOR = /* GraphQL */ `
    mutation CreateJunior($input: CreateJuniorInput!) {
      createJunior(input: $input) {
        id nombre avatarUrl ownerId
      }
    }
  `;

  const M_CREATE_JUNIOR_HOGAR = /* GraphQL */ `
    mutation CreateJuniorHogar($input: CreateJuniorHogarInput!) {
      createJuniorHogar(input: $input) {
        id juniorId hogarId rol
      }
    }
  `;


  // -------------------------------------------------------------------------
  // 3) REFERENCIAS DEL DOM
  // -------------------------------------------------------------------------
  const formJunior  = document.getElementById("formJunior");
  const inputNombre = document.getElementById("juniorNombre");
  const msgEl       = document.getElementById("juniorMsg");
  const btnCrear    = document.getElementById("btnCrearJunior");
  const btnLimpiar  = document.getElementById("btnLimpiar");
  const btnLogout   = document.getElementById("btnLogout");

  if (!formJunior) return;


  // -------------------------------------------------------------------------
  // 4) Helpers visuales
  // -------------------------------------------------------------------------
  const mostrar = (html, tipo = "") => {
    msgEl.className = "center " + tipo;
    msgEl.innerHTML = html;
  };

  const limpiarMensaje = () => {
    msgEl.className = "center";
    msgEl.textContent = "";
  };


  // -------------------------------------------------------------------------
  // 5) ENVÍO DEL FORMULARIO (Crear Junior)
  // -------------------------------------------------------------------------
  formJunior.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    limpiarMensaje();
    btnCrear.disabled = true;

    try {
      // Usuario logado
      const user = await Auth.currentAuthenticatedUser();
      const ownerId = user?.attributes?.sub;

      // Validación
      const nombre = inputNombre.value.trim();
      if (!nombre) {
        mostrar("Introduce un nombre.", "err");
        btnCrear.disabled = false;
        return;
      }

      // Hogar activo
      const home = window.getCurrentHome?.();
      if (!home?.id) {
        mostrar("❌ Selecciona un hogar en la barra superior.", "err");
        btnCrear.disabled = false;
        return;
      }

      // 1) Crear Junior
      const res1 = await API.graphql({
        query: M_CREATE_JUNIOR,
        variables: { input: { ownerId, nombre, avatarUrl: null } },
        authMode: "AMAZON_COGNITO_USER_POOLS"
      });

      const junior = res1?.data?.createJunior;
      if (!junior) throw new Error("No se pudo crear el junior.");

      // 2) Vincular Junior al hogar actual
      try {
        await API.graphql({
          query: M_CREATE_JUNIOR_HOGAR,
          variables: {
            input: {
              ownerId,
              juniorId: junior.id,
              hogarId: home.id,
              rol: "JUNIOR"
            }
          },
          authMode: "AMAZON_COGNITO_USER_POOLS"
        });
      } catch (err) {
        console.warn("Vinculación fallida:", err);
        mostrar("Junior creado, pero no se pudo asociar al hogar.", "err");
      }

      // Señal para que el topbar se actualice al volver
      localStorage.setItem("topbarNeedsRefresh", "1");

      mostrar("✔ Junior creado y añadido al hogar actual.", "ok");

      // Refrescar topbar si existe
      if (window.refreshTopbar) window.refreshTopbar();

      formJunior.reset();

    } catch (err) {
      console.error(err);
      mostrar("Error creando el junior: " +
              (err?.errors?.[0]?.message || err.message),
              "err");
    } finally {
      btnCrear.disabled = false;
    }
  });


  // -------------------------------------------------------------------------
  // 6) BOTÓN LIMPIAR
  // -------------------------------------------------------------------------
  btnLimpiar?.addEventListener("click", () => {
    formJunior.reset();
    limpiarMensaje();
  });


  // -------------------------------------------------------------------------
  // 7) BOTÓN LOGOUT (Cerrar sesión + ir al login)
  // -------------------------------------------------------------------------
  btnLogout?.addEventListener("click", async () => {
    const ok = confirm("Vas a cerrar sesión para crear una cuenta nueva.\n\n¿Continuar?");
    if (!ok) return;

    try {
      await Auth.signOut();
    } catch (err) {
      console.warn("Error en signOut:", err);
    }

    window.location.replace("login.html");
  });


})(); // 🔚 Fin del IIFE principal