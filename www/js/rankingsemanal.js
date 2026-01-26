/* ============================================================
   RANKING SEMANAL - igual que mensual pero por semana
   ============================================================ */

/* ---------- 1) Fechas ---------- */

// "YYYY-MM-DD"
function awsDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// Semana actual (lunes → domingo)
function currentWeekRange(today = new Date()) {
  const dow = (today.getDay() + 6) % 7; // 0 = lunes
  const monday = new Date(today);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(today.getDate() - dow);

  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  sunday.setHours(23, 59, 59, 999);

  return {
    start: awsDate(monday),
    end: awsDate(sunday),
    startDate: monday,
    endDate: sunday,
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

/* ---------- 2) Helpers topbar/profile ---------- */

function getCurrentHome() {
  if (typeof window.getCurrentHome === "function") {
    const h = window.getCurrentHome();
    if (h && h.id) return h;
  }
  try {
    return JSON.parse(localStorage.getItem("currentHome") || "null");
  } catch {
    return null;
  }
}

function getCurrentProfile() {
  if (typeof window.getCurrentProfile === "function") {
    const p = window.getCurrentProfile();
    if (p && p.id) return p;
  }
  try {
    return JSON.parse(localStorage.getItem("currentProfile") || "null");
  } catch {
    return null;
  }
}

/* ---------- 3) GraphQL queries ---------- */

const Q_USUARIOS_HOGAR = /* GraphQL */ `
  query UsuariosDelHogar($hogarId: ID!) {
    usuarioHogarByHogar(hogarId: $hogarId) {
      items {
        usuarioId
        usuario {
          nombre
          avatarUrl
        }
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

const Q_TAREAS = /* GraphQL */ `
  query ListTareas($filter: ModelTareaFilterInput, $limit: Int, $nextToken: String) {
    listTareas(filter: $filter, limit: $limit, nextToken: $nextToken) {
      items { usuarioId juniorId puntuacion estado updatedAt hogarId }
      nextToken
    }
  }
`;

const Q_RETOS = /* GraphQL */ `
  query ListRetoCompletados($filter: ModelRetoCompletadoFilterInput, $limit: Int, $nextToken: String) {
    listRetoCompletados(filter: $filter, limit: $limit, nextToken: $nextToken) {
      items { usuarioId juniorId puntosOtorgados fecha hogarId }
      nextToken
    }
  }
`;

/* ---------- 4) Avatares & miembros ---------- */

function normalizeAvatarUrl(raw) {
  if (!raw) return null;
  if (raw.startsWith("img/")) return raw;
  if (/^https?:\/\//.test(raw)) return raw;
  return `img/avatares/${raw}`;
}

async function fetchMembers(hogarId) {
  const gql = window.gql;
  if (!gql) throw new Error("gql no disponible (API GraphQL)");

  const [u, j] = await Promise.all([
    gql(Q_USUARIOS_HOGAR, { hogarId }).catch(() => ({
      usuarioHogarByHogar: { items: [] },
    })),
    gql(Q_JUNIORS_HOGAR, { hogarId }).catch(() => ({
      juniorHogarByHogar: { items: [] },
    })),
  ]);

  const profileTopbar = getCurrentProfile();

  const usuarios = (u?.usuarioHogarByHogar?.items || [])
    .filter(x => x && x.usuarioId)
    .map(x => {
      const id = x.usuarioId;

      let nombre = x.usuario?.nombre || null;
      if (!nombre && profileTopbar && profileTopbar.type === "OWNER" && profileTopbar.id === id) {
        nombre = profileTopbar.nombre || "Yo";
      }
      if (!nombre) {
        const suf = String(id).slice(-4).padStart(4, "•");
        nombre = `Usuario ${suf}`;
      }

      let avatarUrl =
        (profileTopbar && profileTopbar.type === "OWNER" && profileTopbar.id === id && profileTopbar.avatarUrl) ||
        normalizeAvatarUrl(x.usuario?.avatarUrl) ||
        "img/Mujer2.png";

      return { type: "OWNER", id, nombre, avatarUrl };
    });

  const juniors = (j?.juniorHogarByHogar?.items || [])
    .map(x => x?.junior)
    .filter(Boolean)
    .map(x => ({
      type: "JUNIOR",
      id: x.id,
      nombre: x.nombre || "Junior",
      avatarUrl: normalizeAvatarUrl(x.avatarUrl) || "img/nino.png",
    }));

  return [...usuarios, ...juniors];
}

/* ---------- 5) Puntos tareas + retos de la semana ---------- */

async function fetchWeeklyTasks(hogarId, startAWS, endAWS) {
  const gql = window.gql;
  if (!gql) throw new Error("gql no disponible (API GraphQL)");

  const scores = new Map();
  let next = null;

  const filter = {
    hogarId: { eq: hogarId },
    estado: { eq: "completada" },
    updatedAt: { between: [startAWS + "T00:00:00Z", endAWS + "T23:59:59Z"] },
  };

  do {
    const r = await gql(Q_TAREAS, { filter, limit: 500, nextToken: next });
    const items = r?.listTareas?.items || [];

    for (const t of items) {
      const pts = Number(t.puntuacion) || 0;

      if (t.usuarioId) {
        const k = `OWNER:${t.usuarioId}`;
        scores.set(k, (scores.get(k) || 0) + pts);
      }
      if (t.juniorId) {
        const k = `JUNIOR:${t.juniorId}`;
        scores.set(k, (scores.get(k) || 0) + pts);
      }
    }

    next = r?.listTareas?.nextToken || null;
  } while (next);

  return scores;
}

async function fetchWeeklyChallenges(hogarId, startAWS, endAWS) {
  const gql = window.gql;
  if (!gql) throw new Error("gql no disponible (API GraphQL)");

  const scores = new Map();
  let next = null;

  const filter = {
    hogarId: { eq: hogarId },
    fecha: { between: [startAWS, endAWS] },
  };

  do {
    const r = await gql(Q_RETOS, { filter, limit: 500, nextToken: next });
    const items = r?.listRetoCompletados?.items || [];

    for (const rc of items) {
      const pts = Number(rc.puntosOtorgados) || 0;

      if (rc.usuarioId) {
        const k = `OWNER:${rc.usuarioId}`;
        scores.set(k, (scores.get(k) || 0) + pts);
      }
      if (rc.juniorId) {
        const k = `JUNIOR:${rc.juniorId}`;
        scores.set(k, (scores.get(k) || 0) + pts);
      }
    }

    next = r?.listRetoCompletados?.nextToken || null;
  } while (next);

  return scores;
}

function combineScores(...maps) {
  const out = new Map();
  for (const m of maps) m.forEach((v, k) => out.set(k, (out.get(k) || 0) + v));
  return out;
}

/* ---------- 6) Render ---------- */

function setLoading(on, msg = "Cargando ranking…") {
  const state = document.getElementById("state");
  if (!state) return;
  state.style.display = on ? "block" : "none";
  state.textContent = on ? msg : "";
}

function renderHeaderRange(startDate, endDate) {
  const el = document.getElementById("rangoFechas");
  if (el) el.textContent = fmtRangeText(startDate, endDate);
}

function renderMyScore(points) {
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

  if (!members.length) {
    ul.innerHTML = `
      <li class="usuario">
        <div class="info">
          <span class="nombre">Todavía no hay miembros en este hogar.</span>
        </div>
      </li>`;
    renderMyScore(0);
    return;
  }

  let rows = members.map(m => ({
    ...m,
    puntos: scores.get(`${m.type}:${m.id}`) || 0,
    key: `${m.type}:${m.id}`,
  }));

  rows.sort((a, b) => (b.puntos - a.puntos) || a.nombre.localeCompare(b.nombre));

  const max = Math.max(1, ...rows.map(r => r.puntos));

  ul.innerHTML = rows
    .map((d, i) => `
      <li class="usuario ${d.key === myKey ? "yo" : ""}">
        <div class="posicion">${i + 1}</div>
        <img class="avatar" src="${d.avatarUrl}" alt="${d.nombre}">
        <div class="info">
          <div class="fila">
            <span class="nombre">${d.nombre}</span>
            <span class="puntos">${d.puntos.toLocaleString("es-ES")} pts</span>
          </div>
          <div class="barra">
            <div class="progreso" style="width:${Math.round((d.puntos / max) * 100)}%"></div>
          </div>
        </div>
        ${i === 0 ? `<span class="crown" aria-hidden="true">👑</span>` : ""}
      </li>
    `)
    .join("");

  const me = rows.find(r => r.key === myKey) || { puntos: 0 };
  renderMyScore(me.puntos);
}

/* ---------- 7) Controlador principal ---------- */

async function loadRankingSemanal() {
  const state = document.getElementById("state");
  try {
    setLoading(true, "Cargando ranking…");

    const home = getCurrentHome();
    if (!home?.id) throw new Error("No hay un hogar activo.");

    // ❌ QUITADO: ya NO usamos nombreHogar en esta pantalla
    // (la píldora homePill ya muestra el hogar)
    // const nombreEl = document.getElementById("nombreHogar");
    // if (nombreEl && home.nombre) nombreEl.textContent = home.nombre;

    const { start, end, startDate, endDate } = currentWeekRange(new Date());
    renderHeaderRange(startDate, endDate);

    const [members, tareaScores, retoScores] = await Promise.all([
      fetchMembers(home.id),
      fetchWeeklyTasks(home.id, start, end),
      fetchWeeklyChallenges(home.id, start, end),
    ]);

    const scores = combineScores(tareaScores, retoScores);
    const profile = getCurrentProfile();
    const myKey = (profile?.type && profile?.id) ? `${profile.type}:${profile.id}` : null;

    renderRanking(members, scores, myKey);

    setLoading(false);
  } catch (e) {
    console.error("Error ranking semanal:", e);
    if (state) {
      state.style.display = "block";
      state.textContent = e?.message || "Error cargando ranking.";
    }
  }
}

/* ---------- 8) Eventos ---------- */

document.addEventListener("DOMContentLoaded", loadRankingSemanal);
window.addEventListener("homeChanged", loadRankingSemanal);
window.addEventListener("profileChanged", loadRankingSemanal);

// Esto estaba en tu archivo. Lo dejo tal cual para no cambiar nada.
// OJO: en tu HTML el botón es btnVerRankingMensual, así que este puede no existir.
document.getElementById("btnMensual")?.addEventListener("click", () => {
  window.location.href = "rankingmensual.html";
});