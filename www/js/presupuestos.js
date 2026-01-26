// js/presupuestos.js
(function () {
  // ===== Queries por índice (rápidas) =====
  const Q_INGRESOS_RANGO_IDX = /* GraphQL */ `
    query IngresosByHogarByMes($hogarId: ID!, $desde: AWSDate!, $hasta: AWSDate!) {
      ingresosByHogarByMes(hogarId: $hogarId, mes: { between: [$desde, $hasta] }) {
        items { id cantidad }
        nextToken
      }
    }
  `;
  const Q_GASTOS_RANGO_IDX = /* GraphQL */ `
    query GastosByHogarByMes($hogarId: ID!, $desde: AWSDate!, $hasta: AWSDate!) {
      gastosByHogarByMes(hogarId: $hogarId, mes: { between: [$desde, $hasta] }) {
        items { id cantidad }
        nextToken
      }
    }
  `;

  // ===== Fallback (scan) por si la GSI aún no devuelve datos =====
  const Q_INGRESOS_RANGO_SCAN = /* GraphQL */ `
    query ListIngresos($filter: ModelIngresoFilterInput) {
      listIngresos(filter: $filter, limit: 1000) {
        items { id cantidad hogarId mes }
        nextToken
      }
    }
  `;
  const Q_GASTOS_RANGO_SCAN = /* GraphQL */ `
    query ListGastos($filter: ModelGastoFilterInput) {
      listGastos(filter: $filter, limit: 1000) {
        items { id cantidad hogarId mes }
        nextToken
      }
    }
  `;

  // ===== Utils de fecha (mes actual) =====
  function monthStartToday() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
  }
  function monthEndToday() {
    const d = new Date();
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    const last = new Date(y, m, 0).getDate();
    return `${y}-${String(m).padStart(2, "0")}-${String(last).padStart(2, "0")}`;
  }

  // ===== Helper: esperar a que exista algo =====
  function waitFor(cond, timeout = 8000) {
    return new Promise((resolve, reject) => {
      const t0 = Date.now();
      (function poll() {
        if (cond()) return resolve(true);
        if (Date.now() - t0 > timeout) return reject(new Error("timeout"));
        setTimeout(poll, 100);
      })();
    });
  }

  // ===== Fetchers =====
  async function fetchIngresos(hogarId, desde, hasta) {
    try {
      const idx = await window.gql(Q_INGRESOS_RANGO_IDX, { hogarId, desde, hasta });
      const items = idx?.ingresosByHogarByMes?.items || [];
      if (items.length > 0) return items;
    } catch (e) {
      console.warn("[PRESUP] ingresos índice falló:", e?.message || e);
    }
    try {
      const filter = { and: [{ hogarId: { eq: hogarId } }, { mes: { between: [desde, hasta] } }] };
      const scan = await window.gql(Q_INGRESOS_RANGO_SCAN, { filter });
      return (scan?.listIngresos?.items || []);
    } catch (e) {
      console.error("[PRESUP] ingresos scan falló:", e?.message || e);
      return [];
    }
  }

  async function fetchGastos(hogarId, desde, hasta) {
    try {
      const idx = await window.gql(Q_GASTOS_RANGO_IDX, { hogarId, desde, hasta });
      const items = idx?.gastosByHogarByMes?.items || [];
      if (items.length > 0) return items;
    } catch (e) {
      console.warn("[PRESUP] gastos índice falló:", e?.message || e);
    }
    try {
      const filter = { and: [{ hogarId: { eq: hogarId } }, { mes: { between: [desde, hasta] } }] };
      const scan = await window.gql(Q_GASTOS_RANGO_SCAN, { filter });
      return (scan?.listGastos?.items || []);
    } catch (e) {
      console.error("[PRESUP] gastos scan falló:", e?.message || e);
      return [];
    }
  }

  // ===== Render de totales =====
  let _debounce = null, _reqId = 0;

  async function cargarTotales() {
    const elI = document.getElementById("totalIngresos");
    const elG = document.getElementById("totalGastos");
    if (!elI || !elG) return;

    // Asegura que existan gql y el hogar activo (topbar)
    try {
      await waitFor(() => typeof window.gql === "function");
      await waitFor(() => typeof window.getCurrentHome === "function" && window.getCurrentHome()?.id);
    } catch (e) {
      console.warn("[PRESUP] espera inicial:", e?.message || e);
    }

    const home = (typeof window.getCurrentHome === "function") ? window.getCurrentHome() : null;
    if (!home?.id) return;

    const myReq = ++_reqId;
    const desde = monthStartToday();
    const hasta = monthEndToday();

    try {
      const [ingresos, gastos] = await Promise.all([
        fetchIngresos(home.id, desde, hasta),
        fetchGastos(home.id, desde, hasta),
      ]);
      if (myReq !== _reqId) return;

      const totalI = ingresos.reduce((s, x) => s + (Number(x.cantidad) || 0), 0);
      const totalG = gastos  .reduce((s, x) => s + (Number(x.cantidad) || 0), 0);

      elI.textContent = `${totalI.toFixed(2)} €`;
      elG.textContent = `${totalG.toFixed(2)} €`;
    } catch (err) {
      if (myReq !== _reqId) return;
      console.error("[PRESUP] Error cargando totales:", err);
      elI.textContent = "—";
      elG.textContent = "—";
    }
  }

  function triggerLoad() {
    clearTimeout(_debounce);
    _debounce = setTimeout(cargarTotales, 150);
  }

  // ===== Eventos UI / navegación =====
  document.addEventListener("DOMContentLoaded", () => {
    document.querySelector(".btn-ingreso")?.addEventListener("click", () => {
      window.location.href = "agregaringreso.html";
    });
    document.querySelector(".btn-gasto")?.addEventListener("click", () => {
      window.location.href = "agregargasto.html";
    });

    document.querySelector(".cuadro.ingresos")?.addEventListener("click", () => {
      window.location.href = "listaringresos.html";
    });
    document.querySelector(".cuadro.gastos")?.addEventListener("click", () => {
      window.location.href = "listargastos.html";
    });

    // Botón Premium: Histórico y Estadísticas
const btnEst = document.getElementById("btnEstadisticas");
if (btnEst) {
  btnEst.addEventListener("click", () => {
    if (typeof actualizarPremium === "function") {
      actualizarPremium("presupuestoPremiumMsg");
    }
  });
}


    triggerLoad();
  });

  window.addEventListener("homeChanged", triggerLoad);
  window.addEventListener("profileChanged", triggerLoad);
})();


