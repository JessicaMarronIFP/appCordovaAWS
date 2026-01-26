// ===========================================================
//  TOPBAR.JS – HomeTaskManager
// ===========================================================
//  ¿Qué hace este archivo?
//  -----------------------
//  - Gestiona el estado GLOBAL de:
//      • Hogar actual (currentHome)
//      • Perfil de usuario actual (currentProfile: OWNER o JUNIOR)
//  - Carga desde AWS Amplify (Auth + API GraphQL):
//      • Datos del OWNER (usuario adulto logueado en Cognito)
//      • Juniors asociados al OWNER
//      • Hogares asociados al perfil activo (OWNER o JUNIOR)
//  - Pinta los dropdowns del topbar:
//      • Lista de hogares
//      • Lista de perfiles (OWNER + Juniors)
//  - Permite cambiar de hogar y de perfil desde el topbar
//  - Actualiza:
//      • Icono y nombre del hogar en el botón del topbar
//      • Avatar del usuario en el topbar
//  - Incluye fixes importantes:
//      • Sincroniza currentProfile con el usuario logueado en Cognito
//      • Evita que el bfcache deje el topbar desactualizado
//      • Cierra los desplegables al hacer click fuera
//      • 🔴 NUEVO: cierra el desplegable al elegir hogar o usuario
//      • Muestra un acceso "Modificar perfil" para TODOS los perfiles
//  -----------------------------------------------------------

