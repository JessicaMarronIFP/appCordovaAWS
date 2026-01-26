/* ============================================================================
   crearecompensa.js – HomeTaskManager
   ----------------------------------------------------------------------------
   Lógica completa para crear nuevas recompensas dentro del hogar activo.

   Funcionalidades cubiertas:
     • Obtener hogar activo (topbar / localStorage)
     • Cargar recompensas previas para reutilizarlas
     • Rellenar formulario automáticamente desde una previa
     • Validación de datos antes de enviar
     • Creación de recompensa (mutation GraphQL)
     • Manejo de expiración opcional
     • Actualización automática al cambiar de hogar
     • Control de errores y bloqueo del botón de envío

   Dependencias:
     • window.gql        → viene de auth.js
     • window.getCurrentHome() / currentHome() → topbar.js / comun.js
     • AWS Amplify API & Auth
   ============================================================================ */

   (function () {

    /* ==========================================================================
       1) LECTURA SEGURA DEL HOGAR ACTIVO
       --------------------------------------------------------------------------
       Preferimos la API oficial del topbar (getCurrentHome), y si no existe,
       usamos el fallback desde localStorage.
       ========================================================================== */
  
    if (typeof window.currentHome !== "function") {
      window.currentHome = function () {
        try {
          const raw = localStorage.getItem("currentHome");
          return raw ? JSON.parse(raw) : null;
        } catch {
          return null;
        }
      };
    }
  
    const getHome = () =>
      (typeof window.getCurrentHome === "function"
        ? window.getCurrentHome()
        : window.currentHome());
  
  
  
    /* ==========================================================================
       2) ACCESO A GQL (GraphQL)
       --------------------------------------------------------------------------
       Debe estar definido en auth.js. Si no existe, es un error grave.
       ========================================================================== */
  
    const gql = window.gql;
    if (typeof gql !== "function") {
      console.error("❌ ERROR: window.gql no está disponible. Revisa js/auth.js");
    }
  
  
  
    /* ==========================================================================
       3) MUTATIONS Y QUERIES GRAPHQL
       ========================================================================== */
  
    // Mutation de creación de recompensa
    const M_CREATE = /* GraphQL */ `
      mutation CreateRecompensa($input: CreateRecompensaInput!) {
        createRecompensa(input: $input) {
          id nombre puntos politicaUso activa fechaExpiracion hogarId
        }
      }
    `;
  
    // Consulta de recompensas previas del hogar
    const Q_BY_HOGAR = /* GraphQL */ `
      query RecompensasByHogar($hogarId: ID!, $limit: Int) {
        recompensasByHogar(hogarId: $hogarId, limit: $limit) {
          items {
            id nombre descripcion puntos politicaUso activa fechaExpiracion updatedAt
          }
          nextToken
        }
      }
    `;
  
  
  
    /* ==========================================================================
       4) ESPERAR A QUE SE CARGUE EL HOGAR DESDE TOPBAR
       --------------------------------------------------------------------------
       Evita errores de "Hogar: —" y asegura que la página esté lista.
       ========================================================================== */
  
    async function waitForHome(timeoutMs = 7000) {
      const start = Date.now();
  
      return new Promise((resolve, reject) => {
        (function poll() {
          const home = getHome();
          if (home?.id) return resolve(home);
  
          if (Date.now() - start > timeoutMs) {
            return reject(new Error("Selecciona un hogar en la barra superior."));
          }
  
          setTimeout(poll, 120);
        })();
      });
    }
  
  
  
    /* ==========================================================================
       5) FUNCIÓN: Rellenar formulario desde recompensa previa
       ========================================================================== */
  
    function fillFormFromReward(r) {
      if (!r) return;
  
      document.querySelector("#nombre").value = r.nombre || "";
      document.querySelector("#descripcion").value = r.descripcion || "";
      document.querySelector("#puntos").value = r.puntos ?? "";
      document.querySelector("#fechaExpiracion").value = r.fechaExpiracion || "";
      document.querySelector("#politicaUso").value = r.politicaUso || "PERMANENTE";
      document.querySelector("#activa").checked =
        typeof r.activa === "boolean" ? r.activa : true;
    }
  
  
  
    /* ==========================================================================
       6) Cargar recompensas previas del hogar
       ========================================================================== */
  
    async function loadPreviousRewards() {
      const home = getHome();
      if (!home?.id) return;
  
      if (typeof gql !== "function") return;
  
      try {
        const res = await gql(Q_BY_HOGAR, { hogarId: home.id, limit: 50 });
        const items = (res?.recompensasByHogar?.items || [])
          .filter(Boolean)
          .sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
  
        const select = document.getElementById("reutilizarSelect");
        if (!select) return;
  
        select.innerHTML = `<option value="">— Buscar/seleccionar —</option>`;
  
        items.forEach((r) => {
          const opt = document.createElement("option");
          opt.value = r.id;
          opt.textContent = `${r.nombre} · ${r.puntos} pts${r.activa ? "" : " · inactiva"}`;
          opt.dataset.payload = JSON.stringify(r); // guardamos la recompensa completa
          select.appendChild(opt);
        });
      } catch (err) {
        console.warn("⚠️ No se pudieron cargar recompensas previas:", err);
      }
    }
  
  
  
    /* ==========================================================================
       7) SUBMIT DEL FORMULARIO DE CREACIÓN
       ========================================================================== */
  
    async function onSubmit(ev) {
      ev.preventDefault();
      const form = ev.currentTarget;
  
      // Leer valores del formulario
      const nombre = form.querySelector("#nombre").value.trim();
      const descripcion = form.querySelector("#descripcion").value.trim();
      const puntos = Number(form.querySelector("#puntos").value);
      const fechaExpRaw = form.querySelector("#fechaExpiracion").value;
      const politicaUso = form.querySelector("#politicaUso").value || "PERMANENTE";
      const activa = !!form.querySelector("#activa").checked;
  
      // Validaciones básicas
      if (!nombre) return alert("El nombre es obligatorio.");
      if (!descripcion) return alert("La descripción es obligatoria.");
      if (!Number.isFinite(puntos) || puntos <= 0)
        return alert("Los puntos deben ser un número mayor que 0.");
  
      // Hogar obligatorio
      const home = getHome();
      if (!home?.id) return alert("Selecciona un hogar en la barra superior.");
  
      // Construimos el input para GraphQL
      const input = {
        nombre,
        descripcion,
        puntos,
        politicaUso,
        activa,
        hogarId: home.id,
      };
  
      // Solo enviamos expiración si el usuario la rellenó
      if (fechaExpRaw) {
        input.fechaExpiracion = fechaExpRaw;
      }
  
      // Evitar doble envío
      const btn = form.querySelector("button[type=submit]");
      try {
        btn?.setAttribute("disabled", "true");
  
        await gql(M_CREATE, { input });
  
        alert("Recompensa creada correctamente ✅");
  
        form.reset();
        loadPreviousRewards();
      } catch (e) {
        console.error(e);
        alert(
          e?.errors?.[0]?.message ||
          e?.message ||
          "No se pudo crear la recompensa."
        );
      } finally {
        btn?.removeAttribute("disabled");
      }
    }
  
  
  
    /* ==========================================================================
       8) INICIALIZACIÓN DE LA PANTALLA
       ========================================================================== */
  
    window.addEventListener("DOMContentLoaded", async () => {
      // Asegurar hogar activo
      try {
        await waitForHome();
      } catch (e) {
        if (e?.message) alert(e.message);
      }
  
      // Listeners
      document
        .getElementById("formCrearRecompensa")
        ?.addEventListener("submit", onSubmit);
  
      // Cargar recompensas previas
      await loadPreviousRewards();
  
      // Rellenar formulario al seleccionar una recompensa previa
      const select = document.getElementById("reutilizarSelect");
      select?.addEventListener("change", (ev) => {
        const opt = ev.target.selectedOptions?.[0];
        if (!opt?.dataset?.payload) return;
        fillFormFromReward(JSON.parse(opt.dataset.payload));
      });
  
      // Si el usuario cambia de hogar desde la topbar → recargar la lista
      window.addEventListener("homeChanged", loadPreviousRewards);
    });
  
  })();
  