
  (function () {
    /* ------------ Helpers topbar/profile ------------ */
    function readLocalHome() { try { return JSON.parse(localStorage.getItem("currentHome") || "null"); } catch { return null; } }
    function getCurrentProfile() { try { return JSON.parse(localStorage.getItem("currentProfile") || "null"); } catch { return null; } }
    function getHome() {
      if (typeof window.getCurrentHome === "function") { const h = window.getCurrentHome(); if (h && h.id) return h; }
      return readLocalHome();
    }
    async function waitForHome(timeoutMs = 6000, intervalMs = 150) {
      return new Promise((resolve, reject) => {
        const start = Date.now();
        (function tick() {
          const h = getHome();
          if (h && h.id) return resolve(h);
          if (Date.now() - start > timeoutMs) return reject(new Error("No se pudo obtener el hogar activo."));
          setTimeout(tick, intervalMs);
        })();
      });
    }

    /* ------------ Fechas ------------ */
    function toAWSDateTimeISO(d) { return new Date(d).toISOString(); }
    function currentMonthRange(today = new Date()) {
      const first = new Date(today.getFullYear(), today.getMonth(), 1, 0, 0, 0, 0);
      const last  = new Date(today.getFullYear(), today.getMonth() + 1, 0, 23, 59, 59, 999);
      const awsDate = (dd) => `${dd.getFullYear()}-${String(dd.getMonth()+1).padStart(2,"0")}-${String(dd.getDate()).padStart(2,"0")}`;
      return { start: awsDate(first), end: awsDate(last) };
    }
    function firstDayOfMonthYMD(d = new Date()) {
      const y = d.getFullYear(); const m = String(d.getMonth()+1).padStart(2,"0");
      return `${y}-${m}-01`;
    }
    function currentProfileKey() {
      const p = getCurrentProfile(); // { type: "OWNER"|"JUNIOR", id }
      if (!p?.type || !p?.id) return null;
      return { key: `${p.type}:${p.id}`, type: p.type, id: p.id };
    }

    /* ------------ GraphQL ------------ */
    const gql = window.gql;

    // Recompensas
    const Q_BY_HOGAR = /* GraphQL */ `
      query RecompensasByHogar($hogarId: ID!, $limit: Int) {
        recompensasByHogar(hogarId: $hogarId, limit: $limit) {
          items { id nombre descripcion puntos politicaUso activa fechaExpiracion vecesCanjeada updatedAt }
          nextToken
        }
      }
    `;
    const M_UPDATE = /* GraphQL */ `
      mutation UpdateRecompensa($input: UpdateRecompensaInput!) {
        updateRecompensa(input: $input) { id activa vecesCanjeada }
      }
    `;

    // Calcular ganados (idéntico a ranking)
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

    // Movimientos de puntos (ledger)
    const M_CREATE_MOV = /* GraphQL */ `
      mutation CreateMovimiento($input: CreateMovimientoPuntosInput!) {
        createMovimientoPuntos(input: $input) { id }
      }
    `;
    const Q_MOVS_POR_PERSONA_Y_MES = /* GraphQL */ `
      query MovimientosByPersonaByMes($key: String!, $limit: Int, $nextToken: String) {
        movimientosByPersonaByMes(byPersonaByMes: $key, limit: $limit, nextToken: $nextToken) {
          items { id tipo puntos mes }
          nextToken
        }
      }
    `;

    /* ------------ Cálculo de puntos ------------ */
    async function fetchMonthlyTaskScores(hogarId, startAWSDate, endAWSDate) {
      const [y1,m1,d1] = startAWSDate.split("-").map(Number);
      const [y2,m2,d2] = endAWSDate.split("-").map(Number);
      const startDt = new Date(Date.UTC(y1, m1 - 1, d1, 0, 0, 0, 0));
      const endDt   = new Date(Date.UTC(y2, m2 - 1, d2, 23, 59, 59, 999));
      const startISO = toAWSDateTimeISO(startDt);
      const endISO   = toAWSDateTimeISO(endDt);

      const scores = new Map();
      let nextToken = null;
      const baseFilter = { hogarId: { eq: hogarId }, estado: { eq: "completada" }, updatedAt: { between: [startISO, endISO] } };

      do {
        const resp = await gql(Q_LIST_TAREAS, { filter: baseFilter, limit: 500, nextToken });
        const items = resp?.listTareas?.items || [];
        for (const t of items) {
          const pts = Number(t?.puntuacion) || 0;
          if (t?.usuarioId) scores.set(`OWNER:${t.usuarioId}`, (scores.get(`OWNER:${t.usuarioId}`) || 0) + pts);
          if (t?.juniorId)  scores.set(`JUNIOR:${t.juniorId}`, (scores.get(`JUNIOR:${t.juniorId}`) || 0) + pts);
        }
        nextToken = resp?.listTareas?.nextToken || null;
      } while (nextToken);

      return scores;
    }

    async function fetchMonthlyChallengeScores(hogarId, startAWSDate, endAWSDate) {
      const scores = new Map();
      let nextToken = null;
      const baseFilter = { hogarId: { eq: hogarId }, fecha: { between: [startAWSDate, endAWSDate] } };

      do {
        const resp = await gql(Q_LIST_RETO_COMPLETADOS, { filter: baseFilter, limit: 500, nextToken });
        const items = resp?.listRetoCompletados?.items || [];
        for (const rc of items) {
          const pts = Number(rc?.puntosOtorgados) || 0;
          if (rc?.usuarioId) scores.set(`OWNER:${rc.usuarioId}`, (scores.get(`OWNER:${rc.usuarioId}`) || 0) + pts);
          if (rc?.juniorId)  scores.set(`JUNIOR:${rc.juniorId}`, (scores.get(`JUNIOR:${rc.juniorId}`) || 0) + pts);
        }
        nextToken = resp?.listRetoCompletados?.nextToken || null;
      } while (nextToken);

      return scores;
    }

    async function fetchMonthlySpent(person, mesYmd) {
      if (!person) return 0;
      const personaKey = `${person.id}#${mesYmd}`;

      let spent = 0;
      let nextToken = null;
      do {
        const resp = await gql(Q_MOVS_POR_PERSONA_Y_MES, { key: personaKey, limit: 500, nextToken });
        const items = resp?.movimientosByPersonaByMes?.items || [];
        for (const mv of items) {
          if (mv.tipo === "GASTADO") spent += Number(mv.puntos) || 0;
        }
        nextToken = resp?.movimientosByPersonaByMes?.nextToken || null;
      } while (nextToken);

      return spent;
    }

    const sumMaps = (...maps) => { const out = new Map(); for (const m of maps) m.forEach((v,k)=>out.set(k,(out.get(k)||0)+v)); return out; };

    /* ------------ Listado / Canje ------------ */
    function todayYMD() {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    }
    const isExpired = (f) => !!(f && f < todayYMD());

    let MY_POINTS = 0;     // disponibles = ganados - gastados
    let EARNED = 0;        // ganados
    let SPENT = 0;         // gastados

    function renderPoints() {
      const fmt = (n) => (n || 0).toLocaleString("es-ES");
      document.getElementById("puntosDisponibles").textContent = fmt(MY_POINTS);
      document.getElementById("kpiGanados").textContent = fmt(EARNED);
      document.getElementById("kpiGastados").textContent = fmt(SPENT);
      document.getElementById("kpiDisponibles").textContent = fmt(MY_POINTS);
    }

    function renderList(items) {
      const ul = document.getElementById("listaRecompensas");
      const empty = document.getElementById("emptyState");
      ul.innerHTML = "";

      const disponibles = items.filter(r => r.activa && !isExpired(r.fechaExpiracion));
      if (!disponibles.length) { empty.style.display = "block"; return; }
      empty.style.display = "none";

      for (const r of disponibles) {
        const costo = Number(r.puntos) || 0;
        const puedeCanjear = (MY_POINTS >= costo);
        const li = document.createElement("li");
        li.className = "recompensa";
        li.innerHTML = `
          <div class="info">
            <span class="nombre">${r.nombre}</span>
            <span class="costo">${costo} pts</span>
          </div>
          <button class="btn-canjear ${puedeCanjear ? '' : 'disabled'}" data-id="${r.id}" ${puedeCanjear ? '' : 'disabled'}>
            ${puedeCanjear ? 'Canjear' : 'Insuficientes'}
          </button>
        `;
        const btn = li.querySelector(".btn-canjear");
        btn.addEventListener("click", async () => { if (!puedeCanjear) return; await canjearRecompensa(r, btn); });
        ul.appendChild(li);
      }
    }

    async function loadRecompensas() {
      const home = getHome(); if (!home?.id || typeof gql !== "function") return;
      try {
        const res = await gql(Q_BY_HOGAR, { hogarId: home.id, limit: 200 });
        const items = (res?.recompensasByHogar?.items || [])
          .filter(Boolean)
          .sort((a,b) => {
            if (a.politicaUso !== b.politicaUso) return a.politicaUso === "PERMANENTE" ? -1 : 1;
            const fa = a.fechaExpiracion || "9999-12-31";
            const fb = b.fechaExpiracion || "9999-12-31";
            return fa.localeCompare(fb);
          });
        renderList(items);
      } catch (e) { console.error("No se pudieron cargar recompensas:", e); }
    }

    async function canjearRecompensa(reward, btnEl) {
      const costo = Number(reward.puntos) || 0;
      const confirmText = reward.politicaUso === "UN_USO"
        ? `¿Canjear "${reward.nombre}" por ${costo} puntos? (Se desactivará)`
        : `¿Canjear "${reward.nombre}" por ${costo} puntos? (Recompensa permanente)`;
      if (!confirm(confirmText)) return;

      const home = getHome();
      const person = currentProfileKey();
      if (!home?.id || !person?.id) return alert("No se pudo identificar hogar o perfil actual.");
      if (MY_POINTS < costo) return alert("No tienes puntos suficientes para canjear esta recompensa.");

      // 1) Registrar gasto mensual
      const mes = firstDayOfMonthYMD();
      const movInput = {
        hogarId: home.id,
        mes,
        tipo: "GASTADO",
        origen: "CANJE_RECOMPENSA",
        referenciaId: reward.id,
        puntos: costo,
        byPersonaByMes: `${person.id}#${mes}`,
        ...(person.type === "OWNER" ? { usuarioId: person.id } : { juniorId: person.id }),
      };

      // 2) Actualizar recompensa (vecesCanjeada y, si UN_USO, desactivarla)
      const updateInput = { id: reward.id, vecesCanjeada: (reward.vecesCanjeada || 0) + 1 };
      if (reward.politicaUso === "UN_USO") updateInput.activa = false;

      try {
        btnEl.disabled = true;
        await gql(M_CREATE_MOV, { input: movInput });
        await gql(M_UPDATE, { input: updateInput });

        // Actualiza panel/saldo
        SPENT += costo;
        MY_POINTS = Math.max(0, EARNED - SPENT);
        renderPoints();

        // Feedback UI
        if (reward.politicaUso === "UN_USO") {
          await loadRecompensas();
        } else {
          btnEl.textContent = "Canjeado";
          btnEl.classList.add("canjeado");
          if (MY_POINTS < costo) {
            btnEl.textContent = "Insuficientes";
            btnEl.disabled = true;
            btnEl.classList.add("disabled");
            btnEl.classList.remove("canjeado");
          }
        }
      } catch (e) {
        console.error(e);
        alert(e?.errors?.[0]?.message || e?.message || "No se pudo canjear la recompensa.");
        btnEl.disabled = false;
      }
    }

    /* ------------ Init ------------ */
    async function initPage() {
      try {
        const home = await waitForHome();
        const person = currentProfileKey();
        const { start, end } = currentMonthRange(new Date());
        const mes = firstDayOfMonthYMD();

        // Ganados
        const [taskScores, challengeScores] = await Promise.all([
          fetchMonthlyTaskScores(home.id, start, end),
          fetchMonthlyChallengeScores(home.id, start, end),
        ]);
        const scores = sumMaps(taskScores, challengeScores);
        EARNED = person ? (scores.get(person.key) || 0) : 0;

        // Gastados
        SPENT = await fetchMonthlySpent(person, mes);

        // Disponibles
        MY_POINTS = Math.max(0, EARNED - SPENT);

        renderPoints();
        await loadRecompensas();

        // Recalcular si cambia hogar o perfil
        window.addEventListener("homeChanged", initPage, { once: true });
        window.addEventListener("profileChanged", initPage, { once: true });
      } catch (e) {
        console.error(e);
        alert(e?.message || "No se pudo inicializar la página de recompensas.");
      }
    }

    window.addEventListener("DOMContentLoaded", initPage);
  })();




  if (!localStorage.getItem('visited:recompensas')) {
    localStorage.setItem('visited:recompensas', '1');
  }
