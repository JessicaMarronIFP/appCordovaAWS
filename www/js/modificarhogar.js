// ==============================
//  🚀 MODIFICAR HOGAR
// ==============================
(function () {
  const A = window.aws_amplify;
  if (!A || !window.aws_exports) {
    console.error("❌ Amplify no está disponible o falta aws-exports.js");
    return;
  }

  const { Amplify, API, graphqlOperation } = A;
  Amplify.configure(window.aws_exports);

  // ===============================
  // 1. 🎨 Avatares de hogar (IGUAL que crearhogar.js)
  // ===============================
  const BASE_AVATAR_PATH = "img/hogares/";

  // hogar1.png ... hogar12.png
  const AVATARS_HOGAR_HOGARES = Array.from(
    { length: 12 },
    (_, i) => `${BASE_AVATAR_PATH}hogar${i + 1}.png`
  );

  // hogarpremium1.png ... hogarpremium9.png ✅
  const AVATARS_HOGAR_ESPECIALES = Array.from(
    { length: 9 },
    (_, i) => `${BASE_AVATAR_PATH}hogarpremium${i + 1}.png`
  );

  const AVATARS_HOGAR_BY_CATEGORY = {
    hogares: AVATARS_HOGAR_HOGARES,
    especiales: AVATARS_HOGAR_ESPECIALES,
  };

  let avatarHogarSeleccionado = AVATARS_HOGAR_HOGARES[0];

  // ===== Helpers hogar =====
  function getCurrentHomeLocal() {
    try {
      const raw = localStorage.getItem("currentHome");
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      console.warn("No se pudo leer currentHome:", e);
      return null;
    }
  }

  function setCurrentHomeLocal(home) {
    try {
      localStorage.setItem("currentHome", JSON.stringify(home || null));
      localStorage.setItem("topbarNeedsRefresh", "1");
    } catch (e) {
      console.warn("No se pudo guardar currentHome:", e);
    }
  }

  function getCurrentHomeSafe() {
    return (window.getCurrentHome && window.getCurrentHome()) || getCurrentHomeLocal();
  }

  function setCurrentHomeSafe(home) {
    if (window.setCurrentHome) {
      window.setCurrentHome(home);
    } else {
      setCurrentHomeLocal(home);
    }
  }

  // ===============================
  // Mutación updateHogar
  // ===============================
  const UPDATE_HOGAR = /* GraphQL */ `
    mutation UpdateHogar($input: UpdateHogarInput!) {
      updateHogar(input: $input) {
        id
        nombre
        avatarHogar
        updatedAt
      }
    }
  `;

  async function updateHogarBackend(hogarId, patch) {
    const input = Object.assign({ id: hogarId }, patch || {});
    await API.graphql({
      ...graphqlOperation(UPDATE_HOGAR, { input }),
      authMode: "AMAZON_COGNITO_USER_POOLS",
    });
  }

  function setMsg(id, msg, type = "ok") {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = msg || "";
    el.classList.remove("ok", "err");
    if (type === "ok") el.classList.add("ok");
    if (type === "err") el.classList.add("err");
  }

  // ===============================
  // Nombre del hogar
  // ===============================
  function initNombreHogarSection() {
    const input = document.getElementById("nombreHogarInput");
    const btn   = document.getElementById("guardarNombreHogarBtn");
    if (!input || !btn) return;

    const hogarInicial = getCurrentHomeSafe() || {};
    if (hogarInicial?.nombre) input.value = hogarInicial.nombre;

    btn.addEventListener("click", async () => {
      const nuevoNombre = (input.value || "").trim();
      if (!nuevoNombre) {
        setMsg("nombreHogarMsg", "El nombre del hogar no puede estar vacío.", "err");
        return;
      }

      const hogarActual = getCurrentHomeSafe();
      if (!hogarActual?.id) {
        setMsg("nombreHogarMsg", "No hay un hogar activo.", "err");
        return;
      }

      btn.disabled = true;
      setMsg("nombreHogarMsg", "Guardando nombre...", "ok");

      try {
        await updateHogarBackend(hogarActual.id, { nombre: nuevoNombre });
        const nuevoHogar = { ...hogarActual, nombre: nuevoNombre };
        setCurrentHomeSafe(nuevoHogar);
        setMsg("nombreHogarMsg", "Nombre del hogar actualizado correctamente ✅", "ok");
      } catch (e) {
        console.error(e);
        setMsg("nombreHogarMsg", "No se pudo actualizar el nombre. Inténtalo de nuevo.", "err");
      } finally {
        btn.disabled = false;
      }
    });
  }

  // ===============================
  // Avatar del hogar (selector + grid)
  // ===============================
  function initAvatarHogarSection() {
    const select  = document.getElementById("categoriaAvatarHogar");
    const grid    = document.getElementById("gridAvataresHogar");
    const preview = document.getElementById("avatarHogarActualImg");

    if (!select || !grid || !preview) {
      console.warn("🔎 Elementos avatar hogar no encontrados.");
      return;
    }

    const hogar = getCurrentHomeSafe();

    const avatarActual =
      hogar?.iconUrl ||
      hogar?.avatarHogar ||
      AVATARS_HOGAR_HOGARES[0];

    avatarHogarSeleccionado = avatarActual;
    preview.src = avatarActual;

    // ---- función que pinta el grid según categoría
    function renderGrid(category) {
      const lista = AVATARS_HOGAR_BY_CATEGORY[category] || [];
      grid.innerHTML = "";

      const esEspecial = category === "especiales";
      // 👇 OJO: el id correcto es avatarHogarMsg (como en el HTML)
      const msgEl = document.getElementById("avatarHogarMsg");

      if (msgEl) {
        if (esEspecial) {
          if (typeof actualizarPremium === "function") {
            actualizarPremium("avatarHogarMsg");
          }
        } else {
          msgEl.innerHTML = "";
        }
      }


      lista.forEach((url) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "avatar-btn";

        // Especiales: deshabilitados
        if (esEspecial) {
          btn.classList.add("disabled");
        }

        btn.innerHTML = `<img src="${url}" alt="Avatar hogar">`;

        if (!esEspecial) {
          // marcar seleccionado si coincide con el actual
          if (url === avatarHogarSeleccionado) {
            btn.classList.add("selected");
          }

          // 👉 usamos onSelectAvatarHogar para guardar en BBDD + topbar
          btn.addEventListener("click", () => onSelectAvatarHogar(url, btn));
        }

        grid.appendChild(btn);
      });

      // si no hay seleccionado todavía, marcamos el primero
      if (!esEspecial && lista.length > 0 && !avatarHogarSeleccionado) {
        avatarHogarSeleccionado = lista[0];
        preview.src = avatarHogarSeleccionado;
        const first = grid.querySelector(".avatar-btn");
        if (first) first.classList.add("selected");
      }
    }

    // categoría inicial: si el avatar actual es hogarpremiumX → especiales
    if (avatarHogarSeleccionado.includes("hogarpremium")) {
      select.value = "especiales";
    } else {
      select.value = "hogares";
    }

    renderGrid(select.value);

    // 🔥 cuando cambias a "especiales" verás hogarpremium1..9 (bloqueados)
    select.addEventListener("change", () => {
      renderGrid(select.value);
    });
  }

  async function onSelectAvatarHogar(url, btn) {
    const hogarActual = getCurrentHomeSafe();
    if (!hogarActual?.id) {
      setMsg("avatarHogarMsg", "No hay un hogar activo.", "err");
      return;
    }

    try {
      // Igual que en crearhogar: guardamos la ruta completa
      await updateHogarBackend(hogarActual.id, { avatarHogar: url });
    } catch (e) {
      console.error("Error guardando avatar de hogar:", e);
      setMsg("avatarHogarMsg", "No se pudo guardar el avatar. Inténtalo de nuevo.", "err");
      return;
    }

    avatarHogarSeleccionado = url;

    const nuevoHogar = {
      ...hogarActual,
      iconUrl: url,
      avatarHogar: url,
    };

    setCurrentHomeSafe(nuevoHogar);

    const preview = document.getElementById("avatarHogarActualImg");
    if (preview) preview.src = url;

    document.querySelectorAll(".avatar-btn.selected")
      .forEach(b => b.classList.remove("selected"));
    if (btn) btn.classList.add("selected");

    setMsg("avatarHogarMsg", "Avatar del hogar actualizado correctamente ✅", "ok");
  }

  // ===============================
  // Tabs
  // ===============================
  function initToggleSections() {
    const secNombre = document.getElementById("seccionNombreHogar");
    const secAvatar = document.getElementById("seccionAvatarHogar");
    const btnNombre = document.getElementById("btnMostrarNombreHogar");
    const btnAvatar = document.getElementById("btnMostrarAvatarHogar");

    if (!secNombre || !secAvatar || !btnNombre || !btnAvatar) return;

    function mostrar(tipo) {
      const esNombre = tipo === "nombre";
      secNombre.classList.toggle("activa", esNombre);
      secAvatar.classList.toggle("activa", !esNombre);
      btnNombre.classList.toggle("active", esNombre);
      btnAvatar.classList.toggle("active", !esNombre);
    }

    btnNombre.addEventListener("click", () => mostrar("nombre"));
    btnAvatar.addEventListener("click", () => mostrar("avatar"));

    // Estado inicial: avatar
    mostrar("avatar");
  }

  // ===============================
  // Init
  // ===============================
  document.addEventListener("DOMContentLoaded", () => {
    initNombreHogarSection();
    initAvatarHogarSection();
    initToggleSections();
  });
})();
