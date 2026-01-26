// detalleevento.js
// Reglas finales:
// - SOLO el creador del evento (ownerId) ve Editar/Eliminar
// - JUNIOR: si el evento lo creó un ADMIN u otro usuario => NO ve botones
// - ADMIN: solo ve botones en sus propios eventos

(async function () {
  const A = window.aws_amplify || window.Amplify || window.aws_amplify_default;
  const { API, Auth } = A;

  const qs = new URLSearchParams(location.search);
  const EVENT_ID = qs.get("id");
  const IS_PRIV = qs.get("priv") === "1";

  const el = (id) => document.getElementById(id);
  const $loading = el("loading");
  const $error = el("error");
  const $view = el("view");

  const btnE = el("btnEditar");
  const btnD = el("btnEliminar");

  // 🔒 Estado inicial: oculto para TODOS
  document.body.classList.remove("can-manage");
  if (btnE) btnE.hidden = true;
  if (btnD) btnD.hidden = true;

  const currentProfile = () => {
    try { return JSON.parse(localStorage.getItem("currentProfile") || "null"); }
    catch { return null; }
  };
  const isJunior = () => currentProfile()?.type === "JUNIOR";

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

  // GraphQL
  const Q_GET_PUBLICO = /* GraphQL */ `
    query GetPublico($id: ID!) {
      getEventoPublico(id: $id) { id ownerId titulo descripcion inicio fin todoElDia color }
    }
  `;
  const Q_GET_PRIVADO = /* GraphQL */ `
    query GetPrivado($id: ID!) {
      getEventoPrivado(id: $id) { id ownerId titulo descripcion inicio fin todoElDia color }
    }
  `;

  const M_DEL_PUBLICO = /* GraphQL */ `
    mutation DelPublico($id: ID!) { deleteEventoPublico(input: { id: $id }) { id } }
  `;
  const M_DEL_PRIVADO = /* GraphQL */ `
    mutation DelPrivado($id: ID!) { deleteEventoPrivado(input: { id: $id }) { id } }
  `;

  if (!EVENT_ID) {
    if ($loading) $loading.hidden = true;
    if ($error) $error.hidden = false;
    return;
  }

  try {
    const user = await Auth.currentAuthenticatedUser();

    // 👇 MUY IMPORTANTE:
    // Si en tu create guardaste ownerId como sub, compara con sub.
    // Si a veces guardaste username, comparamos también.
    const mySub = user?.attributes?.sub || null;
    const myUsername = user?.username || null;

    const res = await API.graphql({
      query: IS_PRIV ? Q_GET_PRIVADO : Q_GET_PUBLICO,
      variables: { id: EVENT_ID },
      authMode: "AMAZON_COGNITO_USER_POOLS"
    });

    const ev = (IS_PRIV ? res?.data?.getEventoPrivado : res?.data?.getEventoPublico) || null;
    if (!ev) throw new Error("Evento no encontrado");

    // Pintar detalle
    el("deTitulo").textContent = ev.titulo || "Sin título";
    el("deDesc").textContent = ev.descripcion || "—";
    el("deInicio").textContent = ev.todoElDia ? "Todo el día" : fmt(ev.inicio);
    el("deFin").textContent = ev.todoElDia ? "—" : fmt(ev.fin);
    el("deTipo").textContent = IS_PRIV ? "Privado (solo tú)" : "Público (tu hogar)";
    el("deAllDay").textContent = ev.todoElDia ? "Sí" : "No";

    const colorName = ev.color || "—";
    el("deColor").textContent = colorName;
    if (ev.color && COLOR_BG[ev.color]) el("deColor").style.background = COLOR_BG[ev.color];

    const badge = el("deBadge");
    badge.textContent = IS_PRIV ? "Evento privado" : "Evento público";
    badge.style.background = IS_PRIV ? "#F9E1E1" : "#E1EBF9";

    // ✅ REGLA CLAVE: SOLO el creador
    const ownerId = ev.ownerId || "";
    const isOwner = (ownerId === mySub) || (ownerId === myUsername);

    // ✅ JUNIOR: si no es owner, NO botones (esto ya lo cubre isOwner)
    // ✅ Extra seguridad: JUNIOR nunca debería tocar privados
    const allowActions = isOwner && !(isJunior() && IS_PRIV);

    document.body.classList.toggle("can-manage", allowActions);

    if (allowActions) {
      if (btnE) {
        btnE.hidden = false;
        btnE.href = `editarevento.html?id=${encodeURIComponent(ev.id)}&tipo=${IS_PRIV ? "privado" : "publico"}`;
      }
      if (btnD) {
        btnD.hidden = false;
        btnD.onclick = async () => {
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
        };
      }
    } else {
      // Por si acaso (doble seguridad)
      if (btnE) btnE.hidden = true;
      if (btnD) btnD.hidden = true;
    }

    if ($loading) $loading.hidden = true;
    if ($view) $view.hidden = false;

  } catch (err) {
    console.error("detalleevento error:", err);
    if ($loading) $loading.hidden = true;
    if ($error) $error.hidden = false;
  }
})();



