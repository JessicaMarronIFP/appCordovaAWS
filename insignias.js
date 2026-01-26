/* =============================================================
   INSIGNIAS.JS (niveles: PLATA=Nivel 1, BRONCE=Nivel 2, ORO=Nivel 3)
   - Conecta con Amplify (usa window.aws_exports ya cargado)
   - Calcula logros automáticamente leyendo Tareas/Movimientos
   - Aplica "gating": nivel 2 solo tras nivel 1; nivel 3 solo tras nivel 2
   - Guarda progreso en BadgeProgress (id = `${hogarId}#${profileId}`)
   - Renderiza la tabla dentro de #tablaInsignias
   - Depende de topbar.js: getCurrentHome(), getCurrentProfile()
   ============================================================= */

(function () {
  // ---------- Utils Amplify ----------
  async function waitForAmplify(timeoutMs = 10000) {
    return new Promise((resolve, reject) => {
      const t0 = Date.now();
      (function poll() {
        const A = window.aws_amplify || window.Amplify || window.aws_amplify_default;
        if (A?.Auth && A?.API && A?.graphqlOperation) return resolve(A);
        if (Date.now() - t0 > timeoutMs) return reject(new Error("Amplify no disponible"));
        setTimeout(poll, 60);
      })();
    });
  }

  function todayISO() {
    const d = new Date();
    return d.toISOString();
  }

  function fmtDate(d) {
    return new Date(d).toISOString().slice(0, 10);
  }

  function addDays(d, n) {
    const x = new Date(d);
    x.setDate(x.getDate() + n);
    return x;
  }

  function startOfWeek(d) {
    const x = new Date(d);
    // semana que empieza lunes
    const day = (x.getDay() + 6) % 7; // 0..6 (0=lunes)
    x.setHours(0, 0, 0, 0);
    x.setDate(x.getDate() - day);
    return x;
  }

  function between(date, a, b) {
    const t = +new Date(date);
    return t >= +new Date(a) && t <= +new Date(b);
  }

  // ---------- GraphQL ----------

  // TAREAS POR HOGAR (luego filtramos por usuario/junior en JS)
  const Q_TAREAS_BY_HOGAR = /* GraphQL */ `
    query TareasByHogar($hogarId: ID!, $nextToken: String) {
      tareasByHogar(hogarId: $hogarId, limit: 1000, nextToken: $nextToken) {
        items {
          id
          titulo
          estado
          fecha
          fechaLimite
          updatedAt
          hogarId
          usuarioId
          juniorId
          eliminada
        }
        nextToken
      }
    }
  `;

  // MOVIMIENTOS POR PERSONA+MES (luego filtramos por hogar en JS)
  const Q_MOVS_BY_PERSONA_MES = /* GraphQL */ `
    query MovimientosByPersonaByMes($key: String!, $limit: Int, $nextToken: String) {
      movimientosByPersonaByMes(byPersonaByMes: $key, limit: $limit, nextToken: $nextToken) {
        items {
          id
          hogarId
          usuarioId
          juniorId
          tipo
          origen
          puntos
          mes
          createdAt
        }
        nextToken
      }
    }
  `;

  const Q_GET_BADGE = /* GraphQL */ `
    query GetBadge($id: ID!) {
      getBadgeProgress(id: $id) {
        id hogarId profileId completedJSON updatedAt
      }
    }
  `;

  const M_CREATE_BADGE = /* GraphQL */ `
    mutation CreateBadge($input: CreateBadgeProgressInput!) {
      createBadgeProgress(input: $input) { id completedJSON updatedAt }
    }
  `;

  const M_UPDATE_BADGE = /* GraphQL */ `
    mutation UpdateBadge($input: UpdateBadgeProgressInput!) {
      updateBadgeProgress(input: $input) { id completedJSON updatedAt }
    }
  `;

  // ---------- Fetch helpers ----------
  async function pagedQuery(API, query, variables) {
    let items = [];
    let nextToken = null;
    do {
      const res = await API.graphql({
        query,
        variables: { ...variables, nextToken },
        authMode: "AMAZON_COGNITO_USER_POOLS",
      });
      const key = Object.keys(res.data)[0];
      const page = res.data[key];
      if (page?.items) items = items.concat(page.items);
      nextToken = page?.nextToken || null;
    } while (nextToken);
    return items;
  }

  // 🔴 AHORA TODO VA FILTRADO POR HOGAR + PERSONA
  async function loadPersonaData(Amplify) {
    const { Auth, API } = Amplify;

    const home = window.getCurrentHome?.() || null;
    const profile = window.getCurrentProfile?.() || null;
    if (!home || !profile) throw new Error("Falta hogar o perfil activo");

    const user = await Auth.currentAuthenticatedUser();
    const ownerId = user?.attributes?.sub || user?.username;

    // Persona lógica (OWNER vs JUNIOR)
    const persona =
      profile?.type === "JUNIOR"
        ? { type: "JUNIOR", id: profile.id, ownerId }
        : { type: "OWNER", id: ownerId, ownerId };

    // 1) TAREAS DEL HOGAR, filtradas por persona y no eliminadas
    const tareasHogar = await pagedQuery(API, Q_TAREAS_BY_HOGAR, { hogarId: home.id });

    const tareasPersona = tareasHogar.filter((t) => {
      if (t.eliminada) return false;
      if (persona.type === "JUNIOR") return t.juniorId === persona.id;
      return t.usuarioId === persona.id; // OWNER
    });

    // 2) MOVIMIENTOS DEL HOGAR (últimos 3 meses), usando índice byPersonaByMes y filtrando hogar en JS
    const now = new Date();
    const months = [0, -1, -2].map((off) => {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + off, 1));
      return d.toISOString().slice(0, 10); // "YYYY-MM-01"
    });

    let movimientosPersona = [];
    for (const mes of months) {
      const key = `${persona.id}#${mes}`; // así se construye byPersonaByMes
      const page = await pagedQuery(API, Q_MOVS_BY_PERSONA_MES, {
        key,
        limit: 1000,
      });

      const soloPersonaYHogar = page.filter((m) => {
        if (m.hogarId !== home.id) return false;
        if (persona.type === "JUNIOR") return m.juniorId === persona.id;
        return m.usuarioId === persona.id;
      });

      movimientosPersona = movimientosPersona.concat(soloPersonaYHogar);
    }

    return { home, persona, tareas: tareasPersona, movimientos: movimientosPersona };
  }

  // ---------- Evaluadores de logros ----------
  function asDate(s) {
    try {
      return new Date(s);
    } catch {
      return null;
    }
  }

  function tasksCompleted(tareas) {
    return tareas.filter((t) => (t.estado || "").toUpperCase().includes("COMPLETA")).length;
  }

  function tasksOnTimeSequence(tareas, n) {
    const sorted = [...tareas].sort((a, b) => +asDate(a.updatedAt) - +asDate(b.updatedAt));
    let run = 0;
    for (const t of sorted) {
      const isDone = (t.estado || "").toUpperCase().includes("COMPLETA");
      if (!isDone) {
        run = 0;
        continue;
      }
      const ok = t.fechaLimite ? new Date(t.updatedAt) <= new Date(t.fechaLimite) : true;
      if (ok) {
        run += 1;
        if (run >= n) return true;
      } else run = 0;
    }
    return false;
  }

  function fiveDayStreak(tareas) {
    const doneByDay = new Set(
      tareas
        .filter((t) => (t.estado || "").toUpperCase().includes("COMPLETA"))
        .map((t) => fmtDate(t.updatedAt || t.fecha)) // fallback fecha
    );
    for (let offset = 0; offset <= 25; offset++) {
      let ok = true;
      for (let k = 0; k < 5; k++) {
        const d = fmtDate(addDays(new Date(), -(offset + k)));
        if (!doneByDay.has(d)) {
          ok = false;
          break;
        }
      }
      if (ok) return true;
    }
    return false;
  }

  function allWeekOnTime(tareas) {
    const start = startOfWeek(new Date());
    const end = addDays(start, 6);
    const weekTasks = tareas.filter((t) => between(t.fecha, start, end));
    if (weekTasks.length === 0) return false;
    for (const t of weekTasks) {
      const isDone = (t.estado || "").toUpperCase().includes("COMPLETA");
      if (!isDone) return false;
      if (t.fechaLimite && new Date(t.updatedAt) > new Date(t.fechaLimite)) return false;
    }
    return true;
  }

  function hundredTasks(tareas) {
    return tasksCompleted(tareas) >= 100;
  }

  function noFailuresMonth(tareas) {
    const start = new Date();
    start.setDate(1);
    const end = new Date();
    end.setMonth(end.getMonth() + 1, 0);
    for (const t of tareas) {
      if (!between(t.fecha, start, end)) continue;
      const estado = (t.estado || "").toUpperCase();
      if (estado.includes("FALL")) return false;
      if (t.fechaLimite && new Date(t.updatedAt) > new Date(t.fechaLimite)) return false;
    }
    return true;
  }

  function computeBalances(movimientos) {
    const sorted = [...movimientos].sort(
      (a, b) => +new Date(a.createdAt) - +new Date(b.createdAt)
    );
    let balance = 0;
    const timeline = []; // { date, balance, origen }
    for (const m of sorted) {
      const sign = m.tipo === "GANADO" ? +1 : -1;
      balance += sign * (m.puntos || 0);
      timeline.push({ date: new Date(m.createdAt), balance, origen: m.origen });
    }
    return timeline;
  }

  function held100ForAWeek(timeline) {
    if (!timeline.length) return false;
    for (let i = 0; i < timeline.length; i++) {
      const start = timeline[i].date;
      const end = addDays(start, 7);
      let ok = true;
      for (const p of timeline) {
        if (p.date >= start && p.date <= end) {
          if (p.balance < 100) {
            ok = false;
            break;
          }
        }
      }
      if (ok && timeline[timeline.length - 1].balance >= 100) return true;
    }
    return false;
  }

  function tenRedemptionsWithoutZero(timeline) {
    let count = 0;
    for (const p of timeline) {
      if (p.origen === "CANJE_RECOMPENSA" && p.balance >= 0) count += 1;
    }
    return count >= 10;
  }

  function visitedCoreSections() {
    try {
      const a = localStorage.getItem("visited:inicio") === "1";
      const b = localStorage.getItem("visited:tareas") === "1";
      const c = localStorage.getItem("visited:ranking") === "1";
      const d = localStorage.getItem("visited:recompensas") === "1";
      return a && b && c && d;
    } catch {
      return false;
    }
  }

  // ---------- Definición de logros ----------
  const TIER_LABELS = {
    BRONCE: "Nivel 1",
    PLATA: "Nivel 2",
    ORO: "Nivel 3",
  };
  const TIER_ORDER = ["BRONCE", "PLATA", "ORO"];

  const ACHIEVEMENTS = [
    // Nivel 1 (PLATA)
    {
      code: "FIRST_TASK",
      tier: "BRONCE",
      emoji: "🧹",
      name: "Mini Héroe del Hogar",
      desc: "Completa tu primera tarea.",
      eval: ({ tareas }) => tasksCompleted(tareas) >= 1,
    },

    {
      code: "THREE_ON_TIME",
      tier: "BRONCE",
      emoji: "⏰",
      name: "Relojito",
      desc: "Entrega 3 tareas seguidas a tiempo.",
      eval: ({ tareas }) => tasksOnTimeSequence(tareas, 3),
    },

    {
      code: "CURIOUS",
      tier: "BRONCE",
      emoji: "🔍",
      name: "Curioso",
      desc: "Visita Inicio, Tareas, Ranking y Recompensas.",
      eval: () => visitedCoreSections(),
    },

    // Nivel 2 (BRONCE)
    {
      code: "FIVE_DAY_STREAK",
      tier: "PLATA",
      emoji: "⚡",
      name: "Racha de Poder",
      desc: "Cumple tareas 5 días seguidos.",
      eval: ({ tareas }) => fiveDayStreak(tareas),
    },

    {
      code: "WEEK_ALL_ONTIME",
      tier: "PLATA",
      emoji: "🚀",
      name: "Nunca Tarde",
      desc: "Completa todas tus tareas de la semana a tiempo.",
      eval: ({ tareas }) => allWeekOnTime(tareas),
    },

    {
      code: "SAVE_100_WEEK",
      tier: "PLATA",
      emoji: "💰",
      name: "Ahorrista Experto",
      desc: "Mantén 100 puntos sin gastarlos durante una semana.",
      eval: ({ timeline }) => held100ForAWeek(timeline),
    },

    // Nivel 3 (ORO)
    {
      code: "HUNDRED_TASKS",
      tier: "ORO",
      emoji: "🏠",
      name: "Leyenda del Hogar",
      desc: "Completa 100 tareas.",
      eval: ({ tareas }) => hundredTasks(tareas),
    },

    {
      code: "NO_FAILS_MONTH",
      tier: "ORO",
      emoji: "🕰️",
      name: "Reloj Maestro",
      desc: "No falles ninguna tarea en todo un mes.",
      eval: ({ tareas }) => noFailuresMonth(tareas),
    },

    {
      code: "TEN_REDEMPTIONS_OK",
      tier: "ORO",
      emoji: "👑",
      name: "Maestro del Canje",
      desc: "Canjea 10 recompensas sin quedarte sin puntos.",
      eval: ({ timeline }) => tenRedemptionsWithoutZero(timeline),
    },
  ];

  function tierLabel(tier) {
    return TIER_LABELS[tier] || tier;
  }

  // ---------- Gating y render ----------
  function computeTierGating(results) {
    const byTier = results.reduce((acc, r) => {
      (acc[r.tier] = acc[r.tier] || []).push(r);
      return acc;
    }, {});

    const rawCompleted = {};
    for (const tier of TIER_ORDER) {
      const list = byTier[tier] || [];
      rawCompleted[tier] = list.length > 0 && list.every((x) => x.completed);
    }

    const unlocked = {};
    unlocked["BRONCE"] = true;
    unlocked["PLATA"] = rawCompleted["BRONCE"] === true;
    unlocked["ORO"] = rawCompleted["BRONCE"] === true && rawCompleted["PLATA"] === true;

    const levelFlags = {
      nivel1: rawCompleted["BRONCE"],
      nivel2: rawCompleted["BRONCE"] && rawCompleted["PLATA"],
      nivel3: rawCompleted["BRONCE"] && rawCompleted["PLATA"] && rawCompleted["ORO"],
    };

    return { byTier, rawCompleted, unlocked, levelFlags };
  }

