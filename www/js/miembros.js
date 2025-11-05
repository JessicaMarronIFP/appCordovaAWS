(function () {
  // --- Avatares por defecto ---
  const AVATAR_USER   = "img/Usuario1.png";
  const AVATAR_OWNER  = "img/Mujer2.png";
  const AVATAR_JUNIOR = "img/nino.png";

  // --- Queries GraphQL ---
  const QUERY_USUARIOS = /* GraphQL */ `
    query UsuariosDeHogar($hogarId: ID!) {
      usuarioHogarByHogar(hogarId: $hogarId) {
        items {
          id
          rol
          usuarioId
          usuario { id nombre }
        }
      }
    }
  `;
  const QUERY_JUNIORS = /* GraphQL */ `
    query JuniorsDeHogar($hogarId: ID!) {
      juniorHogarByHogar(hogarId: $hogarId) {
        items {
          id
          rol
          junior { id nombre avatarUrl }
        }
      }
    }
  `;

  // --- Helper gql ---
  // Usa window.gql si existe (tu implementación habitual que devuelve "data").
  // Si no existe, crea un fallback que usa API.graphql y también devuelve "data".
  function gqlCompat() {
    if (typeof window.gql === "function") return window.gql;

    const API  = window.__AMP__?.API || window.aws_amplify?.API;
    if (!API?.graphql) {
      console.warn("API.graphql no disponible. ¿Se cargó comunes.js antes?");
      // devolvemos una función que revienta de forma controlada si se usa
      return async () => { throw new Error("gql no disponible"); };
    }
    return async (query, variables) => {
      const res = await API.graphql({
        query,
        variables,
        authMode: "AMAZON_COGNITO_USER_POOLS",
      });
      return res?.data || null; // importante: devolvemos 'data' como hace tu window.gql
    };
  }
  const gql = gqlCompat();

  // --- UI helpers ---
  function setHeader(home) {
    const h1  = document.getElementById("hogarNombre");
    const sub = document.getElementById("hogarRol");
    if (h1)  h1.textContent  = home?.nombre ? `Miembros — ${home.nombre}` : "Miembros";
    if (sub) sub.textContent = home?.rol ? `Tu rol en este hogar: ${home.rol}` : "—";
  }
  function renderEmpty(show) {
    document.getElementById("emptyState")?.toggleAttribute("hidden", !show);
  }
  function liMember({ nombre, tipo, rol, avatarUrl }) {
    const li = document.createElement("li");
    li.className = "member-item";
    const avatar = avatarUrl || (tipo === "JUNIOR" ? AVATAR_JUNIOR : (rol === "ADMIN" ? AVATAR_OWNER : AVATAR_USER));
    li.innerHTML = `
      <img class="member-avatar" src="${avatar}" alt="${tipo}">
      <div class="member-content">
        <div class="member-name">${nombre}</div>
        <div class="member-meta">${tipo} · ${rol}</div>
      </div>
    `;
    return li;
  }

  // --- Concurrencia / debouncing ---
  let _reqId = 0;
  let _debounce = null;

  async function loadMembers() {
    const list = document.getElementById("memberList");
    if (!list) return;
    const myReq = ++_reqId;

    const home = typeof window.getCurrentHome === "function" ? window.getCurrentHome() : null;
    setHeader(home);

    if (!home?.id) {
      if (myReq !== _reqId) return;
      list.innerHTML = "";
      renderEmpty(true);
      return;
    }

    try {
      const [uData, jData] = await Promise.all([
        gql(QUERY_USUARIOS, { hogarId: home.id }),
        gql(QUERY_JUNIORS,  { hogarId: home.id }),
      ]);

      if (myReq !== _reqId) return;

      // Usuarios (si no viene el objeto anidado, se crea uno sintético con el id)
      const itemsU = uData?.usuarioHogarByHogar?.items || [];
      const usuarios = itemsU
        .map(i => {
          if (i?.usuario?.id) {
            return {
              id: i.usuario.id,
              nombre: i.usuario.nombre || "Usuario",
              tipo: "USUARIO",
              rol: i.rol || "MIEMBRO",
              avatarUrl: null,
            };
          }
          if (i?.usuarioId) {
            return {
              id: i.usuarioId,
              nombre: "Usuario " + String(i.usuarioId).slice(0, 8),
              tipo: "USUARIO",
              rol: i.rol || "MIEMBRO",
              avatarUrl: null,
            };
          }
          return null;
        })
        .filter(Boolean);

      // Juniors
      const juniors = (jData?.juniorHogarByHogar?.items || [])
        .filter(x => x?.junior?.id)
        .map(x => ({
          id: x.junior.id,
          nombre: x.junior.nombre || "Junior",
          tipo: "JUNIOR",
          rol: x.rol || "JUNIOR",
          avatarUrl: x.junior.avatarUrl || null,
        }));

      // Mezcla y orden alfabético por nombre (ES)
      const members = [...usuarios, ...juniors].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

      if (myReq !== _reqId) return;
      list.innerHTML = "";
      if (!members.length) {
        renderEmpty(true);
        return;
      }
      renderEmpty(false);
      for (const m of members) list.appendChild(liMember(m));
    } catch (err) {
      if (myReq !== _reqId) return;
      console.error("Error cargando miembros:", err);
      list.innerHTML = "";
      renderEmpty(true);
    }
  }

  function triggerLoad() {
    clearTimeout(_debounce);
    _debounce = setTimeout(loadMembers, 150);
  }

  // --- Eventos ---
  document.addEventListener("DOMContentLoaded", triggerLoad);
  window.addEventListener("homeChanged", triggerLoad);
  window.addEventListener("profileChanged", triggerLoad);
})();
