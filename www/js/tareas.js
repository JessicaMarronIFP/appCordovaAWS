// Módulo compartido para pantallas de tareas
(function (global) {
  // --- gql compatible (usa window.gql o hace fallback a API.graphql) ---
  function gqlCompat() {
    if (typeof global.gql === "function") return global.gql;

    const API = global.__AMP__?.API || global.aws_amplify?.API;
    if (!API?.graphql) {
      console.warn("API.graphql no disponible. ¿Se cargó comunes.js antes?");
      return async () => { throw new Error("gql no disponible"); };
    }
    return async (query, variables) => {
      const res = await API.graphql({
        query,
        variables,
        authMode: "AMAZON_COGNITO_USER_POOLS",
      });
      return res?.data || null;
    };
  }
  const gql = gqlCompat();

  // --- Helpers de hogar ---
  function currentHome() {
    try {
      if (typeof global.getCurrentHome === "function") return global.getCurrentHome();
      if (typeof global.currentHome === "function")   return global.currentHome();
      const raw = localStorage.getItem("currentHome");
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  }

  async function waitForHome(timeoutMs = 6000) {
    const t0 = Date.now();
    return new Promise((resolve, reject) => {
      (function poll() {
        const home = currentHome();
        if (home?.id) return resolve(home);
        if (Date.now() - t0 > timeoutMs) {
          return reject(new Error("Selecciona un hogar en la barra superior."));
        }
        setTimeout(poll, 100);
      })();
    });
  }

  // --- GraphQL comunes ---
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
      createTarea(input: $input) { id titulo hogarId usuarioId juniorId fecha }
    }
  `;

  // --- UI: convertir input#usuario en select#asignado con optgroups ---
  function convertUsuarioInputToSelect(inputId = "usuario", selectId = "asignado") {
    const orig = document.getElementById(inputId);
    if (!orig) return null;

    const sel = document.createElement("select");
    sel.id = selectId;
    sel.name = selectId;
    sel.className = orig.className || "form-control";

    const optNone = document.createElement("option");
    optNone.value = "";
    optNone.textContent = "— Sin asignar —";
    sel.appendChild(optNone);

    orig.replaceWith(sel);

    // Mantener accesibilidad del label
    const lbl = document.querySelector(`label[for="${inputId}"]`);
    if (lbl) lbl.setAttribute("for", selectId);

    return sel;
  }

  // --- Cargar miembros (usuarios + juniors) en un <select> ---
  async function loadAssigneeSelect(selectEl) {
    if (!selectEl) return;

    selectEl.innerHTML = "";
    const optLoading = document.createElement("option");
    optLoading.value = "";
    optLoading.textContent = "Cargando…";
    selectEl.appendChild(optLoading);

    const home = currentHome();
    if (!home?.id) throw new Error("Selecciona un hogar en la barra superior.");

    const [dataU, dataJ] = await Promise.all([
      gql(Q_USUARIOS_HOGAR, { hogarId: home.id }),
      gql(Q_JUNIORS_HOGAR,  { hogarId: home.id }),
    ]);

    // Reset
    selectEl.innerHTML = "";
    const optNone = document.createElement("option");
    optNone.value = "";
    optNone.textContent = "— Sin asignar —";
    selectEl.appendChild(optNone);

    // Usuarios
    const itemsU = dataU?.usuarioHogarByHogar?.items || [];
    const usuarios = itemsU
      .map(i => i?.usuario ? i.usuario :
                 (i?.usuarioId ? { id: i.usuarioId, nombre: "Usuario " + String(i.usuarioId).slice(0,8) } : null))
      .filter(Boolean);

    const ogU = document.createElement("optgroup");
    ogU.label = "Usuarios";
    (usuarios.length ? usuarios : [{id:"", nombre:"— No hay usuarios —", _d:true}]).forEach(u => {
      const o = document.createElement("option");
      if (u._d) { o.disabled = true; o.textContent = u.nombre; }
      else      { o.value = "U:" + u.id; o.textContent = u.nombre || u.id; }
      ogU.appendChild(o);
    });
    selectEl.appendChild(ogU);

    // Juniors
    const itemsJ = dataJ?.juniorHogarByHogar?.items || [];
    const juniors = itemsJ.map(i => i?.junior).filter(Boolean);

    const ogJ = document.createElement("optgroup");
    ogJ.label = "Juniors";
    (juniors.length ? juniors : [{id:"", nombre:"— No hay juniors —", _d:true}]).forEach(j => {
      const o = document.createElement("option");
      if (j._d) { o.disabled = true; o.textContent = j.nombre; }
      else      { o.value = "J:" + j.id; o.textContent = j.nombre || j.id; }
      ogJ.appendChild(o);
    });
    selectEl.appendChild(ogJ);
  }

  // --- Crear tarea desde un <form> con el mismo esquema que usas ---
  async function createTaskFromForm(formEl) {
    const home = currentHome();
    if (!home?.id) throw new Error("Selecciona un hogar en la barra superior.");

    const titulo      = formEl.querySelector("#titulo")?.value?.trim();
    const descripcion = formEl.querySelector("#descripcion")?.value?.trim() || null;
    const fecha       = formEl.querySelector("#fecha")?.value;
    const fechaLimite = formEl.querySelector("#fechaLimite")?.value || null;
    const prioridad   = formEl.querySelector("#prioridad")?.value || null;
    const puntuacion  = formEl.querySelector("#puntuacion")?.value ? Number(formEl.querySelector("#puntuacion").value) : null;
    const estado      = "en_progreso";

    const asignadoVal = formEl.querySelector("#asignado")?.value || "";
    let usuarioId = null, juniorId = null;
    if (asignadoVal.startsWith("U:")) usuarioId = asignadoVal.slice(2);
    if (asignadoVal.startsWith("J:")) juniorId  = asignadoVal.slice(2);

    if (!titulo)        throw new Error("El título es obligatorio.");
    if (!fecha)         throw new Error("La fecha es obligatoria.");
    if (!fechaLimite)   throw new Error("La fecha límite es obligatoria.");
    if (!prioridad)     throw new Error("Debes seleccionar una prioridad.");
    if (!asignadoVal)   throw new Error("Debes asignar la tarea a un usuario o junior.");
    if (!puntuacion && puntuacion !== 0) throw new Error("Debes ingresar una puntuación.");

    const input = {
      titulo, descripcion, fecha, fechaLimite,
      estado, prioridad, puntuacion,
      hogarId: home.id, usuarioId, juniorId,
    };

    await gql(M_CREATE_TAREA, { input });
    return true;
  }

  // --- Exposición del módulo ---
  global.Tasks = {
    waitForHome,
    convertUsuarioInputToSelect,
    loadAssigneeSelect,
    createTaskFromForm,
  };
})(window);