function renderInsignias(container, results, unlocked) {
  container.innerHTML = "";

  // Agrupamos logros por tier
  const byTier = {};
  for (const r of results) {
    byTier[r.tier] = byTier[r.tier] || [];
    byTier[r.tier].push(r);
  }

  // Mapeo niveles visuales -> tiers de la lógica (NO tocamos nada de ACHIEVEMENTS)
  const levelToTier = {
    1: "BRONCE", // Nivel 1
    2: "PLATA",  // Nivel 2
    3: "ORO",    // Nivel 3
  };

  // Contenedor principal
  const wrapper = document.createElement("div");
  wrapper.className = "insignias-ui";

  // Dos filas: 1–3 y 4–5
  const fila1 = document.createElement("div");
  fila1.className = "insignias-row";

  const fila2 = document.createElement("div");
  fila2.className = "insignias-row";

  // Zona de detalle (logros / mensaje)
  const detalle = document.createElement("div");
  detalle.className = "insignias-detalle";

  wrapper.appendChild(fila1);
  wrapper.appendChild(fila2);
  wrapper.appendChild(detalle);
  container.appendChild(wrapper);

  // Función para pintar el contenido de un nivel
  function mostrarNivel(level) {
    // Resaltar insignia activa
    wrapper.querySelectorAll(".insignia-btn").forEach((btn) => {
      btn.classList.toggle("activa", btn.dataset.level === String(level));
    });

    // Niveles 4 y 5 -> solo mensaje bloqueado
    if (level === 4 || level === 5) {
      detalle.innerHTML = `
        <div class="bloque-nivel">
          <p class="mensaje-bloqueado-nivel">
            🔒 Desbloquea los niveles anteriores para descrubrir nuevos retos.
          </p>
        </div>
      `;
      return;
    }

    // Niveles 1, 2 y 3 -> usamos la lógica de tiers ya existente
    const tier = levelToTier[level];
    const list = byTier[tier] || [];
    const isUnlocked = !!unlocked[tier];
    const conseguidas = isUnlocked ? list.filter((x) => x.completed).length : 0;
    const total = list.length;
    const progreso =
      total === 0 ? 0 : Math.round((conseguidas / total) * 100);

    const bloque = document.createElement("div");

    bloque.innerHTML = `
      <h2 class="nivel">Nivel ${level} ${isUnlocked ? "" : "🔒"}</h2>
      <div class="barra-progreso">
        <div class="relleno" style="width:${progreso}%;"></div>
      </div>
      <p class="porcentaje">${conseguidas} de ${total} logros conseguidos${
        isUnlocked ? "" : " · Nivel bloqueado"
      }</p>
    `;

    const bloqueNivel = document.createElement("div");
    bloqueNivel.classList.add("bloque-nivel");

    for (const item of list) {
      const active = isUnlocked && item.completed;
      const card = document.createElement("div");
      card.className = "logro" + (active ? " activa" : " bloqueada");
      card.innerHTML = `
        <span class="emoji">${item.emoji}</span>
        <div class="info-logro">
          <p class="nombre">${item.name}</p>
          <p class="desc">${item.desc}${
            isUnlocked ? "" : " · Completa el nivel anterior"
          }</p>
        </div>
      `;
      bloqueNivel.appendChild(card);
    }

    bloque.appendChild(bloqueNivel);

    detalle.innerHTML = "";
    detalle.appendChild(bloque);
  }

  // Crear botones de las 5 insignias
  for (let level = 1; level <= 5; level++) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "insignia-btn";
    btn.dataset.level = String(level);

    // Cambia la ruta si tus imágenes están en /img/
    btn.innerHTML = `<img src="img/insignias/nivel${level}.png" alt="Insignia nivel ${level}">`;

    btn.addEventListener("click", () => mostrarNivel(level));

    if (level <= 3) {
      fila1.appendChild(btn); // 1, 2, 3 en la fila superior
    } else {
      fila2.appendChild(btn); // 4, 5 en la fila inferior
    }
  }

  // Mostrar por defecto el nivel 1
  mostrarNivel(1);
}



  // ---------- Persistencia BadgeProgress ----------
  async function loadBadgeProgress(API, hogarId, profileId) {
    const id = `${hogarId}#${profileId}`;
    try {
      const res = await API.graphql({
        query: Q_GET_BADGE,
        variables: { id },
        authMode: "AMAZON_COGNITO_USER_POOLS",
      });
      return res?.data?.getBadgeProgress || null;
    } catch (e) {
      console.warn("getBadgeProgress:", e);
      return null;
    }
  }

  async function saveBadgeProgress(API, hogarId, profileId, json, existing) {
    const payload = {
      badges: json.badges,
      levels: json.levels,
      lastComputedAt: todayISO(),
    };
    const completedJSON = JSON.stringify(payload);
    try {
      if (existing?.id) {
        const res = await API.graphql({
          query: M_UPDATE_BADGE,
          variables: { input: { id: existing.id, completedJSON } },
          authMode: "AMAZON_COGNITO_USER_POOLS",
        });
        return res?.data?.updateBadgeProgress;
      } else {
        const res = await API.graphql({
          query: M_CREATE_BADGE,
          variables: {
            input: {
              id: `${hogarId}#${profileId}`,
              hogarId,
              profileId,
              completedJSON,
            },
          },
          authMode: "AMAZON_COGNITO_USER_POOLS",
        });
        return res?.data?.createBadgeProgress;
      }
    } catch (e) {
      console.error("saveBadgeProgress:", e);
      return null;
    }
  }

  // ---------- Main ----------
  async function run() {
    const container = document.getElementById("tablaInsignias");
    if (!container) return;

    try {
      const Amplify = await waitForAmplify();
      const { API, Auth } = Amplify;

      const { home, persona, tareas, movimientos } =
        await loadPersonaData(Amplify);
      const timeline = computeBalances(movimientos);

      const ctx = { tareas, timeline };

      const results = ACHIEVEMENTS.map((def) => ({
        code: def.code,
        tier: def.tier,
        emoji: def.emoji,
        name: def.name,
        desc: def.desc,
        completed: !!def.eval(ctx),
      }));

      const gating = computeTierGating(results);
      renderInsignias(container, results, gating.unlocked);

      const profile = window.getCurrentProfile?.();
      const profileIdPersist =
        profile?.type === "JUNIOR"
          ? profile.id
          : (await Auth.currentAuthenticatedUser())?.attributes?.sub;

      const existing = await loadBadgeProgress(API, home.id, profileIdPersist);
      await saveBadgeProgress(
        API,
        home.id,
        profileIdPersist,
        {
          badges: Object.fromEntries(
            results.map((r) => [r.code, r.completed])
          ),
          levels: gating.levelFlags,
        },
        existing
      );

      const won = Object.entries(gating.levelFlags)
        .filter(([k, v]) => v)
        .map(([k]) => k);
      if (won.length) console.log("Niveles conseguidos:", won.join(", "));
    } catch (e) {
      console.error("Insignias error:", e);
      const el = document.getElementById("tablaInsignias");
      const msg =
        e?.errors?.[0]?.message || e?.message || JSON.stringify(e);
      if (el)
        el.innerHTML = `<p style="color:#697586">No se pudieron cargar tus insignias. ${msg}</p>`;
    }
  }

  // Lanzar al cargar
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", run);
  } else {
    run();
  }

  // 🔄 Recalcular cuando cambie perfil u hogar en el topbar
  window.addEventListener("profileChanged", () => {
    run();
  });

  window.addEventListener("homeChanged", () => {
    run();
  });
})();