(function () {
  // ==========================
  // 1. CONSTANTES DE STORAGE
  // ==========================
  const STORAGE_HOME = "currentHome";      // { id, nombre, rol, iconUrl }
  const STORAGE_PROFILE = "currentProfile"; // { type: 'OWNER'|'JUNIOR', id, nombre, avatarUrl? }

  // ============================================
  // 2. UTILIDAD: NORMALIZAR URL DE AVATAR
  // ============================================
  // Recibe lo que haya en BBDD (por ejemplo "mujer4.png")
  // y lo transforma en una ruta usable en el front.
  function normalizeAvatarUrl(raw) {
    if (!raw) return null;
    if (raw.startsWith("img/")) return raw;            // ya viene con ruta relativa
    if (/^https?:\/\//.test(raw)) return raw;          // avatar remoto (URL absoluta)
    return `img/avatares/${raw}`;                      // solo nombre de archivo → añadimos carpeta
  }

  // ============================================
  // 3. ESPERAR A QUE AMPLIFY ESTÉ DISPONIBLE
  // ============================================
  // Polling sencillo: comprobamos cada 60ms hasta 8s.
  function waitForAmplify(timeoutMs = 8000) {
    return new Promise((resolve, reject) => {
      const t0 = Date.now();
      (function poll() {
        const A = window.aws_amplify || window.Amplify || window.aws_amplify_default;
        if (A?.Auth && A?.API && A?.graphqlOperation) return resolve(A);
        if (Date.now() - t0 > timeoutMs) return reject(new Error("Amplify no disponible"));
        setTimeout(poll, 60);
      })();
    });
  }

  // ==============================
  // 4. CONSULTAS GRAPHQL
  // ==============================

  // Hogares del usuario adulto (OWNER) según tu schema
  const HOGARES_DEL_USUARIO = /* GraphQL */ `
    query HogaresDelUsuario($usuarioId: ID!) {
      usuarioHogarByUsuario(usuarioId: $usuarioId) {
        items {
          id
          rol
          hogar {
            id
            nombre
            avatarHogar   # campo definido en tu modelo Hogar
          }
        }
      }
    }
  `;

  // Hogares vinculados a un junior
  const HOGARES_DEL_JUNIOR = /* GraphQL */ `
    query HogaresDelJunior($juniorId: ID!) {
      juniorHogarByJunior(juniorId: $juniorId) {
        items {
          id
          rol
          hogar {
            id
            nombre
            avatarHogar
          }
        }
      }
    }
  `;

  // Datos del OWNER en tabla Usuario (para nombre y avatar)
  const GET_USUARIO = /* GraphQL */ `
    query GetUsuario($id: ID!) {
      getUsuario(id: $id) {
        id
        nombre
        avatarUrl
      }
    }
  `;

  // =======================================
  // 5. GESTIÓN DE ESTADO: HOGAR ACTUAL
  // =======================================
  function getCurrentHome() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_HOME) || "null");
    } catch {
      return null;
    }
  }

  // Setea el hogar actual, actualiza el botón del topbar y lanza evento
  function setCurrentHome(home) {
    if (!home) {
      localStorage.removeItem(STORAGE_HOME);
    } else {
      localStorage.setItem(STORAGE_HOME, JSON.stringify(home));
    }

    // 1) Texto del nombre en el botón de hogar
    const label = document.querySelector("#topbarHome .label");
    if (label) {
      label.textContent = home?.nombre || "Hogar";
    }

    // 2) Icono del hogar en el topbar
    const img = document.querySelector("#topbarHome img");
    if (img) {
      img.src = home?.iconUrl || "img/Hogar.png";
    }

    // 3) Avisar al resto de la app de que el hogar ha cambiado
    window.dispatchEvent(new CustomEvent("homeChanged", { detail: home }));
  }

  // ===========================================
  // 6. GESTIÓN DE ESTADO: PERFIL ACTUAL
  // ===========================================
  function getCurrentProfile() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_PROFILE) || "null");
    } catch {
      return null;
    }
  }

  // Guarda el perfil activo y actualiza el avatar del topbar
  function setCurrentProfile(profile) {
    localStorage.setItem(STORAGE_PROFILE, JSON.stringify(profile));
    window.dispatchEvent(new CustomEvent("profileChanged", { detail: profile }));

    // Cambiar avatar del botón usuario en el topbar
    const img = document.querySelector("#topbarAvatar img");
    if (img) img.src = profile?.avatarUrl || "img/Mujer2.png";
  }

  // ============================================
  // 7. PINTAR LISTA DE HOGARES EN EL DROPDOWN
  // ============================================
  function renderHomeList(ulEl, homes, { allowCreate = true } = {}) {
    if (!ulEl) return;
    ulEl.innerHTML = "";

    const current = getCurrentHome();

    // Caso: no hay hogares
    if (!homes.length) {
      ulEl.innerHTML = `
        <li>
          <div class="user-item" style="cursor:default;opacity:.85">
            <img src="img/Hogar.png" class="user-avatar" alt="Hogar">
            <span>${allowCreate ? "No tienes hogares aún" : "Este perfil no tiene hogares"}</span>
          </div>
        </li>
      `;
      if (allowCreate) {
        ulEl.insertAdjacentHTML(
          "beforeend",
          `<li class="divider" aria-hidden="true"></li>
           <li><a class="add-user-btn" href="crearhogar.html">+ Crear hogar</a></li>`
        );
      }
      return;
    }

    // Caso: sí hay hogares
    for (const h of homes) {
      const li = document.createElement("li");
      li.innerHTML = `
        <button class="user-item" data-home-id="${(h.id ?? "")
          .toString()
          .replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[c]))}">
          <img src="${h.iconUrl || "img/Hogar.png"}" alt="Hogar" class="user-avatar">
          <span class="user-name">${(h.nombre ?? "")
            .toString()
            .replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[c]))}</span>
          <span class="user-role">${(h.rol ?? "")
            .toString()
            .replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[c]))}</span>
        </button>
      `;

      const btn = li.querySelector(".user-item");

      // Marcar hogar activo
      if (current && current.id === h.id) {
        btn.classList.add("active");
      }

      // CLICK EN UN HOGAR
      btn.addEventListener("click", () => {
        // 1) Guardar hogar en el estado global (incluyendo iconUrl)
        setCurrentHome({ id: h.id, nombre: h.nombre, rol: h.rol, iconUrl: h.iconUrl });

        // 2) Actualizar clase "active" en la lista
        ulEl.querySelectorAll(".user-item.active").forEach((el) => el.classList.remove("active"));
        btn.classList.add("active");

        // 3) 🔴 NUEVO: Cerrar el desplegable de hogares
        const homeDropdown = document.getElementById("topbarHomeDropdown");
        const homeTrigger = document.getElementById("topbarHome");
        if (homeDropdown) homeDropdown.hidden = true;
        if (homeTrigger) homeTrigger.setAttribute("aria-expanded", "false");
      });

      ulEl.appendChild(li);
    }

    // Botón “+ Crear hogar” solo cuando allowCreate = true (OWNER)
    if (allowCreate) {
      ulEl.insertAdjacentHTML(
        "beforeend",
        `
        <li class="divider" aria-hidden="true"></li>
        <li><a class="add-user-btn" href="crearhogar.html">+ Crear hogar</a></li>
      `
      );
    }
  }

  // ==================================================
  // 8. PINTAR LISTA DE PERFILES (OWNER + JUNIORS)
  // ==================================================
  function renderUserList(ulEl, users) {
    if (!ulEl) return;
    ulEl.innerHTML = "";

    const current = getCurrentProfile();
    const owner = users?.owner;
    const juniors = users?.juniors || [];

    // ---------------------------
    // 8.1 OWNER (adulto)
    // ---------------------------
    if (owner) {
      const li = document.createElement("li");
      li.innerHTML = `
        <button class="user-item" data-user-id="${owner.id}">
          <img src="${owner.avatarUrl || "img/Mujer2.png"}" alt="Usuario" class="user-avatar">
          <span class="user-name">${owner.nombre || "Yo"}</span>
          <span class="user-role">OWNER</span>
        </button>
      `;
      const btn = li.querySelector(".user-item");

      // Marcar como activo si el perfil guardado es el OWNER
      if (current?.type === "OWNER" && current?.id === owner.id) {
        btn.classList.add("active");
      }

      // CLICK EN OWNER
      btn.addEventListener("click", () => {
        // 1) Cambiar perfil activo
        setCurrentProfile({
          type: "OWNER",
          id: owner.id,
          nombre: owner.nombre,
          avatarUrl: owner.avatarUrl,
        });

        // 2) Actualizar clase "active"
        ulEl.querySelectorAll(".user-item.active").forEach((el) => el.classList.remove("active"));
        btn.classList.add("active");

        // 3) 🔴 NUEVO: Cerrar desplegable de usuarios
        const userDropdown = document.getElementById("topbarDropdown");
        const userTrigger = document.getElementById("topbarAvatar");
        if (userDropdown) userDropdown.hidden = true;
        if (userTrigger) userTrigger.setAttribute("aria-expanded", "false");
      });

      ulEl.appendChild(li);
    }

    // ---------------------------
    // 8.2 JUNIORS
    // ---------------------------
    for (const j of juniors) {
      const li = document.createElement("li");
      li.innerHTML = `
        <button class="user-item" data-user-id="${j.id}">
          <img src="${j.avatarUrl || "img/nino.png"}" alt="Junior" class="user-avatar">
          <span class="user-name">${j.nombre}</span>
          <span class="user-role">JUNIOR</span>
        </button>
      `;
      const btn = li.querySelector(".user-item");

      // Marcar activo si el perfil guardado es este junior
      if (current?.type === "JUNIOR" && current?.id === j.id) {
        btn.classList.add("active");
      }

      // CLICK EN JUNIOR
      btn.addEventListener("click", () => {
        // 1) Cambiar perfil activo
        setCurrentProfile({
          type: "JUNIOR",
          id: j.id,
          nombre: j.nombre,
          avatarUrl: j.avatarUrl,
        });

        // 2) Actualizar clase "active"
        ulEl.querySelectorAll(".user-item.active").forEach((el) => el.classList.remove("active"));
        btn.classList.add("active");

        // 3) 🔴 NUEVO: Cerrar desplegable de usuarios
        const userDropdown = document.getElementById("topbarDropdown");
        const userTrigger = document.getElementById("topbarAvatar");
        if (userDropdown) userDropdown.hidden = true;
        if (userTrigger) userTrigger.setAttribute("aria-expanded", "false");
      });

      ulEl.appendChild(li);
    }

    // -------------------------------------------
    // 8.3 BOTÓN “+ Añadir usuario” SOLO OWNER
    // -------------------------------------------
    const isOwnerActive = getCurrentProfile()?.type === "OWNER";
    if (isOwnerActive) {
      ulEl.insertAdjacentHTML(
        "beforeend",
        `
        <li class="divider" aria-hidden="true"></li>
        <li><a class="add-user-btn" href="crearusuario.html">+ Añadir usuario</a></li>
      `
      );
    }

    // -------------------------------------------
    // 8.4 BOTÓN “Modificar perfil” para TODOS
    // -------------------------------------------
    // Siempre visible: tanto OWNER como JUNIOR pueden ir a modificar
    ulEl.insertAdjacentHTML(
      "beforeend",
      `
        <li class="divider" aria-hidden="true"></li>
        <li><a class="add-user-btn" href="modificarusuario.html">+ Modificar perfil</a></li>
      `
    );
  }

  // ============================================
  // 9. CONFIGURAR DROPDOWN (GENERAL)
  // ============================================
  // Este helper abre/cierra el dropdown cuando se hace click
  // en el botón del topbar (hogar o usuario).
  function setupDropdown(trigger, dropdown) {
    if (!trigger || !dropdown) return;

    async function open() {
      dropdown.hidden = false;
      trigger.setAttribute("aria-expanded", "true");

      // Cuando se abre el dropdown de usuarios, recargamos la lista
      if (dropdown.id === "topbarDropdown") {
        try {
          const Amplify =
            window.aws_amplify || window.Amplify || window.aws_amplify_default || (await waitForAmplify());
          const users = await loadUsers(Amplify);
          renderUserList(document.querySelector("#userList"), users);
        } catch (e) {
          console.warn("Refresh user list on open:", e);
        }
      }

      // Cuando se abre el dropdown de hogares, recargamos hogares
      if (dropdown.id === "topbarHomeDropdown") {
        try {
          const Amplify =
            window.aws_amplify || window.Amplify || window.aws_amplify_default || (await waitForAmplify());
          const { homes, allowCreate } = await loadHomesForActiveProfile(Amplify);
          renderHomeList(document.querySelector("#homeList"), homes, { allowCreate });
        } catch (e) {
          console.warn("Refresh home list on open:", e);
        }
      }
    }

    function close() {
      dropdown.hidden = true;
      trigger.setAttribute("aria-expanded", "false");
    }

    // Click en el botón principal del topbar (hogar o avatar)
    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      if (dropdown.hidden) open();
      else close();
    });

    // Teclado accesible: Enter / Space / Escape
    trigger.addEventListener("keydown", (e) => {
      if (["Enter", " "].includes(e.key)) {
        e.preventDefault();
        if (dropdown.hidden) open();
        else close();
      }
      if (e.key === "Escape") close();
    });

    // Evitar que los clicks dentro del dropdown lo cierren automáticamente
    dropdown.addEventListener("click", (e) => e.stopPropagation());
  }

  // ===================================================
  // 10. CARGAR USUARIOS (OWNER + JUNIORS) DESDE AWS
  // ===================================================
  async function loadUsers(Amplify) {
    const { Auth, API, graphqlOperation } = Amplify;

    // Usuario actual de Cognito (OWNER)
    const user = await Auth.currentAuthenticatedUser();
    const ownerId = user?.attributes?.sub || user?.username;

    // Nombre y avatar por defecto
    let ownerNombre = user?.attributes?.name || user?.username || "Yo";
    let ownerAvatarUrl = null;

    // Intentar leer la tabla Usuario para completar nombre/avatar
    try {
      const resUsuario = await API.graphql({
        ...graphqlOperation(GET_USUARIO, { id: ownerId }),
        authMode: "AMAZON_COGNITO_USER_POOLS",
      });
      const u = resUsuario?.data?.getUsuario;
      if (u) {
        if (u.nombre) ownerNombre = u.nombre;
        if (u.avatarUrl) ownerAvatarUrl = normalizeAvatarUrl(u.avatarUrl);
      }
    } catch (e) {
      console.warn("No se pudo cargar Usuario desde la BBDD:", e);
    }

    const owner = {
      id: ownerId,
      nombre: ownerNombre,
      avatarUrl: ownerAvatarUrl,
    };

    // Juniors asociados al OWNER
    const QUERY_JUNIORS = /* GraphQL */ `
      query JuniorsByOwner($ownerId: ID!) {
        listJuniors(filter: { ownerId: { eq: $ownerId } }) {
          items { id nombre avatarUrl }
        }
      }
    `;

    let juniors = [];
    try {
      const res = await API.graphql({
        ...graphqlOperation(QUERY_JUNIORS, { ownerId }),
        authMode: "AMAZON_COGNITO_USER_POOLS",
      });
      juniors = res?.data?.listJuniors?.items || [];
    } catch (e) {
      console.warn("No se pudieron cargar juniors:", e);
    }

    // Normalizar avatar de cada junior
    juniors = juniors.map((j) => ({
      ...j,
      avatarUrl: normalizeAvatarUrl(j.avatarUrl),
    }));

    // FIX: Sincronizar currentProfile con el usuario logueado
    const current = getCurrentProfile();
    if (!current) {
      // Primera vez → forzamos OWNER actual
      setCurrentProfile({
        type: "OWNER",
        id: owner.id,
        nombre: owner.nombre,
        avatarUrl: owner.avatarUrl,
      });
    } else if (current.type === "OWNER" && current.id !== owner.id) {
      // Había un OWNER de otra persona (por ejemplo, otra sesión)
      setCurrentProfile({
        type: "OWNER",
        id: owner.id,
        nombre: owner.nombre,
        avatarUrl: owner.avatarUrl,
      });
    }
    // Si el perfil actual es JUNIOR, lo respetamos.

    return { owner, juniors };
  }

  // ====================================================
  // 11. CARGAR HOGARES SEGÚN PERFIL ACTIVO
  // ====================================================
  async function loadHomesForActiveProfile(Amplify) {
    const { Auth, API, graphqlOperation } = Amplify;
    const profile = getCurrentProfile();

    // Caso: OWNER (o perfil aún no inicializado)
    if (!profile || profile.type === "OWNER") {
      const user = await Auth.currentAuthenticatedUser();
      const usuarioId = user?.attributes?.sub || user?.username;

      const { data } = await API.graphql({
        ...graphqlOperation(HOGARES_DEL_USUARIO, { usuarioId }),
        authMode: "AMAZON_COGNITO_USER_POOLS",
      });

      const items = data?.usuarioHogarByUsuario?.items || [];
      return {
        homes: items
          .filter((x) => x?.hogar?.id)
          .map((x) => ({
            id: x.hogar.id,
            nombre: x.hogar.nombre,
            rol: x.rol || "MIEMBRO",
            iconUrl: normalizeAvatarUrl(x.hogar.avatarHogar) || "img/Hogar.png",
          })),
        allowCreate: true, // OWNER puede crear hogar
      };
    }

    // Caso: JUNIOR
    const juniorId = profile.id;
    const { data } = await API.graphql({
      ...graphqlOperation(HOGARES_DEL_JUNIOR, { juniorId }),
      authMode: "AMAZON_COGNITO_USER_POOLS",
    });

    const items = data?.juniorHogarByJunior?.items || [];
    return {
      homes: items
        .filter((x) => x?.hogar?.id)
        .map((x) => ({
          id: x.hogar.id,
          nombre: x.hogar.nombre,
          rol: "JUNIOR",
          iconUrl: normalizeAvatarUrl(x.hogar.avatarHogar) || "img/Hogar.png",
        })),
      allowCreate: false, // JUNIOR no puede crear hogar
    };
  }

  // ============================================
  // 12. EXPONER API GLOBAL AL RESTO DE LA APP
  // ============================================
  window.getCurrentHome = getCurrentHome;
  window.getCurrentProfile = getCurrentProfile;
  window.setCurrentHome = setCurrentHome;

  // setCurrentProfile global:
  // - fusiona el perfil anterior con el nuevo (para no perder campos)
  // - refresca hogares y usuarios
  window.setCurrentProfile = async (profile) => {
    const perfilPrevio = getCurrentProfile();
    const perfilFusionado = Object.assign({}, perfilPrevio, profile);

    setCurrentProfile(perfilFusionado);

    try {
      const Amplify =
        window.aws_amplify || window.Amplify || window.aws_amplify_default || (await waitForAmplify());

      // Recalcular hogares
      const { homes, allowCreate } = await loadHomesForActiveProfile(Amplify);
      const current = getCurrentHome();
      if (!current || !homes.some((h) => h.id === current.id)) {
        setCurrentHome(homes[0] || null);
      }
      renderHomeList(document.querySelector("#homeList"), homes, { allowCreate });

      // Recalcular usuarios
      const users = await loadUsers(Amplify);
      renderUserList(document.querySelector("#userList"), users);
    } catch (e) {
      console.warn("setCurrentProfile refresh:", e);
    }

    // Marcar que el topbar necesita refresco cuando volvamos con back
    localStorage.setItem("topbarNeedsRefresh", "1");
  };

  // ============================================
  // 13. INICIALIZAR TOPBAR EN CADA PÁGINA
  // ============================================
  window.initTopbar = async function initTopbar(mountEl = document) {
    const scope = mountEl instanceof Element ? mountEl : document;

    const homeTrigger = scope.querySelector("#topbarHome");
    const homeDropdown = scope.querySelector("#topbarHomeDropdown");
    const userTrigger = scope.querySelector("#topbarAvatar");
    const userDropdown = scope.querySelector("#topbarDropdown");

    // Aplicar avatar del perfil actual al cargar
    try {
      const profile = getCurrentProfile();
      const avatarImg = scope.querySelector("#topbarAvatar img");
      if (avatarImg && profile?.avatarUrl) {
        avatarImg.src = profile.avatarUrl;
      }
    } catch (e) {
      console.warn("No se pudo aplicar avatar inicial al topbar:", e);
    }

    // Aplicar icono y nombre del hogar actual al cargar
    try {
      const currentHome = getCurrentHome();
      const homeImg = scope.querySelector("#topbarHome img");
      const homeLabel = scope.querySelector("#topbarHome .label");
      if (homeImg && currentHome?.iconUrl) {
        homeImg.src = currentHome.iconUrl;
      }
      if (homeLabel && currentHome?.nombre) {
        homeLabel.textContent = currentHome.nombre;
      }
    } catch (e) {
      console.warn("No se pudo aplicar icono inicial del hogar:", e);
    }

    // Activar lógica de abrir/cerrar dropdowns
    setupDropdown(homeTrigger, homeDropdown);
    setupDropdown(userTrigger, userDropdown);

    // Cargar datos iniciales desde AWS
    const Amplify = window.aws_amplify || (await waitForAmplify());

    try {
      const users = await loadUsers(Amplify);
      renderUserList(scope.querySelector("#userList"), users);
    } catch (e) {
      console.error("No se pudieron cargar los perfiles:", e);
    }

    try {
      const { homes, allowCreate } = await loadHomesForActiveProfile(Amplify);
      const current = getCurrentHome();

      if (current) {
        const match = homes.find((h) => h.id === current.id);
        if (match) setCurrentHome(match);
        else setCurrentHome(homes[0] || null);
      } else if (homes[0]) {
        setCurrentHome(homes[0]);
      }

      renderHomeList(scope.querySelector("#homeList"), homes, { allowCreate });
    } catch (e) {
      console.error("No se pudieron cargar los hogares:", e);
      renderHomeList(scope.querySelector("#homeList"), [], {
        allowCreate: getCurrentProfile()?.type !== "JUNIOR",
      });
    }

    // Cuando cambie el perfil (OWNER/JUNIOR), recargamos hogares y usuarios
    window.addEventListener("profileChanged", async () => {
      try {
        const Amplify2 =
          window.aws_amplify || window.Amplify || window.aws_amplify_default || (await waitForAmplify());

        const { homes, allowCreate } = await loadHomesForActiveProfile(Amplify2);
        const current2 = getCurrentHome();
        if (current2) {
          const match = homes.find((h) => h.id === current2.id);
          if (match) setCurrentHome(match);
          else setCurrentHome(homes[0] || null);
        } else if (homes[0]) {
          setCurrentHome(homes[0]);
        }
        renderHomeList(scope.querySelector("#homeList"), homes, { allowCreate });

        const users = await loadUsers(Amplify2);
        renderUserList(scope.querySelector("#userList"), users);
      } catch (e) {
        console.warn("Error recargando hogares/usuarios tras cambio de perfil:", e);
      }
    });
  };

  // ============================================
  // 14. REFRESCAR TOPBAR (bfcache, etc.)
  // ============================================
  window.refreshTopbar = async (scope = document) => {
    try {
      const Amplify =
        window.aws_amplify || window.Amplify || window.aws_amplify_default || (await waitForAmplify());
      const profile = getCurrentProfile();
      const img = document.querySelector("#topbarAvatar img");
      if (img) img.src = profile?.avatarUrl || "img/Mujer2.png";

      const { homes, allowCreate } = await loadHomesForActiveProfile(Amplify);
      let current = getCurrentHome();
      if (!current || !homes.some((h) => h.id === current.id)) {
        current = homes[0] || null;
        setCurrentHome(current);
      }
      renderHomeList(scope.querySelector("#homeList"), homes, { allowCreate });

      const users = await loadUsers(Amplify);
      renderUserList(document.querySelector("#userList"), users);
    } catch (e) {
      console.warn("refreshTopbar:", e);
    }
  };

  // Fix para cuando volvemos con el botón atrás del navegador
  window.addEventListener("pageshow", (ev) => {
    const nav = performance.getEntriesByType("navigation")[0];
    const fromBFCache = ev.persisted || (nav && nav.type === "back_forward");
    const needs = localStorage.getItem("topbarNeedsRefresh") === "1";
    if (fromBFCache || needs) {
      window.refreshTopbar();
      localStorage.removeItem("topbarNeedsRefresh");
    }
  });
})();

