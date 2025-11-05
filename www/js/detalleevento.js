// detalle-evento.js
// Muestra un evento (público o privado), habilita Editar/Eliminar si sos owner.

(async function () {
  const A = window.aws_amplify || window.Amplify || window.aws_amplify_default;
  const { API, Auth } = A;

  // ===== helpers =====
  const qs = new URLSearchParams(location.search);
  const EVENT_ID = qs.get("id");
  const IS_PRIV = qs.get("priv") === "1";

  const el = (id) => document.getElementById(id);
  const $loading = el("loading");
  const $error = el("error");
  const $view = el("view");

  const COLOR_BG = {
    RED:"#FDE0E0", ORANGE:"#FFE7D1", YELLOW:"#FFF6C9", GREEN:"#E1F5E9",
    TEAL:"#DFF6F6", BLUE:"#E1EBF9", INDIGO:"#E5E8FF", PURPLE:"#F0E6FF",
    PINK:"#FFE5F0", GRAY:"#F1F3F6"
  };

  const fmt = (iso) => {
    if (!iso) return "—";
    const d = new Date(iso);
    return d.toLocaleString("es-ES", {
      weekday: "long", day: "2-digit", month: "long", year: "numeric",
      hour: "2-digit", minute: "2-digit"
    });
  };

  // ===== GraphQL =====
  // Por simplicidad usamos list por id (get generados por Amplify pueden llamarse distinto).
  const Q_GET_PUBLICO = /* GraphQL */ `
    query GetPublico($id: ID!) {
      getEventoPublico(id: $id) { id hogarId ownerId titulo descripcion inicio fin todoElDia color createdAt updatedAt }
    }
  `;
  const Q_GET_PRIVADO = /* GraphQL */ `
    query GetPrivado($id: ID!) {
      getEventoPrivado(id: $id) { id hogarId ownerId titulo descripcion inicio fin todoElDia color createdAt updatedAt }
    }
  `;
  const M_DEL_PUBLICO = /* GraphQL */ `
    mutation DelPublico($id: ID!) { deleteEventoPublico(input: { id: $id }) { id } }
  `;
  const M_DEL_PRIVADO = /* GraphQL */ `
    mutation DelPrivado($id: ID!) { deleteEventoPrivado(input: { id: $id }) { id } }
  `;

  // ===== main =====
  if (!EVENT_ID) {
    $loading.hidden = true; $error.hidden = false;
    return;
  }

  try {
    const user = await Auth.currentAuthenticatedUser();
    const mySub = user?.attributes?.sub || user?.username;

    // fetch
    const res = await API.graphql({
      query: IS_PRIV ? Q_GET_PRIVADO : Q_GET_PUBLICO,
      variables: { id: EVENT_ID },
      authMode: "AMAZON_COGNITO_USER_POOLS"
    });

    const ev = (IS_PRIV ? res?.data?.getEventoPrivado : res?.data?.getEventoPublico) || null;
    if (!ev) throw new Error("Evento no encontrado");

    // pintar
    el("deTitulo").textContent = ev.titulo || "Sin título";
    el("deDesc").textContent = ev.descripcion || "—";
    el("deInicio").textContent = ev.todoElDia ? "Todo el día" : fmt(ev.inicio);
    el("deFin").textContent = ev.todoElDia ? "—" : fmt(ev.fin);
    el("deTipo").textContent = IS_PRIV ? "Privado (solo tú)" : "Público (tu hogar)";
    el("deAllDay").textContent = ev.todoElDia ? "Sí" : "No";

    const colorName = ev.color || "—";
    el("deColor").textContent = colorName;
    if (ev.color && COLOR_BG[ev.color]) {
      el("deColor").style.background = COLOR_BG[ev.color];
    }

    // badge
    const badge = el("deBadge");
    badge.textContent = IS_PRIV ? "Evento privado" : "Evento público";
    badge.style.background = IS_PRIV ? "#F9E1E1" : "#E1EBF9";

    // owner => habilitar acciones
    const isOwner = ev.ownerId === mySub;
    if (isOwner) {
      const btnE = el("btnEditar");
      const btnD = el("btnEliminar");
      btnE.hidden = false;
      btnD.hidden = false;

      // link de edición (si aún no tienes editor, puede apuntar a crear con ?edit=1)
      btnE.href = `crearevento.html?edit=1&id=${encodeURIComponent(ev.id)}&priv=${IS_PRIV ? "1" : "0"}`;

      btnD.addEventListener("click", async () => {
        if (!confirm("¿Eliminar este evento?")) return;
        try {
          await API.graphql({
            query: IS_PRIV ? M_DEL_PRIVADO : M_DEL_PUBLICO,
            variables: { id: ev.id },
            authMode: "AMAZON_COGNITO_USER_POOLS"
          });
          alert("Evento eliminado.");
          location.href = "calendario.html";
        } catch (err) {
          const msg = err?.errors?.[0]?.message || err?.message || String(err);
          alert("No se pudo eliminar: " + msg);
        }
      });
    }

    $loading.hidden = true;
    $view.hidden = false;
  } catch (err) {
    console.error(err);
    $loading.hidden = true;
    $error.hidden = false;
  }
})();
