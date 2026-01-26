// js/listaringresos.js
(function () {
  // 1) Por índice (rápido)
  const Q_INGRESOS_RANGO_IDX = /* GraphQL */ `
    query IngresosByHogarByMes($hogarId: ID!, $desde: AWSDate!, $hasta: AWSDate!) {
      ingresosByHogarByMes(hogarId: $hogarId, mes: { between: [$desde, $hasta] }) {
        items {
          id
          cantidad
          descripcion
          creadorNombre
          mes
          createdAt
        }
        nextToken
      }
    }
  `;

  // 2) Fallback: escaneo con filter
  const Q_INGRESOS_RANGO_SCAN = /* GraphQL */ `
    query ListIngresos($filter: ModelIngresoFilterInput) {
      listIngresos(filter: $filter, limit: 1000) {
        items {
          id
          cantidad
          descripcion
          creadorNombre
          hogarId
          mes
          createdAt
        }
        nextToken
      }
    }
  `;

  // Utils de fecha
  function defaultMonthValue() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }
  function monthStart(yyyyMM) { return `${yyyyMM}-01`; }
  function monthEnd(yyyyMM) {
    const [y, m] = yyyyMM.split("-").map(Number);
    const last = new Date(y, m, 0).getDate();
    return `${y}-${String(m).padStart(2, "0")}-${String(last).padStart(2, "0")}`;
  }

  // UI helpers
  function renderEmpty(show) {
    document.getElementById("emptyState")?.toggleAttribute("hidden", !show);
  }
  function liIngreso({ descripcion, cantidad, creadorNombre }) {
    const li = document.createElement("li");
    li.className = "mov-item";
    li.innerHTML = `
      <div class="mov-info">
        <div class="mov-descripcion">${descripcion || "—"}</div>
        <div class="mov-creador">${creadorNombre || ""}</div>
      </div>
      <div class="mov-cantidad">+${Number(cantidad).toFixed(2)} €</div>
    `;
    return li;
  }

  // Concurrencia
  let _reqId = 0;

  async function fetchIngresos(hogarId, desde, hasta) {
    // 1) Intento por índice
    try {
      const dataIdx = await window.gql(Q_INGRESOS_RANGO_IDX, { hogarId, desde, hasta });
      const itemsIdx = dataIdx?.ingresosByHogarByMes?.items || [];
      console.log("[INGRESOS IDX] hogarId:", hogarId, "desde:", desde, "hasta:", hasta, "items:", itemsIdx.length);
      if (itemsIdx.length > 0) return itemsIdx;
    } catch (e) {
      console.warn("[INGRESOS IDX] fallo consulta por índice:", e?.message || e);
    }

    // 2) Fallback por escaneo con filter
    try {
      const filter = {
        and: [
          { hogarId: { eq: hogarId } },
          { mes: { between: [desde, hasta] } }
        ]
      };
      const dataScan = await window.gql(Q_INGRESOS_RANGO_SCAN, { filter });
      const itemsScan = dataScan?.listIngresos?.items || [];
      console.log("[INGRESOS SCAN] hogarId:", hogarId, "desde:", desde, "hasta:", hasta, "items:", itemsScan.length);
      return itemsScan;
    } catch (e) {
      console.error("[INGRESOS SCAN] fallo consulta listIngresos:", e?.message || e);
      return [];
    }
  }

  async function cargarIngresos() {
    const lista   = document.getElementById("listaIngresos");
    const totalEl = document.getElementById("totalMes");
    if (!lista || !totalEl) return;

    const mesInput = document.getElementById("mes");
    const yyyymm   = mesInput?.value || defaultMonthValue();
    const desde    = monthStart(yyyymm);
    const hasta    = monthEnd(yyyymm);

    const home = (typeof window.getCurrentHome === "function") ? window.getCurrentHome() : null;
    if (!home?.id) {
      console.warn("[INGRESOS] No hay hogar activo todavía.");
      return;
    }

    const myReq = ++_reqId;

    try {
      const items = await fetchIngresos(home.id, desde, hasta);
      if (myReq !== _reqId) return; // llegó una carga más nueva

      lista.innerHTML = "";
      if (!items || items.length === 0) {
        renderEmpty(true);
        totalEl.textContent = "0.00 €";
        return;
      }

      renderEmpty(false);
      let total = 0;
      for (const i of items) {
        lista.appendChild(liIngreso(i));
        total += Number(i.cantidad) || 0;
      }
      totalEl.textContent = total.toFixed(2) + " €";
    } catch (err) {
      if (myReq !== _reqId) return;
      console.error("[INGRESOS] Error cargando ingresos:", err);
      renderEmpty(true);
      totalEl.textContent = "0.00 €";
    }
  }

  // Eventos
  document.addEventListener("DOMContentLoaded", () => {
    const mesInput = document.getElementById("mes");
    if (mesInput && !mesInput.value) mesInput.value = defaultMonthValue();
    mesInput?.addEventListener("change", cargarIngresos);
    cargarIngresos();
  });

  window.addEventListener("homeChanged", cargarIngresos);
  window.addEventListener("profileChanged", cargarIngresos);
})();
