// ==========================================================
// CREAR TAREA – LÓGICA COMPLETA (con GraphQL, validaciones,
// carga dinámica de usuarios y sincronización con el topbar)
// ==========================================================

(function () {

    // -----------------------------------------
    // Asegurar que existe una función currentHome()
    // -----------------------------------------
    if (typeof window.currentHome !== "function") {
      window.currentHome = function () {
        try {
          const h = localStorage.getItem("currentHome");
          return h ? JSON.parse(h) : null;
        } catch {
          return null;
        }
      };
    }
  
    const gql = window.gql;
    if (typeof gql !== "function") {
      alert("No se encontró window.gql. Asegúrate de cargar js/auth.js antes.");
      return;
    }
  
    // ------------------------------------------------------
    // Esperar a que el usuario seleccione un hogar en topbar
    // ------------------------------------------------------
    async function waitForHome(timeoutMs = 6000) {
      const t0 = Date.now();
      return new Promise((resolve, reject) => {
        (function poll() {
          const home = currentHome?.();
          if (home?.id) return resolve(home);
          if (Date.now() - t0 > timeoutMs)
            return reject(new Error("Selecciona un hogar en la barra superior."));
          setTimeout(poll, 100);
        })();
      });
    }
  
    // -----------------------------------------------
    // Queries GraphQL necesarias
    // -----------------------------------------------
    const Q_USUARIOS_HOGAR = /* GraphQL */ `
      query UsuariosDeHogar($hogarId: ID!) {
        usuarioHogarByHogar(hogarId: $hogarId) {
          items { id rol usuarioId usuario { id nombre } }
        }
      }
    `;
  
    const Q_JUNIORS_HOGAR = /* GraphQL */ `
      query JuniorsDeHogar($hogarId: ID!) {
        juniorHogarByHogar(hogarId: $hogarId) {
          items { id rol junior { id nombre } }
        }
      }
    `;
  
    const M_CREATE_TAREA = /* GraphQL */ `
      mutation CreateTarea($input: CreateTareaInput!) {
        createTarea(input: $input) {
          id titulo hogarId usuarioId juniorId fecha
        }
      }
    `;
  
    // -------------------------------------------------------
    // Convertir el input de usuario → un <select> dinámico
    // -------------------------------------------------------
    function convertirASelect() {
      const orig = document.getElementById("usuario");
      if (!orig) return;
  
      const sel = document.createElement("select");
      sel.id = "asignado";
      sel.name = "asignado";
      sel.className = orig.className || "form-control";
  
      const optNone = document.createElement("option");
      optNone.value = "";
      optNone.textContent = "— Sin asignar —";
      sel.appendChild(optNone);
  
      orig.replaceWith(sel);
  
      const lbl = document.querySelector('label[for="usuario"]');
      if (lbl) lbl.setAttribute("for", "asignado");
    }
  
    // ---------------------------------------------------
    // Cargar usuarios y juniors del hogar seleccionado
    // ---------------------------------------------------
    let __cargandoMiembros = false;
    let __reintentar = false;
  
    async function cargarMiembros() {
      if (__cargandoMiembros) {
        __reintentar = true;
        return;
      }
      __cargandoMiembros = true;
  
      try {
        const sel = document.getElementById("asignado");
        if (!sel) return;
  
        sel.innerHTML = "";
        const optLoading = document.createElement("option");
        optLoading.textContent = "Cargando…";
        sel.appendChild(optLoading);
  
        const home = currentHome?.();
        if (!home?.id) throw new Error("Selecciona un hogar en la barra superior.");
  
        const [dataU, dataJ] = await Promise.all([
          gql(Q_USUARIOS_HOGAR, { hogarId: home.id }),
          gql(Q_JUNIORS_HOGAR, { hogarId: home.id })
        ]);
  
        sel.innerHTML = "";
        const optNone = document.createElement("option");
        optNone.value = "";
        optNone.textContent = "— Sin asignar —";
        sel.appendChild(optNone);
  
        // ---- Usuarios ----
        const ogU = document.createElement("optgroup");
        ogU.label = "Usuarios";
  
        const usuarios = (dataU?.usuarioHogarByHogar?.items || [])
          .map(i => i.usuario || { id: i.usuarioId, nombre: "Usuario" })
          .filter(Boolean);
  
        usuarios.forEach(u => {
          const o = document.createElement("option");
          o.value = "U:" + u.id;
          o.textContent = u.nombre || u.id;
          ogU.appendChild(o);
        });
        sel.appendChild(ogU);
  
        // ---- Juniors ----
        const ogJ = document.createElement("optgroup");
        ogJ.label = "Juniors";
  
        const juniors = (dataJ?.juniorHogarByHogar?.items || [])
          .map(j => j.junior)
          .filter(Boolean);
  
        juniors.forEach(j => {
          const o = document.createElement("option");
          o.value = "J:" + j.id;
          o.textContent = j.nombre || j.id;
          ogJ.appendChild(o);
        });
        sel.appendChild(ogJ);
  
      } finally {
        __cargandoMiembros = false;
        if (__reintentar) {
          __reintentar = false;
          cargarMiembros();
        }
      }
    }
  
    // -----------------------------------------
    // Envío del formulario con validaciones
    // -----------------------------------------
    async function onSubmit(ev) {
      ev.preventDefault();
      const form = ev.currentTarget;
  
      const titulo = form.querySelector("#titulo")?.value?.trim();
      const descripcion = form.querySelector("#descripcion")?.value?.trim() || null;
      const fecha = form.querySelector("#fecha")?.value;
      const fechaLimite = form.querySelector("#fechaLimite")?.value;
      const prioridad = form.querySelector("#prioridad")?.value;
      const puntuacion = Number(form.querySelector("#puntuacion")?.value);
  
      const home = currentHome?.();
      if (!home?.id) return alert("Selecciona un hogar en la barra superior.");
  
      const asignadoVal = form.querySelector("#asignado")?.value;
      let usuarioId = null, juniorId = null;
      if (asignadoVal.startsWith("U:")) usuarioId = asignadoVal.slice(2);
      if (asignadoVal.startsWith("J:")) juniorId = asignadoVal.slice(2);
  
      // Validaciones
      if (!titulo) return alert("El título es obligatorio.");
      if (!fecha) return alert("La fecha es obligatoria.");
      if (!fechaLimite) return alert("La fecha límite es obligatoria.");
      if (!prioridad) return alert("Debes seleccionar una prioridad.");
      if (!asignadoVal) return alert("Debes asignar la tarea.");
      if (!puntuacion && puntuacion !== 0)
        return alert("Debes ingresar una puntuación.");
  
      // Fechas no en pasado
      function normalize(str) {
        const d = new Date(str);
        d.setHours(0, 0, 0, 0);
        return d;
      }
  
      const hoy = normalize(new Date().toISOString().split("T")[0]);
      const fT = normalize(fecha);
      const fL = normalize(fechaLimite);
  
      if (fT < hoy) return alert("La fecha no puede ser anterior a hoy.");
      if (fL < fT) return alert("La fecha límite no puede ser menor que la fecha.");
  
      // Build input
      const input = {
        titulo, descripcion, fecha, fechaLimite,
        prioridad, puntuacion,
        hogarId: home.id,
        usuarioId,
        juniorId,
        estado: "en_progreso"
      };
  
      // Enviar
      try {
        form.querySelector("button[type=submit]")?.setAttribute("disabled", "true");
        await gql(M_CREATE_TAREA, { input });
        alert("Tarea creada correctamente");
        form.reset();
        document.getElementById("asignado").selectedIndex = 0;
      } catch (e) {
        console.error(e);
        alert("Error al crear la tarea: " + (e?.message || ""));
      } finally {
        form.querySelector("button[type=submit]")?.removeAttribute("disabled");
      }
    }
  
    // ==================================================
    // INICIALIZACIÓN
    // ==================================================
    document.addEventListener("DOMContentLoaded", async () => {
  
      convertirASelect();
  
      // Poner fecha mínima = hoy
      const today = new Date();
      const yyyy = today.getFullYear();
      const mm = String(today.getMonth() + 1).padStart(2, "0");
      const dd = String(today.getDate()).padStart(2, "0");
      const hoyStr = `${yyyy}-${mm}-${dd}`;
  
      const fecha = document.getElementById("fecha");
      const fechaLimite = document.getElementById("fechaLimite");
  
      if (fecha) {
        if (!fecha.value) fecha.value = hoyStr;
        fecha.min = hoyStr;
      }
  
      if (fechaLimite) {
        if (!fechaLimite.value || fechaLimite.value < hoyStr)
          fechaLimite.value = hoyStr;
        fechaLimite.min = hoyStr;
      }
  
      // Cargar usuarios cuando haya hogar
      try {
        await waitForHome();
        await cargarMiembros();
      } catch (e) {
        alert(e?.message || "Error obteniendo hogar.");
      }
  
      // Actualizar si cambias de hogar en topbar
      window.addEventListener("homeChanged", () => cargarMiembros());
  
      // Envío del formulario
      document.getElementById("formCrearTarea")
        ?.addEventListener("submit", onSubmit);
    });
  
  })();
  