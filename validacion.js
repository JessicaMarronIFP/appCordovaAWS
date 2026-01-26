/* ============================================================
   VALIDACIÓN DE TAREAS – LÓGICA PRINCIPAL
   Origen: validacion.html (separado para orden y mantenimiento)
   ============================================================ */

/* Amplify GraphQL disponible como window.gql */
const gql = window.gql;

const A = window.aws_amplify?.default || window.aws_amplify;
const Auth = (A?.Auth) || window.Auth;

/* === CONSULTAS Y MUTACIONES === */
const Q_USUARIO_HOGAR_BY_USUARIO = `
  query UsuarioHogarByUsuario($usuarioId: ID!) {
    usuarioHogarByUsuario(usuarioId: $usuarioId) { items { hogarId rol } }
  }
`;

const Q_LIST_TAREAS = `
  query ListTareas($filter: ModelTareaFilterInput, $limit: Int, $nextToken: String) {
    listTareas(filter: $filter, limit: $limit, nextToken: $nextToken) {
      items {
        id titulo fecha prioridad estado puntuacion usuarioId juniorId
        usuario { id nombre }
        junior  { id nombre }
      }
      nextToken
    }
  }
`;

const M_UPDATE_TAREA = `
  mutation UpdateTarea($input: UpdateTareaInput!) {
    updateTarea(input: $input) { id estado updatedAt }
  }
`;

/* Elementos del DOM */
const stateEl = document.getElementById('state');
const listEl  = document.getElementById('list');
const emptyEl = document.getElementById('empty');
const noAdmin = document.getElementById('noAdmin');
const homePill= document.getElementById('homePill');

/* Mostrar u ocultar estado de carga */
function setLoading(on){
  stateEl.style.display = on ? 'block' : 'none';
  stateEl.textContent = on ? 'Cargando tareas…' : '';
}

/* Pinta la prioridad como chip */
function prioChip(p){
  if (!p) return '';
  return `<span class="chip">Prioridad: ${p}</span>`;
}

/* Crea la tarjeta de una tarea */
function renderCard(t) {
  const asignadoNombre =
    t.usuario?.nombre ||
    t.junior?.nombre ||
    (t.usuarioId ? `Usuario ${t.usuarioId.slice(0,8)}` :
     t.juniorId ? `Junior ${t.juniorId.slice(0,8)}` : "—");

  const asignadoTipo = t.usuarioId ? "Usuario" : (t.juniorId ? "Junior" : "—");
  const puntos = t.puntuacion ?? "—";

  const li = document.createElement("li");
  li.className = "tcard";

  li.innerHTML = `
    <div class="trow-top">
      <h3 class="t-title">${t.titulo}</h3>
      <div class="actions">
        <button data-action="validar">Validar</button>
        <button data-action="novalida">No válida</button>
      </div>
    </div>

    <p class="t-assign"><strong>Asignado a:</strong> ${asignadoNombre} (${asignadoTipo})</p>
    <p class="t-score"><strong>Puntuación al completar:</strong> ${puntos}</p>

    <div class="chips">
      ${t.fecha ? `<span class="chip">Fecha: ${t.fecha}</span>` : ""}
      ${prioChip(t.prioridad)}
      <span class="chip">Estado: ${t.estado || "—"}</span>
    </div>
  `;

  /* Eventos botones */
  li.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("button[data-action]");
    if (!btn) return;

    const action = btn.dataset.action;
    btn.disabled = true;

    try {
      if (action === "validar") {
        await gql(M_UPDATE_TAREA, { input: { id: t.id, estado: "completada" } });
        toast("Tarea validada ✓");
      } else {
        await gql(M_UPDATE_TAREA, { input: { id: t.id, estado: "en_progreso" } });
        toast("Devuelta a en progreso");
      }

      li.style.opacity = 0.55;
      setTimeout(() => li.remove(), 180);
      setTimeout(() => {
        if (!listEl.children.length) emptyEl.style.display = "block";
      }, 220);

    } catch (e) {
      console.error(e);
      alert(e?.errors?.[0]?.message || e?.message || "No se pudo actualizar la tarea");
    } finally {
      btn.disabled = false;
    }
  });

  return li;
}

/* Obtiene ID del usuario */
async function getUsuarioId(){
  try {
    const u = await (Auth?.currentAuthenticatedUser?.() ?? Promise.reject());
    return u?.attributes?.sub || u?.username || null;
  } catch {
    return null;
  }
}

/* Comprueba si el usuario es admin del hogar */
async function isAdmin(hogarId){
  const uid = await getUsuarioId();
  if (!uid) return false;

  const data = await gql(Q_USUARIO_HOGAR_BY_USUARIO, { usuarioId: uid });
  const items = data?.usuarioHogarByUsuario?.items || [];
  const me = items.find(m => m?.hogarId === hogarId);

  return me?.rol === 'ADMIN';
}

/* Carga principal de la pantalla */
async function load(){
  setLoading(true);
  listEl.innerHTML = '';
  emptyEl.style.display = 'none';
  noAdmin.style.display = 'none';

  try{
    const home = await waitForHome();
    homePill.textContent = `Hogar: ${home?.nombre || home?.id || '—'}`;

    const admin = await isAdmin(home.id);
    if (!admin){
      noAdmin.style.display = 'block';
      setLoading(false);
      return;
    }

    /* Cargar tareas pendientes */
    const filter = {
      hogarId: { eq: home.id },
      estado: { eq: "pendiente" },
      eliminada: { ne: true }
    };

    let nextToken = null;
    let total = 0;

    do {
      const resp = await gql(Q_LIST_TAREAS, { filter, limit: 50, nextToken });
      const items = resp?.listTareas?.items || [];

      items.forEach(t => listEl.appendChild(renderCard(t)));
      total += items.length;

      nextToken = resp?.listTareas?.nextToken || null;
    } while (nextToken);

    if (!total) emptyEl.style.display = 'block';

  } catch (e){
    console.error(e);
    alert(e?.message || 'No se pudieron cargar las tareas.');
  } finally {
    setTimeout(()=>setLoading(false), 50);
  }
}

/* Eventos al cargar */
window.addEventListener('DOMContentLoaded', load);
window.addEventListener('homeChanged', load);