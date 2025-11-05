/* ====================== Utilidades de fechas ====================== */
function awsDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// Semana ACTUAL: lunes → domingo
function currentWeekRange(today = new Date()) {
  const dow = (today.getDay() + 6) % 7; // 0=Lun..6=Dom
  const monday = new Date(today);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(today.getDate() - dow);

  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  sunday.setHours(23, 59, 59, 999);

  return { start: awsDate(monday), end: awsDate(sunday), startDate: monday, endDate: sunday };
}

function toAWSDateTimeISO(d) { return new Date(d).toISOString(); }
function fmtDateRangeDDMM(d1, d2) {
  const dd = (d) => String(d.getDate()).padStart(2, "0");
  const mm = (d) => String(d.getMonth() + 1).padStart(2, "0");
  return `${dd(d1)}/${mm(d1)} — ${dd(d2)}/${mm(d2)}`;
}

/* ====================== Helpers topbar/home ====================== */
function readLocalHome() {
  try { return JSON.parse(localStorage.getItem("currentHome") || "null"); }
  catch { return null; }
}
function getCurrentProfile() {
  try { return JSON.parse(localStorage.getItem("currentProfile") || "null"); }
  catch { return null; }
}

/**
 * Versión SEGURA: usa window.getCurrentHome si existe y NO somos nosotros mismos.
 * Evita la recursión infinita que disparaba "Maximum call stack size exceeded".
 */
function safeGetHome() {
  const externalFn =
    typeof window.getCurrentHome === "function" &&
    window.getCurrentHome !== safeGetHome
      ? window.getCurrentHome
      : null;

  if (externalFn) {
    try {
      const h = externalFn();
      if (h && h.id) return h;
    } catch {
      // Ignorar y seguir con fallback
    }
  }
  // Fallback a localStorage
  return readLocalHome();
}

function waitForHome(timeoutMs = 6000, intervalMs = 150) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const tick = () => {
      const h = safeGetHome();
      if (h && h.id) return resolve(h);
      if (Date.now() - start > timeoutMs) return reject(new Error("No se pudo obtener el hogar activo."));
      setTimeout(tick, intervalMs);
    };
    tick();
  });
}

/* ====================== GraphQL ====================== */
const Q_USUARIOS_HOGAR = /* GraphQL */ `
  query UsuariosDelHogar($hogarId: ID!) {
    usuarioHogarByHogar(hogarId: $hogarId) {
      items {
        usuarioId
        usuario { nombre }
      }
    }
  }
`;
const Q_JUNIORS_HOGAR = /* GraphQL */ `
  query JuniorsDelHogar($hogarId: ID!) {
    juniorHogarByHogar(hogarId: $hogarId) {
      items { junior { id nombre avatarUrl } }
    }
  }
`;
const Q_LIST_TAREAS = /* GraphQL */ `
  query ListTareas($filter: ModelTareaFilterInput, $limit: Int, $nextToken: String) {
    listTareas(filter: $filter, limit: $limit, nextToken: $nextToken) {
      items { usuarioId juniorId puntuacion estado updatedAt hogarId }
      nextToken
    }
  }
`;
const Q_LIST_RETO_COMPLETADOS = /* GraphQL */ `
  query ListRetoCompletados($filter: ModelRetoCompletadoFilterInput, $limit: Int, $nextToken: String) {
    listRetoCompletados(filter: $filter, limit: $limit, nextToken: $nextToken) {
      items { usuarioId juniorId puntosOtorgados fecha hogarId }
      nextToken
    }
  }
`;

/* ====================== Data fetchers ====================== */
async function fetchMembers(hogarId) {
  const [u, j] = await Promise.all([
    window.gql(Q_USUARIOS_HOGAR, { hogarId }).catch(() => ({ usuarioHogarByHogar: { items: [] } })),
    window.gql(Q_JUNIORS_HOGAR,  { hogarId }).catch(() => ({ juniorHogarByHogar:  { items: [] } })),
  ]);

  const ownerFromTopbar = (getCurrentProfile()?.type === "OWNER") ? getCurrentProfile() : null;

  const usuarios = (u?.usuarioHogarByHogar?.items || [])
    .filter(x => x && x.usuarioId)
    .map(x => {
      const id = x.usuarioId;
      let nombre = x.usuario?.nombre || null;
      if (!nombre && ownerFromTopbar && ownerFromTopbar.id === id) {
        nombre = ownerFromTopbar.nombre || "Yo";
      }
      if (!nombre) {
        const suf = String(id).slice(-4).padStart(4, "•");
        nombre = `Usuario ${suf}`;
      }
      return { type: "OWNER", id, nombre, avatarUrl: null };
    });

  const juniors = (j?.juniorHogarByHogar?.items || [])
    .map(x => x?.junior).filter(Boolean)
    .map(x => ({ type: "JUNIOR", id: x.id, nombre: x.nombre || "Junior", avatarUrl: x.avatarUrl || "img/nino.png" }));

  return [...usuarios, ...juniors];
}