// ===========================================================
// 15. PATCH: CERRAR DROPDOWNS AL HACER CLICK FUERA
// ===========================================================
(function () {
  if (window.__topbarOutsideFixBound) return;
  window.__topbarOutsideFixBound = true;

  function getEls() {
    const homeTrigger = document.getElementById("topbarHome");
    const homeDD = document.getElementById("topbarHomeDropdown");
    const userTrigger = document.getElementById("topbarAvatar");
    const userDD = document.getElementById("topbarDropdown");
    return { homeTrigger, homeDD, userTrigger, userDD };
  }

  function close(dropdown, trigger) {
    if (!dropdown) return;
    dropdown.hidden = true;
    if (trigger) trigger.setAttribute("aria-expanded", "false");
  }

  document.addEventListener(
    "click",
    (e) => {
      const { homeTrigger, homeDD, userTrigger, userDD } = getEls();
      const t = e.target;

      const inHome =
        (homeTrigger && homeTrigger.contains(t)) || (homeDD && homeDD.contains(t));
      const inUser =
        (userTrigger && userTrigger.contains(t)) || (userDD && userDD.contains(t));

      if (inHome && !inUser) {
        close(userDD, userTrigger);
        return;
      }
      if (inUser && !inHome) {
        close(homeDD, homeTrigger);
        return;
      }
      if (!inHome && !inUser) {
        close(homeDD, homeTrigger);
        close(userDD, userTrigger);
      }
    },
    true // captura: se ejecuta antes que otros listeners
  );
})();

