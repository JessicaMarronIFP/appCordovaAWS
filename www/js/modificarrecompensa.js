// ==========================================================
//  MODIFICAR RECOMPENSA — LÓGICA DE LA PÁGINA
//  - Carga recompensas activas del hogar
//  - Rellena el formulario al seleccionar
//  - Actualiza campos de la recompensa
//  - Activa / desactiva recompensas
// ==========================================================

(function () {
  // Fallback a currentHome si topbar aún no montó
  if (typeof window.currentHome !== "function") {
    window.currentHome = function () {
      try {
        return JSON.parse(localStorage.getItem("currentHome") || "null");
      } catch {
        return null;
      }
    };
  }

  const getHome = () =>
    typeof window.getCurrentHome === "function"
      ? window.getCurrentHome()
      : window.currentHome();

  const gql = window.gql;

  // ================== GraphQL ==================
  const Q_BY_HOGAR = /* GraphQL */ `
    query RecompensasByHogar($hogarId: ID!, $limit: Int) {
      recompensasByHogar(hogarId: $hogarId, limit: $limit) {
        items { 
          id 
          nombre 
          descripcion 
          puntos 
          fechaExpiracion 
          activa 
          politicaUso 
          updatedAt 
        }
        nextToken
      }
    }
  `;

  const M_UPDATE = /* GraphQL */ `
    mutation UpdateRecompensa($input: UpdateRecompensaInput!) {
      updateRecompensa(input: $input) {
        id 
        nombre 
        descripcion 
        puntos 
        fechaExpiracion 
        activa 
        politicaUso
      }
    }
  `;

  // ================== Helpers ==================
  async function waitForHome(timeoutMs = 6000) {
    const t0 = Date.now();
    return new Promise((resolve, reject) => {
      (function poll() {
        const h = getHome();
        if (h?.id) return resolve(h);
        if (Date.now() - t0 > timeoutMs) {
          return reject(new Error("Selecciona un hogar en la barra superior."));
        }
        setTimeout(poll, 120);
      })();
    });
  }

  function fillForm(r) {
    document.querySelector("#nombre").value = r?.nombre || "";
    document.querySelector("#descripcion").value = r?.descripcion || "";
    document.querySelector("#puntos").value = r?.puntos ?? "";
    document.querySelector("#fechaExpiracion").value = r?.fechaExpiracion || "";
    document.querySelector("#politicaUso").value = r?.politicaUso || "PERMANENTE";
    document.querySelector("#activa").checked = !!r?.activa;

    const toggle = document.getElementById("toggleEstado");
    if (toggle) {
      toggle.textContent = r?.activa ? "Desactivar" : "Activar";
    }
  }

  // Carga SOLO las recompensas activas (filtramos en cliente)
  async function loadActiveRewards() {
    const home = getHome();
    if (!home?.id || typeof gql !== "function") return;

    const select = document.getElementById("recompensa");
    if (!select) return;

    select.innerHTML = '<option value="">— Selecciona —</option>';

    try {
      const res = await gql(Q_BY_HOGAR, { hogarId: home.id, limit: 200 });
      const items = (res?.recompensasByHogar?.items || [])
        .filter(Boolean)
        .filter((r) => r.activa) // SOLO activas
        .sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));

      for (const r of items) {
        const opt = document.createElement("option");
        opt.value = r.id;
        opt.textContent = `${r.nombre} (${r.puntos} pts)`;
        opt.dataset.payload = JSON.stringify(r);
        select.appendChild(opt);
      }
    } catch (e) {
      console.error("No se pudieron cargar recompensas:", e);
      alert("No se pudieron cargar las recompensas.");
    }
  }

  function currentSelectedReward() {
    const sel = document.getElementById("recompensa");
    const opt = sel?.selectedOptions?.[0];
    return opt?.dataset?.payload ? JSON.parse(opt.dataset.payload) : null;
  }

  function updateSelectedOptionPayload(updated) {
    const sel = document.getElementById("recompensa");
    const opt = sel?.selectedOptions?.[0];
    if (opt) {
      opt.dataset.payload = JSON.stringify(updated);
      opt.textContent = `${updated.nombre} (${updated.puntos} pts)`;
    }
  }

  // ================== Guardar cambios ==================
  async function onSubmit(ev) {
    ev.preventDefault();

    const base = currentSelectedReward();
    if (!base?.id) return alert("Primero selecciona una recompensa.");

    const input = {
      id: base.id,
      nombre: document.getElementById("nombre").value.trim(),
      descripcion: document.getElementById("descripcion").value.trim(),
      puntos: Number(document.getElementById("puntos").value),
      politicaUso: document.getElementById("politicaUso").value,
      activa: !!document.getElementById("activa").checked,
    };

    const fechaExp = document.getElementById("fechaExpiracion").value;
    if (fechaExp) {
      input.fechaExpiracion = fechaExp; // no mandar null
    }

    if (!input.nombre || !input.descripcion || !input.puntos || input.puntos <= 0) {
      return alert("Revisa los campos: nombre, descripción y puntos (>0).");
    }

    try {
      const resp = await gql(M_UPDATE, { input });
      alert("Recompensa actualizada ✅");
      updateSelectedOptionPayload(resp.updateRecompensa);
      fillForm(resp.updateRecompensa);
    } catch (e) {
      console.error(e);
      alert(
        e?.errors?.[0]?.message ||
          e?.message ||
          "No se pudo modificar la recompensa."
      );
    }
  }

  // ================== Activar / desactivar ==================
  async function onToggleEstado() {
    const base = currentSelectedReward();
    if (!base?.id) return alert("Selecciona una recompensa.");

    const nuevaActiva = !base.activa;
    const ok = confirm(
      nuevaActiva ? "¿Activar esta recompensa?" : "¿Desactivar esta recompensa?"
    );
    if (!ok) return;

    try {
      const resp = await gql(M_UPDATE, {
        input: { id: base.id, activa: nuevaActiva },
      });

      updateSelectedOptionPayload(resp.updateRecompensa);
      fillForm(resp.updateRecompensa);

      if (!resp.updateRecompensa.activa) {
        // si la desactivaste, ya no debe aparecer en el select de activas
        await loadActiveRewards();
        document.getElementById("formModificarRecompensa").reset();
      }
    } catch (e) {
      console.error(e);
      alert(
        e?.errors?.[0]?.message ||
          e?.message ||
          "No se pudo cambiar el estado de la recompensa."
      );
    }
  }

  // ================== Init ==================
  window.addEventListener("DOMContentLoaded", async () => {
    try {
      await waitForHome();
    } catch (e) {
      if (e?.message) alert(e.message);
    }

    await loadActiveRewards();

    const sel = document.getElementById("recompensa");
    if (sel) {
      sel.addEventListener("change", () => {
        const r = currentSelectedReward();
        fillForm(r);
      });
    }

    document
      .getElementById("formModificarRecompensa")
      ?.addEventListener("submit", onSubmit);

    document
      .getElementById("toggleEstado")
      ?.addEventListener("click", onToggleEstado);

    // Si cambia el hogar desde la topbar, recarga la lista
    window.addEventListener("homeChanged", async () => {
      await loadActiveRewards();
      document.getElementById("formModificarRecompensa").reset();
    });
  });
})();