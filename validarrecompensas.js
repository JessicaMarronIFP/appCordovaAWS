(function () {

  /* ============================================================
     CONFIGURACIÓN AMPLIFY / GRAPHQL
     ============================================================ */
  const API = window.aws_amplify?.API;
  const graphqlOperation = window.aws_amplify?.graphqlOperation;

  if (!API) {
    console.error("Amplify API no disponible. Revisa libs/aws-amplify.min.js");
    return;
  }

  async function gql(query, variables) {
    if (graphqlOperation) return await API.graphql(graphqlOperation(query, variables));
    return await API.graphql({ query, variables });
  }

  /* ============================================================
     ELEMENTOS DEL DOM
     ============================================================ */
  const lista = document.getElementById("listaCanjesPendientes");
  const empty = document.getElementById("emptyStateValidar");

  function setEmpty(show) {
    if (!empty) return;
    empty.style.display = show ? "block" : "none";
  }

  /* ============================================================
     UTILIDADES
     ============================================================ */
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

  /* ============================================================
     CONTEXTO DEL HOGAR ACTUAL
     ============================================================ */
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

  function getMesActual() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    return `${y}-${m}-01`;
  }

  async function waitForHome(maxMs = 3000, stepMs = 150) {
    const start = Date.now();
    while (Date.now() - start < maxMs) {
      const hogarId = getHogarIdActual();
      if (hogarId) return { hogarId };
      await new Promise(r => setTimeout(r, stepMs));
    }
    return null;
  }

  /* ============================================================
     GRAPHQL
     IMPORTANTE: aquí pedimos el NOMBRE del usuario/junior
     para poder mostrarlo sin depender del objeto "home" en memoria
     ============================================================ */
  const CANJES_BY_HOGAR = `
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

          usuario { id nombre }
          junior  { id nombre }
        }
      }
    }
  `;

  const UPDATE_CANJE = `
    mutation UpdateCanjeRecompensa($input: UpdateCanjeRecompensaInput!) {
      updateCanjeRecompensa(input: $input) {
        id
        estado
        updatedAt
      }
    }
  `;

  const CREATE_MOV = `
    mutation CreateMovimientoPuntos($input: CreateMovimientoPuntosInput!) {
      createMovimientoPuntos(input: $input) { id }
    }
  `;

  /* ============================================================
     BADGE ESTADO
     ============================================================ */
  function badge(estado) {
    const e = (estado || "").toUpperCase();
    if (e === "COMPLETADA") return `<span class="badge badge--completada">COMPLETADA</span>`;
    if (e === "RECHAZADA") return `<span class="badge badge--rechazada">RECHAZADA</span>`;
    return `<span class="badge badge--solicitada">SOLICITADA</span>`;
  }

  /* ============================================================
     OBTENER NOMBRE DEL SOLICITANTE
     - Primero usamos lo que viene del GraphQL (usuario/junior)
     - Si no viene (por permisos o porque no se resolvió), mostramos "-"
     ============================================================ */
  function getNombreSolicitante(canje) {
    const nombreJunior = canje?.junior?.nombre;
    const nombreUsuario = canje?.usuario?.nombre;

    if (nombreJunior) return nombreJunior;
    if (nombreUsuario) return nombreUsuario;

    return "—";
  }

  /* ============================================================
     RENDER ITEM
     ============================================================ */
  function renderItem(canje, onSave) {
    const li = document.createElement("li");
    li.className = "item";

    const nombreSolicitante = getNombreSolicitante(canje);

    li.innerHTML = `
      <div class="fila-top">
        <div class="info">
          <div class="nombre">
            ${escapeHtml(canje.recompensaNombre || "Recompensa")}
            ${badge(canje.estado)}
          </div>

          <div class="meta">
            <span class="meta-pill">${escapeHtml(nombreSolicitante)}</span>
            <span class="meta-pill">${Number(canje.puntos) || 0} pts</span>
            <span class="meta-pill">${escapeHtml(formatFecha(canje.createdAt))}</span>
          </div>
        </div>
      </div>

      <div class="fila-acciones">
        <select aria-label="Nuevo estado">
          <option value="SOLICITADA">SOLICITADA</option>
          <option value="COMPLETADA">COMPLETADA</option>
          <option value="RECHAZADA">RECHAZADA</option>
        </select>
        <button type="button">Guardar</button>
      </div>
    `;

    const sel = li.querySelector("select");
    const btn = li.querySelector("button");

    sel.value = (canje.estado || "SOLICITADA").toUpperCase();

    btn.addEventListener("click", async () => {
      const nuevo = sel.value;
      await onSave({ canje, nuevo, btn, sel });
    });

    return li;
  }

  /* ============================================================
     CARGA
     ============================================================ */
  async function load() {
    const ctx = await waitForHome();
    if (!ctx) {
      setEmpty(true);
      if (lista) lista.innerHTML = "";
      return;
    }

    const { hogarId } = ctx;

    let canjeRes;
    try {
      canjeRes = await gql(CANJES_BY_HOGAR, { hogarId, limit: 500 });
    } catch (e) {
      console.error("Error cargando canjes:", e);
      setEmpty(true);
      if (lista) lista.innerHTML = "";
      return;
    }

    const canjes = canjeRes?.data?.canjesByHogar?.items || [];
    const pendientes = canjes
      .filter(c => (c.estado || "").toUpperCase() === "SOLICITADA")
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    if (lista) lista.innerHTML = "";
    setEmpty(pendientes.length === 0);

    pendientes.forEach(c => {
      const li = renderItem(c, async ({ canje, nuevo, btn, sel }) => {
        btn.disabled = true;
        sel.disabled = true;
        const oldText = btn.textContent;
        btn.textContent = "Guardando...";

        try {
          await gql(UPDATE_CANJE, { input: { id: canje.id, estado: nuevo } });

          if (nuevo === "RECHAZADA") {
            const mes = getMesActual();
            await gql(CREATE_MOV, {
              input: {
                hogarId,
                mes,
                tipo: "GANADO",
                origen: "AJUSTE",
                referenciaId: canje.recompensaId || canje.id,
                puntos: Number(canje.puntos) || 0,
                ...(canje.juniorId ? { juniorId: canje.juniorId } : { usuarioId: canje.usuarioId }),
                byPersonaByMes: `${canje.juniorId || canje.usuarioId}#${mes}`,
              }
            });
          }

          await load();
        } catch (e) {
          console.error("Error guardando estado:", e);
          alert("No se pudo actualizar el estado del canje.");
          btn.disabled = false;
          sel.disabled = false;
          btn.textContent = oldText;
        }
      });

      lista?.appendChild(li);
    });
  }

  document.addEventListener("DOMContentLoaded", load);
  window.addEventListener("homeChanged", load);

})();