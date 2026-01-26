/* ================================================
   ELIMINAR RECOMPENSA — LÓGICA LIMPIA Y OPTIMIZADA
   ================================================

   Este archivo controla:
   - Cargar recompensas del hogar
   - Eliminar una recompensa concreta
   - Eliminar TODAS las recompensas (con confirmación)
   - Escuchar cambios de hogar desde el topbar

   No lleva nada de "crear recompensas". 
   Es SOLO para eliminar.
================================================= */

/* ---------------------------
   1) Función para leer hogar
   --------------------------- */
   if (typeof window.currentHome !== "function") {
    window.currentHome = function () {
      try {
        const raw = localStorage.getItem("currentHome");
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    };
  }
  
  // Preferimos la API pública del topbar si existe
  const getHome = () =>
    typeof window.getCurrentHome === "function"
      ? window.getCurrentHome()
      : window.currentHome();
  
  /* ---------------------------
     2) gql → viene de auth.js
     --------------------------- */
  const gql = window.gql;
  if (typeof gql !== "function") {
    console.error("No se encontró window.gql. Revisa js/auth.js");
  }
  
  /* ---------------------------
     3) GraphQL
     --------------------------- */
  
  // Obtener recompensas del hogar
  const Q_RECOMPENSAS_BY_HOGAR = /* GraphQL */ `
    query RecompensasByHogar($hogarId: ID!, $limit: Int, $nextToken: String) {
      recompensasByHogar(hogarId: $hogarId, limit: $limit, nextToken: $nextToken) {
        items { id nombre puntos activa }
        nextToken
      }
    }
  `;
  
  // Eliminar recompensa
  const M_DELETE_RECOMPENSA = /* GraphQL */ `
    mutation DeleteRecompensa($input: DeleteRecompensaInput!) {
      deleteRecompensa(input: $input) { id nombre }
    }
  `;
  
  /* ---------------------------
     4) Helpers visuales
     --------------------------- */
  
  const $ = (sel) => document.querySelector(sel);
  
  const progress = $("#progress");
  const btnEliminarTodas = $("#btnEliminarTodas");
  const btnEliminarSeleccionada = $(".btn-eliminar");
  
  // Mostrar / ocultar estado "ocupado"
  function setBusy(isBusy, msg = "") {
    btnEliminarTodas.disabled = isBusy;
    btnEliminarSeleccionada.disabled = isBusy;
  
    if (isBusy) {
      progress.style.display = "block";
      progress.textContent = msg || "Procesando…";
    } else {
      progress.style.display = "none";
      progress.textContent = "";
    }
  }
  
  // Dividir en lotes
  function chunk(arr, size) {
    const out = [];
    for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
    return out;
  }
  
  /* ---------------------------
     5) Cargar todas las recompensas
     --------------------------- */
  
  async function cargarRecompensas() {
    const home = getHome();
    if (!home?.id) {
      alert("Selecciona un hogar en la barra superior.");
      return;
    }
  
    const select = document.getElementById("recompensa");
    select.innerHTML = `<option value="">— Selecciona —</option>`;
  
    try {
      let nextToken = null;
      const all = [];
  
      do {
        const res = await gql(Q_RECOMPENSAS_BY_HOGAR, {
          hogarId: home.id,
          limit: 200,
          nextToken,
        });
  
        const page = res?.recompensasByHogar?.items || [];
        all.push(...page);
        nextToken = res?.recompensasByHogar?.nextToken || null;
      } while (nextToken);
  
      // Ordenar por nombre
      all
        .filter(Boolean)
        .sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""))
        .forEach((r) => {
          const opt = document.createElement("option");
          opt.value = r.id;
          opt.textContent = `${r.nombre} (${r.puntos} pts${
            r.activa ? "" : " · inactiva"
          })`;
          select.appendChild(opt);
        });
  
      if (all.length === 0) {
        const opt = document.createElement("option");
        opt.value = "";
        opt.textContent = "No hay recompensas en este hogar";
        select.appendChild(opt);
      }
    } catch (e) {
      console.error("Error al cargar recompensas:", e);
      alert("No se pudieron cargar las recompensas.");
    }
  }
  
  /* ---------------------------
     6) Eliminar UNA recompensa
     --------------------------- */
  
  async function onSubmit(ev) {
    ev.preventDefault();
    const sel = document.getElementById("recompensa");
    const id = sel.value;
  
    if (!id) return alert("Debes seleccionar una recompensa.");
  
    const confirmar = confirm(
      "¿Seguro que quieres eliminar esta recompensa? No se puede deshacer."
    );
    if (!confirmar) return;
  
    try {
      setBusy(true, "Eliminando recompensa…");
      await gql(M_DELETE_RECOMPENSA, { input: { id } });
  
      alert("Recompensa eliminada correctamente.");
      await cargarRecompensas();
    } catch (e) {
      console.error(e);
      alert(
        e?.errors?.[0]?.message ||
          e?.message ||
          "No se pudo eliminar la recompensa."
      );
    } finally {
      setBusy(false);
    }
  }
  
  /* ---------------------------
     7) Eliminar TODAS
     --------------------------- */
  
  async function eliminarTodas() {
    const home = getHome();
    if (!home?.id) return alert("Selecciona un hogar en la barra superior.");
  
    // 1) Obtener todas primero
    setBusy(true, "Leyendo recompensas…");
  
    let nextToken = null;
    const all = [];
  
    try {
      do {
        const res = await gql(Q_RECOMPENSAS_BY_HOGAR, {
          hogarId: home.id,
          limit: 200,
          nextToken,
        });
  
        const page = res?.recompensasByHogar?.items || [];
        all.push(...page);
        nextToken = res?.recompensasByHogar?.nextToken || null;
      } while (nextToken);
    } catch (e) {
      console.error(e);
      setBusy(false);
      return alert("No se pudieron leer las recompensas.");
    }
  
    if (!all.length) {
      setBusy(false);
      return alert("No hay recompensas que eliminar.");
    }
  
    // 2) Doble confirmación
    const total = all.length;
    if (
      !confirm(`Vas a eliminar ${total} recompensas. ¿Seguro que quieres seguir?`)
    ) {
      setBusy(false);
      return;
    }
  
    const texto = prompt(
      "Escribe ELIMINAR para confirmar el borrado masivo:"
    );
    if (texto !== "ELIMINAR") {
      setBusy(false);
      return alert("Operación cancelada.");
    }
  
    // 3) Borrado en lotes
    try {
      const batches = chunk(all, 10);
      let done = 0;
  
      for (let batch of batches) {
        setBusy(true, `Eliminando… ${done}/${total}`);
  
        await Promise.allSettled(
          batch.map((item) => gql(M_DELETE_RECOMPENSA, { input: { id: item.id } }))
        );
  
        done += batch.length;
      }
  
      alert(`Listo. Se intentó eliminar ${total} recompensas.`);
      await cargarRecompensas();
    } catch (e) {
      console.error(e);
      alert(
        "Hubo errores durante el borrado masivo. Revisa la consola para más detalles."
      );
    } finally {
      setBusy(false);
    }
  }
  
  /* ---------------------------
     8) Inicio de la página
     --------------------------- */
  
  window.addEventListener("DOMContentLoaded", () => {
    cargarRecompensas();
    document
      .getElementById("formEliminarRecompensa")
      .addEventListener("submit", onSubmit);
    document
      .getElementById("btnEliminarTodas")
      .addEventListener("click", eliminarTodas);
  
    // Si el hogar cambia desde la topbar, recargar
    window.addEventListener("homeChanged", cargarRecompensas);
  });