async function fetchWeeklyScores(hogarId, startAWSDate, endAWSDate) {
  const [y1,m1,d1] = startAWSDate.split("-").map(Number);
  const [y2,m2,d2] = endAWSDate.split("-").map(Number);
  const startDt = new Date(Date.UTC(y1, m1 - 1, d1, 0, 0, 0, 0));
  const endDt   = new Date(Date.UTC(y2, m2 - 1, d2, 23, 59, 59, 999));
  const startISO = toAWSDateTimeISO(startDt);
  const endISO   = toAWSDateTimeISO(endDt);

  const scores = new Map();
  let nextToken = null;

  const baseFilter = {
    hogarId:   { eq: hogarId },
    estado:    { eq: "completada" },
    updatedAt: { between: [startISO, endISO] }
  };

  do {
    const resp = await window.gql(Q_LIST_TAREAS, { filter: baseFilter, limit: 500, nextToken });
    const items = resp?.listTareas?.items || [];
    for (const t of items) {
      const pts = Number(t?.puntuacion) || 0;
      if (t?.usuarioId) {
        const k = `OWNER:${t.usuarioId}`;
        scores.set(k, (scores.get(k) || 0) + pts);
      }
      if (t?.juniorId) {
        const k = `JUNIOR:${t.juniorId}`;
        scores.set(k, (scores.get(k) || 0) + pts);
      }
    }
    nextToken = resp?.listTareas?.nextToken || null;
  } while (nextToken);

  return scores;
}

async function fetchWeeklyChallengeScores(hogarId, startAWSDate, endAWSDate) {
  const scores = new Map();
  let nextToken = null;

  const baseFilter = {
    hogarId: { eq: hogarId },
    fecha:   { between: [startAWSDate, endAWSDate] } // AWSDate "YYYY-MM-DD"
  };

  do {
    const resp = await window.gql(Q_LIST_RETO_COMPLETADOS, { filter: baseFilter, limit: 500, nextToken });
    const items = resp?.listRetoCompletados?.items || [];
    for (const rc of items) {
      const pts = Number(rc?.puntosOtorgados) || 0;
      if (rc?.usuarioId) {
        const k = `OWNER:${rc.usuarioId}`;
        scores.set(k, (scores.get(k) || 0) + pts);
      }
      if (rc?.juniorId) {
        const k = `JUNIOR:${rc.juniorId}`;
        scores.set(k, (scores.get(k) || 0) + pts);
      }
    }
    nextToken = resp?.listRetoCompletados?.nextToken || null;
  } while (nextToken);

  return scores;
}

function mergeScores(...maps) {
  const out = new Map();
  for (const m of maps) m.forEach((v, k) => out.set(k, (out.get(k) || 0) + v));
  return out;
}

/* ====================== Render ====================== */
function setLoading(on, msg = "Cargando ranking…") {
  const state = document.getElementById("state");
  if (!state) return;
  state.style.display = on ? "block" : "none";
  state.textContent = on ? msg : "";
}
function renderHeaderRangeText(startDate, endDate) {
  const el = document.getElementById("rangoFechas");
  if (el) el.textContent = fmtDateRangeDDMM(startDate, endDate);
}
function renderMine(points) {
  const el = document.getElementById("miPuntuacion");
  if (!el) return;
  el.textContent = (points || 0).toLocaleString("es-ES");
  el.classList.remove("pop");
  void el.offsetWidth;
  el.classList.add("pop");
}

function renderRanking(members, scores, myKey) {
  const ul = document.getElementById("rankingLista");
  if (!ul) return;

  const rows = members.map(m => {
    const k = `${m.type}:${m.id}`;
    return { ...m, puntos: scores.get(k) || 0, key: k };
  });

  rows.sort((a, b) => (b.puntos - a.puntos) || a.nombre.localeCompare(b.nombre));
  const max = Math.max(1, ...rows.map(r => r.puntos));

  ul.innerHTML = rows.map((d, i) => `
    <li class="usuario ${i === 0 ? 'top1' : ''} ${d.key === myKey ? 'yo' : ''}">
      <div class="posicion">${i + 1}</div>
      <img class="avatar" src="${d.avatarUrl || 'img/Mujer2.png'}" alt="${d.nombre}">
      <div class="info">
        <div class="fila">
          <span class="nombre">${d.nombre}</span>
          <span class="puntos">${d.puntos.toLocaleString('es-ES')} pts</span>
        </div>
        <div class="barra">
          <div class="progreso" style="width:${Math.round((d.puntos / max) * 100)}%"></div>
        </div>
      </div>
      ${i === 0 ? '<span class="crown" aria-hidden="true">👑</span>' : ''}
    </li>
  `).join('');
}

/* ====================== Controlador principal ====================== */
async function loadRanking() {
  try {
    setLoading(true);
    const home = await waitForHome();

    const nombreEl = document.getElementById("nombreHogar");
    if (nombreEl && home?.nombre) nombreEl.textContent = home.nombre;

    const { start, end, startDate, endDate } = currentWeekRange(new Date());
    renderHeaderRangeText(startDate, endDate);

    const [members, tareaScores, retoScores] = await Promise.all([
      fetchMembers(home.id),
      fetchWeeklyScores(home.id, start, end),
      fetchWeeklyChallengeScores(home.id, start, end),
    ]);

    const scores = mergeScores(tareaScores, retoScores);

    const profile = getCurrentProfile(); // { type: "OWNER"|"JUNIOR", id }
    const myKey = (profile?.type && profile?.id) ? `${profile.type}:${profile.id}` : null;
    const myPoints = myKey ? (scores.get(myKey) || 0) : 0;

    renderMine(myPoints);
    renderRanking(members, scores, myKey);
  } catch (e) {
    console.error(e);
    alert(e?.message || "No se pudo cargar el ranking.");
  } finally {
    setLoading(false);
  }
}

/* ====================== Eventos ====================== */
window.addEventListener("DOMContentLoaded", loadRanking);
window.addEventListener("homeChanged", loadRanking);
window.addEventListener("profileChanged", loadRanking);