// js/presupuestos.js
(function () {
  const Q_INGRESOS_RANGO_IDX = /* GraphQL */ `
    query IngresosByHogarByMes($hogarId: ID!, $desde: AWSDate!, $hasta: AWSDate!) {
      ingresosByHogarByMes(hogarId: $hogarId, mes: { between: [$desde, $hasta] }) {
        items { id cantidad }
        nextToken
      }
    }
  `;
  const Q_GASTOS_RANGO_IDX = /* GraphQL */ `
    query GastosByHogarByMes($hogarId: ID!, $desde: AWSDate!, $hasta: AWSDate!) {
      gastosByHogarByMes(hogarId: $hogarId, mes: { between: [$desde, $hasta] }) {
        items { id cantidad }
        nextToken
      }
    }
  `;
  const Q_INGRESOS_RANGO_SCAN = /* GraphQL */ `
    query ListIngresos($filter: ModelIngresoFilterInput) {
      listIngresos(filter: $filter, limit: 1000) {
        items { id cantidad hogarId mes }
        nextToken
      }
    }
  `;
  const Q_GASTOS_RANGO_SCAN = /* GraphQL */ `
    query ListGastos($filter: ModelGastoFilterInput) {
      listGastos(filter: $filter, limit: 1000) {
        items { id cantidad hogarId mes }
        nextToken
      }
    }
  `;

  function monthStartToday() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
  }
  function monthEndToday() {
    const d = new Date();
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    const last = new Date(y, m, 0).getDate();
    return `${y}-${String(m).padStart(2, "0")}-${String(last).padStart(2, "0")}`;
  }

  function waitFor(cond, timeout = 8000) {
    return new Promise((resolve, reject) => {
      const t0 = Date.now();
      (function poll() {
        if (cond()) return resolve(true);
        if (Date.now() - t0 > timeout) return reject(new Error("timeout"));
        setTimeout(poll, 100);
      })();
    });
  }

  async function fetchIngresos(hogarId, desde, hasta) {
    try {
      const idx = await window.gql(Q_INGRESOS_RANGO_IDX, { hogarId, desde, hasta });
      const items = idx?.ingresosByHogarByMes?.items || [];
      if (items.length > 0) return items;
    } catch (e) { console.warn("[PRESUP] ingresos índice falló:", e?.message || e); }
    try {
      const filter = { and: [{ hogarId: { eq: hogarId } }, { mes: { between: [desde, hasta] } }] };
      const scan = await window.gql(Q_INGRESOS_RANGO_SCAN, { filter });
      return (scan?.listIngresos?.items || []);
    } catch (e) { console.error("[PRESUP] ingresos scan falló:", e?.message || e); return []; }
  }

  async function fetchGastos(hogarId, desde, hasta) {
    try {
      const idx = await window.gql(Q_GASTOS_RANGO_IDX, { hogarId, desde, hasta });
      const items = idx?.gastosByHogarByMes?.items || [];
      if (items.length > 0) return items;
    } catch (e) { console.warn("[PRESUP] gastos índice falló:", e?.message || e); }
    try {
      const filter = { and: [{ hogarId: { eq: hogarId } }, { mes: { between: [desde, hasta] } }] };
      const scan = await window.gql(Q_GASTOS_RANGO_SCAN, { filter });
      return (scan?.listGastos?.items || []);
    } catch (e) { console.error("[PRESUP] gastos scan falló:", e?.message || e); return []; }
  }

  // UI
  let _debounce = null, _reqId = 0;

function setMotivacion(totalI, totalG) {
  const box  = document.getElementById("motivacion");
  const text = document.getElementById("motivacionText");
  if (!box || !text) return;

  const diff = totalI - totalG;
  const margen = 100; // equilibrio dentro de ±100 €
  box.classList.remove("ok", "warn", "neutral", "empty");

  // --- Caso sin movimientos ---
  if (totalI === 0 && totalG === 0) {
    box.classList.add("empty");
    box.style.display = "block";
    text.textContent =
      `💡 Aún no has registrado ingresos ni gastos este mes. ` +
      `¡Empieza hoy y toma el control de tu economía! 🌱`;
    return;
  }

  // --- Casos con datos ---
  box.style.display = "block";

  if (diff > margen) {
    box.classList.add("ok");
    text.textContent =
      `💚 ¡Felicidades! Este mes llevas ahorrados ${diff.toFixed(2)} €. ` +
      `Excelente gestión, sigue así 💪`;
  } else if (diff < -margen) {
    box.classList.add("warn");
    const abs = Math.abs(diff);
    text.textContent =
      `💛 Vaya… este mes te faltan ${abs.toFixed(2)} € para equilibrar. ` +
      `No pasa nada: pequeños ajustes y lo lograrás 💪`;
  } else {
    box.classList.add("neutral");
    text.textContent =
      `🧘 Vas equilibrado este mes: tus ingresos y gastos se mantienen dentro de un margen razonable.`;
  }
}


  async function cargarTotales() {
    const elI = document.getElementById("totalIngresos");
    const elG = document.getElementById("totalGastos");
    if (!elI || !elG) return;

    try {
      await waitFor(() => typeof window.gql === "function");
      await waitFor(() => typeof window.getCurrentHome === "function" && window.getCurrentHome()?.id);
    } catch (e) {
      console.warn("[PRESUP] espera inicial:", e?.message || e);
    }

    const home = (typeof window.getCurrentHome === "function") ? window.getCurrentHome() : null;
    if (!home?.id) return;

    const myReq = ++_reqId;
    const desde = monthStartToday();
    const hasta = monthEndToday();

    try {
      const [ingresos, gastos] = await Promise.all([
        fetchIngresos(home.id, desde, hasta),
        fetchGastos(home.id, desde, hasta),
      ]);
      if (myReq !== _reqId) return;

      const totalI = ingresos.reduce((s, x) => s + (Number(x.cantidad) || 0), 0);
      const totalG = gastos  .reduce((s, x) => s + (Number(x.cantidad) || 0), 0);

      elI.textContent = `${totalI.toFixed(2)} €`;
      elG.textContent = `${totalG.toFixed(2)} €`;

      // Mensaje motivacional
      setMotivacion(totalI, totalG);
    } catch (err) {
      if (myReq !== _reqId) return;
      console.error("[PRESUP] Error cargando totales:", err);
      elI.textContent = "—";
      elG.textContent = "—";
      setMotivacion(0, 0);
    }
  }

  function triggerLoad() {
    clearTimeout(_debounce);
    _debounce = setTimeout(cargarTotales, 150);
  }

  document.addEventListener("DOMContentLoaded", () => {
    document.querySelector(".btn-ingreso")?.addEventListener("click", () => {
      window.location.href = "agregaringreso.html";
    });
    document.querySelector(".btn-gasto")?.addEventListener("click", () => {
      window.location.href = "agregargasto.html";
    });

    document.querySelector(".cuadro.ingresos")?.addEventListener("click", () => {
      window.location.href = "listaringresos.html";
    });
    document.querySelector(".cuadro.gastos")?.addEventListener("click", () => {
      window.location.href = "listargastos.html";
    });

    triggerLoad();
  });

  window.addEventListener("homeChanged", triggerLoad);
  window.addEventListener("profileChanged", triggerLoad);
})();
