// js/listargastos.js
(function () {
  // === Query por índice (rápida) ===
  const Q_GASTOS_RANGO_IDX = /* GraphQL */ `
    query GastosByHogarByMes($hogarId: ID!, $desde: AWSDate!, $hasta: AWSDate!) {
      gastosByHogarByMes(hogarId: $hogarId, mes: { between: [$desde, $hasta] }) {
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

  // === Fallback: listGastos con filter (escaneo) ===
  const Q_GASTOS_RANGO_SCAN = /* GraphQL */ `
    query ListGastos($filter: ModelGastoFilterInput) {
      listGastos(filter: $filter, limit: 1000) {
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

  // === Utils de fecha ===
  function defaultMonthValue() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }
  function monthStart(yyyyMM) {
    return `${yyyyMM}-01`;
  }
  function monthEnd(yyyyMM) {
    const [y, m] = yyyyMM.split("-").map(Number);
    const last = new Date(y, m, 0).getDate();
    return `${y}-${String(m).padStart(2, "0")}-${String(last).padStart(2, "0")}`;
  }

  // === UI helpers ===
  function renderEmpty(show) {
    document.getElementById("emptyState")?.toggleAttribute("hidden", !show);
  }
  function liGasto({ descripcion, cantidad, creadorNombre }) {
    const li = document.createElement("li");
    li.className = "mov-item";
    li.innerHTML = `
      <div class="mov-info">
        <div class="mov-descripcion">${descripcion || "—"}</div>
        <div class="mov-creador">${creadorNombre || ""}</div>
      </div>
      <div class="mov-cantidad gasto">-${Number(cantidad).toFixed(2)} €</div>
    `;
    return li;
  }

  // === Concurrencia ===
  let _reqId = 0;

  async function fetchGastos(hogarId, desde, hasta) {
    // 1) Intento por índice
    try {
      const dataIdx = await window.gql(Q_GASTOS_RANGO_IDX, { hogarId, desde, hasta });
      const itemsIdx = dataIdx?.gastosByHogarByMes?.items || [];
      console.log("[GASTOS IDX] hogarId:", hogarId, "desde:", desde, "hasta:", hasta, "items:", itemsIdx.length);
      if (itemsIdx.length > 0) return itemsIdx;
    } catch (e) {
      console.warn("[GASTOS IDX] fallo consulta por índice:", e?.message || e);
    }

    // 2) Fallback por escaneo con filter
    try {
      const filter = {
        and: [
          { hogarId: { eq: hogarId } },
          { mes: { between: [desde, hasta] } }
        ]
      };
      const dataScan = await window.gql(Q_GASTOS_RANGO_SCAN, { filter });
      const itemsScan = dataScan?.listGastos?.items || [];
      console.log("[GASTOS SCAN] hogarId:", hogarId, "desde:", desde, "hasta:", hasta, "items:", itemsScan.length);
      return itemsScan;
    } catch (e) {
      console.error("[GASTOS SCAN] fallo consulta listGastos:", e?.message || e);
      return [];
    }
  }

  async function cargarGastos() {
    const lista   = document.getElementById("listaGastos");
    const totalEl = document.getElementById("totalMes");
    if (!lista || !totalEl) return;

    const mesInput = document.getElementById("mes");
    const yyyymm   = mesInput?.value || defaultMonthValue();
    const desde    = monthStart(yyyymm);
    const hasta    = monthEnd(yyyymm);

    const home = (typeof window.getCurrentHome === "function") ? window.getCurrentHome() : null;
    if (!home?.id) {
      console.warn("[GASTOS] No hay hogar activo todavía.");
      return;
    }

    const myReq = ++_reqId;

    try {
      const items = await fetchGastos(home.id, desde, hasta);
      if (myReq !== _reqId) return; // llegó una carga más nueva

      lista.innerHTML = "";
      if (!items || items.length === 0) {
        renderEmpty(true);
        totalEl.textContent = "0.00 €";
        return;
      }

      renderEmpty(false);
      let total = 0;
      for (const g of items) {
        lista.appendChild(liGasto(g));
        total += Number(g.cantidad) || 0;
      }
      totalEl.textContent = "-" + total.toFixed(2) + " €";
    } catch (err) {
      if (myReq !== _reqId) return;
      console.error("[GASTOS] Error cargando gastos:", err);
      renderEmpty(true);
      totalEl.textContent = "0.00 €";
    }
  }

  // === Eventos ===
  document.addEventListener("DOMContentLoaded", () => {
    const mesInput = document.getElementById("mes");
    if (mesInput && !mesInput.value) mesInput.value = defaultMonthValue();
    mesInput?.addEventListener("change", cargarGastos);
    cargarGastos();
  });

  window.addEventListener("homeChanged", cargarGastos);
  window.addEventListener("profileChanged", cargarGastos);
})();
