/* ============================================================
   RANKING MENSUAL - LÓGICA PRINCIPAL
   Extraído del HTML original y refactorizado
   ============================================================ */


// ---------------------------
// Utilidades de fechas
// ---------------------------
function awsDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// Rango del MES ACTUAL
function currentMonthRange(today = new Date()) {
  const first = new Date(today.getFullYear(), today.getMonth(), 1);
  const last = new Date(today.getFullYear(), today.getMonth() + 1, 0);

  first.setHours(0,0,0,0);
  last.setHours(23,59,59,999);

  return {
    start: awsDate(first),
    end: awsDate(last),
    startDate: first,
    endDate: last
  };
}

function fmtDDMM(d) {
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}`;
}

function fmtRangeText(d1, d2) {
  return `${fmtDDMM(d1)} — ${fmtDDMM(d2)}`;
}

// ---------------------------
// Helpers de topbar (idénticos)
// ---------------------------
function getCurrentHome() {
  try { return JSON.parse(localStorage.getItem("currentHome") || "null"); }
  catch { return null; }
}

function getCurrentProfile() {
  try { return JSON.parse(localStorage.getItem("currentProfile") || "null"); }
  catch { return null; }
}

// ---------------------------
// GraphQL queries
// ---------------------------
const Q_USUARIOS_HOGAR = `query Usuarios($hogarId: ID!) {
  usuarioHogarByHogar(hogarId: $hogarId) {
    items {
      usuarioId
      usuario { nombre avatarUrl }
    }
  }
}`;

const Q_JUNIORS_HOGAR = `query Juniors($hogarId: ID!) {
  juniorHogarByHogar(hogarId: $hogarId) {
    items { junior { id nombre avatarUrl } }
  }
}`;

const Q_TAREAS = `query ListTareas($filter: ModelTareaFilterInput, $limit: Int, $nextToken: String) {
  listTareas(filter: $filter, limit: $limit, nextToken: $nextToken) {
    items { usuarioId juniorId puntuacion estado updatedAt hogarId }
    nextToken
  }
}`;

const Q_RETOS = `query ListRetoCompletados($filter: ModelRetoCompletadoFilterInput, $limit: Int, $nextToken: String) {
  listRetoCompletados(filter: $filter, limit: $limit, nextToken: $nextToken) {
    items { usuarioId juniorId puntosOtorgados fecha hogarId }
    nextToken
  }
}`;

// ---------------------------
// Normalizar avatares
// ---------------------------
function normalizeAvatarUrl(raw) {
  if (!raw) return null;
  if (raw.startsWith("img/")) return raw;
  if (/https?:/.test(raw)) return raw;
  return `img/avatares/${raw}`;
}

// ---------------------------
// Obtener miembros del hogar
// ---------------------------
async function fetchMembers(hogarId) {
  const [u, j] = await Promise.all([
    window.gql(Q_USUARIOS_HOGAR, { hogarId }),
    window.gql(Q_JUNIORS_HOGAR, { hogarId })
  ]);

  const adultos = (u?.usuarioHogarByHogar?.items || []).map(x => ({
    type: "OWNER",
    id: x.usuarioId,
    nombre: x.usuario?.nombre || "Usuario",
    avatarUrl: normalizeAvatarUrl(x.usuario?.avatarUrl) || "img/Mujer2.png"
  }));

  const juniors = (j?.juniorHogarByHogar?.items || []).map(x => ({
    type: "JUNIOR",
    id: x.junior.id,
    nombre: x.junior.nombre,
    avatarUrl: normalizeAvatarUrl(x.junior.avatarUrl) || "img/nino.png"
  }));

  return [...adultos, ...juniors];
}

// ---------------------------
// Puntos de tareas completadas
// ---------------------------
async function fetchMonthlyTasks(hogarId, startAWS, endAWS) {
  const scores = new Map();
  let next = null;

  const filter = {
    hogarId: { eq: hogarId },
    estado: { eq: "completada" },
    updatedAt: { between: [startAWS + "T00:00:00Z", endAWS + "T23:59:59Z"] }
  };

  do {
    const r = await window.gql(Q_TAREAS, { filter, limit: 500, nextToken: next });
    const items = r?.listTareas?.items || [];

    for (const t of items) {
      const pts = Number(t.puntuacion) || 0;

      if (t.usuarioId)
        scores.set(`OWNER:${t.usuarioId}`, (scores.get(`OWNER:${t.usuarioId}`) || 0) + pts);

      if (t.juniorId)
        scores.set(`JUNIOR:${t.juniorId}`, (scores.get(`JUNIOR:${t.juniorId}`) || 0) + pts);
    }

    next = r?.listTareas?.nextToken || null;
  } while (next);

  return scores;
}

// ---------------------------
// Puntos de retos completados
// ---------------------------
async function fetchMonthlyChallenges(hogarId, startAWS, endAWS) {
  const scores = new Map();
  let next = null;

  const filter = {
    hogarId: { eq: hogarId },
    fecha: { between: [startAWS, endAWS] }
  };

  do {
    const r = await window.gql(Q_RETOS, { filter, limit: 500, nextToken: next });
    const items = r?.listRetoCompletados?.items || [];

    for (const rc of items) {
      const pts = Number(rc.puntosOtorgados) || 0;

      if (rc.usuarioId)
        scores.set(`OWNER:${rc.usuarioId}`, (scores.get(`OWNER:${rc.usuarioId}`) || 0) + pts);

      if (rc.juniorId)
        scores.set(`JUNIOR:${rc.juniorId}`, (scores.get(`JUNIOR:${rc.juniorId}`) || 0) + pts);
    }

    next = r?.listRetoCompletados?.nextToken || null;
  } while (next);

  return scores;
}

// ---------------------------
// Combinar mapas
// ---------------------------
function combineScores(...maps) {
  const out = new Map();
  for (const m of maps) m.forEach((v, k) => out.set(k, (out.get(k) || 0) + v));
  return out;
}

// ---------------------------
// Render
// ---------------------------
function renderHeaderRange(startDate, endDate) {
  const el = document.getElementById("rangoFechas");
  if (el) el.textContent = fmtRangeText(startDate, endDate);
}

function renderMyScore(points) {
  const el = document.getElementById("miPuntuacion");
  if (!el) return;

  el.textContent = points.toLocaleString("es-ES");
  el.classList.remove("pop");
  void el.offsetWidth;
  el.classList.add("pop");
}

function renderRanking(members, scores, myKey) {
  const ul = document.getElementById("rankingLista");
  if (!ul) return;

  let rows = members.map(m => ({
    ...m,
    puntos: scores.get(`${m.type}:${m.id}`) || 0,
    key: `${m.type}:${m.id}`
  }));

  rows.sort((a, b) => (b.puntos - a.puntos) || a.nombre.localeCompare(b.nombre));

  const max = Math.max(1, ...rows.map(r => r.puntos));

  ul.innerHTML = rows.map((d, i) => `
    <li class="usuario ${d.key === myKey ? "yo" : ""}">
      <div class="posicion">${i + 1}</div>
      <img class="avatar" src="${d.avatarUrl}" alt="${d.nombre}">
      <div class="info">
        <div class="fila">
          <span class="nombre">${d.nombre}</span>
          <span class="puntos">${d.puntos} pts</span>
        </div>
        <div class="barra">
          <div class="progreso" style="width:${Math.round((d.puntos / max) * 100)}%"></div>
        </div>
      </div>
      ${i === 0 ? `<span class="crown">👑</span>` : ""}
    </li>
  `).join("");

  const me = rows.find(r => r.key === myKey) || rows[0];
  renderMyScore(me.puntos);
}

// ---------------------------
// Controlador principal
// ---------------------------
async function loadRankingMensual() {
  try {
    const home = getCurrentHome();
    if (!home?.id) return;

    const { start, end, startDate, endDate } = currentMonthRange(new Date());
    renderHeaderRange(startDate, endDate);

    const [members, tasks, retos] = await Promise.all([
      fetchMembers(home.id),
      fetchMonthlyTasks(home.id, start, end),
      fetchMonthlyChallenges(home.id, start, end)
    ]);

    const scores = combineScores(tasks, retos);

    const profile = getCurrentProfile();
    const myKey = profile ? `${profile.type}:${profile.id}` : null;

    renderRanking(members, scores, myKey);

  } catch (e) {
    console.error("Error en ranking mensual:", e);
  }
}

// ---------------------------
// Eventos
// ---------------------------
window.addEventListener("DOMContentLoaded", loadRankingMensual);
window.addEventListener("homeChanged", loadRankingMensual);
window.addEventListener("profileChanged", loadRankingMensual);
document.getElementById("btnSemanal")?.addEventListener("click", () => {
  window.location.href = "rankingsemanal.html";
});