(function () {
  // ===== Amplify =====
  const API = window.aws_amplify?.API;
  const graphqlOperation = window.aws_amplify?.graphqlOperation;

  if (!API) {
    console.error("Amplify API no disponible (window.aws_amplify.API). Revisa libs/aws-amplify.min.js");
    return;
  }

  async function gql(query, variables) {
    try {
      if (graphqlOperation) return await API.graphql(graphqlOperation(query, variables));
      return await API.graphql({ query, variables });
    } catch (e) {
      console.error("GraphQL error RAW:", e);
      if (e?.errors) console.error("GraphQL errors:", e.errors);
      if (e?.data) console.error("GraphQL data:", e.data);
      if (e?.errors?.[0]?.message) console.error("GraphQL message:", e.errors[0].message);
      throw e;
    }
  }

  // ===== DOM =====
  const elPuntosDisponibles = document.getElementById("puntosDisponibles");
  const elKpiGanados = document.getElementById("kpiGanados");
  const elKpiGastados = document.getElementById("kpiGastados");
  const elKpiDisponibles = document.getElementById("kpiDisponibles");

  const listaRecompensas = document.getElementById("listaRecompensas");
  const emptyState = document.getElementById("emptyState");


  const listaSolicitadas = document.getElementById("listaRecompensasSolicitadas");
  const emptySolicitadas = document.getElementById("emptyStateSolicitadas");

  // ===== Helpers =====
  function getMesActual() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    return `${y}-${m}-01`; // AWSDate
  }

  function getRangoMesActualAWSDate() {
    const d = new Date();
    const y = d.getFullYear();
    const m = d.getMonth(); // 0..11
    const first = new Date(y, m, 1);
    const last = new Date(y, m + 1, 0);

    const awsDate = (dd) =>
      `${dd.getFullYear()}-${String(dd.getMonth() + 1).padStart(2, "0")}-${String(dd.getDate()).padStart(2, "0")}`;

    return { start: awsDate(first), end: awsDate(last) };
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function formatFecha(dtStr) {
    try {
      const d = new Date(dtStr);
      return d.toLocaleString("es-ES", { dateStyle: "medium", timeStyle: "short" });
    } catch {
      return dtStr || "";
    }
  }

  function setEmpty(el, show) {
    if (!el) return;
    el.style.display = show ? "block" : "none";
  }

  // ✅ Leer hogar/perfil 
  function getHogarIdActual() {
    const home = window.getCurrentHome?.();
    if (home?.id) return home.id;

    try {
      const raw = localStorage.getItem("currentHome");
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed?.id || "";
    } catch {
      return "";
    }
  }

  function getPersonaActual() {
    const p = window.getCurrentProfile?.();
    if (p?.id) {
      const tipo = (p.type || "").toUpperCase() === "JUNIOR" ? "JUNIOR" : "USUARIO";
      return { type: tipo, id: p.id };
    }

    try {
      const raw = localStorage.getItem("currentProfile");
      const parsed = raw ? JSON.parse(raw) : null;
      if (!parsed?.id) return { type: "USUARIO", id: "" };
      const tipo = (parsed.type || "").toUpperCase() === "JUNIOR" ? "JUNIOR" : "USUARIO";
      return { type: tipo, id: parsed.id };
    } catch {
      return { type: "USUARIO", id: "" };
    }
  }

  window.getPersonaActual = getPersonaActual;
  window.getHogarIdActual = getHogarIdActual;

  // ===== GraphQL =====
  const RECOMPENSAS_BY_HOGAR = /* GraphQL */ `
    query RecompensasByHogar($hogarId: ID!, $limit: Int) {
      recompensasByHogar(hogarId: $hogarId, limit: $limit) {
        items {
          id
          hogarId
          nombre
          descripcion
          puntos
          activa
          politicaUso
          fechaExpiracion
          vecesCanjeada
        }
      }
    }
  `;

  const MOVIMIENTOS_BY_HOGAR_BY_MES = /* GraphQL */ `
    query MovimientosByHogarByMes($hogarId: ID!, $mes: ModelStringKeyConditionInput, $limit: Int) {
      movimientosByHogarByMes(hogarId: $hogarId, mes: $mes, limit: $limit) {
        items {
          id
          tipo
          origen
          referenciaId
          puntos
          usuarioId
          juniorId
          createdAt
        }
      }
    }
  `;

  const Q_LIST_TAREAS = /* GraphQL */ `
    query ListTareas($filter: ModelTareaFilterInput, $limit: Int, $nextToken: String) {
      listTareas(filter: $filter, limit: $limit, nextToken: $nextToken) {
        items { usuarioId juniorId puntuacion estado fecha eliminada hogarId }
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

  const CANJES_BY_HOGAR = /* GraphQL */ `
    query CanjesByHogar($hogarId: ID!, $limit: Int) {
      canjesByHogar(hogarId: $hogarId, limit: $limit) {
        items {
          id
          recompensaId
          recompensaNombre
          puntos
          usuarioId
          juniorId
          estado
          createdAt
        }
      }
    }
  `;

  const CREATE_CANJE = /* GraphQL */ `
    mutation CreateCanjeRecompensa($input: CreateCanjeRecompensaInput!) {
      createCanjeRecompensa(input: $input) {
        id
        estado
        createdAt
      }
    }
  `;

  const CREATE_MOV = /* GraphQL */ `
    mutation CreateMovimientoPuntos($input: CreateMovimientoPuntosInput!) {
      createMovimientoPuntos(input: $input) { id }
    }
  `;

  // ===== Render =====
  function renderRecompensaItem(recompensa, { puedeCanjear, onCanjear }) {
    const li = document.createElement("li");
    li.className = "recompensa";

    li.innerHTML = `
      <div class="info">
        <div class="nombre">${escapeHtml(recompensa.nombre)}</div>
        <div class="costo">${recompensa.puntos} pts</div>
      </div>
      <button class="btn-canjear ${puedeCanjear ? "" : "disabled"}" ${puedeCanjear ? "" : "disabled"}>
        Canjear
      </button>
    `;

    const btn = li.querySelector("button");
    btn.addEventListener("click", () => onCanjear(btn));
    return li;
  }

  function badgeEstado(estado) {
    const e = (estado || "").toUpperCase();
    if (e === "COMPLETADA") return `<span class="badge-estado badge-estado--completada">COMPLETADA</span>`;
    if (e === "RECHAZADA") return `<span class="badge-estado badge-estado--rechazada">RECHAZADA</span>`;
    return `<span class="badge-estado badge-estado--solicitada">SOLICITADA</span>`;
  }

  function renderSolicitadaItem(canje) {
    const li = document.createElement("li");
    li.className = "recompensa";

    li.innerHTML = `
      <div class="info">
        <div class="nombre">
          ${escapeHtml(canje.recompensaNombre || "Recompensa")}
          &nbsp;${badgeEstado(canje.estado)}
        </div>
        <div class="costo">${canje.puntos} pts · ${formatFecha(canje.createdAt)}</div>
      </div>
      <div></div>
    `;
    return li;
  }

  // ===== GANADOS =====
  async function fetchMonthlyTaskScores(hogarId, startAWSDate, endAWSDate) {
    const scores = new Map();
    let nextToken = null;

    const estadoOr = [
      { estado: { eq: "COMPLETADA" } },
      { estado: { eq: "completada" } },
      { estado: { eq: "HECHA" } },
      { estado: { eq: "hecha" } },
      { estado: { eq: "DONE" } },
      { estado: { eq: "done" } },
    ];

    const baseFilter = {
      hogarId: { eq: hogarId },
      eliminada: { ne: true },
      fecha: { between: [startAWSDate, endAWSDate] },
      or: estadoOr,
    };

    do {
      const resp = await gql(Q_LIST_TAREAS, { filter: baseFilter, limit: 500, nextToken });
      const items = resp?.data?.listTareas?.items || resp?.listTareas?.items || [];

      for (const t of items) {
        const pts = Number(t?.puntuacion) || 0;
        if (t?.usuarioId) scores.set(`USUARIO:${t.usuarioId}`, (scores.get(`USUARIO:${t.usuarioId}`) || 0) + pts);
        if (t?.juniorId)  scores.set(`JUNIOR:${t.juniorId}`, (scores.get(`JUNIOR:${t.juniorId}`) || 0) + pts);
      }

      nextToken = resp?.data?.listTareas?.nextToken || resp?.listTareas?.nextToken || null;
    } while (nextToken);

    return scores;
  }

  async function fetchMonthlyChallengeScores(hogarId, startAWSDate, endAWSDate) {
    const scores = new Map();
    let nextToken = null;

    const baseFilter = {
      hogarId: { eq: hogarId },
      fecha: { between: [startAWSDate, endAWSDate] },
    };

    do {
      const resp = await gql(Q_LIST_RETO_COMPLETADOS, { filter: baseFilter, limit: 500, nextToken });
      const items = resp?.data?.listRetoCompletados?.items || resp?.listRetoCompletados?.items || [];

      for (const rc of items) {
        const pts = Number(rc?.puntosOtorgados) || 0;
        if (rc?.usuarioId) scores.set(`USUARIO:${rc.usuarioId}`, (scores.get(`USUARIO:${rc.usuarioId}`) || 0) + pts);
        if (rc?.juniorId)  scores.set(`JUNIOR:${rc.juniorId}`, (scores.get(`JUNIOR:${rc.juniorId}`) || 0) + pts);
      }

      nextToken = resp?.data?.listRetoCompletados?.nextToken || resp?.listRetoCompletados?.nextToken || null;
    } while (nextToken);

    return scores;
  }

  function calcularPuntosComoAntes({ persona, taskScores, retoScores, gastado }) {
    const key = `${persona.type}:${persona.id}`;
    const earned = (taskScores.get(key) || 0) + (retoScores.get(key) || 0);
    const saldo = earned - gastado;
    return { saldo, ganado: earned, gastado };
  }

  // ===== Canje =====
  async function solicitarCanje({ hogarId, persona, recompensa }) {
    await gql(CREATE_CANJE, {
      input: {
        hogarId,
        recompensaId: recompensa.id,
        recompensaNombre: recompensa.nombre || "",
        puntos: recompensa.puntos,
        estado: "SOLICITADA",
        ...(persona.type === "JUNIOR" ? { juniorId: persona.id } : { usuarioId: persona.id }),
      }
    });

    const mes = getMesActual();
    await gql(CREATE_MOV, {
      input: {
        hogarId,
        mes,
        tipo: "GASTADO",
        origen: "CANJE_RECOMPENSA",
        referenciaId: recompensa.id,
        puntos: recompensa.puntos,
        ...(persona.type === "JUNIOR" ? { juniorId: persona.id } : { usuarioId: persona.id }),
        byPersonaByMes: `${persona.id}#${mes}`,
      }
    });
  }

  async function waitForContext(maxMs = 3000, stepMs = 150) {
    const start = Date.now();
    while (Date.now() - start < maxMs) {
      const hogarId = getHogarIdActual();
      const persona = getPersonaActual();
      if (hogarId && persona.id) return { hogarId, persona };
      await new Promise(r => setTimeout(r, stepMs));
    }
    return null;
  }

  async function loadAll() {
    const ctx = await waitForContext();
    if (!ctx) {
      console.warn("Falta hogarId o profileId (currentHome/currentProfile) aún no listos.");
      setEmpty(emptyState, true);
      setEmpty(emptySolicitadas, true);
      return;
    }

    const { hogarId, persona } = ctx;
    const mes = getMesActual();
    const { start, end } = getRangoMesActualAWSDate();

    let recompRes, movRes, canjeRes, taskScores, retoScores;

    try {
      [recompRes, movRes, canjeRes, taskScores, retoScores] = await Promise.all([
        gql(RECOMPENSAS_BY_HOGAR, { hogarId, limit: 200 }),
        gql(MOVIMIENTOS_BY_HOGAR_BY_MES, { hogarId, mes: { eq: mes }, limit: 300 }),
        gql(CANJES_BY_HOGAR, { hogarId, limit: 300 }),
        fetchMonthlyTaskScores(hogarId, start, end),
        fetchMonthlyChallengeScores(hogarId, start, end),
      ]);
    } catch (e) {
      console.error("Error cargando datos:", e);
      setEmpty(emptyState, true);
      setEmpty(emptySolicitadas, true);
      return;
    }

    const recompensas = recompRes?.data?.recompensasByHogar?.items || recompRes?.recompensasByHogar?.items || [];
    const movimientos = movRes?.data?.movimientosByHogarByMes?.items || movRes?.movimientosByHogarByMes?.items || [];
    const canjes = canjeRes?.data?.canjesByHogar?.items || canjeRes?.canjesByHogar?.items || [];

    // Ledger SOLO de mi persona
    const myMovs = (movimientos || []).filter((m) => {
      if (persona.type === "JUNIOR") return m.juniorId === persona.id;
      return m.usuarioId === persona.id;
    });

    // GASTADO bruto (canjes)
    const gastadoBruto = myMovs
      .filter(m => m.tipo === "GASTADO")
      .reduce((a, m) => a + (Number(m.puntos) || 0), 0);

    // ✅ DEVOLUCIONES (rechazo) -> se guardan como GANADO + origen AJUSTE
    const devoluciones = myMovs
      .filter(m => m.tipo === "GANADO" && m.origen === "AJUSTE")
      .reduce((a, m) => a + (Number(m.puntos) || 0), 0);

    // ✅ Gastado neto (lo que realmente “se ha gastado” tras rechazos)
    const gastadoNeto = Math.max(0, gastadoBruto - devoluciones);

    // Ganado “real” (tareas + retos). NO se suma devoluciones aquí.
    const { saldo, ganado } = calcularPuntosComoAntes({
      persona,
      taskScores,
      retoScores,
      gastado: gastadoNeto
    });

    // KPIs
    elPuntosDisponibles && (elPuntosDisponibles.textContent = String(saldo));
    elKpiGanados && (elKpiGanados.textContent = String(ganado));
    elKpiGastados && (elKpiGastados.textContent = String(gastadoNeto));
    elKpiDisponibles && (elKpiDisponibles.textContent = String(saldo));

    // Disponibles
    if (listaRecompensas) listaRecompensas.innerHTML = "";
    const disponibles = (recompensas || []).filter(r => r?.activa);
    setEmpty(emptyState, disponibles.length === 0);

    disponibles
      .sort((a, b) => (a.puntos ?? 0) - (b.puntos ?? 0))
      .forEach((r) => {
        const puede = saldo >= (r.puntos || 0);
        const li = renderRecompensaItem(r, {
          puedeCanjear: puede,
          onCanjear: async (btn) => {
            btn.disabled = true;
            const old = btn.textContent;
            btn.textContent = "Solicitando...";

            try {
              await solicitarCanje({ hogarId, persona, recompensa: r });
              await loadAll();
            } catch (e) {
              console.error("Error solicitando canje:", e);
              alert("No se pudo solicitar la recompensa.");
              btn.disabled = false;
              btn.textContent = old;
            }
          }
        });

        listaRecompensas?.appendChild(li);
      });

    // Solicitadas (mías) - SOLO últimos 30 días
    if (listaSolicitadas) listaSolicitadas.innerHTML = "";

    const hace30dias = new Date();
    hace30dias.setDate(hace30dias.getDate() - 30);

    const mias = (canjes || [])
      .filter(c => (persona.type === "JUNIOR" ? c.juniorId === persona.id : c.usuarioId === persona.id))
      .filter(c => {
        const f = new Date(c.createdAt);
        return !isNaN(f.getTime()) && f >= hace30dias;
      })
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    setEmpty(emptySolicitadas, mias.length === 0);
    mias.forEach(c => listaSolicitadas?.appendChild(renderSolicitadaItem(c)));
  }

  document.addEventListener("DOMContentLoaded", loadAll);
  window.addEventListener("homeChanged", loadAll);
})();
