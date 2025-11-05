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
    return new Date(d).toISOString().slice(0,10);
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
    x.setHours(0,0,0,0);
    x.setDate(x.getDate() - day);
    return x;
  }

  function between(date, a, b) {
    const t = +new Date(date);
    return t >= +new Date(a) && t <= +new Date(b);
  }

  // ---------- GraphQL ----------
  const Q_TAREAS_BY_USUARIO = /* GraphQL */ `
    query TareasByUsuario($usuarioId: ID!, $nextToken: String) {
      tareasByUsuario(usuarioId: $usuarioId, limit: 1000, nextToken: $nextToken) {
        items { id titulo estado fecha fechaLimite updatedAt }
        nextToken
      }
    }
  `;
  const Q_TAREAS_BY_JUNIOR = /* GraphQL */ `
    query TareasByJunior($juniorId: ID!, $nextToken: String) {
      tareasByJunior(juniorId: $juniorId, limit: 1000, nextToken: $nextToken) {
        items { id titulo estado fecha fechaLimite updatedAt }
        nextToken
      }
    }
  `;

  const Q_MOVS_BY_PERSONA_MES = /* GraphQL */ `
    query MovsByPersonaByMes($byPersonaByMes: String!, $nextToken: String) {
      movimientosByPersonaByMes(byPersonaByMes: $byPersonaByMes, limit: 1000, nextToken: $nextToken) {
        items { id tipo origen puntos createdAt }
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

  async function loadPersonaData(Amplify) {
    const { Auth, API } = Amplify;
    const home = window.getCurrentHome?.() || null;
    const profile = window.getCurrentProfile?.() || null;
    if (!home || !profile) throw new Error("Falta hogar o perfil activo");

    const user = await Auth.currentAuthenticatedUser();
    const ownerId = user?.attributes?.sub || user?.username;
    const persona = (profile?.type === "JUNIOR")
      ? { type: "JUNIOR", id: profile.id, ownerId }
      : { type: "OWNER", id: ownerId, ownerId };

    // Tareas (según tipo)
    const tareas = await pagedQuery(API,
      persona.type === "JUNIOR" ? Q_TAREAS_BY_JUNIOR : Q_TAREAS_BY_USUARIO,
      persona.type === "JUNIOR" ? { juniorId: persona.id } : { usuarioId: persona.id }
    );

    // Movimientos últimos 3 meses
    const now = new Date();
    const months = [0, -1, -2].map(off => {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth()+off, 1));
      return d.toISOString().slice(0,10);
    });

    let movimientos = [];
    for (const mes of months) {
      const byPersonaByMes = `${persona.id}#${mes}`;
      const page = await pagedQuery(API, Q_MOVS_BY_PERSONA_MES, { byPersonaByMes });
      movimientos = movimientos.concat(page);
    }

    return { home, persona, tareas, movimientos };
  }

  // ---------- Evaluadores de logros ----------
  function asDate(s) { try { return new Date(s); } catch { return null; } }

  function tasksCompleted(tareas) {
    return tareas.filter(t => (t.estado || '').toUpperCase().includes('COMPLETA')).length;
  }

  function tasksOnTimeSequence(tareas, n) {
    const sorted = [...tareas].sort((a,b) => +asDate(a.updatedAt) - +asDate(b.updatedAt));
    let run = 0;
    for (const t of sorted) {
      const isDone = (t.estado || '').toUpperCase().includes('COMPLETA');
      if (!isDone) { run = 0; continue; }
      const ok = (t.fechaLimite ? (new Date(t.updatedAt) <= new Date(t.fechaLimite)) : true);
      if (ok) { run += 1; if (run >= n) return true; }
      else run = 0;
    }
    return false;
  }

  function fiveDayStreak(tareas) {
    const doneByDay = new Set(
      tareas
        .filter(t => (t.estado || '').toUpperCase().includes('COMPLETA'))
        .map(t => fmtDate(t.updatedAt || t.fecha)) // fallback fecha
    );
    for (let offset=0; offset<=25; offset++) {
      let ok = true;
      for (let k=0;k<5;k++) {
        const d = fmtDate(addDays(new Date(), -(offset+k)));
        if (!doneByDay.has(d)) { ok = false; break; }
      }
      if (ok) return true;
    }
    return false;
  }

  function allWeekOnTime(tareas) {
    const start = startOfWeek(new Date());
    const end = addDays(start, 6);
    const weekTasks = tareas.filter(t => between(t.fecha, start, end));
    if (weekTasks.length === 0) return false;
    for (const t of weekTasks) {
      const isDone = (t.estado || '').toUpperCase().includes('COMPLETA');
      if (!isDone) return false;
      if (t.fechaLimite && new Date(t.updatedAt) > new Date(t.fechaLimite)) return false;
    }
    return true;
  }

  function hundredTasks(tareas) {
    return tasksCompleted(tareas) >= 100;
  }

  function noFailuresMonth(tareas) {
    const start = new Date(); start.setDate(1);
    const end = new Date(); end.setMonth(end.getMonth()+1, 0);
    for (const t of tareas) {
      if (!between(t.fecha, start, end)) continue;
      const estado = (t.estado || '').toUpperCase();
      if (estado.includes('FALL')) return false;
      if (t.fechaLimite && new Date(t.updatedAt) > new Date(t.fechaLimite)) return false;
    }
    return true;
  }

  function computeBalances(movimientos) {
    const sorted = [...movimientos].sort((a,b) => +new Date(a.createdAt) - +new Date(b.createdAt));
    let balance = 0;
    const timeline = []; // { date, balance, origen }
    for (const m of sorted) {
      const sign = (m.tipo === 'GANADO') ? +1 : -1;
      balance += sign * (m.puntos || 0);
      timeline.push({ date: new Date(m.createdAt), balance, origen: m.origen });
    }
    return timeline;
  }

  function held100ForAWeek(timeline) {
    if (!timeline.length) return false;
    for (let i=0; i<timeline.length; i++) {
      const start = timeline[i].date;
      const end = addDays(start, 7);
      let ok = true;
      for (const p of timeline) {
        if (p.date >= start && p.date <= end) {
          if (p.balance < 100) { ok = false; break; }
        }
      }
      if (ok && timeline[timeline.length-1].balance >= 100) return true;
    }
    return false;
  }

  function tenRedemptionsWithoutZero(timeline) {
    let count = 0;
    for (const p of timeline) {
      if (p.origen === 'CANJE_RECOMPENSA' && p.balance >= 0) count += 1;
    }
    return count >= 10;
  }

  function visitedCoreSections() {
    try {
      const a = localStorage.getItem('visited:inicio') === '1';
      const b = localStorage.getItem('visited:tareas') === '1';
      const c = localStorage.getItem('visited:ranking') === '1';
      const d = localStorage.getItem('visited:recompensas') === '1';
      return a && b && c && d;
    } catch { return false; }
  }

  // ---------- Definición de logros ----------
  const TIER_LABELS = { 
    PLATA: 'Nivel 1',   // antes: Plata
    BRONCE: 'Nivel 2',  // antes: Bronce
    ORO: 'Nivel 3'      // antes: Oro
  };
  const TIER_ORDER = ['PLATA','BRONCE','ORO'];

  const ACHIEVEMENTS = [
    // Nivel 1 (PLATA)
    { code: 'FIRST_TASK', tier: 'PLATA', emoji: '🧹', name: 'Mini Héroe del Hogar',
      desc: 'Completas tu primera tarea.',
      eval: ({ tareas }) => tasksCompleted(tareas) >= 1 },

    { code: 'THREE_ON_TIME', tier: 'PLATA', emoji: '⏰', name: 'Relojito',
      desc: 'Entregas 3 tareas seguidas a tiempo.',
      eval: ({ tareas }) => tasksOnTimeSequence(tareas, 3) },

    { code: 'CURIOUS', tier: 'PLATA', emoji: '🔍', name: 'Curioso',
      desc: 'Visitas Inicio, Tareas, Ranking y Recompensas.',
      eval: () => visitedCoreSections() },

    // Nivel 2 (BRONCE)
    { code: 'FIVE_DAY_STREAK', tier: 'BRONCE', emoji: '⚡', name: 'Racha de Poder',
      desc: 'Cumples tareas 5 días seguidos.',
      eval: ({ tareas }) => fiveDayStreak(tareas) },

    { code: 'WEEK_ALL_ONTIME', tier: 'BRONCE', emoji: '🚀', name: 'Nunca Tarde',
      desc: 'Completas todas tus tareas de la semana a tiempo.',
      eval: ({ tareas }) => allWeekOnTime(tareas) },

    { code: 'SAVE_100_WEEK', tier: 'BRONCE', emoji: '💰', name: 'Ahorrista Experto',
      desc: 'Mantienes 100 puntos sin gastarlos durante una semana.',
      eval: ({ timeline }) => held100ForAWeek(timeline) },

    // Nivel 3 (ORO)
    { code: 'HUNDRED_TASKS', tier: 'ORO', emoji: '🏠', name: 'Leyenda del Hogar',
      desc: 'Has completado 100 tareas.',
      eval: ({ tareas }) => hundredTasks(tareas) },

    { code: 'NO_FAILS_MONTH', tier: 'ORO', emoji: '🕰️', name: 'Reloj Maestro',
      desc: 'No fallas ninguna tarea en todo un mes.',
      eval: ({ tareas }) => noFailuresMonth(tareas) },

    { code: 'TEN_REDEMPTIONS_OK', tier: 'ORO', emoji: '👑', name: 'Maestro del Canje',
      desc: 'Canjeas 10 recompensas sin quedarte sin puntos.',
      eval: ({ timeline }) => tenRedemptionsWithoutZero(timeline) },
  ];

  function tierLabel(tier) { return TIER_LABELS[tier] || tier; }

  // ---------- Gating y render ----------
  // Calcula el estado crudo por nivel y aplica el “gating” (desbloqueo secuencial)
  function computeTierGating(results) {
    const byTier = results.reduce((acc, r) => {
      (acc[r.tier] = acc[r.tier] || []).push(r);
      return acc;
    }, {});

    // Completado crudo (sin gating)
    const rawCompleted = {};
    for (const tier of TIER_ORDER) {
      const list = byTier[tier] || [];
      rawCompleted[tier] = list.length > 0 && list.every(x => x.completed);
    }

    // Desbloqueo secuencial
    const unlocked = {};
    // Nivel 1 (PLATA) siempre accesible
    unlocked['PLATA'] = true;
    // Nivel 2 (BRONCE) solo si Nivel 1 completo
    unlocked['BRONCE'] = rawCompleted['PLATA'] === true;
    // Nivel 3 (ORO) solo si Nivel 2 completo
    unlocked['ORO'] = rawCompleted['PLATA'] === true && rawCompleted['BRONCE'] === true;

    // Flags de nivel con dependencias aplicadas (para persistencia/topbar)
    const levelFlags = {
      nivel1: rawCompleted['PLATA'],
      nivel2: rawCompleted['PLATA'] && rawCompleted['BRONCE'],
      nivel3: rawCompleted['PLATA'] && rawCompleted['BRONCE'] && rawCompleted['ORO'],
    };

    return { byTier, rawCompleted, unlocked, levelFlags };
  }

  function renderInsignias(container, results, unlocked) {
    container.innerHTML = "";
    const byTier = {};
    for (const r of results) {
      byTier[r.tier] = byTier[r.tier] || [];
      byTier[r.tier].push(r);
    }

    for (const tier of TIER_ORDER) {
      const list = byTier[tier] || [];
      if (!list.length) continue;

      const isUnlocked = !!unlocked[tier];
      const conseguidas = isUnlocked ? list.filter(x => x.completed).length : 0;
      const total = list.length;
      const progreso = Math.round((conseguidas / total) * 100);

      const bloque = document.createElement("div");
      bloque.innerHTML = `
        <h2 class="nivel">${tierLabel(tier)} ${isUnlocked ? "" : "🔒"}</h2>
        <div class="barra-progreso">
          <div class="relleno" style="width:${progreso}%;"></div>
        </div>
        <p class="porcentaje">${conseguidas} de ${total} logros conseguidos${isUnlocked ? "" : " · Nivel bloqueado"}</p>
      `;

      const bloqueNivel = document.createElement("div");
      bloqueNivel.classList.add("bloque-nivel");

      for (const i of list) {
        const active = isUnlocked && i.completed;
        const card = document.createElement("div");
        card.className = "logro" + (active ? " activa" : " bloqueada");
        card.innerHTML = `
          <span class="emoji">${i.emoji}</span>
          <div class="info-logro">
            <p class="nombre">${i.name}</p>
            <p class="desc">${i.desc}${isUnlocked ? "" : " · Completa el nivel anterior"}</p>
          </div>
        `;
        bloqueNivel.appendChild(card);
      }

      bloque.appendChild(bloqueNivel);
      container.appendChild(bloque);
    }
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
      levels: json.levels,               // { nivel1, nivel2, nivel3 } con gating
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
          variables: { input: { id: `${hogarId}#${profileId}`, hogarId, profileId, completedJSON } },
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

      const { home, persona, tareas, movimientos } = await loadPersonaData(Amplify);
      const timeline = computeBalances(movimientos);

      const ctx = { tareas, timeline };

      const results = ACHIEVEMENTS.map(def => ({
        code: def.code,
        tier: def.tier,
        emoji: def.emoji,
        name: def.name,
        desc: def.desc,
        completed: !!def.eval(ctx)
      }));

      // Gating (encadenado) y render
      const gating = computeTierGating(results);
      renderInsignias(container, results, gating.unlocked);

      // Guardar progreso (con gating aplicado)
      const profileIdPersist =
        (window.getCurrentProfile?.()?.type === 'JUNIOR')
          ? window.getCurrentProfile().id
          : (await Auth.currentAuthenticatedUser())?.attributes?.sub;

      const existing = await loadBadgeProgress(API, home.id, profileIdPersist);
      await saveBadgeProgress(API, home.id, profileIdPersist, {
        badges: Object.fromEntries(results.map(r => [r.code, r.completed])),
        levels: gating.levelFlags // { nivel1, nivel2, nivel3 } con dependencias
      }, existing);

      // (Opcional) Log en consola si desbloquea niveles
      const won = Object.entries(gating.levelFlags).filter(([k,v]) => v).map(([k]) => k);
      if (won.length) console.log("Niveles conseguidos:", won.join(", "));

    } catch (e) {
      console.error("Insignias error:", e);
      const el = document.getElementById("tablaInsignias");
      if (el) el.innerHTML = `<p style="color:#697586">No se pudieron cargar tus insignias. ${String(e.message||e)}</p>`;
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", run);
  } else {
    run();
  }
})();
