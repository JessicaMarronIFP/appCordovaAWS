// calendario.js (fechas como String! en variables)
// ✅ Vistas Mes / Semana / Día — bounds puros + padding ±12h SOLO en la query

(async function () {
  const wait = (ms) => new Promise(r => setTimeout(r, ms));

  async function waitForAmplify(timeoutMs = 8000) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      const A = window.aws_amplify || window.Amplify || window.aws_amplify_default;
      if (A?.API && A?.Auth) return A;
      await wait(60);
    }
    throw new Error("Amplify no disponible");
  }

  const getCurrentHome = () => { try { return JSON.parse(localStorage.getItem("currentHome") || "null"); } catch { return null; } };
  const getCurrentProfile = () => { try { return JSON.parse(localStorage.getItem("currentProfile") || "null"); } catch { return null; } };

  // ⚠️ Variables tipadas como String! (no AWSDateTime!)
  const QUERY_PUBLICOS = /* GraphQL */ `
    query EventoPublicosMes($hogarId: ID!, $ini: String!, $fin: String!) {
      eventoPublicosByHogarByInicio(hogarId: $hogarId, inicio: { between: [$ini, $fin] }) {
        items { id titulo inicio fin todoElDia color ownerId hogarId }
      }
    }
  `;
  const QUERY_PRIVADOS_MIOS = /* GraphQL */ `
    query MisPrivadosMes($ownerId: ID!, $ini: String!, $fin: String!) {
      eventoPrivadosByOwner(ownerId: $ownerId, filter: { inicio: { between: [$ini, $fin] } }) {
        items { id titulo inicio fin todoElDia color hogarId }
      }
    }
  `;

  // 🔹 Estado global
  const DOW = ["L", "M", "X", "J", "V", "S", "D"];
  let anchor = new Date();        // fecha de referencia para la vista
  let viewMode = "month";         // "month" | "week" | "day"

  // 🔹 Utilidades fecha/rango
  const sameDay = (a,b) => a.getFullYear()===b.getFullYear() && a.getMonth()===b.getMonth() && a.getDate()===b.getDate();

  // 👉 Bounds PUROS (sin padding)
  function monthBounds(date) {
    const y = date.getFullYear(), m = date.getMonth();
    const start = new Date(y, m, 1, 0, 0, 0);
    const end   = new Date(y, m + 1, 0, 23, 59, 59, 999);
    return { start, end };
  }
  function weekBounds(date) {
    // Lunes a Domingo (ISO)
    const d = new Date(date);
    const dow = (d.getDay() + 6) % 7; // 0 = Lunes
    const start = new Date(d); start.setDate(d.getDate() - dow); start.setHours(0,0,0,0);
    const end   = new Date(start); end.setDate(start.getDate() + 6); end.setHours(23,59,59,999);
    return { start, end };
  }
  function dayBounds(date) {
    const start = new Date(date); start.setHours(0,0,0,0);
    const end   = new Date(date); end.setHours(23,59,59,999);
    return { start, end };
  }

  // 🔹 Formatters
  const formatMonthYYYYMM = (date) =>
    date.toLocaleDateString("es-ES", { month: "long", year: "numeric" });
  const formatWeekTitle = (date) => {
    const {start, end} = weekBounds(date);
    const fmt = (d, opt) => d.toLocaleDateString("es-ES", opt);
    const sameMonth = start.getMonth() === end.getMonth();
    const left = fmt(start, { day:"2-digit", month: sameMonth ? undefined : "short" });
    const right = fmt(end,   { day:"2-digit", month:"short", year:"numeric" });
    return `${left} – ${right}`;
  };
  const formatDayTitle = (date) =>
    date.toLocaleDateString("es-ES", { weekday:"long", day:"2-digit", month:"long", year:"numeric" });

  const hhmm = (dt) => new Date(dt).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
  const escapeHTML = (s) => (s ?? "").toString().replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

  // 🔹 DOM refs
  const $grid = document.getElementById("calGrid");
  const $monthTitle = document.getElementById("calMonth");
  const $homeLabel = document.getElementById("calHome");
  const $empty = document.getElementById("emptyState");

  // 🔹 Pintados
  function paintMonth(date, events) {
    $grid.className = "cal-grid"; // reset
    $grid.innerHTML = "";
    $monthTitle.textContent = formatMonthYYYYMM(date);
    const home = getCurrentHome();
    $homeLabel.textContent = home?.nombre || "—";

    // cabeceras
    for (const name of DOW) {
      const el = document.createElement("div");
      el.className = "cal-dow";
      el.textContent = name;
      $grid.appendChild(el);
    }

    const y = date.getFullYear(), m = date.getMonth();
    const first = new Date(y, m, 1);
    const firstDow = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(y, m + 1, 0).getDate();

    for (let i = 0; i < firstDow; i++) {
      const cell = document.createElement("div");
      cell.className = "cal-cell";
      cell.setAttribute("aria-hidden", "true");
      $grid.appendChild(cell);
    }

    const byDay = new Map();
    for (const ev of events) {
      const d = new Date(ev.inicio);
      const key = d.getDate();
      const arr = byDay.get(key) || [];
      arr.push(ev);
      byDay.set(key, arr);
    }

    let hasAny = false;
    const today = new Date();

    for (let day = 1; day <= daysInMonth; day++) {
      const cell = document.createElement("div");
      cell.className = "cal-cell";
      if (sameDay(new Date(y, m, day), today)) cell.classList.add("is-today");
      cell.innerHTML = `<span class="cal-daynum">${day}</span>`;

      const todays = (byDay.get(day) || []).sort((a, b) => a.inicio.localeCompare(b.inicio));
      if (todays.length) hasAny = true;

      todays.forEach(ev => {
        const a = document.createElement("a");
        a.href = `detalleevento.html?id=${encodeURIComponent(ev.id)}&priv=${ev.privado ? "1" : "0"}`;
        a.className = "ev " + (ev.privado ? "ev-privado" : "ev-publico");
        const prefix = ev.todoElDia ? "Todo el día" : `${hhmm(ev.inicio)}`;
        a.innerHTML = `<span class="ev-time">${prefix}</span>${escapeHTML(ev.titulo)}`;
        cell.appendChild(a);
      });

      $grid.appendChild(cell);
    }

    $empty.hidden = hasAny;
  }

  function paintWeek(date, events) {
    $grid.className = "cal-week";
    $grid.innerHTML = "";
    $monthTitle.textContent = formatWeekTitle(date);
    const home = getCurrentHome();
    $homeLabel.textContent = home?.nombre || "—";

    const { start } = weekBounds(date);
    const days = Array.from({length:7}, (_,i) => new Date(start.getFullYear(), start.getMonth(), start.getDate()+i));
    const today = new Date();

    // cabeceras
    for (const d of days) {
      const dow = ["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"][(d.getDay()+6)%7];
      const el = document.createElement("div");
      el.className = "dow";
      el.textContent = `${dow} ${d.getDate()}`;
      $grid.appendChild(el);
    }

    // columnas
    for (const d of days) {
      const col = document.createElement("div");
      col.className = "col";
      if (sameDay(d, today)) col.style.boxShadow = "0 0 0 2px rgba(74,101,132,.12) inset"; // sutil

      const title = document.createElement("div");
      title.className = "col-title";
      title.textContent = d.toLocaleDateString("es-ES", { weekday:"long" });
      col.appendChild(title);

      const todays = events.filter(ev => sameDay(new Date(ev.inicio), d))
                           .sort((a,b) => a.inicio.localeCompare(b.inicio));

      todays.forEach(ev => {
        const a = document.createElement("a");
        a.href = `detalleevento.html?id=${encodeURIComponent(ev.id)}&priv=${ev.privado ? "1" : "0"}`;
        a.className = "ev " + (ev.privado ? "ev-privado" : "ev-publico");
        const prefix = ev.todoElDia ? "Todo el día" : `${hhmm(ev.inicio)}`;
        a.innerHTML = `<span class="ev-time">${prefix}</span>${escapeHTML(ev.titulo)}`;
        col.appendChild(a);
      });

      $grid.appendChild(col);
    }

    const hasAny = events.length > 0;
    $empty.hidden = hasAny;
  }

  function paintDay(date, events) {
    $grid.className = "cal-day";
    $grid.innerHTML = "";
    $monthTitle.textContent = formatDayTitle(date);
    const home = getCurrentHome();
    $homeLabel.textContent = home?.nombre || "—";

    const head = document.createElement("div");
    head.className = "day-head";
    head.innerHTML = `<h2>${date.toLocaleDateString("es-ES",{weekday:"long"})}</h2><p class="sub">${date.toLocaleDateString("es-ES",{day:"2-digit", month:"long", year:"numeric"})}</p>`;
    $grid.appendChild(head);

    const list = document.createElement("div");
    list.className = "day-list";
    const todays = events.filter(ev => sameDay(new Date(ev.inicio), date))
                         .sort((a,b) => a.inicio.localeCompare(b.inicio));
    if (!todays.length) {
      const empty = document.createElement("div");
      empty.className = "day-empty";
      empty.textContent = "No hay eventos en este día.";
      list.appendChild(empty);
    } else {
      todays.forEach(ev => {
        const a = document.createElement("a");
        a.href = `detalleevento.html?id=${encodeURIComponent(ev.id)}&priv=${ev.privado ? "1" : "0"}`;
        a.className = "ev " + (ev.privado ? "ev-privado" : "ev-publico");
        const prefix = ev.todoElDia ? "Todo el día" : `${hhmm(ev.inicio)} – ${hhmm(ev.fin ?? ev.inicio)}`;
        a.innerHTML = `<span class="ev-time">${prefix}</span>${escapeHTML(ev.titulo)}`;
        list.appendChild(a);
      });
    }
    $grid.appendChild(list);
    $empty.hidden = todays.length > 0;
  }

  // 🔹 Carga de eventos por rango (reutiliza tus queries)
  async function loadEventsForRange(range) {
    const Amplify = await waitForAmplify();
    const { API, Auth } = Amplify;

    const home = getCurrentHome();
    if (!home?.id) { console.warn("No hay hogar activo."); return []; }

    const profile = getCurrentProfile();

    // 👉 padding ±12h SOLO para la consulta
    const ini = new Date(range.start); ini.setHours(ini.getHours() - 12);
    const fin = new Date(range.end);  fin.setHours(fin.getHours() + 12);
    const iniStr = ini.toISOString();
    const finStr = fin.toISOString();

    let publicos = [];
    try {
      const pubRes = await API.graphql({
        query: QUERY_PUBLICOS,
        variables: { hogarId: home.id, ini: iniStr, fin: finStr },
        authMode: "AMAZON_COGNITO_USER_POOLS"
      });
      publicos = (pubRes?.data?.eventoPublicosByHogarByInicio?.items || []).map(e => ({ ...e, privado: false }));
    } catch (err) {
      const msg = err?.errors?.[0]?.message || err?.message || String(err);
      console.error("❌ Error listando públicos:", msg, err);
    }

    let privados = [];
    if (profile?.type !== "JUNIOR") {
      try {
        const user = await Auth.currentAuthenticatedUser();
        const ownerId = user?.attributes?.sub || user?.username;
        const priRes = await API.graphql({
          query: QUERY_PRIVADOS_MIOS,
          variables: { ownerId, ini: iniStr, fin: finStr },
          authMode: "AMAZON_COGNITO_USER_POOLS"
        });
        privados = (priRes?.data?.eventoPrivadosByOwner?.items || []).map(e => ({ ...e, privado: true }));
      } catch (err) {
        const msg = err?.errors?.[0]?.message || err?.message || String(err);
        console.error("❌ Error listando mis privados:", msg, err);
      }
    }

    const all = [...publicos, ...privados];
    const isJunior = (profile?.type === "JUNIOR");
    document.getElementById("crearBtn") && (document.getElementById("crearBtn").style.display = isJunior ? "none" : "grid");
    const hdr = document.getElementById("btnCrearHeader");
    if (hdr) hdr.style.display = isJunior ? "none" : "inline-block";

    return all;
  }

  // 🔹 Orquesta: decide rango según viewMode y pinta
  async function render() {
    try {
      let range;
      if (viewMode === "month") range = monthBounds(anchor);
      else if (viewMode === "week") range = weekBounds(anchor);
      else range = dayBounds(anchor);

      const events = await loadEventsForRange(range);

      if (viewMode === "month") paintMonth(anchor, events);
      else if (viewMode === "week") paintWeek(anchor, events);
      else paintDay(anchor, events);
    } catch (e) {
      console.error("render:", e);
    }
  }

  // 🔹 Navegación según vista
  function shiftAnchor(dir) {
    if (viewMode === "month") {
      anchor = new Date(anchor.getFullYear(), anchor.getMonth() + dir, 1);
    } else if (viewMode === "week") {
      const d = new Date(anchor); d.setDate(d.getDate() + (7 * dir)); anchor = d;
    } else {
      const d = new Date(anchor); d.setDate(d.getDate() + dir); anchor = d;
    }
  }

  // 🔹 UI listeners
  document.getElementById("prevPeriod")?.addEventListener("click", () => { shiftAnchor(-1); render(); });
  document.getElementById("nextPeriod")?.addEventListener("click", () => { shiftAnchor(1); render(); });

  function setView(mode) {
    viewMode = mode;
    // toggle botones
    const ids = ["view-month","view-week","view-day"];
    ids.forEach(id => {
      const btn = document.getElementById(id);
      const active = (id === `view-${mode}`);
      btn?.classList.toggle("is-active", active);
      if (btn) btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    render();
  }
  document.getElementById("view-month")?.addEventListener("click", () => setView("month"));
  document.getElementById("view-week") ?.addEventListener("click", () => setView("week"));
  document.getElementById("view-day")  ?.addEventListener("click", () => setView("day"));

  // 🔹 Integración con cambios de hogar/perfil
  window.addEventListener("homeChanged", () => { render().catch(e => console.error("homeChanged:", e)); });
  window.addEventListener("profileChanged", () => { render().catch(e => console.error("profileChanged:", e)); });

  // 🔹 Inicio
  document.addEventListener("DOMContentLoaded", () => {
    anchor = new Date();
    setView("month"); // vista por defecto
  });
})();