// ===========================================================
// 16. MEDALLA SEGÚN NIVEL (INSIGNIAS EN LA ESTRELLA)
// ===========================================================
async function actualizarMedallaTopbar() {
  try {
    const AmplifyObj = window.aws_amplify?.default || window.aws_amplify || window.Amplify;
    if (!AmplifyObj || !AmplifyObj.Auth || !AmplifyObj.API) return;

    const hogar = window.getCurrentHome?.();
    const perfil = window.getCurrentProfile?.();
    if (!hogar || !perfil) return;

    // Para adultos usamos el "sub" de Cognito como clave real
    let profileKey = perfil.id;
    if (perfil.type === "OWNER") {
      const user = await AmplifyObj.Auth.currentAuthenticatedUser();
      profileKey = user?.attributes?.sub || perfil.id;
    }

    const badgeId = `${hogar.id}#${profileKey}`;

    const { data } = await AmplifyObj.API.graphql({
      query: `
        query GetBadgeProgress($id: ID!) {
          getBadgeProgress(id: $id) {
            completedJSON
          }
        }
      `,
      variables: { id: badgeId },
      authMode: "AMAZON_COGNITO_USER_POOLS",
    });

    const badge = data?.getBadgeProgress;
    if (!badge) return;

    const parsed = JSON.parse(badge.completedJSON || "{}");
    const levels = parsed.levels || {};

    // Determinar qué medalla mostrar
    let medalla = null;
    if (levels.nivel3) medalla = "insignias/nivel3.png";
    else if (levels.nivel2) medalla = "insignias/nivel2.png";
    else if (levels.nivel1) medalla = "insignias/nivel1.png";

    if (medalla) {
      const estrellaImg = document.querySelector("a.estrella img");
      if (estrellaImg) {
        estrellaImg.style.transition =
          "opacity 0.45s ease-out, transform 0.45s cubic-bezier(0.2, 1.4, 0.3, 1)";
        estrellaImg.style.transformOrigin = "center center";

        estrellaImg.style.opacity = "0";
        estrellaImg.style.transform = "scale(0.2) rotate(-25deg)";

        estrellaImg.src = `img/${medalla}`;
        estrellaImg.alt = "Medalla de nivel";

        requestAnimationFrame(() => {
          estrellaImg.style.opacity = "1";
          estrellaImg.style.transform = "scale(1) rotate(0deg)";
        });
      }
    }
  } catch (err) {
    console.error("Error al actualizar medalla en topbar:", err);
  }
}

// Llamar cuando el topbar ya está cargado
document.addEventListener("DOMContentLoaded", () => {
  setTimeout(actualizarMedallaTopbar, 400);
});

// Avisar cuando el perfil cambia (por si otras partes de la app lo necesitan)
window.addEventListener("profileChanged", () => {
  window.dispatchEvent(new Event("userProfileUpdated"));
});