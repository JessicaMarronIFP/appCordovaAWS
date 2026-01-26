/* ============================================================
   PANTALLA: ELIMINAR TAREA
   ============================================================ */

/* ------------------------------------------------------------
    CARGA DEL LOGO EN EL HEADER
------------------------------------------------------------ */
document.addEventListener("DOMContentLoaded", async () => {
  try {
    const resp = await fetch("logo.html");
    const html = await resp.text();
    const el = document.getElementById("site-header");
    if (el) el.innerHTML = html;
  } catch (e) {
    console.error("Error cargando el logo:", e);
  }
});

/* ------------------------------------------------------------
    CONFIGURACIÓN DE AWS AMPLIFY
------------------------------------------------------------ */
(function () {
  const A = window.aws_amplify?.default || window.aws_amplify;
  const amp = A.configure ? A : A.Amplify;
  amp.configure(window.aws_exports);
})();

/* ------------------------------------------------------------
    HELPERS GENERALES
------------------------------------------------------------ */
const $ = (s) => document.querySelector(s);

const setStatus = (m, err = false) => {
  const el = $("#status");
  el.textContent = m || "";
  el.style.color = err ? "#a00" : "#697586";
};

// Convierte valores nulos en cadena vacía
const toInputDate = (v) => v || "";
const fmt = (v) => v || "—";

// Formatea "1 tarea" / "2 tareas"
const plural = (n) => (n === 1 ? "1 tarea" : `${n} tareas`);

// Actualiza contador de tareas en la interfaz
const updateCount = () => {
  $("#countTareas").textContent = tareas.length
    ? plural(tareas.length)
    : "No hay tareas en este hogar";
};

/* ------------------------------------------------------------
    QUERIES Y MUTACIONES GRAPHQL
------------------------------------------------------------ */

// Obtener tareas del hogar
const Q_TAREAS_BY_HOGAR = `
  query TareasByHogar($hogarId: ID!) {
    tareasByHogar(hogarId: $hogarId, limit: 1000) {
      items {
        id titulo descripcion fecha fechaLimite estado prioridad
        puntuacion hogarId usuarioId juniorId eliminada
      }
    }
  }
`;

// Obtener una tarea individual
const Q_GET = `
  query GetTarea($id: ID!) {
    getTarea(id: $id) {
      id titulo descripcion fecha fechaLimite estado prioridad
      puntuacion hogarId usuarioId juniorId eliminada
    }
  }
`;

// Soft delete (marcar como eliminada = true)
const M_SOFT_DELETE = `
  mutation SoftDeleteTarea($input: UpdateTareaInput!) {
    updateTarea(input: $input) { id }
  }
`;

// Usuarios del hogar
const Q_USUARIOS_HOGAR = `
  query UsuariosDeHogar($hogarId: ID!) {
    usuarioHogarByHogar(hogarId: $hogarId) {
      items { usuarioId usuario { id nombre } }
    }
  }
`;

// Juniors del hogar
const Q_JUNIORS_HOGAR = `
  query JuniorsDeHogar($hogarId: ID!) {
    juniorHogarByHogar(hogarId: $hogarId) {
      items { junior { id nombre } }
    }
  }
`;

/* ------------------------------------------------------------
    VARIABLES DE ESTADO DE LA PANTALLA
------------------------------------------------------------ */
let tareas = [];        // Todas las tareas no eliminadas
let tareaSel = null;    // Tarea seleccionada en el <select>
let nombreUsuarios = {}; 
let nombreJuniors = {};
let miembrosLoadToken = 0;
let tareasLoadToken = 0;

/* ------------------------------------------------------------
    CARGAR MIEMBROS (usuarios + juniors)
------------------------------------------------------------ */
async function cargarMiembros(hogarId) {
  const token = ++miembrosLoadToken;
  nombreUsuarios = {};
  nombreJuniors = {};

  const uniq = (arr) => {
    const map = new Map();
    arr.forEach((x) => x?.id && !map.has(x.id) && map.set(x.id, x));
    return [...map.values()];
  };

  try {
    const gql = window.gql;

    // Cargar usuarios y juniors en paralelo
    const [du, dj] = await Promise.all([
      gql(Q_USUARIOS_HOGAR, { hogarId }),
      gql(Q_JUNIORS_HOGAR, { hogarId }),
    ]);

    if (token !== miembrosLoadToken) return;

    let usuarios = uniq(
      (du?.usuarioHogarByHogar?.items || []).map((i) =>
        i?.usuario
          ? i.usuario
          : i?.usuarioId
          ? { id: i.usuarioId, nombre: "Usuario " + i.usuarioId.slice(0, 6) }
          : null
      )
    );

    let juniors = uniq(
      (dj?.juniorHogarByHogar?.items || []).map((i) => i?.junior).filter(Boolean)
    );

    usuarios.forEach((u) => (nombreUsuarios[u.id] = u.nombre || u.id));
    juniors.forEach((j) => (nombreJuniors[j.id] = j.nombre || j.id));
  } catch (e) {
    console.warn("Miembros no cargados:", e);
  }
}

/* ------------------------------------------------------------
    CARGAR LISTA DE TAREAS DEL HOGAR
------------------------------------------------------------ */
async function cargarTareasDeHogar(hogarId) {
  const token = ++tareasLoadToken;
  const sel = $("#selTarea");

  // Reset UI
  sel.innerHTML = '<option value="">— Selecciona una tarea —</option>';
  tareas = [];
  tareaSel = null;
  $("#preview").classList.add("hidden");
  $("#btnEliminar").disabled = true;
  setStatus("Cargando tareas…");

  try {
    const gql = window.gql;
    const { tareasByHogar } = await gql(Q_TAREAS_BY_HOGAR, { hogarId });

    if (token !== tareasLoadToken) return;

    // Filtrar solo tareas NO eliminadas
    tareas = (tareasByHogar?.items || []).filter((t) => t?.eliminada !== true);

    // Ordenar por fecha descendente
    tareas
      .sort((a, b) =>
        String(b.fecha || "").localeCompare(String(a.fecha || ""))
      )
      .forEach((t) => {
        const opt = document.createElement("option");
        opt.value = t.id;
        opt.textContent = t.titulo || "(sin título)";
        sel.appendChild(opt);
      });

    updateCount();
    setStatus("");
  } catch (e) {
    console.error(e);
    if (token === tareasLoadToken)
      setStatus("No se pudieron cargar las tareas.", true);
  }
}

