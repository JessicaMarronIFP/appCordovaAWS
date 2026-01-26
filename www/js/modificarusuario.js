(function () {
  // Avatares disponibles (rutas en el front)
  const AVATARS_MUJER = [
    "img/avatares/mujer1.png",
    "img/avatares/mujer2.png",
    "img/avatares/mujer3.png",
    "img/avatares/mujer4.png",
    "img/avatares/mujer5.png",
    "img/avatares/mujer6.png"
  ];

  const AVATARS_HOMBRE = [
    "img/avatares/hombre1.png",
    "img/avatares/hombre2.png",
    "img/avatares/hombre3.png",
    "img/avatares/hombre4.png",
    "img/avatares/hombre5.png",
    "img/avatares/hombre6.png"
  ];

  const AVATARS_NINIA = [
    "img/avatares/ninia1.png",
    "img/avatares/ninia2.png",
    "img/avatares/ninia3.png",
    "img/avatares/ninia4.png",
    "img/avatares/ninia5.png",
    "img/avatares/ninia6.png"
  ];

  const AVATARS_NINIO = [
    "img/avatares/ninio1.png",
    "img/avatares/ninio2.png",
    "img/avatares/ninio3.png",
    "img/avatares/ninio4.png",
    "img/avatares/ninio5.png",
    "img/avatares/ninio6.png"
  ];

  const AVATARS_CRIATURA = [
    "img/avatares/criatura1.png",
    "img/avatares/criatura2.png",
    "img/avatares/criatura3.png",
    "img/avatares/criatura4.png",
    "img/avatares/criatura5.png",
    "img/avatares/criatura6.png",
    "img/avatares/criatura7.png",
    "img/avatares/criatura8.png",
    "img/avatares/criatura9.png"
  ];

  // Mapa categoría → lista de avatares
  const AVATARS_BY_CATEGORY = {
    mujer: AVATARS_MUJER,
    hombre: AVATARS_HOMBRE,
    ninia: AVATARS_NINIA,
    ninio: AVATARS_NINIO,
    criatura: AVATARS_CRIATURA
  };

  // ==== GraphQL mutations para guardar avatar en Dynamo ====
  const UPDATE_USUARIO_AVATAR = `
    mutation UpdateUsuarioAvatar($input: UpdateUsuarioInput!) {
      updateUsuario(input: $input) {
        id
        avatarUrl
      }
    }
  `;

  const UPDATE_JUNIOR_AVATAR = `
    mutation UpdateJuniorAvatar($input: UpdateJuniorInput!) {
      updateJunior(input: $input) {
        id
        avatarUrl
      }
    }
  `;

  // ==== GraphQL mutations para cambiar el nombre ====
  const UPDATE_USUARIO_NOMBRE = `
    mutation UpdateUsuarioNombre($input: UpdateUsuarioInput!) {
      updateUsuario(input: $input) {
        id
        nombre
      }
    }
  `;

  const UPDATE_JUNIOR_NOMBRE = `
    mutation UpdateJuniorNombre($input: UpdateJuniorInput!) {
      updateJunior(input: $input) {
        id
        nombre
      }
    }
  `;

  function getAmplify() {
    const A = window.aws_amplify || window.Amplify || window.aws_amplify_default || null;
    return A;
  }

  // Helpers para el perfil en localStorage (fallback)
  function getCurrentProfileLocal() {
    try {
      const raw = localStorage.getItem("currentProfile");
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      console.warn("No se pudo leer currentProfile:", e);
      return null;
    }
  }

  function setCurrentProfileLocal(profile) {
    try {
      localStorage.setItem("currentProfile", JSON.stringify(profile || null));
      localStorage.setItem("topbarNeedsRefresh", "1");
    } catch (e) {
      console.warn("No se pudo guardar currentProfile:", e);
    }
  }

  function say(msg, type = "ok") {
    const el = document.getElementById("avatarMsg");
    if (!el) return;
    el.textContent = msg || "";
    el.classList.remove("ok", "err");
    if (type === "ok") el.classList.add("ok");
    if (type === "err") el.classList.add("err");
  }

  function sayNombre(msg, type = "ok") {
    const el = document.getElementById("nombreMsg");
    if (!el) return;
    el.textContent = msg || "";
    el.classList.remove("ok", "err");
    if (type === "ok") el.classList.add("ok");
    if (type === "err") el.classList.add("err");
  }

  // ==== Grid de avatares ====
  function renderAvatarGrid(container, avatars, options = {}) {
    const { disabled = false } = options;
    if (!container) return;

    container.innerHTML = "";

    avatars.forEach(url => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "avatar-btn" + (disabled ? " disabled" : "");
      btn.innerHTML = `<img src="${url}" alt="Avatar" />`;

      if (!disabled) {
        btn.addEventListener("click", () => onSelectAvatar(url, btn));
      }

      container.appendChild(btn);
    });
  }

  async function guardarAvatarEnBackend(profile, url) {
    const Amplify = getAmplify();
    if (!Amplify || !Amplify.API || !Amplify.graphqlOperation) {
      console.warn("Amplify no disponible, no se guarda avatar en backend.");
      return;
    }

    const { API, graphqlOperation, Auth } = Amplify;

    const tipo = profile?.type || "OWNER";
    let id = profile?.id || null;

    // Por si acaso no tuviéramos id en el perfil OWNER, lo sacamos de Cognito
    if (!id && tipo === "OWNER" && Auth?.currentAuthenticatedUser) {
      try {
        const user = await Auth.currentAuthenticatedUser();
        id = user?.attributes?.sub || user?.username;
      } catch (e) {
        console.warn("No se pudo obtener usuario actual para guardar avatar:", e);
      }
    }
    if (!id) {
      console.warn("No hay id de perfil para guardar avatar");
      return;
    }

    // Guardamos la ruta completa
    const input = { id, avatarUrl: url };

    if (tipo === "JUNIOR") {
      await API.graphql(graphqlOperation(UPDATE_JUNIOR_AVATAR, { input }));
    } else {
      await API.graphql(graphqlOperation(UPDATE_USUARIO_AVATAR, { input }));
    }
  }

  async function guardarNombreEnBackend(profile, nombre) {
    const Amplify = getAmplify();
    if (!Amplify || !Amplify.API || !Amplify.graphqlOperation) {
      console.warn("Amplify no disponible, no se guarda el nombre en backend.");
      return;
    }

    const { API, graphqlOperation, Auth } = Amplify;

    const tipo = profile?.type || "OWNER";
    let id = profile?.id || null;

    if (!id && tipo === "OWNER" && Auth?.currentAuthenticatedUser) {
      try {
        const user = await Auth.currentAuthenticatedUser();
        id = user?.attributes?.sub || user?.username;
      } catch (e) {
        console.warn("No se pudo obtener usuario actual para guardar nombre:", e);
      }
    }

    if (!id) {
      console.warn("No hay id de perfil para guardar nombre");
      return;
    }

    const input = { id, nombre };

    if (tipo === "JUNIOR") {
      await API.graphql(graphqlOperation(UPDATE_JUNIOR_NOMBRE, { input }));
    } else {
      await API.graphql(graphqlOperation(UPDATE_USUARIO_NOMBRE, { input }));
    }
  }

  async function onSelectAvatar(url, btn) {
    const baseProfile =
      (window.getCurrentProfile && window.getCurrentProfile()) ||
      getCurrentProfileLocal() ||
      {};

    const nuevoPerfil = Object.assign({}, baseProfile, {
      avatarUrl: url
    });

    try {
      await guardarAvatarEnBackend(baseProfile, url);
    } catch (e) {
      console.error("Error guardando avatar en backend:", e);
      say("No se pudo guardar el avatar. Inténtalo de nuevo.", "err");
      return;
    }

    if (window.setCurrentProfile) {
      window.setCurrentProfile(nuevoPerfil);
    } else {
      setCurrentProfileLocal(nuevoPerfil);
    }

    const imgActual = document.getElementById("avatarActualImg");
    if (imgActual) imgActual.src = url;

    document.querySelectorAll(".avatar-btn.selected")
      .forEach(b => b.classList.remove("selected"));
    if (btn) btn.classList.add("selected");

    say("Avatar actualizado correctamente ✅", "ok");
  }

  // ==== Sección NOMBRE ====
  function initNombreSection() {
    const input = document.getElementById("nombreUsuarioInput");
    const btn   = document.getElementById("guardarNombreBtn");

    if (!input || !btn) return;

    // Rellenar al cargar con el nombre actual
    const perfilInicial =
      (window.getCurrentProfile && window.getCurrentProfile()) ||
      getCurrentProfileLocal() ||
      {};

    if (perfilInicial?.nombre) {
      input.value = perfilInicial.nombre;
    }

    btn.addEventListener("click", async () => {
      const nuevoNombre = (input.value || "").trim();

      if (!nuevoNombre) {
        sayNombre("El nombre no puede estar vacío.", "err");
        return;
      }

      // PERFIL FRESCO EN CADA CLICK
      const perfilActual =
        (window.getCurrentProfile && window.getCurrentProfile()) ||
        getCurrentProfileLocal() ||
        {};

      btn.disabled = true;
      sayNombre("Guardando nombre...", "ok");

      try {
        // Guardar en backend (solo usa id/type, da igual el avatar)
        await guardarNombreEnBackend(perfilActual, nuevoNombre);

        // Construimos el nuevo perfil partiendo del perfil ACTUAL (con avatar nuevo)
        const nuevoPerfil = Object.assign({}, perfilActual, {
          nombre: nuevoNombre
        });

        if (window.setCurrentProfile) {
          window.setCurrentProfile(nuevoPerfil);
        } else {
          setCurrentProfileLocal(nuevoPerfil);
        }

        sayNombre("Nombre actualizado correctamente ✅", "ok");
      } catch (e) {
        console.error("Error guardando nombre en backend:", e);
        sayNombre("No se pudo actualizar el nombre. Inténtalo de nuevo.", "err");
      } finally {
        btn.disabled = false;
      }
    });
  }

  // ==== Sección AVATAR ====
  function initAvatarSection() {
    const categoriaSelect = document.getElementById("categoriaAvatar");
    const grid = document.getElementById("gridAvataresMujer");
    const avatarActualImg = document.getElementById("avatarActualImg");

    // Si falta algo de la sección avatar, no hacemos nada
    if (!categoriaSelect || !grid || !avatarActualImg) {
      console.warn("Sección avatar incompleta en el DOM");
      return;
    }

    // Perfil actual (para saber avatar guardado)
    const profile =
      (window.getCurrentProfile && window.getCurrentProfile()) ||
      getCurrentProfileLocal();

    // Mostrar avatar actual en la preview
    if (profile?.avatarUrl && avatarActualImg) {
      avatarActualImg.src = profile.avatarUrl;
    }

    // --- función que pinta según categoría seleccionada ---
    function pintarCategoria(cat) {
      if (!grid) return;

      const lista = AVATARS_BY_CATEGORY[cat] || AVATARS_MUJER;
      const esCriatura = cat === "criatura";

      // Pintamos avatares (si es criatura, deshabilitados)
      renderAvatarGrid(grid, lista, { disabled: esCriatura });

      const msgDiv = document.getElementById("avatarMsg");

      if (esCriatura) {
        // Limpia lo que hubiera antes
        if (msgDiv) {
          msgDiv.innerHTML = "";
          msgDiv.classList.remove("ok", "err");
        }

        // 🔵 Mostrar tarjeta PREMIUM dentro de #avatarMsg
        if (typeof actualizarPremium === "function") {
          actualizarPremium("avatarMsg");
        } else if (msgDiv) {
          // Por si todavía no se ha cargado el JS de premium
          msgDiv.textContent = "Las criaturas forman parte del plan Premium 🪄";
        }
      } else {
        // Cualquier otra categoría → quitamos tarjeta premium
        if (msgDiv) {
          msgDiv.innerHTML = "";
          msgDiv.classList.remove("ok", "err");
        }

        // Volver a marcar el avatar actual (si hay)
        if (profile?.avatarUrl) {
          const selectedName = profile.avatarUrl.split("/").pop();
          const imgs = grid.querySelectorAll(".avatar-btn img");
          imgs.forEach(img => {
            const fileName = img.src.split("/").pop();
            if (fileName === selectedName) {
              img.parentElement.classList.add("selected");
            }
          });
        }
      }
    }

    // Categoría inicial
    const categoriaInicial = categoriaSelect.value || "mujer";
    pintarCategoria(categoriaInicial);

    // Cambio de categoría
    categoriaSelect.addEventListener("change", () => {
      const cat = categoriaSelect.value;
      pintarCategoria(cat);
    });
  }

  // ==== Tabs: mostrar nombre / avatar ====
  function initToggleSections() {
    const secNombre = document.getElementById("seccionNombre");
    const secAvatar = document.getElementById("seccionAvatar");
    const btnNombre = document.getElementById("btnMostrarNombre");
    const btnAvatar = document.getElementById("btnMostrarAvatar");

    if (!secNombre || !secAvatar || !btnNombre || !btnAvatar) return;

    function mostrar(tipo) {
      const esNombre = tipo === "nombre";

      // Secciones
      secNombre.classList.toggle("activa", esNombre);
      secAvatar.classList.toggle("activa", !esNombre);

      // Botones activos
      btnNombre.classList.toggle("active", esNombre);
      btnAvatar.classList.toggle("active", !esNombre);
    }

    // Clicks
    btnNombre.addEventListener("click", () => mostrar("nombre"));
    btnAvatar.addEventListener("click", () => mostrar("avatar"));

    // Estado inicial: mostrar AVATAR
    mostrar("avatar");
  }

  // ==== Init global ====
  function init() {
    initNombreSection();
    initAvatarSection();
    initToggleSections();

    // Mostrar nombre del usuario activo en la píldora
    const perfil =
      (window.getCurrentProfile && window.getCurrentProfile()) ||
      getCurrentProfileLocal() || {};

    const pill = document.getElementById("userPill");
    if (pill && perfil?.nombre) {
      pill.textContent = `Usuario: ${perfil.nombre}`;
    }
  }

  document.addEventListener("DOMContentLoaded", init);

  // === 🔥 REFRESCAR LA PÍLDORA CUANDO CAMBIA EL PERFIL ===
  window.addEventListener("profileChanged", () => {
    const perfilActual =
      (window.getCurrentProfile && window.getCurrentProfile()) ||
      getCurrentProfileLocal() || {};

    const pill = document.getElementById("userPill");
    if (pill) {
      pill.textContent = `Usuario: ${perfilActual.nombre}`;
    }
  });
})();