/* ------------------------------------------------------------
    MOSTRAR VISTA PREVIA DE LA TAREA
------------------------------------------------------------ */
function pintarPreview(t) {
  const pv = $("#preview");

  if (!t) {
    pv.classList.add("hidden");
    return;
  }

  // Rellenar campos
  $("#pvTitulo").textContent = t.titulo || "(sin título)";
  const prioEl = $("#pvPrio");
  prioEl.textContent = t.prioridad || "—";
  prioEl.className = "pill prio-" + (t.prioridad || "");

  $("#pvDesc").textContent = t.descripcion || "";
  $("#pvFecha").textContent = "📅 " + fmt(t.fecha);
  $("#pvLimite").textContent = "⏳ " + fmt(t.fechaLimite);
  $("#pvEstado").textContent = "🏷️ " + fmt(t.estado?.replace("_", " "));

  let asignado = "—";
  if (t.usuarioId) asignado = "👤 " + (nombreUsuarios[t.usuarioId] || "Usuario");
  else if (t.juniorId)
    asignado = "🧒 " + (nombreJuniors[t.juniorId] || "Junior");

  $("#pvAsignado").textContent = asignado;

  pv.classList.remove("hidden");
}

/* ------------------------------------------------------------
    AL CAMBIAR SELECCIÓN DEL SELECT
------------------------------------------------------------ */
async function onSelectChange() {
  const id = $("#selTarea").value;
  $("#btnEliminar").disabled = !id;

  if (!id) {
    tareaSel = null;
    pintarPreview(null);
    setStatus("");
    return;
  }

  setStatus("Cargando tarea…");

  try {
    // Buscar en cache o cargar desde la API
    const found = tareas.find((x) => x.id === id);
    tareaSel =
      found && found.descripcion !== undefined
        ? found
        : (await window.gql(Q_GET, { id })).getTarea;

    pintarPreview(tareaSel);
    setStatus("");
  } catch (e) {
    console.error(e);
    setStatus("No se pudo cargar la tarea seleccionada.", true);
  }
}

/* ------------------------------------------------------------
    ELIMINAR (SOFT DELETE)
------------------------------------------------------------ */
async function onEliminar() {
  if (!tareaSel?.id) return;

  if (
    !confirm(
      `¿Eliminar la tarea "${tareaSel.titulo || ""}"?Esta acción no se puede deshacer.`
    )
  )
    return;

  $("#btnEliminar").disabled = true;
  setStatus("Eliminando…");

  try {
    await window.gql(M_SOFT_DELETE, {
      input: { id: tareaSel.id, eliminada: true },
    });

    setStatus("Tarea eliminada ✔️");

    // Quitar de la interfaz
    const sel = $("#selTarea");
    sel.querySelector(`option[value="${tareaSel.id}"]`)?.remove();
    tareas = tareas.filter((x) => x.id !== tareaSel.id);

    tareaSel = null;
    $("#preview").classList.add("hidden");
    $("#btnEliminar").disabled = true;
    updateCount();
  } catch (e) {
    console.error(e);
    setStatus("No se pudo eliminar.", true);
    $("#btnEliminar").disabled = false;
  }
}

/* ------------------------------------------------------------
    INICIALIZACIÓN DE LA PÁGINA
------------------------------------------------------------ */
window.addEventListener("DOMContentLoaded", async () => {
  /* --- Cargar topbar --- */
  try {
    const mount = document.getElementById("site-topbar");
    if (mount) {
      const html = await fetch("topbar.html").then((r) => r.text());
      mount.innerHTML = html;

      if (window.initTopbar) window.initTopbar(mount);
      if (window.refreshTopbar) window.refreshTopbar(mount);
    }
  } catch (e) {
    console.warn(e);
  }

  /* --- Eventos de la pantalla --- */
  $("#selTarea").addEventListener("change", onSelectChange);
  $("#btnEliminar").addEventListener("click", onEliminar);

  /* --- Esperar a que el usuario seleccione un hogar --- */
  const waitForHome = () =>
    new Promise((resolve, reject) => {
      const t0 = Date.now();
      (function poll() {
        const h = window.getCurrentHome?.();
        if (h?.id) return resolve(h);
        if (Date.now() - t0 > 6000)
          return reject(new Error("Selecciona un hogar en el topbar."));
        setTimeout(poll, 100);
      })();
    });

  try {
    const home = await waitForHome();
    await Promise.all([
      cargarMiembros(home.id),
      cargarTareasDeHogar(home.id),
    ]);
  } catch (e) {
    setStatus(e?.message || "No se pudo iniciar.", true);
  }

  /* --- Recargar cuando se cambie el hogar desde el topbar --- */
  window.addEventListener("homeChanged", async (ev) => {
    const h = ev?.detail || window.getCurrentHome?.();
    if (!h?.id) return;

    await Promise.all([
      cargarMiembros(h.id),
      cargarTareasDeHogar(h.id),
    ]);
  });

  /* --- Redirección para JUNIORS --- */
  if (typeof redigirirJunior === "function") {
    redigirirJunior("inicio.html");
  }
});